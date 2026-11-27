import "server-only";
import { Types } from "mongoose";
import { z } from "zod";
import {
  MealModel,
  RecoveryCheckIn,
  ReportModel,
  WorkoutSessionModel,
} from "@/server/db/models";
import { aggregateNutrients, type NutrientAmount } from "@/server/domain/nutrition";

export async function generateReport(userId: Types.ObjectId, body: unknown) {
  const input = z.object({
    type: z.enum(["WEEKLY", "MONTHLY"]),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).refine((value) => value.startDate <= value.endDate, { message: "Началната дата трябва да бъде преди крайната." }).parse(body);
  const [meals, workouts, recovery] = await Promise.all([
    MealModel.find({ userId, localDate: { $gte: input.startDate, $lte: input.endDate } }).lean(),
    WorkoutSessionModel.find({ userId, localDate: { $gte: input.startDate, $lte: input.endDate }, status: "COMPLETED" }).lean(),
    RecoveryCheckIn.find({ userId, localDate: { $gte: input.startDate, $lte: input.endDate } }).lean(),
  ]);
  const days = Math.max(1, Math.round((Date.parse(`${input.endDate}T00:00:00Z`) - Date.parse(`${input.startDate}T00:00:00Z`)) / 86_400_000) + 1);
  const daysWithMeals = new Set(meals.map((meal) => meal.localDate)).size;
  const totalNutrients = aggregateNutrients(meals.map((meal) => meal.totalNutrients as NutrientAmount[]));
  const completedSets = workouts.reduce((sum, workout) => sum + Number((workout.summary as { completedSets?: number } | null)?.completedSets ?? 0), 0);
  const recoveryAverage = recovery.length
    ? {
        energy: recovery.reduce((sum, value) => sum + value.energy, 0) / recovery.length,
        fatigue: recovery.reduce((sum, value) => sum + value.fatigue, 0) / recovery.length,
        muscleSoreness: recovery.reduce((sum, value) => sum + value.muscleSoreness, 0) / recovery.length,
      }
    : null;
  const dataCompleteness = Math.min(1, (daysWithMeals / days) * 0.7 + (recovery.length ? 0.15 : 0) + (workouts.length ? 0.15 : 0));
  return ReportModel.findOneAndUpdate(
    { userId, ...input },
    {
      $set: {
        nutritionSummary: { mealsLogged: meals.length, daysWithMeals, totalNutrients },
        micronutrientSummary: { source: "RECORDED_MEALS", estimated: true },
        workoutSummary: { completedWorkouts: workouts.length, completedSets },
        strengthSummary: { noteBg: "Силовите показатели използват само съпоставими записани серии." },
        recoverySummary: recoveryAverage ?? {},
        personalizationSummary: { plannedAndActualSeparated: true },
        recommendationsBg: dataCompleteness < 0.5
          ? ["Добавяй записи по-редовно, за да получиш по-надеждни тенденции."]
          : ["Продължи с устойчив ритъм и преглеждай възстановяването след тренировка."],
        dataCompleteness,
        generationMetadata: { kind: "DETERMINISTIC", generatedAt: new Date() },
      },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
  );
}
