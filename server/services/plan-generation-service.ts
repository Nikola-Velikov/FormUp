import "server-only";
import { Types } from "mongoose";
import { z } from "zod";
import {
  ExerciseCatalog,
  NutritionPlan,
  User,
  UserPreferences,
  UserProfile,
  WorkoutPlanModel,
} from "@/server/db/models";
import { generateStructured } from "@/server/ai/gemini";
import { promptVersions } from "@/server/ai/prompts";
import { getEnv } from "@/server/config/env";
import { connectToDatabase } from "@/server/db/mongoose";
import { localDateForInstant } from "@/server/domain/dates";
import { ApiError } from "@/server/http/errors";

const generatedWorkoutSchema = z.object({
  nameBg: z.string().min(3).max(120),
  objectiveBg: z.string().min(10).max(500),
  days: z.array(z.object({
    dayOfWeek: z.number().int().min(1).max(7),
    nameBg: z.string().min(3).max(120),
    estimatedDurationMinutes: z.number().int().min(10).max(240),
    targetMuscles: z.array(z.string().min(1)).max(12),
    warmupGuidanceBg: z.array(z.string().min(1).max(300)).max(8),
    exercises: z.array(z.object({
      exerciseId: z.string().min(1),
      sets: z.number().int().min(1).max(10),
      repetitions: z.string().min(1).max(40),
      restSeconds: z.number().int().min(0).max(600),
      suggestedIntensity: z.string().max(120).nullable(),
      suggestedWeightKg: z.number().nonnegative().max(500).nullable(),
      alternatives: z.array(z.string()).max(5),
    })).min(1).max(12),
  })).min(1).max(7),
});

const workoutJsonSchema = {
  type: "object",
  required: ["nameBg", "objectiveBg", "days"],
  properties: {
    nameBg: { type: "string" },
    objectiveBg: { type: "string" },
    days: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["dayOfWeek", "nameBg", "estimatedDurationMinutes", "targetMuscles", "warmupGuidanceBg", "exercises"],
        properties: {
          dayOfWeek: { type: "integer", minimum: 1, maximum: 7 },
          nameBg: { type: "string" },
          estimatedDurationMinutes: { type: "integer", minimum: 10, maximum: 240 },
          targetMuscles: { type: "array", items: { type: "string" } },
          warmupGuidanceBg: { type: "array", items: { type: "string" } },
          exercises: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              required: ["exerciseId", "sets", "repetitions", "restSeconds", "suggestedIntensity", "suggestedWeightKg", "alternatives"],
              properties: {
                exerciseId: { type: "string" },
                sets: { type: "integer", minimum: 1, maximum: 10 },
                repetitions: { type: "string" },
                restSeconds: { type: "integer", minimum: 0, maximum: 600 },
                suggestedIntensity: { type: "string", nullable: true },
                suggestedWeightKg: { type: "number", nullable: true, minimum: 0 },
                alternatives: { type: "array", items: { type: "string" } },
              },
            },
          },
        },
      },
    },
  },
};

function ageOn(date: Date, now = new Date()) {
  let age = now.getUTCFullYear() - date.getUTCFullYear();
  if (now.getUTCMonth() < date.getUTCMonth() || (now.getUTCMonth() === date.getUTCMonth() && now.getUTCDate() < date.getUTCDate())) age -= 1;
  return age;
}

type CatalogExercise = {
  exerciseId: string;
  nameBg: string;
  aliases: string[];
  exerciseType: string;
  measurementType: "WEIGHT_REPS" | "REPS" | "TIME" | "DISTANCE_TIME";
  primaryMuscles: string[];
  equipment: string[];
  difficulty: string;
};

function deterministicWorkout(
  catalog: CatalogExercise[],
  trainingDays: number[],
  preferences: { trainingExperience?: string | null; preferredDurationMinutes?: number | null; targetMuscleGroups?: string[]; exercisesToAvoid?: string[]; equipment?: string[]; primaryGoal?: string | null },
) {
  const normalize = (value: string) => value.toLocaleLowerCase("bg-BG").trim();
  const avoided = new Set((preferences.exercisesToAvoid ?? []).map(normalize));
  const equipment = new Set((preferences.equipment ?? []).map(normalize));
  const targets = new Set((preferences.targetMuscleGroups ?? []).map(normalize));
  const eligible = catalog.filter((exercise) => {
    const names = [exercise.exerciseId, exercise.nameBg, ...exercise.aliases].map(normalize);
    if (names.some((name) => avoided.has(name))) return false;
    if (!exercise.equipment.length) return true;
    return exercise.equipment.some((item) => equipment.has(normalize(item)));
  });
  const pool = eligible.length >= 3 ? eligible : catalog.filter((exercise) => ![exercise.exerciseId, exercise.nameBg, ...exercise.aliases].map(normalize).some((name) => avoided.has(name)));
  if (!pool.length) throw new ApiError(409, "CONFLICT", "Няма безопасни упражнения според въведените ограничения.");
  const ranked = [...pool].sort((left, right) => {
    const rightMatch = right.primaryMuscles.some((muscle) => targets.has(normalize(muscle))) ? 1 : 0;
    const leftMatch = left.primaryMuscles.some((muscle) => targets.has(normalize(muscle))) ? 1 : 0;
    return rightMatch - leftMatch || left.nameBg.localeCompare(right.nameBg, "bg");
  });
  const setCount = preferences.trainingExperience === "ADVANCED" ? 4 : preferences.trainingExperience === "INTERMEDIATE" ? 3 : 2;
  const perDay = Math.max(2, Math.min(5, Math.floor((preferences.preferredDurationMinutes ?? 45) / 10)));
  const days = trainingDays.map((dayOfWeek, dayIndex) => {
    const chosen = Array.from({ length: Math.min(perDay, ranked.length) }, (_, index) => ranked[(dayIndex * perDay + index) % ranked.length]);
    const exercises = chosen.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      sets: setCount,
      repetitions: exercise.measurementType === "TIME" ? "30–45 сек" : exercise.measurementType === "DISTANCE_TIME" ? "10–20 мин" : "8–12",
      restSeconds: exercise.measurementType === "DISTANCE_TIME" ? 0 : exercise.exerciseType === "WEIGHTED" ? 90 : 60,
      suggestedIntensity: "Остави 2–3 повторения в резерв и прекрати при болка.",
      suggestedWeightKg: null,
      alternatives: ranked.filter((candidate) => candidate.exerciseId !== exercise.exerciseId && candidate.measurementType === exercise.measurementType).slice(0, 2).map((candidate) => candidate.exerciseId),
    }));
    return {
      dayOfWeek,
      nameBg: `Тренировка ${dayIndex + 1}`,
      estimatedDurationMinutes: preferences.preferredDurationMinutes ?? 45,
      targetMuscles: [...new Set(chosen.flatMap((exercise) => exercise.primaryMuscles))],
      warmupGuidanceBg: ["Започни с 5–8 минути леко раздвижване.", "Направи една лека подготвителна серия преди силовите упражнения."],
      exercises,
    };
  });
  return {
    nameBg: "Персонализиран тренировъчен план",
    objectiveBg: preferences.primaryGoal ? `План според целта: ${preferences.primaryGoal}.` : "План според избраните дни, оборудване и ниво.",
    days,
  };
}

export async function ensureNutritionPlan(userId: Types.ObjectId) {
  await connectToDatabase();
  const existing = await NutritionPlan.findOne({ userId, status: "ACTIVE" }).sort({ version: -1 });
  if (existing) return existing;
  const [profile, preferences] = await Promise.all([
    UserProfile.findOne({ userId }).lean(),
    UserPreferences.findOne({ userId }).lean(),
  ]);
  if (!profile?.heightCm || !profile.weightKg || !profile.birthDate) {
    throw new ApiError(409, "CONFLICT", "Добави дата на раждане, ръст и тегло, за да изчислим хранителния план.");
  }
  const age = ageOn(profile.birthDate);
  const sexOffset = profile.sex === "MALE" ? 5 : profile.sex === "FEMALE" ? -161 : -78;
  const bmr = 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * age + sexOffset;
  const activityFactor: Record<string, number> = { LOW: 1.25, LIGHT: 1.375, MODERATE: 1.55, HIGH: 1.725, VERY_HIGH: 1.9 };
  const goal = (preferences?.primaryGoal ?? "").toLocaleLowerCase("bg-BG");
  const goalAdjustment = goal.includes("отслаб") || goal.includes("намал") ? -300 : goal.includes("мускул") || goal.includes("покач") ? 250 : 0;
  const energyKcal = Math.round(Math.min(5000, Math.max(1200, bmr * (activityFactor[profile.activityLevel] ?? 1.55) + goalAdjustment)) / 10) * 10;
  const proteinG = Math.round(profile.weightKg * (goal.includes("мускул") ? 1.8 : 1.6));
  const fatG = Math.round((energyKcal * 0.28) / 9);
  const carbohydratesG = Math.max(30, Math.round((energyKcal - proteinG * 4 - fatG * 9) / 4));
  return NutritionPlan.create({
    userId,
    version: 1,
    effectiveDate: localDateForInstant(new Date(), profile.timeZone),
    targets: { energyKcal, proteinG, carbohydratesG, fatG, fiberG: 30, waterMl: Math.round(profile.weightKg * 35) },
    priorities: preferences?.nutritionPriorities ?? [],
    generationSource: "DETERMINISTIC",
    status: "ACTIVE",
  });
}

export async function ensureWorkoutPlan(userId: Types.ObjectId) {
  await connectToDatabase();
  const current = await WorkoutPlanModel.findOne({ userId, status: "ACTIVE" }).sort({ version: -1 });
  if (current) return current;
  const [user, profile, preferences, catalog] = await Promise.all([
    User.findById(userId).select("dataRevision").lean(),
    UserProfile.findOne({ userId }).lean(),
    UserPreferences.findOne({ userId }).lean(),
    ExerciseCatalog.find({}).sort({ nameBg: 1 }).lean(),
  ]);
  if (!user || !profile || !preferences) throw new ApiError(409, "CONFLICT", "Завърши персонализацията, за да подготвим тренировъчния план.");
  const trainingDays = [...new Set(preferences.trainingDays as number[])].sort((a, b) => a - b);
  if (!trainingDays.length) throw new ApiError(409, "CONFLICT", "Избери поне един тренировъчен ден в настройките.");
  if (!catalog.length) throw new ApiError(409, "CONFLICT", "Каталогът с упражнения не е зареден.");
  const allowedIds = new Set(catalog.map((exercise) => exercise.exerciseId));
  const catalogSummary = catalog.map((exercise) => `${exercise.exerciseId}|${exercise.exerciseType}|${exercise.primaryMuscles.join("/")}|${exercise.equipment.join("/")}`);
  let generationSource: "GEMINI" | "DETERMINISTIC" = "GEMINI";
  let generated: z.infer<typeof generatedWorkoutSchema>;
  try {
    generated = await generateStructured({
      prompt: `План на български. Дни=${trainingDays.join(",")}. Само ID от каталога. Без тренировка през болка. Профил=${JSON.stringify({ goal: preferences.primaryGoal, level: preferences.trainingExperience, place: preferences.trainingEnvironment, equipment: preferences.equipment, minutes: preferences.preferredDurationMinutes, muscles: preferences.targetMuscleGroups, avoid: preferences.exercisesToAvoid, limits: preferences.physicalLimitations })}. Каталог=${catalogSummary.join(";")}`,
      schema: generatedWorkoutSchema,
      jsonSchema: workoutJsonSchema,
      timeoutMs: 40_000,
    });
  } catch (error) {
    if (!(error instanceof ApiError) || ![502, 503, 504].includes(error.status)) throw error;
    generationSource = "DETERMINISTIC";
    generated = deterministicWorkout(catalog as unknown as CatalogExercise[], trainingDays, preferences);
  }
  const generatedDays = [...new Set(generated.days.map((day) => day.dayOfWeek))].sort((a, b) => a - b);
  if (generatedDays.join(",") !== trainingDays.join(",")) {
    throw new ApiError(502, "EXTERNAL_SERVICE_ERROR", "Генерираният план не съответства на избраните тренировъчни дни.");
  }
  for (const day of generated.days) {
    for (const exercise of day.exercises) {
      if (!allowedIds.has(exercise.exerciseId) || exercise.alternatives.some((id) => !allowedIds.has(id))) {
        throw new ApiError(502, "EXTERNAL_SERVICE_ERROR", "Генерираният план съдържа непознато упражнение.");
      }
    }
  }
  const byDay = new Map(generated.days.map((day) => [day.dayOfWeek, day]));
  const days = Array.from({ length: 7 }, (_, index) => {
    const dayOfWeek = index + 1;
    const training = byDay.get(dayOfWeek);
    return training ? { ...training, recoveryDay: false } : {
      dayOfWeek,
      nameBg: "Ден за възстановяване",
      recoveryDay: true,
      estimatedDurationMinutes: 0,
      targetMuscles: [],
      warmupGuidanceBg: [],
      exercises: [],
    };
  });
  const env = getEnv();
  try {
    return await WorkoutPlanModel.create({
      userId,
      nameBg: generated.nameBg,
      objectiveBg: generated.objectiveBg,
      version: 1,
      effectiveDate: localDateForInstant(new Date(), profile.timeZone),
      days,
      status: "ACTIVE",
      generationSource,
      sourceDataRevision: user.dataRevision,
      model: generationSource === "GEMINI" ? env.GEMINI_MODEL : null,
      promptVersion: generationSource === "GEMINI" ? promptVersions.workoutPlan : null,
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      const concurrent = await WorkoutPlanModel.findOne({ userId, status: "ACTIVE" }).sort({ version: -1 });
      if (concurrent) return concurrent;
    }
    throw error;
  }
}
