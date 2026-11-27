import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { z } from "zod";
import { getEnv } from "@/server/config/env";
import {
  AdaptiveAnalysis,
  DailyPlan,
  FoodCatalog,
  MealModel,
  NutritionPlan,
  PlanAdjustmentModel,
  RecoveryCheckIn,
  User,
  UserPreferences,
  UserProfile,
  WaterLog,
  WorkoutPlanModel,
  WorkoutSessionModel,
} from "@/server/db/models";
import { connectToDatabase } from "@/server/db/mongoose";
import { compareLocalDates, localDateForInstant } from "@/server/domain/dates";
import { generateStructured } from "@/server/ai/gemini";
import { promptVersions } from "@/server/ai/prompts";
import { ApiError } from "@/server/http/errors";
import { aggregateNutrients, containsRestrictedIngredient, type NutrientAmount } from "@/server/domain/nutrition";

const targetsSchema = z.object({
  energyKcal: z.number().min(1000).max(6000),
  proteinG: z.number().min(20).max(400),
  carbohydratesG: z.number().min(30).max(900),
  fatG: z.number().min(20).max(250),
  fiberG: z.number().min(10).max(100),
  waterMl: z.number().min(1000).max(8000),
});

const aiPlanSchema = z.object({
  nutritionalPriorities: z.array(z.string().min(1)).max(5),
  recoveryRecommendationsBg: z.array(z.string().min(1)).max(5),
  explanationBg: z.string().min(20).max(1000),
  suggestedMeals: z
    .array(
      z.object({
        category: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]),
        nameBg: z.string().min(2).max(160),
        suggestedPortion: z.string().min(1).max(100),
        explanationBg: z.string().min(5).max(500),
        preparationBg: z.string().max(500).nullable(),
        relevantNutrients: z.array(z.string()).max(8),
        ingredients: z.array(z.object({ foodId: z.string().min(1).max(120), quantity: z.number().positive().max(2000) })).min(1).max(8),
      }),
    )
    .min(3)
    .max(5),
});

const aiPlanJsonSchema = {
  type: "object",
  required: ["nutritionalPriorities", "recoveryRecommendationsBg", "explanationBg", "suggestedMeals"],
  properties: {
    nutritionalPriorities: { type: "array", items: { type: "string" } },
    recoveryRecommendationsBg: { type: "array", items: { type: "string" } },
    explanationBg: { type: "string" },
    suggestedMeals: {
      type: "array",
      minItems: 3,
      items: {
        type: "object",
        required: ["category", "nameBg", "suggestedPortion", "explanationBg", "preparationBg", "relevantNutrients", "ingredients"],
        properties: {
          category: { type: "string", enum: ["BREAKFAST", "LUNCH", "DINNER", "SNACK"] },
          nameBg: { type: "string" },
          suggestedPortion: { type: "string" },
          explanationBg: { type: "string" },
          preparationBg: { type: "string", nullable: true },
          relevantNutrients: { type: "array", items: { type: "string" } },
          ingredients: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              required: ["foodId", "quantity"],
              properties: { foodId: { type: "string" }, quantity: { type: "number", minimum: 0, maximum: 2000 } },
            },
          },
        },
      },
    },
  },
};

function stableHash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function mapSuggestedMeals(
  meals: z.infer<typeof aiPlanSchema>["suggestedMeals"] | undefined,
  restrictions: { allergies: string[]; intolerances: string[] },
  catalog: Array<{ foodId: string; nameBg: string; preparation?: string | null; standardQuantity: { value: number; unit: string }; nutrients: NutrientAmount[]; dataSource: string; estimated?: boolean }>,
) {
  if (!meals) return [];
  const catalogById = new Map(catalog.map((food) => [food.foodId, food]));
  return meals.map((meal) => {
    const ingredients = meal.ingredients.flatMap(({ foodId, quantity }) => {
      const food = catalogById.get(foodId);
      if (!food) return [];
      const factor = quantity / food.standardQuantity.value;
      return [{
        foodId,
        nameBg: food.nameBg,
        quantity,
        unit: food.standardQuantity.unit,
        preparation: food.preparation ?? null,
        nutrients: food.nutrients.map((nutrient) => ({ ...nutrient, amount: nutrient.amount === null || nutrient.amount === undefined ? null : nutrient.amount * factor, source: food.dataSource, estimated: food.estimated ?? false })),
        dataSource: food.dataSource,
        estimated: food.estimated ?? false,
      }];
    });
    if (ingredients.length !== meal.ingredients.length) return null;
    return {
    plannedMealId: randomUUID(),
    ...meal,
    ingredients,
    estimatedNutrients: aggregateNutrients(ingredients.map((item) => item.nutrients as NutrientAmount[])),
    imageStatus: "NOT_REQUESTED",
    imageAltBg: `Илюстративно изображение на ${meal.nameBg}.`,
    };
  }).filter((meal): meal is NonNullable<typeof meal> => Boolean(meal)).filter((meal) => !containsRestrictedIngredient(
    meal.ingredients.map((ingredient) => ingredient.nameBg),
    restrictions.allergies,
    restrictions.intolerances,
  ));
}

async function sourceSnapshot(userId: Types.ObjectId, targetDate: string) {
  const [user, profile, preferences, nutritionPlan, workoutPlan, recentMeals, recentWorkouts, recovery] = await Promise.all([
    User.findById(userId).lean(),
    UserProfile.findOne({ userId }).lean(),
    UserPreferences.findOne({ userId }).lean(),
    NutritionPlan.findOne({ userId, status: "ACTIVE" }).sort({ version: -1 }).lean(),
    WorkoutPlanModel.findOne({ userId, status: "ACTIVE" }).sort({ version: -1 }).lean(),
    MealModel.find({ userId, localDate: { $lte: targetDate } }).sort({ consumedAt: -1 }).limit(20).lean(),
    WorkoutSessionModel.find({ userId, localDate: { $lte: targetDate }, status: "COMPLETED" }).sort({ endedAt: -1 }).limit(8).lean(),
    RecoveryCheckIn.find({ userId, localDate: { $lte: targetDate } }).sort({ localDate: -1 }).limit(7).lean(),
  ]);
  if (!user) throw new ApiError(404, "NOT_FOUND", "Акаунтът не е намерен.");
  const compact = {
    revision: user.dataRevision,
    targetDate,
    profile: profile ? { heightCm: profile.heightCm, weightKg: profile.weightKg, activityLevel: profile.activityLevel } : null,
    preferences: preferences
      ? {
          primaryGoal: preferences.primaryGoal,
          allergies: preferences.allergies,
          intolerances: preferences.intolerances,
          dislikedFoods: preferences.dislikedFoods,
          mealFrequency: preferences.mealFrequency,
          trainingDays: preferences.trainingDays,
          preferredDurationMinutes: preferences.preferredDurationMinutes,
        }
      : null,
    nutritionPlan: nutritionPlan ? { id: nutritionPlan._id, version: nutritionPlan.version, targets: nutritionPlan.targets } : null,
    workoutPlan: workoutPlan ? { id: workoutPlan._id, version: workoutPlan.version, days: workoutPlan.days } : null,
    recentMeals: recentMeals.map((meal) => ({ date: meal.localDate, name: meal.nameBg, nutrients: meal.totalNutrients })),
    recentWorkouts: recentWorkouts.map((session) => ({ date: session.localDate, summary: session.summary })),
    recovery: recovery.map((item) => ({ date: item.localDate, energy: item.energy, fatigue: item.fatigue, soreness: item.muscleSoreness })),
  };
  return { user, profile, preferences, nutritionPlan, workoutPlan, compact, fingerprint: stableHash(compact) };
}

function deterministicTargets(snapshot: Awaited<ReturnType<typeof sourceSnapshot>>) {
  const existing = snapshot.nutritionPlan?.targets;
  const parsed = targetsSchema.safeParse(existing);
  if (parsed.success) return parsed.data;
  const weight = snapshot.profile?.weightKg ?? 70;
  const caloriesKcal = Math.round(Math.min(3600, Math.max(1600, weight * 30)) / 10) * 10;
  const proteinG = Math.round(Math.min(220, Math.max(80, weight * 1.6)));
  const fatG = Math.round((caloriesKcal * 0.28) / 9);
  const carbohydratesG = Math.round((caloriesKcal - proteinG * 4 - fatG * 9) / 4);
  return { energyKcal: caloriesKcal, proteinG, carbohydratesG, fatG, fiberG: 30, waterMl: Math.round(weight * 35) };
}

function plannedWorkout(snapshot: Awaited<ReturnType<typeof sourceSnapshot>>, targetDate: string) {
  const plan = snapshot.workoutPlan;
  if (!plan) return null;
  const dayOfWeek = ((new Date(`${targetDate}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const day = plan.days.find((candidate: { dayOfWeek: number }) => candidate.dayOfWeek === dayOfWeek);
  if (!day) return null;
  return {
    workoutId: `${plan._id}:${day._id}`,
    nameBg: day.nameBg,
    recoveryDay: day.recoveryDay,
    targetMuscles: day.targetMuscles,
    estimatedDurationMinutes: day.estimatedDurationMinutes,
    exercises: day.exercises,
    warmupGuidanceBg: day.warmupGuidanceBg,
    recoveryConsiderationsBg: [],
    baselineWorkoutId: plan._id,
    adaptationExplanationBg: "Тренировката е взета от активния ти план.",
  };
}

export async function getOrCreateDailyPlan(userId: Types.ObjectId, targetDate: string, options: { refresh?: boolean } = {}) {
  await connectToDatabase();
  const snapshot = await sourceSnapshot(userId, targetDate);
  const current = await DailyPlan.findOne({ userId, localDate: targetDate, active: true });
  if (current && !options.refresh && current.sourceFingerprint === snapshot.fingerprint) return current;

  const version = current ? current.version + 1 : 1;
  const targets = deterministicTargets(snapshot);
  const catalog = await FoodCatalog.find({ dataQuality: { $in: ["VERIFIED", "IMPORTED"] } })
    .select("foodId nameBg preparation standardQuantity nutrients dataSource estimated")
    .lean();
  const now = new Date();
  let generated: z.infer<typeof aiPlanSchema> | undefined;
  let status: "PRELIMINARY" | "UPDATED" | "INSUFFICIENT_DATA" = "PRELIMINARY";
  let aiFailed = false;
  const env = getEnv();
  let analysis = await AdaptiveAnalysis.create({
    userId,
    analysisType: "DAILY_PLAN",
    sourceLocalDate: localDateForInstant(now, snapshot.profile?.timeZone ?? "Europe/Sofia"),
    targetLocalDate: targetDate,
    inputSummary: snapshot.compact,
    sourceDataRevision: snapshot.user.dataRevision,
    observations: [],
    dataCompleteness: snapshot.profile && snapshot.preferences ? 1 : 0.6,
    recommendations: {},
    explanationBg: "Подготвя се дневен план.",
    model: env.GEMINI_MODEL ?? "DETERMINISTIC",
    promptVersion: promptVersions.dailyPlanning,
    status: "PROCESSING",
  });
  if (env.GEMINI_API_KEY && env.GEMINI_MODEL && catalog.length) {
    try {
      generated = await generateStructured({
        prompt: `Подготви предложения за ${targetDate}. Използвай САМО foodId от каталога и количества в посочената мерна единица. Не добавяй храна извън каталога. Референтни стойности: ${JSON.stringify(targets)}. Валидирано обобщение: ${JSON.stringify(snapshot.compact)}. Каталог: ${JSON.stringify(catalog.map((food) => ({ foodId: food.foodId, nameBg: food.nameBg, standardQuantity: food.standardQuantity, nutrients: food.nutrients })))}`,
        schema: aiPlanSchema,
        jsonSchema: aiPlanJsonSchema,
      });
      const latestUser = await User.findById(userId).select("dataRevision").lean();
      if (!latestUser || latestUser.dataRevision !== snapshot.user.dataRevision) {
        await AdaptiveAnalysis.updateOne({ _id: analysis._id }, { $set: { status: "STALE", explanationBg: "Изходните данни са променени по време на обработката." } });
        if (current) return current;
        generated = undefined;
      } else {
        status = current ? "UPDATED" : "PRELIMINARY";
      }
    } catch {
      generated = undefined;
      aiFailed = true;
    }
  }
  await AdaptiveAnalysis.updateOne(
    { _id: analysis._id, status: "PROCESSING" },
    {
      $set: {
        status: aiFailed ? "FAILED" : "COMPLETED",
        recommendations: generated ?? {},
        explanationBg: generated?.explanationBg ?? "Персонализираните предложения не бяха създадени. Запазени са само целите, изчислени от профила.",
      },
    },
  );
  analysis = (await AdaptiveAnalysis.findById(analysis._id))!;
  const suggestedMeals = mapSuggestedMeals(generated?.suggestedMeals, {
    allergies: snapshot.preferences?.allergies ?? [],
    intolerances: snapshot.preferences?.intolerances ?? [],
  }, catalog);
  if (suggestedMeals.length < 3) status = "INSUFFICIENT_DATA";
  if (current) await DailyPlan.updateOne({ _id: current._id }, { $set: { active: false } });
  try {
    return await DailyPlan.create({
      userId,
      dailyPlanId: randomUUID(),
      localDate: targetDate,
      timeZone: snapshot.profile?.timeZone ?? "Europe/Sofia",
      version,
      active: true,
      baselineNutritionPlanId: snapshot.nutritionPlan?._id ?? null,
      baselineWorkoutPlanId: snapshot.workoutPlan?._id ?? null,
      planningStatus: status,
      processingStatus: "IDLE",
      sourceDataRevision: snapshot.user.dataRevision,
      sourceFingerprint: snapshot.fingerprint,
      sourceAnalysisId: analysis._id,
      plannedNutritionTargets: targets,
      nutritionalPriorities: generated?.nutritionalPriorities ?? ["Редовен прием на белтъчини", "Достатъчно фибри", "Добра хидратация"],
      suggestedMeals,
      plannedWorkout: plannedWorkout(snapshot, targetDate),
      recoveryRecommendationsBg: generated?.recoveryRecommendationsBg ?? ["Остави време за възстановяване и се съобрази с усещането за умора."],
      explanationBg: status === "INSUFFICIENT_DATA"
        ? generated
          ? "Някои предложения са скрити, защото не могат да бъдат свързани безопасно с проверения каталог или въведените ограничения."
          : "Хранителните цели са налични, но персонализираните предложения не можаха да бъдат създадени. Опитай обновяване по-късно."
        : generated?.explanationBg ?? "Планът е изграден от активните ти цели и наличната история.",
      lastSuccessfulUpdateAt: now,
      lastGenerationAttemptAt: now,
      nextEligibleGenerationAt: new Date(now.getTime() + 15 * 60_000),
      previousDailyPlanId: current?._id ?? null,
    });
  } catch (error) {
    if (current) await DailyPlan.updateOne({ _id: current._id }, { $set: { active: true } });
    throw error;
  }
}

/**
 * Read the latest persisted plan without calculating a new one.
 *
 * Page loads and ordinary tracking actions must never wait for Gemini. Plan
 * generation is intentionally limited to the explicit refresh and cron paths.
 */
export async function getSavedDailyPlan(userId: Types.ObjectId, targetDate: string) {
  await connectToDatabase();
  return DailyPlan.findOne({ userId, localDate: targetDate, active: true }).lean();
}

export async function getDashboard(userId: Types.ObjectId, requestedDate: string) {
  await connectToDatabase();
  const profile = await UserProfile.findOne({ userId }).lean();
  const today = localDateForInstant(new Date(), profile?.timeZone ?? "Europe/Sofia");
  const relation = compareLocalDates(requestedDate, today);
  const [meals, sessions, water] = await Promise.all([
    MealModel.find({ userId, localDate: requestedDate }).sort({ consumedAt: 1 }).lean(),
    WorkoutSessionModel.find({ userId, localDate: requestedDate }).sort({ startedAt: 1 }).lean(),
    WaterLog.aggregate<{ total: number }>([
      { $match: { userId, localDate: requestedDate } },
      { $group: { _id: null, total: { $sum: "$amountMl" } } },
    ]),
  ]);
  // Dashboard reads are deliberately cache-only. Generating an AI plan here
  // made every stale page load block on the model response.
  const [savedPlan, nutritionPlan] = await Promise.all([
    DailyPlan.findOne({ userId, localDate: requestedDate, active: true }).lean(),
    relation >= 0 ? NutritionPlan.findOne({ userId, status: "ACTIVE" }).sort({ version: -1 }).lean() : null,
  ]);
  const plan = savedPlan ?? (relation >= 0 && nutritionPlan ? {
    version: nutritionPlan.version,
    planningStatus: "PRELIMINARY" as const,
    plannedNutritionTargets: nutritionPlan.targets,
    suggestedMeals: [],
    plannedWorkout: null,
    explanationBg: "Това е предварителен ориентир от активния ти хранителен план. Персонализираният дневен план ще използва данните, записани до предходния ден.",
    lastSuccessfulUpdateAt: null,
  } : null);
  return {
    requestedDate,
    today,
    mode: relation < 0 ? "HISTORICAL" : relation > 0 ? "FUTURE" : "TODAY",
    actual: { meals, workoutSessions: sessions, waterMl: water[0]?.total ?? 0 },
    planned: relation < 0 ? null : plan,
    targetNoteBg: relation > 0 && plan
      ? savedPlan
        ? "Целта е запазена за този ден и е изчислена от данните, налични до предходния ден."
        : "Предварителна цел от активния ти план. При следващото обновяване ще се отчетат храненето, тренировките и възстановяването до предходния ден; калориите не се прехвърлят механично."
      : null,
    notice: relation > 0 ? "Предложенията не са записани като приети храни или завършени тренировки." : null,
  };
}

export async function respondToAdjustment(userId: Types.ObjectId, adjustmentId: string, action: "ACCEPT" | "REJECT") {
  await connectToDatabase();
  const adjustment = await PlanAdjustmentModel.findOne({ _id: adjustmentId, userId, status: "PENDING" });
  if (!adjustment) throw new ApiError(404, "NOT_FOUND", "Промяната не е намерена или вече е обработена.");
  adjustment.status = action === "ACCEPT" ? "ACCEPTED" : "REJECTED";
  adjustment.acceptedAt = action === "ACCEPT" ? new Date() : null;
  adjustment.userResponse = { action };
  await adjustment.save();
  await User.updateOne({ _id: userId }, { $inc: { dataRevision: 1 } });
  return adjustment;
}
