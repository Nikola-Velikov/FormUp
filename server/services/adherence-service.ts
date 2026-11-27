import "server-only";
import { Types } from "mongoose";
import {
  DailyAdherence,
  DailyPlan,
  MealModel,
  NutritionPlan,
  RecoveryCheckIn,
  User,
  UserPreferences,
  UserProfile,
  UserStreak,
  WorkoutPlanModel,
  WorkoutSessionModel,
} from "@/server/db/models";
import { connectToDatabase } from "@/server/db/mongoose";
import { evaluateDailyAdherence, reconstructStreak, type AdherencePolicy } from "@/server/domain/adherence";
import { localDateForInstant } from "@/server/domain/dates";
import { getEnv } from "@/server/config/env";
import { ApiError } from "@/server/http/errors";

export function currentAdherencePolicy(): AdherencePolicy {
  const env = getEnv();
  return {
    version: env.CONSISTENCY_POLICY_VERSION,
    nutritionTolerancePercent: env.ADHERENCE_NUTRITION_TOLERANCE_PERCENT,
    requiredMonthlyPercent: env.ADHERENCE_REQUIRED_PERCENT,
    minimumEligibleDays: env.ADHERENCE_MINIMUM_ELIGIBLE_DAYS,
    rewardPercent: env.CONSISTENCY_REWARD_PERCENT,
  };
}

function energyFromMeals(meals: Array<{ totalNutrients: unknown }>) {
  let total = 0;
  let found = false;
  for (const meal of meals) {
    for (const nutrient of meal.totalNutrients as Array<{ nutrientId: string; amount: number | null; unit: string }>) {
      if (nutrient.nutrientId === "energy" && nutrient.amount !== null && nutrient.unit === "kcal") {
        total += nutrient.amount;
        found = true;
      }
    }
  }
  return found ? total : null;
}

export async function evaluateAdherenceForDate(userId: Types.ObjectId, date: string, options: { finalize?: boolean } = {}) {
  await connectToDatabase();
  const [user, profile, preferences, meals, nutritionPlan, workoutPlan, dailyPlan, sessions, recovery, existing] = await Promise.all([
    User.findById(userId).lean(),
    UserProfile.findOne({ userId }).lean(),
    UserPreferences.findOne({ userId }).lean(),
    MealModel.find({ userId, localDate: date }).lean(),
    NutritionPlan.findOne({ userId, status: "ACTIVE", effectiveDate: { $lte: date } }).sort({ version: -1 }).lean(),
    WorkoutPlanModel.findOne({ userId, status: "ACTIVE", effectiveDate: { $lte: date } }).sort({ version: -1 }).lean(),
    DailyPlan.findOne({ userId, localDate: date, active: true }).lean(),
    WorkoutSessionModel.find({ userId, localDate: date, status: "COMPLETED" }).lean(),
    RecoveryCheckIn.findOne({ userId, localDate: date }).lean(),
    DailyAdherence.findOne({ userId, localDate: date }),
  ]);
  if (!user) throw new ApiError(404, "NOT_FOUND", "Акаунтът не е намерен.");
  const timeZone = profile?.timeZone ?? "Europe/Sofia";
  const today = localDateForInstant(new Date(), timeZone);
  if (options.finalize && date >= today) throw new ApiError(409, "CONFLICT", "Текущ или бъдещ ден не може да бъде финализиран.");
  const diaryCompleteness = meals.length
    ? meals.reduce((sum, meal) => sum + meal.dataCompleteness, 0) / meals.length
    : 0;
  const energyTarget = dailyPlan?.plannedNutritionTargets?.energyKcal ?? nutritionPlan?.targets?.energyKcal ?? null;
  const pathway = profile?.isMinor || preferences?.calorieTrackingEnabled === false ? "BALANCED_ROUTINE" : "CALORIE";
  const dayOfWeek = ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const scheduledDay = workoutPlan?.days.find((day: { dayOfWeek: number }) => day.dayOfWeek === dayOfWeek);
  const approvedRestOrRecovery = Boolean(dailyPlan?.plannedWorkout?.recoveryDay || scheduledDay?.recoveryDay || (!dailyPlan?.plannedWorkout && !scheduledDay));
  const policy = currentAdherencePolicy();
  const result = evaluateDailyAdherence(
    {
      pathway,
      diaryCompleted: Boolean(existing?.diaryCompletedAt),
      diaryCompleteness,
      energyRecordedKcal: energyFromMeals(meals),
      energyTargetKcal: energyTarget,
      completedScheduledWorkout: sessions.length > 0,
      approvedRestOrRecovery,
      wellnessCheckInCompleted: Boolean(recovery),
    },
    policy,
  );
  const evaluationStatus = options.finalize ? "FINALIZED" : existing?.evaluationStatus ?? "PENDING";
  const adherence = await DailyAdherence.findOneAndUpdate(
    { userId, localDate: date },
    {
      $set: {
        timeZone,
        nutritionPlanId: nutritionPlan?._id ?? null,
        nutritionPlanVersion: nutritionPlan?.version ?? null,
        workoutPlanId: workoutPlan?._id ?? null,
        workoutPlanVersion: workoutPlan?.version ?? null,
        policyVersion: policy.version,
        pathway,
        diaryCompleteness,
        energyRecordedKcal: energyFromMeals(meals),
        energyTargetKcal: energyTarget,
        nutritionQualified: result.nutritionQualified,
        workoutQualified: result.workoutQualified,
        approvedRestOrRecovery,
        wellnessCheckInCompleted: Boolean(recovery),
        qualified: result.qualified,
        evaluationStatus,
        finalizedAt: options.finalize ? new Date() : null,
        inputRevision: user.dataRevision,
        audit: { mealCount: meals.length, completedWorkoutCount: sessions.length, energyLower: result.energyLower, energyUpper: result.energyUpper },
      },
      $setOnInsert: { diaryCompletedAt: null },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
  );
  if (options.finalize) await reconcileStreak(userId, today);
  return adherence;
}

export async function completeNutritionDiary(userId: Types.ObjectId, date: string) {
  await DailyAdherence.findOneAndUpdate(
    { userId, localDate: date },
    { $set: { diaryCompletedAt: new Date(), evaluationStatus: "PENDING" }, $setOnInsert: { timeZone: "Europe/Sofia", policyVersion: currentAdherencePolicy().version, pathway: "CALORIE", inputRevision: 0 } },
    { upsert: true, returnDocument: "after" },
  );
  return evaluateAdherenceForDate(userId, date);
}

export async function invalidateAdherence(userId: Types.ObjectId, date: string) {
  await DailyAdherence.updateOne(
    { userId, localDate: date },
    { $set: { evaluationStatus: "REOPENED", finalizedAt: null } },
  );
}

export async function reconcileStreak(userId: Types.ObjectId, today?: string) {
  const profile = await UserProfile.findOne({ userId }).select("timeZone").lean();
  const currentDate = today ?? localDateForInstant(new Date(), profile?.timeZone ?? "Europe/Sofia");
  const records = await DailyAdherence.find({ userId, evaluationStatus: "FINALIZED" }).select("localDate qualified").sort({ localDate: 1 }).lean();
  const summary = reconstructStreak(records, currentDate);
  return UserStreak.findOneAndUpdate(
    { userId },
    { $set: { ...summary, lastEvaluatedDate: records.at(-1)?.localDate ?? null } },
    { upsert: true, returnDocument: "after" },
  );
}

export async function getAdherenceStatus(userId: Types.ObjectId, date: string) {
  return (await DailyAdherence.findOne({ userId, localDate: date }).lean()) ?? evaluateAdherenceForDate(userId, date);
}

export async function getStreak(userId: Types.ObjectId) {
  return (await UserStreak.findOne({ userId }).lean()) ?? reconcileStreak(userId);
}
