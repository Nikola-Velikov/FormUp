import "server-only";
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { z } from "zod";
import {
  DailyPlan,
  ExerciseCatalog,
  FoodCatalog,
  FoodRecommendation,
  FoodScan,
  MealModel,
  MeasurementModel,
  NotificationModel,
  NutritionPlan,
  PersonalRecord,
  RecoveryCheckIn,
  User,
  UserPreferences,
  WaterLog,
  WorkoutSessionModel,
} from "@/server/db/models";
import { aggregateNutrients, containsRestrictedIngredient, type NutrientAmount } from "@/server/domain/nutrition";
import { ApiError } from "@/server/http/errors";
import { createMeal } from "@/server/services/application-service";
import { getEnv } from "@/server/config/env";
import { generateStructured } from "@/server/ai/gemini";
import { promptVersions } from "@/server/ai/prompts";
import { ensureNutritionPlan } from "@/server/services/plan-generation-service";

const objectId = z.string().refine(Types.ObjectId.isValid);
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export async function getOwnedProfilePart(userId: Types.ObjectId, part: "goals" | "profile" | "preferences" | "settings") {
  const overview = await import("@/server/services/application-service").then((module) => module.getAccountOverview(userId));
  if (part === "goals") return {
    primaryGoal: overview.preferences?.primaryGoal ?? null,
    secondaryGoals: overview.preferences?.secondaryGoals ?? [],
  };
  return overview[part];
}

export async function updateGoals(userId: Types.ObjectId, body: unknown) {
  const input = z.object({ primaryGoal: z.string().max(120).nullable(), secondaryGoals: z.array(z.string().max(120)).max(20) }).parse(body);
  const result = await UserPreferences.findOneAndUpdate({ userId }, { $set: input, $setOnInsert: { userId } }, { upsert: true, returnDocument: "after" });
  await User.updateOne({ _id: userId }, { $inc: { dataRevision: 1 } });
  return result;
}

export async function getFoodDetails(id: string) {
  const food = await FoodCatalog.findOne({ $or: [{ foodId: id }, ...(Types.ObjectId.isValid(id) ? [{ _id: id }] : [])] }).lean();
  if (!food) throw new ApiError(404, "NOT_FOUND", "Храната не е намерена.");
  return food;
}

export async function barcodeLookup(barcode: string) {
  const safe = z.string().regex(/^\d{8,14}$/).parse(barcode);
  const food = await FoodCatalog.findOne({ barcode: safe }).lean();
  if (!food) throw new ApiError(404, "NOT_FOUND", "Не е намерена храна с този баркод.");
  return food;
}

export async function getScan(userId: Types.ObjectId, id: string) {
  objectId.parse(id);
  const scan = await FoodScan.findOne({ _id: id, userId }).lean();
  if (!scan) throw new ApiError(404, "NOT_FOUND", "Анализът не е намерен.");
  return scan;
}

export async function updateScan(userId: Types.ObjectId, id: string, body: unknown) {
  objectId.parse(id);
  const input = z.object({
    mealNameBg: z.string().min(1).max(200).optional(),
    ingredients: z.array(z.object({
      foodId: z.string().nullable().optional(), nameBg: z.string().min(1).max(200), quantity: z.number().nonnegative(), unit: z.string().min(1).max(30),
      preparation: z.string().max(120).nullable().optional(), nutrients: z.array(z.unknown()).max(100).default([]), dataSource: z.string().nullable().optional(), estimated: z.boolean().default(true),
    })).max(50).optional(),
  }).parse(body);
  const scan = await FoodScan.findOneAndUpdate({ _id: id, userId, status: { $in: ["READY", "FAILED"] } }, { $set: input }, { returnDocument: "after", runValidators: true });
  if (!scan) throw new ApiError(404, "NOT_FOUND", "Анализът не е намерен или не може да се редактира.");
  return scan;
}

export async function duplicateMeal(userId: Types.ObjectId, id: string, body: unknown) {
  objectId.parse(id);
  const input = z.object({ consumedAt: z.coerce.date(), localDate, category: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]).optional() }).parse(body);
  const source = await MealModel.findOne({ _id: id, userId }).lean();
  if (!source) throw new ApiError(404, "NOT_FOUND", "Храненето не е намерено.");
  return createMeal(userId, {
    nameBg: source.nameBg,
    category: input.category ?? source.category,
    consumedAt: input.consumedAt,
    localDate: input.localDate,
    timeZone: source.timeZone,
    ingredients: source.ingredients,
    notes: source.notes,
  });
}

export async function createRecommendation(userId: Types.ObjectId, body: unknown) {
  const input = z.object({ type: z.enum(["IMPROVE_MEAL", "NEXT_MEAL", "DAILY", "NUTRIENT", "FUTURE_MEAL"]), localDate: localDate.optional(), mealId: objectId.optional() }).parse(body);
  const [preferences, catalog] = await Promise.all([
    UserPreferences.findOne({ userId }).lean(),
    FoodCatalog.find({ dataQuality: { $in: ["VERIFIED", "IMPORTED"] } }).lean(),
  ]);
  const safeCatalog = catalog.filter((item) => !containsRestrictedIngredient(
      [item.nameBg, ...item.aliases],
      preferences?.allergies ?? [],
      preferences?.intolerances ?? [],
    ));
  if (!safeCatalog.length) throw new ApiError(409, "CONFLICT", "Няма подходящи проверени храни според въведените ограничения.");
  const env = getEnv();
  if (!env.GEMINI_API_KEY || !env.GEMINI_MODEL) throw new ApiError(503, "EXTERNAL_SERVICE_ERROR", "Персонализираните препоръки не са конфигурирани.");
  const allowedIds = new Set(safeCatalog.map((food) => food.foodId));
  const selectionSchema = z.object({
    foodIds: z.array(z.string()).min(1).max(4),
    nameBg: z.string().min(2).max(160),
    suggestedPortion: z.string().min(1).max(100),
    explanationBg: z.string().min(10).max(500),
  }).superRefine((value, context) => {
    if (value.foodIds.some((id) => !allowedIds.has(id))) context.addIssue({ code: "custom", message: "Избрана е храна извън проверения каталог." });
  });
  const selected = await generateStructured({
    prompt: `Създай една подходяща хранителна препоръка и избери САМО foodId от проверения каталог. Вид: ${input.type}. Основна цел: ${preferences?.primaryGoal ?? "няма"}. Върни естествен български текст. Каталог: ${JSON.stringify(safeCatalog.map((food) => ({ foodId: food.foodId, nameBg: food.nameBg, portion: food.standardQuantity, nutrients: food.nutrients })))}`,
    schema: selectionSchema,
    jsonSchema: {
      type: "object",
      required: ["foodIds", "nameBg", "suggestedPortion", "explanationBg"],
      properties: {
        foodIds: { type: "array", minItems: 1, items: { type: "string" } },
        nameBg: { type: "string" },
        suggestedPortion: { type: "string" },
        explanationBg: { type: "string" },
      },
    },
  });
  const selectedFoods = selected.foodIds.map((id) => safeCatalog.find((food) => food.foodId === id)!);
  const ingredients = selectedFoods.map((food) => ({
    foodId: food.foodId,
    nameBg: food.nameBg,
    quantity: food.standardQuantity.value,
    unit: food.standardQuantity.unit,
    preparation: food.preparation,
    nutrients: food.nutrients.map((nutrient: NutrientAmount) => ({ ...nutrient, source: food.dataSource, estimated: food.estimated })),
    dataSource: food.dataSource,
    estimated: food.estimated,
  }));
  const nutritionalContribution = aggregateNutrients(
    ingredients.map((ingredient) => ingredient.nutrients as NutrientAmount[]),
  );
  return FoodRecommendation.create({
    userId,
    type: input.type,
    localDate: input.localDate ?? null,
    mealId: input.mealId ?? null,
    nameBg: selected.nameBg,
    ingredients,
    suggestedPortion: selected.suggestedPortion,
    nutritionalContribution,
    explanationBg: selected.explanationBg,
    relevantNutrients: nutritionalContribution.map((item) => item.nutrientId),
    status: "ACTIVE",
    imageStatus: "NOT_REQUESTED",
    aiMetadata: { generationSource: "GEMINI_CATALOG_CONSTRAINED", promptVersion: promptVersions.dailyPlanning, model: env.GEMINI_MODEL },
  });
}

export async function changeRecommendationStatus(userId: Types.ObjectId, id: string, status: "SAVED" | "DISMISSED") {
  const recommendation = await FoodRecommendation.findOneAndUpdate({ _id: id, userId }, { $set: { status } }, { returnDocument: "after" });
  if (!recommendation) throw new ApiError(404, "NOT_FOUND", "Препоръката не е намерена.");
  return recommendation;
}

export async function progressOverview(userId: Types.ObjectId, search: URLSearchParams) {
  const startDate = search.get("startDate") ?? "0000-01-01";
  const endDate = search.get("endDate") ?? "9999-12-31";
  const [meals, workouts, recovery, measurements, records, water] = await Promise.all([
    MealModel.find({ userId, localDate: { $gte: startDate, $lte: endDate } }).lean(),
    WorkoutSessionModel.find({ userId, localDate: { $gte: startDate, $lte: endDate }, status: "COMPLETED" }).lean(),
    RecoveryCheckIn.find({ userId, localDate: { $gte: startDate, $lte: endDate } }).lean(),
    MeasurementModel.find({ userId, measuredAt: { $gte: new Date(`${startDate}T00:00:00Z`), $lte: new Date(`${endDate}T23:59:59Z`) } }).sort({ measuredAt: 1 }).lean(),
    PersonalRecord.find({ userId, achievedAt: { $gte: new Date(`${startDate}T00:00:00Z`), $lte: new Date(`${endDate}T23:59:59Z`) } }).sort({ achievedAt: -1 }).lean(),
    WaterLog.aggregate([{ $match: { userId, localDate: { $gte: startDate, $lte: endDate } } }, { $group: { _id: "$localDate", amountMl: { $sum: "$amountMl" } } }]),
  ]);
  const nutritionByDate = new Map<string, NutrientAmount[]>();
  for (const meal of meals) {
    const current = nutritionByDate.get(meal.localDate) ?? [];
    nutritionByDate.set(meal.localDate, aggregateNutrients([current, meal.totalNutrients as NutrientAmount[]]));
  }
  const activityByDate = new Map<string, { workouts: number; durationSeconds: number; completedSets: number }>();
  for (const workout of workouts) {
    const current = activityByDate.get(workout.localDate) ?? { workouts: 0, durationSeconds: 0, completedSets: 0 };
    current.workouts += 1;
    current.durationSeconds += Number(workout.summary?.totalDurationSeconds ?? 0);
    current.completedSets += Number(workout.summary?.completedSetCount ?? workout.summary?.completedSets ?? 0);
    activityByDate.set(workout.localDate, current);
  }
  const exerciseIds = [...new Set(workouts.flatMap((workout) => workout.exercises.map((exercise: { exerciseId: string }) => exercise.exerciseId)))];
  const exerciseCatalog = exerciseIds.length ? await ExerciseCatalog.find({ exerciseId: { $in: exerciseIds } }).select("exerciseId primaryMuscles").lean() : [];
  const musclesByExercise = new Map(exerciseCatalog.map((exercise) => [exercise.exerciseId, exercise.primaryMuscles]));
  const muscleDistribution = new Map<string, number>();
  for (const workout of workouts) {
    for (const exercise of workout.exercises as Array<{ exerciseId: string; sets: Array<{ completed: boolean }> }>) {
      const completedSets = exercise.sets.filter((set) => set.completed).length;
      for (const muscle of musclesByExercise.get(exercise.exerciseId) ?? []) muscleDistribution.set(muscle, (muscleDistribution.get(muscle) ?? 0) + completedSets);
    }
  }
  return {
    period: { startDate, endDate },
    nutrition: {
      meals: meals.length,
      daysLogged: new Set(meals.map((meal) => meal.localDate)).size,
      nutrients: aggregateNutrients(meals.map((meal) => meal.totalNutrients as NutrientAmount[])),
      daily: [...nutritionByDate.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([date, nutrients]) => ({ date, nutrients })),
      water,
    },
    activity: {
      completedWorkouts: workouts.length,
      summaries: workouts.map((workout) => workout.summary),
      daily: [...activityByDate.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([date, values]) => ({ date, ...values })),
      muscleDistribution: [...muscleDistribution.entries()].map(([name, value]) => ({ name, value })),
    },
    recovery,
    measurements,
    personalRecords: records,
  };
}

export async function updateWorkoutStatus(userId: Types.ObjectId, id: string, action: "pause" | "resume" | "abandon") {
  const status = action === "pause" ? "PAUSED" : action === "resume" ? "ACTIVE" : "ABANDONED";
  const allowed = action === "pause" ? ["ACTIVE"] : action === "resume" ? ["PAUSED"] : ["ACTIVE", "PAUSED"];
  const session = await WorkoutSessionModel.findOne({ _id: id, userId, status: { $in: allowed } });
  if (!session) throw new ApiError(409, "CONFLICT", "Тренировката не е в подходящо състояние за това действие.");
  const now = new Date();
  if (action === "pause") session.pausedAt = now;
  if (action === "resume" && session.pausedAt) {
    session.pausedDurationSeconds += Math.max(0, Math.floor((now.getTime() - session.pausedAt.getTime()) / 1000));
    session.pausedAt = null;
  }
  if (action === "abandon") {
    if (session.pausedAt) session.pausedDurationSeconds += Math.max(0, Math.floor((now.getTime() - session.pausedAt.getTime()) / 1000));
    session.pausedAt = null;
    session.endedAt = now;
    session.set("activeSessionKey", undefined);
  }
  session.status = status;
  await session.save();
  return session;
}

export async function getDailyPlanStatus(userId: Types.ObjectId, date: string) {
  const plan = await DailyPlan.findOne({ userId, localDate: localDate.parse(date), active: true }).select("planningStatus processingStatus version lastSuccessfulUpdateAt lastGenerationAttemptAt nextEligibleGenerationAt").lean();
  if (!plan) throw new ApiError(404, "NOT_FOUND", "Дневният план не е намерен.");
  return plan;
}

export async function updatePlannedMeal(userId: Types.ObjectId, date: string, plannedMealId: string, body: unknown) {
  const input = z.object({ userSelectionState: z.enum(["DEFAULT", "REPLACED", "LOCKED", "DISMISSED"]), suggestedPortion: z.string().min(1).max(100).optional() }).parse(body);
  const set: Record<string, unknown> = { "suggestedMeals.$.userSelectionState": input.userSelectionState };
  if (input.suggestedPortion) set["suggestedMeals.$.suggestedPortion"] = input.suggestedPortion;
  const plan = await DailyPlan.findOneAndUpdate({ userId, localDate: date, active: true, "suggestedMeals.plannedMealId": plannedMealId }, { $set: set }, { returnDocument: "after" });
  if (!plan) throw new ApiError(404, "NOT_FOUND", "Планираното хранене не е намерено.");
  return plan.suggestedMeals.find((meal: { plannedMealId: string }) => meal.plannedMealId === plannedMealId);
}

export async function confirmPlannedMeal(userId: Types.ObjectId, date: string, plannedMealId: string, body: unknown) {
  const input = z.object({ consumedAt: z.coerce.date(), category: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]).optional() }).parse(body);
  const plan = await DailyPlan.findOne({ userId, localDate: date, active: true }).lean();
  const meal = plan?.suggestedMeals.find((item: { plannedMealId: string }) => item.plannedMealId === plannedMealId);
  if (!meal) throw new ApiError(404, "NOT_FOUND", "Планираното хранене не е намерено.");
  if (!meal.ingredients.length) throw new ApiError(409, "CONFLICT", "Провери и добави съставките, преди да запишеш храненето.");
  return createMeal(userId, { nameBg: meal.nameBg, category: input.category ?? meal.category, consumedAt: input.consumedAt, localDate: date, timeZone: plan!.timeZone, ingredients: meal.ingredients, originatingPlannedMealId: plannedMealId });
}

export async function getExercise(id: string) {
  const exercise = await ExerciseCatalog.findOne({ $or: [{ exerciseId: id }, ...(Types.ObjectId.isValid(id) ? [{ _id: id }] : [])] }).lean();
  if (!exercise) throw new ApiError(404, "NOT_FOUND", "Упражнението не е намерено.");
  return exercise;
}

export async function getNotificationUnreadCount(userId: Types.ObjectId) {
  return { unread: await NotificationModel.countDocuments({ userId, readAt: null }) };
}

export async function getNutritionPlan(userId: Types.ObjectId) {
  return ensureNutritionPlan(userId);
}
