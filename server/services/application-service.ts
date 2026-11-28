import "server-only";
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { z } from "zod";
import {
  CustomFood,
  ExerciseCatalog,
  Favorite,
  FoodCatalog,
  FoodRecommendation,
  MealModel,
  MeasurementModel,
  NotificationModel,
  NutritionPlan,
  NutrientDefinition,
  PersonalRecord,
  RecoveryCheckIn,
  ReportModel,
  Subscription,
  User,
  UserPreferences,
  UserProfile,
  UserSettings,
  WaterLog,
  WorkoutPlanModel,
  WorkoutSessionModel,
} from "@/server/db/models";
import { connectToDatabase } from "@/server/db/mongoose";
import { aggregateNutrients, nutrientCompleteness, type NutrientAmount } from "@/server/domain/nutrition";
import { estimateOneRepMax, summarizeWorkout } from "@/server/domain/workout";
import { ApiError } from "@/server/http/errors";
import { invalidateAdherence } from "@/server/services/adherence-service";

const objectId = z.string().refine(Types.ObjectId.isValid, "Невалиден идентификатор.");
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const nutrient = z.object({
  nutrientId: z.string().min(1).max(80),
  amount: z.number().nonnegative().nullable(),
  unit: z.string().min(1).max(20),
  estimated: z.boolean().optional(),
  source: z.string().max(120).nullable().optional(),
});
const ingredient = z.object({
  foodId: z.string().max(120).nullable().optional(),
  nameBg: z.string().min(1).max(200),
  quantity: z.number().nonnegative(),
  unit: z.string().min(1).max(30),
  preparation: z.string().max(120).nullable().optional(),
  nutrients: z.array(nutrient).max(100).default([]),
  dataSource: z.string().max(120).nullable().optional(),
  estimated: z.boolean().default(false),
});

const mealInput = z.object({
  nameBg: z.string().min(1).max(200),
  category: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]),
  consumedAt: z.coerce.date(),
  localDate,
  timeZone: z.string().min(1).max(100).default("Europe/Sofia"),
  ingredients: z.array(ingredient).max(50).default([]),
  notes: z.string().max(2000).nullable().optional(),
  originatingPlannedMealId: z.string().max(120).nullable().optional(),
  foodScanId: objectId.nullable().optional(),
  privateImageId: objectId.nullable().optional(),
  illustrativeImageId: objectId.nullable().optional(),
});

const profileInput = z.object({
  birthDate: z.coerce.date().nullable().optional(),
  sex: z.enum(["FEMALE", "MALE", "OTHER", "UNSPECIFIED"]).optional(),
  heightCm: z.number().min(80).max(260).nullable().optional(),
  weightKg: z.number().min(20).max(500).nullable().optional(),
  activityLevel: z.string().max(80).optional(),
  measurementSystem: z.enum(["METRIC", "IMPERIAL"]).optional(),
  timeZone: z.string().max(100).optional(),
  locale: z.string().max(30).optional(),
});

const preferencesInput = z.object({
  primaryGoal: z.string().max(120).nullable().optional(),
  secondaryGoals: z.array(z.string().max(120)).max(20).optional(),
  dietaryPatterns: z.array(z.string().max(120)).max(20).optional(),
  allergies: z.array(z.string().max(120)).max(30).optional(),
  intolerances: z.array(z.string().max(120)).max(30).optional(),
  dislikedFoods: z.array(z.string().max(120)).max(100).optional(),
  mealFrequency: z.number().int().min(1).max(8).optional(),
  cookingPreferences: z.array(z.string().max(120)).max(30).optional(),
  nutritionPriorities: z.array(z.string().max(120)).max(30).optional(),
  trainingExperience: z.string().max(80).optional(),
  trainingEnvironment: z.string().max(80).optional(),
  equipment: z.array(z.string().max(120)).max(100).optional(),
  trainingDays: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  preferredDurationMinutes: z.number().int().min(10).max(240).optional(),
  targetMuscleGroups: z.array(z.string().max(120)).max(30).optional(),
  preferredExerciseTypes: z.array(z.string().max(120)).max(30).optional(),
  exercisesToAvoid: z.array(z.string().max(120)).max(100).optional(),
  physicalLimitations: z.array(z.string().max(300)).max(30).optional(),
});

const settingsInput = z.object({
  theme: z.enum(["LIGHT", "DARK", "SYSTEM"]).optional(),
  locale: z.string().max(30).optional(),
  timeZone: z.string().max(100).optional(),
  measurementSystem: z.enum(["METRIC", "IMPERIAL"]).optional(),
  notificationPreferences: z.record(z.string(), z.boolean()).optional(),
  privacyPreferences: z.record(z.string(), z.boolean()).optional(),
  reminderPreferences: z.record(z.string(), z.string().max(100)).optional(),
});

async function markUserDataChanged(userId: Types.ObjectId) {
  await User.updateOne({ _id: userId }, { $inc: { dataRevision: 1 } });
}

export async function createMeal(userId: Types.ObjectId, body: unknown) {
  await connectToDatabase();
  const input = mealInput.parse(body);
  const totalNutrients = aggregateNutrients(input.ingredients.map((item) => item.nutrients as NutrientAmount[]));
  const created = await MealModel.create({
    userId,
    mealId: randomUUID(),
    ...input,
    totalNutrients,
    dataCompleteness: nutrientCompleteness(totalNutrients, ["energy", "protein", "carbohydrates", "fat"]),
  });
  await markUserDataChanged(userId);
  await invalidateAdherence(userId, input.localDate);
  return created;
}

export async function updateMeal(userId: Types.ObjectId, id: string, body: unknown) {
  objectId.parse(id);
  const input = mealInput.partial().parse(body);
  const update: Record<string, unknown> = { ...input };
  if (input.ingredients) {
    const totalNutrients = aggregateNutrients(input.ingredients.map((item) => item.nutrients as NutrientAmount[]));
    update.totalNutrients = totalNutrients;
    update.dataCompleteness = nutrientCompleteness(totalNutrients, ["energy", "protein", "carbohydrates", "fat"]);
  }
  const meal = await MealModel.findOneAndUpdate({ _id: id, userId }, { $set: update }, { returnDocument: "after", runValidators: true });
  if (!meal) throw new ApiError(404, "NOT_FOUND", "Храненето не е намерено.");
  await markUserDataChanged(userId);
  await invalidateAdherence(userId, meal.localDate);
  return meal;
}

export async function deleteMeal(userId: Types.ObjectId, id: string) {
  objectId.parse(id);
  const meal = await MealModel.findOneAndDelete({ _id: id, userId });
  if (!meal) throw new ApiError(404, "NOT_FOUND", "Храненето не е намерено.");
  await markUserDataChanged(userId);
  await invalidateAdherence(userId, meal.localDate);
}

export async function nutritionSummary(userId: Types.ObjectId, date: string) {
  localDate.parse(date);
  const [meals, water, plan] = await Promise.all([
    MealModel.find({ userId, localDate: date }).sort({ consumedAt: 1 }).lean(),
    WaterLog.aggregate<{ total: number }>([
      { $match: { userId, localDate: date } },
      { $group: { _id: null, total: { $sum: "$amountMl" } } },
    ]),
    NutritionPlan.findOne({ userId, status: "ACTIVE" }).sort({ version: -1 }).lean(),
  ]);
  return {
    date,
    meals,
    consumedNutrients: aggregateNutrients(meals.map((meal) => meal.totalNutrients as NutrientAmount[])),
    waterMl: water[0]?.total ?? 0,
    targets: plan?.targets ?? null,
    disclaimer: "Стойностите са ориентировъчни и зависят от пълнотата на въведените данни.",
  };
}

export async function addWater(userId: Types.ObjectId, body: unknown) {
  const input = z.object({ amountMl: z.number().int().min(1).max(5000), localDate, timeZone: z.string().default("Europe/Sofia") }).parse(body);
  // Water consumption changes today's progress, not the saved plan inputs.
  // Bumping dataRevision here used to make the next dashboard read regenerate
  // the full AI plan even though the prompt contains no water-log data.
  return WaterLog.create({ userId, ...input });
}

export async function startWorkout(userId: Types.ObjectId, body: unknown) {
  const prescribedExercise = z.object({
    exerciseId: z.string().min(1).max(120),
    sets: z.number().int().min(1).max(20),
    repetitions: z.string().min(1).max(40),
    restSeconds: z.number().int().min(0).max(1800).default(60),
    suggestedIntensity: z.string().max(120).nullable().optional(),
    suggestedWeightKg: z.number().nonnegative().nullable().optional(),
    alternatives: z.array(z.string().max(120)).max(10).default([]),
  });
  const input = z.object({
    localDate,
    timeZone: z.string().default("Europe/Sofia"),
    workoutPlanId: objectId.nullable().optional(),
    dailyPlanId: objectId.nullable().optional(),
    workoutDayId: objectId.nullable().optional(),
    workoutNameBg: z.string().min(1).max(200).default("Тренировъчна сесия"),
    exercises: z.array(prescribedExercise).max(100).default([]),
  }).parse(body);
  const activeSessionKey = `${userId.toHexString()}:${input.workoutDayId ?? input.localDate}`;
  const existing = await WorkoutSessionModel.findOne({ activeSessionKey, status: { $in: ["ACTIVE", "PAUSED"] } });
  if (existing) return existing;
  const exerciseCatalog = await ExerciseCatalog.find({ exerciseId: { $in: input.exercises.map((exercise) => exercise.exerciseId) } }).lean();
  const exerciseDetails = new Map(exerciseCatalog.map((exercise) => [exercise.exerciseId, exercise]));
  if (exerciseDetails.size !== new Set(input.exercises.map((exercise) => exercise.exerciseId)).size) {
    throw new ApiError(409, "CONFLICT", "Тренировъчният план съдържа упражнение, което вече не е налично.");
  }
  try {
    return await WorkoutSessionModel.create({
      userId,
      ...input,
      activeSessionKey,
      exercises: input.exercises.map((exercise) => {
        const details = exerciseDetails.get(exercise.exerciseId)!;
        return {
          exerciseId: exercise.exerciseId,
          prescriptionSnapshot: {
            ...exercise,
            nameBg: details.nameBg,
            instructionsBg: details.instructionsBg,
            targetMuscles: details.primaryMuscles,
            measurementType: details.measurementType,
          },
          sets: [],
        };
      }),
      startedAt: new Date(),
      status: "ACTIVE",
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      const concurrent = await WorkoutSessionModel.findOne({ activeSessionKey, status: { $in: ["ACTIVE", "PAUSED"] } });
      if (concurrent) return concurrent;
    }
    throw error;
  }
}

export async function recordWorkoutSet(userId: Types.ObjectId, sessionId: string, body: unknown) {
  objectId.parse(sessionId);
  const input = z.object({
    exerciseIndex: z.number().int().nonnegative(),
    set: z.object({
      setNumber: z.number().int().min(1).max(20),
      weightKg: z.number().nonnegative().nullable().optional(),
      repetitions: z.number().int().nonnegative().nullable().optional(),
      durationSeconds: z.number().nonnegative().nullable().optional(),
      distanceMeters: z.number().nonnegative().nullable().optional(),
      assistanceKg: z.number().nonnegative().nullable().optional(),
      addedResistanceKg: z.number().nonnegative().nullable().optional(),
      completed: z.boolean().default(true),
      difficulty: z.number().min(1).max(10).nullable().optional(),
      repetitionsInReserve: z.number().min(0).max(10).nullable().optional(),
    }),
  }).parse(body);
  const session = await WorkoutSessionModel.findOne({ _id: sessionId, userId, status: { $in: ["ACTIVE", "PAUSED"] } });
  if (!session) throw new ApiError(404, "NOT_FOUND", "Активната тренировка не е намерена.");
  const exercise = session.exercises[input.exerciseIndex];
  if (!exercise) throw new ApiError(400, "INVALID_INPUT", "Упражнението не съществува в тази тренировка.");
  const existingSet = exercise.sets.find((set: { setNumber: number }) => set.setNumber === input.set.setNumber);
  if (existingSet) existingSet.set({ ...input.set, recordedAt: new Date() });
  else exercise.sets.push({ ...input.set, recordedAt: new Date() } as never);
  if (input.set.completed && session.status === "ACTIVE" && exercise.prescriptionSnapshot.restSeconds > 0) {
    const remainingSeconds = exercise.prescriptionSnapshot.restSeconds;
    session.set("restTimer", {
      status: "RUNNING",
      exerciseIndex: input.exerciseIndex,
      setNumber: input.set.setNumber,
      remainingSeconds,
      endsAt: new Date(Date.now() + remainingSeconds * 1000),
    });
  }
  await session.save();
  return session;
}

function currentRestSeconds(timer: { status: string; remainingSeconds: number; endsAt?: Date | null }) {
  if (timer.status !== "RUNNING" || !timer.endsAt) return timer.remainingSeconds;
  return Math.max(0, Math.ceil((timer.endsAt.getTime() - Date.now()) / 1000));
}

export async function updateWorkoutRestTimer(userId: Types.ObjectId, sessionId: string, body: unknown) {
  objectId.parse(sessionId);
  const input = z.object({
    action: z.enum(["pause", "resume", "add", "skip"]),
    seconds: z.number().int().min(-1800).max(1800).optional(),
  }).parse(body);
  const session = await WorkoutSessionModel.findOne({ _id: sessionId, userId, status: { $in: ["ACTIVE", "PAUSED"] } });
  if (!session) throw new ApiError(404, "NOT_FOUND", "Активната тренировка не е намерена.");
  if (input.action === "skip") {
    session.set("restTimer", null);
    await session.save();
    return session;
  }
  const timer = session.restTimer;
  if (!timer) throw new ApiError(409, "CONFLICT", "Няма активна почивка.");
  let remainingSeconds = currentRestSeconds(timer);
  if (input.action === "pause") {
    timer.status = "PAUSED";
    timer.remainingSeconds = remainingSeconds;
    timer.endsAt = null;
  } else if (input.action === "resume") {
    if (remainingSeconds <= 0) {
      session.set("restTimer", null);
    } else {
      timer.status = "RUNNING";
      timer.remainingSeconds = remainingSeconds;
      timer.endsAt = new Date(Date.now() + remainingSeconds * 1000);
    }
  } else {
    remainingSeconds = Math.max(0, Math.min(3600, remainingSeconds + (input.seconds ?? 30)));
    if (remainingSeconds === 0) session.set("restTimer", null);
    else {
      timer.remainingSeconds = remainingSeconds;
      if (timer.status === "RUNNING") timer.endsAt = new Date(Date.now() + remainingSeconds * 1000);
    }
  }
  await session.save();
  return session;
}

export async function updateWorkoutExercise(userId: Types.ObjectId, sessionId: string, exerciseIndex: number, body: unknown) {
  objectId.parse(sessionId);
  const input = z.object({
    action: z.enum(["skip", "unskip", "add-set", "remove-set", "replace"]),
    replacementExerciseId: z.string().min(1).max(120).optional(),
  }).parse(body);
  const session = await WorkoutSessionModel.findOne({ _id: sessionId, userId, status: { $in: ["ACTIVE", "PAUSED"] } });
  if (!session) throw new ApiError(404, "NOT_FOUND", "Активната тренировка не е намерена.");
  const exercise = session.exercises[exerciseIndex];
  if (!exercise) throw new ApiError(400, "INVALID_INPUT", "Упражнението не съществува в тази тренировка.");
  if (input.action === "skip" || input.action === "unskip") exercise.skipped = input.action === "skip";
  if (input.action === "add-set") exercise.prescriptionSnapshot.sets = Math.min(20, exercise.prescriptionSnapshot.sets + 1);
  if (input.action === "remove-set") {
    const last = exercise.prescriptionSnapshot.sets;
    if (last <= 1) throw new ApiError(409, "CONFLICT", "Упражнението трябва да има поне една серия.");
    if (exercise.sets.some((set: { setNumber: number; completed: boolean }) => set.setNumber === last && set.completed)) {
      throw new ApiError(409, "CONFLICT", "Първо отмени последната завършена серия.");
    }
    exercise.sets.pull({ setNumber: last });
    exercise.prescriptionSnapshot.sets = last - 1;
  }
  if (input.action === "replace") {
    if (!input.replacementExerciseId || !exercise.prescriptionSnapshot.alternatives.includes(input.replacementExerciseId)) {
      throw new ApiError(400, "INVALID_INPUT", "Избраната замяна не е разрешена за това упражнение.");
    }
    if (exercise.sets.some((set: { completed: boolean }) => set.completed)) {
      throw new ApiError(409, "CONFLICT", "Упражнение със завършени серии не може да бъде заменено.");
    }
    const replacement = await ExerciseCatalog.findOne({ exerciseId: input.replacementExerciseId }).lean();
    if (!replacement) throw new ApiError(404, "NOT_FOUND", "Заместващото упражнение не е намерено.");
    const previousId = exercise.exerciseId;
    exercise.exerciseId = replacement.exerciseId;
    exercise.replacementExerciseId = replacement.exerciseId;
    exercise.prescriptionSnapshot.exerciseId = replacement.exerciseId;
    exercise.prescriptionSnapshot.nameBg = replacement.nameBg;
    exercise.prescriptionSnapshot.instructionsBg = replacement.instructionsBg;
    exercise.prescriptionSnapshot.targetMuscles = replacement.primaryMuscles;
    exercise.prescriptionSnapshot.measurementType = replacement.measurementType;
    exercise.prescriptionSnapshot.alternatives = exercise.prescriptionSnapshot.alternatives.filter((id: string) => id !== replacement.exerciseId);
    exercise.prescriptionSnapshot.alternatives.push(previousId);
  }
  await session.save();
  return session;
}

export async function completeWorkout(userId: Types.ObjectId, sessionId: string, body: unknown) {
  objectId.parse(sessionId);
  const input = z.object({ completionKey: z.string().min(8).max(200), notes: z.string().max(3000).nullable().optional() }).parse(body);
  const existing = await WorkoutSessionModel.findOne({ userId, completionKey: input.completionKey });
  if (existing) return existing;
  const session = await WorkoutSessionModel.findOne({ _id: sessionId, userId });
  if (!session) throw new ApiError(404, "NOT_FOUND", "Тренировката не е намерена.");
  if (session.status === "COMPLETED") return session;
  session.status = "COMPLETED";
  session.endedAt = new Date();
  if (session.pausedAt) {
    session.pausedDurationSeconds += Math.max(0, Math.floor((session.endedAt.getTime() - session.pausedAt.getTime()) / 1000));
    session.pausedAt = null;
  }
  session.set("activeSessionKey", undefined);
  session.completionKey = input.completionKey;
  session.notes = input.notes ?? session.notes;
  const setSummary = summarizeWorkout(
    session.exercises
      .flatMap((exercise: { sets: Array<Record<string, unknown>> }) => exercise.sets)
      .map((set: Record<string, unknown>) => ({
      completed: set.completed,
      weightKg: set.weightKg,
      repetitions: set.repetitions,
      durationSeconds: set.durationSeconds,
      distanceMeters: set.distanceMeters,
      })) as Parameters<typeof summarizeWorkout>[0],
  );
  session.summary = {
    ...setSummary,
    completedSetCount: setSummary.completedSets,
    completedExerciseCount: session.exercises.filter((exercise: { skipped: boolean; sets: Array<{ completed: boolean }> }) => !exercise.skipped && exercise.sets.some((set) => set.completed)).length,
    totalDurationSeconds: Math.max(0, Math.floor((session.endedAt.getTime() - session.startedAt.getTime()) / 1000) - session.pausedDurationSeconds),
  };
  await session.save();
  let newRecords = 0;
  for (const exercise of session.exercises) {
    for (const set of exercise.sets) {
      if (!set.completed) continue;
      const candidates: Array<{ recordType: "WEIGHT" | "REPETITIONS" | "VOLUME" | "ESTIMATED_1RM"; value: number; unit: string }> = [];
      if (set.weightKg) candidates.push({ recordType: "WEIGHT", value: set.weightKg, unit: "kg" });
      if (set.repetitions) candidates.push({ recordType: "REPETITIONS", value: set.repetitions, unit: "repetitions" });
      if (set.weightKg && set.repetitions) {
        candidates.push({ recordType: "VOLUME", value: set.weightKg * set.repetitions, unit: "kg" });
        const estimate = estimateOneRepMax(set.weightKg, set.repetitions);
        if (estimate) candidates.push({ recordType: "ESTIMATED_1RM", value: estimate, unit: "kg" });
      }
      for (const candidate of candidates) {
        const best = await PersonalRecord.findOne({ userId, exerciseId: exercise.exerciseId, recordType: candidate.recordType }).sort({ value: -1 }).lean();
        if (!best || candidate.value > best.value) {
          await PersonalRecord.create({
            userId,
            exerciseId: exercise.exerciseId,
            ...candidate,
            sessionId: session._id,
            setId: set._id,
            achievedAt: session.endedAt,
          });
          newRecords += 1;
        }
      }
    }
  }
  if (newRecords) {
    await NotificationModel.create({
      userId,
      type: "PERSONAL_RECORD",
      titleBg: "Нов личен рекорд",
      messageBg: newRecords === 1 ? "Подобри едно лично постижение." : `Подобри ${newRecords} лични постижения.`,
      relatedEntityType: "WorkoutSession",
      relatedEntityId: session.id,
      relatedLocalDate: session.localDate,
    });
  }
  await markUserDataChanged(userId);
  await invalidateAdherence(userId, session.localDate);
  return session;
}

export async function updateOwnedSingleton(kind: "profile" | "preferences" | "settings", userId: Types.ObjectId, body: unknown) {
  const map = {
    profile: [UserProfile, profileInput],
    preferences: [UserPreferences, preferencesInput],
    settings: [UserSettings, settingsInput],
  } as const;
  const [model, schema] = map[kind];
  const input: Record<string, unknown> = schema.parse(body);
  if (kind === "profile" && input.birthDate instanceof Date) {
    const adultDate = new Date(input.birthDate);
    adultDate.setUTCFullYear(adultDate.getUTCFullYear() + 18);
    const isMinor = adultDate > new Date();
    input.isMinor = isMinor;
    input.progressPhotosEligible = !isMinor;
  }
  const updated = await model.findOneAndUpdate({ userId }, { $set: input, $setOnInsert: { userId } }, { upsert: true, returnDocument: "after", runValidators: true });
  await markUserDataChanged(userId);
  return updated;
}

export async function getAccountOverview(userId: Types.ObjectId) {
  const [user, profile, preferences, settings, subscription] = await Promise.all([
    User.findById(userId).lean(),
    UserProfile.findOne({ userId }).lean(),
    UserPreferences.findOne({ userId }).lean(),
    UserSettings.findOne({ userId }).lean(),
    Subscription.findOne({ userId }).lean(),
  ]);
  return { user, profile, preferences, settings, subscription };
}

export async function readCollection(resource: string, userId: Types.ObjectId, search: URLSearchParams) {
  const date = search.get("date");
  const limit = Math.min(100, Math.max(1, Number(search.get("limit") ?? 30)));
  switch (resource) {
    case "meals": return MealModel.find({ userId, ...(date ? { localDate: localDate.parse(date) } : {}) }).sort({ consumedAt: -1 }).limit(limit).lean();
    case "favorites": return Favorite.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean();
    case "custom-foods": return CustomFood.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean();
    case "recommendations": return FoodRecommendation.find({ userId, status: "ACTIVE", ...(date ? { localDate: date } : {}) }).sort({ createdAt: -1 }).limit(limit).lean();
    case "workout-sessions": return WorkoutSessionModel.find({ userId, ...(date ? { localDate: localDate.parse(date) } : {}) }).sort({ startedAt: -1 }).limit(limit).lean();
    case "measurements": return MeasurementModel.find({ userId }).sort({ measuredAt: -1 }).limit(limit).lean();
    case "personal-records": return PersonalRecord.find({ userId }).sort({ achievedAt: -1 }).limit(limit).lean();
    case "recovery": return RecoveryCheckIn.find({ userId, ...(date ? { localDate: localDate.parse(date) } : {}) }).sort({ localDate: -1 }).limit(limit).lean();
    case "reports": return ReportModel.find({ userId }).sort({ endDate: -1 }).limit(limit).lean();
    case "notifications": return NotificationModel.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean();
    case "current-workout-plan": return WorkoutPlanModel.findOne({ userId, status: "ACTIVE" }).sort({ version: -1 }).lean();
    case "exercises": return ExerciseCatalog.find({}).sort({ nameBg: 1 }).limit(limit).lean();
    case "nutrients": return NutrientDefinition.find({}).sort({ nameBg: 1 }).limit(limit).lean();
    default: throw new ApiError(404, "NOT_FOUND", "Ресурсът не е намерен.");
  }
}

export async function searchFoods(userId: Types.ObjectId, query: string) {
  await connectToDatabase();
  const safe = z.string().trim().min(1).max(100).parse(query);
  const escaped = safe.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const [foods, favorites] = await Promise.all([
    FoodCatalog.find({ $or: [{ nameBg: { $regex: escaped, $options: "i" } }, { aliases: { $regex: escaped, $options: "i" } }] }).limit(30).lean(),
    Favorite.find({ userId, kind: "MEAL", "snapshot.nameBg": { $regex: escaped, $options: "i" } }).limit(15).lean(),
  ]);
  const sourceIds = favorites.map((favorite) => favorite.referenceId).filter(Types.ObjectId.isValid).map((value) => new Types.ObjectId(value));
  const sourceMeals = sourceIds.length ? await MealModel.find({ _id: { $in: sourceIds }, userId }).lean() : [];
  const sourceById = new Map(sourceMeals.map((meal) => [meal._id.toString(), meal]));
  const favoriteResults = favorites.map((favorite) => {
    type UiIngredient = { id: string; name: string; serving: string; quantity: number; preparation: string; calories: number; protein: number; carbs: number; fat: number; fiber: number };
    const snapshot = favorite.snapshot as { nameBg?: string; category?: string; ingredients?: UiIngredient[]; illustrativeImageId?: string | null; privateImageId?: string | null } | null;
    const source = sourceById.get(favorite.referenceId);
    const sourceNutrient = (items: Array<{ nutrientId: string; amount: number | null }> | undefined, id: string) => items?.find((item) => item.nutrientId === id)?.amount ?? 0;
    const restoredIngredients: UiIngredient[] = (source?.ingredients ?? []).map((item: { foodId?: string | null; nameBg: string; quantity: number; unit: string; preparation?: string | null; nutrients?: Array<{ nutrientId: string; amount: number | null }> }, index: number) => ({
      id: item.foodId ?? `${source!._id}:${index}`,
      name: item.nameBg,
      serving: `${item.quantity} ${item.unit}`,
      quantity: 1,
      preparation: item.preparation ?? "",
      calories: sourceNutrient(item.nutrients, "energy"),
      protein: sourceNutrient(item.nutrients, "protein"),
      carbs: sourceNutrient(item.nutrients, "carbohydrates"),
      fat: sourceNutrient(item.nutrients, "fat"),
      fiber: sourceNutrient(item.nutrients, "fiber"),
    }));
    const ingredients = snapshot?.ingredients?.length ? snapshot.ingredients : restoredIngredients;
    const categoryMap: Record<string, string> = { BREAKFAST: "breakfast", LUNCH: "lunch", DINNER: "dinner", SNACK: "snacks" };
    return {
      _id: favorite._id,
      foodId: `favorite:${favorite._id}`,
      nameBg: snapshot?.nameBg ?? "Любима рецепта",
      preparation: null,
      standardQuantity: { value: 1, unit: "порция" },
      nutrients: [],
      dataSource: "FAVORITE_RECIPE",
      estimated: true,
      favoriteMeal: {
        category: snapshot?.category ?? (source ? categoryMap[source.category] : undefined),
        ingredients,
        illustrativeImageId: snapshot?.illustrativeImageId ?? source?.illustrativeImageId?.toString() ?? null,
        privateImageId: snapshot?.privateImageId ?? source?.privateImageId?.toString() ?? null,
      },
    };
  });
  return [...favoriteResults, ...foods].slice(0, 30);
}

export async function createSimpleResource(resource: string, userId: Types.ObjectId, body: unknown) {
  switch (resource) {
    case "favorites": {
      const input = z.object({ kind: z.enum(["FOOD", "MEAL"]), referenceId: z.string().min(1).max(150), snapshot: z.unknown().optional() }).parse(body);
      return Favorite.findOneAndUpdate({ userId, kind: input.kind, referenceId: input.referenceId }, { $setOnInsert: { ...input, userId } }, { upsert: true, returnDocument: "after" });
    }
    case "custom-foods": {
      const input = z.object({ nameBg: z.string().min(1).max(200), servingSize: z.number().positive(), servingUnit: z.string().min(1).max(30), nutrients: z.array(nutrient).max(100), notes: z.string().max(2000).nullable().optional() }).parse(body);
      return CustomFood.create({ userId, ...input });
    }
    case "measurements": {
      const input = z.object({ type: z.enum(["WEIGHT", "WAIST", "CHEST", "ARM", "HIPS", "CUSTOM"]), value: z.number().positive(), unit: z.enum(["kg", "cm", "lb", "in"]), measuredAt: z.coerce.date(), notes: z.string().max(1000).nullable().optional() }).parse(body);
      const result = await MeasurementModel.create({ userId, ...input }); await markUserDataChanged(userId); return result;
    }
    case "recovery": {
      const input = z.object({ localDate, sessionId: objectId.nullable().optional(), workoutDifficulty: z.number().min(1).max(10).nullable().optional(), energy: z.number().min(1).max(5), fatigue: z.number().min(1).max(5), muscleSoreness: z.number().min(0).max(5), discomfort: z.string().max(1000).nullable().optional(), sleepHours: z.number().min(0).max(24).nullable().optional() }).parse(body);
      const result = await RecoveryCheckIn.create({ userId, ...input }); await markUserDataChanged(userId); await invalidateAdherence(userId, input.localDate); return result;
    }
    default: throw new ApiError(404, "NOT_FOUND", "Ресурсът не е намерен.");
  }
}

export async function deleteSimpleResource(resource: string, userId: Types.ObjectId, id: string) {
  objectId.parse(id);
  const model = resource === "favorites" ? Favorite : resource === "custom-foods" ? CustomFood : resource === "measurements" ? MeasurementModel : null;
  if (!model) throw new ApiError(404, "NOT_FOUND", "Ресурсът не е намерен.");
  const deleted = await model.findOneAndDelete({ _id: id, userId });
  if (!deleted) throw new ApiError(404, "NOT_FOUND", "Записът не е намерен.");
  await markUserDataChanged(userId);
}
