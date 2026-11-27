import { apiRequest, localDate } from "@/lib/api-client";
import { mapMeal, type DbMeal } from "@/lib/api-mappers";
import type { DailyDashboardData, PlannedMeal, PlannedWorkout } from "@/lib/types";

export const TODAY = localDate();

type NutrientValue = { nutrientId: string; amount: number | null; unit: string };
type PlannedMealApi = {
  _id?: string;
  plannedMealId: string;
  category: "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK";
  nameBg: string;
  suggestedPortion: string;
  ingredients: Array<{ nameBg: string }>;
  estimatedNutrients: NutrientValue[];
  relevantNutrients: string[];
  explanationBg: string;
  generatedImageId?: string | null;
};
type PlannedWorkoutApi = {
  workoutId: string;
  nameBg: string;
  recoveryDay: boolean;
  targetMuscles: string[];
  estimatedDurationMinutes: number;
  exercises: Array<Record<string, unknown>>;
  adaptationExplanationBg?: string | null;
};
type PlanApi = {
  version: number;
  planningStatus: "PRELIMINARY" | "UPDATED" | "INSUFFICIENT_DATA";
  plannedNutritionTargets: {
    energyKcal: number | null;
    proteinG: number;
    carbohydratesG: number;
    fatG: number;
    fiberG: number;
    waterMl: number;
  };
  suggestedMeals: PlannedMealApi[];
  plannedWorkout?: PlannedWorkoutApi | null;
  explanationBg: string;
  lastSuccessfulUpdateAt?: string | null;
};
type DashboardApi = {
  requestedDate: string;
  today: string;
  mode: "HISTORICAL" | "TODAY" | "FUTURE";
  actual: { meals: DbMeal[]; workoutSessions: Array<{ _id: string; summary?: { totalDurationSeconds?: number } }>; waterMl: number };
  planned: PlanApi | null;
  notice: string | null;
  targetNoteBg: string | null;
};

const categories: Record<PlannedMealApi["category"], PlannedMeal["category"]> = {
  BREAKFAST: "breakfast",
  LUNCH: "lunch",
  DINNER: "dinner",
  SNACK: "snacks",
};

function amount(values: NutrientValue[], id: string) {
  return values.find((value) => value.nutrientId === id)?.amount ?? 0;
}

function mapPlannedMeal(meal: PlannedMealApi): PlannedMeal {
  return {
    id: meal._id ?? meal.plannedMealId,
    category: categories[meal.category],
    name: meal.nameBg,
    portion: meal.suggestedPortion,
    image: meal.generatedImageId ? `/api/food-images/${meal.generatedImageId}` : "/images/meal-placeholder.svg",
    calories: amount(meal.estimatedNutrients, "energy"),
    protein: amount(meal.estimatedNutrients, "protein"),
    carbs: amount(meal.estimatedNutrients, "carbohydrates"),
    fat: amount(meal.estimatedNutrients, "fat"),
    nutrients: meal.relevantNutrients,
    explanation: meal.explanationBg,
    ingredients: meal.ingredients.map((ingredient) => ingredient.nameBg),
  };
}

function mapWorkout(workout?: PlannedWorkoutApi | null): PlannedWorkout | undefined {
  if (!workout) return undefined;
  return {
    id: workout.workoutId,
    title: workout.nameBg,
    muscles: workout.targetMuscles,
    duration: workout.estimatedDurationMinutes,
    exercises: workout.exercises.map((item, index) => ({
      exerciseId: String(item.exerciseId ?? item.catalogExerciseId ?? index),
      name: String(item.nameBg ?? item.name ?? `Упражнение ${index + 1}`),
      sets: Number(item.sets ?? item.setCount ?? 0),
      repetitions: String(item.repetitions ?? item.repetitionRange ?? "според плана"),
      suggestedWeight: item.suggestedWeightKg ? `${item.suggestedWeightKg} кг` : undefined,
      rest: item.restSeconds ? `${item.restSeconds} сек` : "според плана",
    })),
    recoveryNote: workout.adaptationExplanationBg ?? "Натоварването е съобразено с активния ти план.",
  };
}

export interface DashboardService {
  getDay(input: { date: string }): Promise<DailyDashboardData>;
}

export const dashboardService: DashboardService = {
  async getDay({ date }) {
    const value = await apiRequest<DashboardApi>(`/api/dashboard?date=${encodeURIComponent(date)}`);
    const plan = value.planned;
    const targets = plan?.plannedNutritionTargets ?? {
      energyKcal: null,
      proteinG: 0,
      carbohydratesG: 0,
      fatG: 0,
      fiberG: 0,
      waterMl: 0,
    };
    const plannedWorkout = mapWorkout(plan?.plannedWorkout);
    return {
      date,
      mode: value.mode === "HISTORICAL" ? "historical" : value.mode === "FUTURE" ? "future" : "current",
      planningStatus: plan?.planningStatus === "UPDATED" ? "updated" : plan?.planningStatus === "INSUFFICIENT_DATA" ? "insufficient" : "preliminary",
      lastUpdated: plan?.lastSuccessfulUpdateAt ?? undefined,
      planVersion: plan?.version,
      nutritionTargets: {
        calories: targets.energyKcal,
        protein: targets.proteinG,
        carbs: targets.carbohydratesG,
        fat: targets.fatG,
        fiber: targets.fiberG,
        water: targets.waterMl,
      },
      targetNote: value.targetNoteBg ?? undefined,
      recordedMeals: value.actual.meals.map(mapMeal),
      suggestedMeals: (plan?.suggestedMeals ?? []).map(mapPlannedMeal),
      water: value.actual.waterMl,
      workout: value.mode !== "FUTURE" && plannedWorkout ? {
        id: plannedWorkout.id,
        day: date,
        title: plannedWorkout.title,
        muscles: plannedWorkout.muscles,
        duration: plannedWorkout.duration,
        exerciseIds: plannedWorkout.exercises.map((exercise) => exercise.exerciseId),
        status: value.actual.workoutSessions.length ? "complete" : "today",
      } : undefined,
      plannedWorkout: value.mode === "FUTURE" ? plannedWorkout : undefined,
      nutrientPriorities: [],
      insightTitle: value.mode === "FUTURE" ? "Защо този план е подходящ за теб?" : "Преглед на записаното",
      insight: plan?.explanationBg ?? value.notice ?? "Тук се показват само действително записани данни за избрания ден.",
    };
  },
};
