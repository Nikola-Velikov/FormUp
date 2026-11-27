import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { loadEnvConfig } from "@next/env";
import mongoose, { Types } from "mongoose";
import sharp from "sharp";
import {
  DailyAdherence,
  Favorite,
  FoodRecommendation,
  FoodScan,
  MealModel,
  MeasurementModel,
  NotificationModel,
  NutritionPlan,
  PersonalRecord,
  PrivateFile,
  RecoveryCheckIn,
  ReportModel,
  User,
  UserPreferences,
  UserProfile,
  UserSettings,
  UserStreak,
  WaterLog,
  WorkoutPlanModel,
  WorkoutSessionModel,
} from "../server/db/models";
import { connectToDatabase } from "../server/db/mongoose";
import { uploadPrivateImage } from "../server/storage/gridfs";

loadEnvConfig(process.cwd());

const TARGET_EMAIL = "vvelikov.nikola@gmail.com";
const marker = "formup-rich-demo";
const id = (label: string) => new Types.ObjectId(createHash("sha256").update(`${marker}:${label}`).digest("hex").slice(0, 24));
const dateAt = (offset: number) => {
  const value = new Date();
  value.setUTCHours(10, 0, 0, 0);
  value.setUTCDate(value.getUTCDate() + offset);
  return value;
};
const localDate = (offset: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" }).format(dateAt(offset));
const nutrient = (nutrientId: string, amount: number, unit: string) => ({ nutrientId, amount, unit, estimated: false, source: "DEMO_REFERENCE" });

async function ensureImage(ownerId: Types.ObjectId, kind: "FOOD_UPLOAD" | "PROGRESS_PHOTO", notes: string, buffer: Buffer, day: string) {
  const existing = await PrivateFile.findOne({ ownerId, kind, notes });
  if (existing) return existing;
  return uploadPrivateImage({ ownerId, kind, notes, buffer, localDate: day, category: kind === "PROGRESS_PHOTO" ? "OTHER" : undefined });
}

async function main() {
  await connectToDatabase();
  const user = await User.findOne({ normalizedEmail: TARGET_EMAIL.toLocaleLowerCase("en-US") });
  if (!user) throw new Error(`Account ${TARGET_EMAIL} was not found. Register it before running this seed.`);
  const userId = user._id;

  await Promise.all([
    UserProfile.updateOne({ userId }, { $set: { birthDate: new Date("1994-05-12T00:00:00.000Z"), sex: "MALE", heightCm: 181, weightKg: 82.4, activityLevel: "MODERATE", measurementSystem: "METRIC", timeZone: "Europe/Sofia", locale: "bg-BG", isMinor: false, progressPhotosEligible: true } }, { upsert: true }),
    UserPreferences.updateOne({ userId }, { $set: { primaryGoal: "Подобряване на силата и телесния състав", secondaryGoals: ["Повече енергия", "Постоянство"], dietaryPatterns: [], allergies: [], intolerances: [], dislikedFoods: [], mealFrequency: 4, cookingPreferences: ["Бързи рецепти"], nutritionPriorities: ["Белтъчини", "Фибри", "Хидратация"], calorieTrackingEnabled: true, trainingExperience: "INTERMEDIATE", trainingEnvironment: "GYM", equipment: ["Дъмбел", "Пейка"], trainingDays: [1, 3, 5], preferredDurationMinutes: 45, targetMuscleGroups: ["Гърди", "Гръб", "Крака"], preferredExerciseTypes: ["Силови"], exercisesToAvoid: [], physicalLimitations: [] } }, { upsert: true }),
    UserSettings.updateOne({ userId }, { $set: { theme: "LIGHT", locale: "bg-BG", timeZone: "Europe/Sofia", measurementSystem: "METRIC", notificationPreferences: { mealReminders: true, workoutReminders: true, weeklyReport: true, achievements: true }, privacyPreferences: { progressPhotosPrivate: true } } }, { upsert: true }),
  ]);

  let nutritionPlan = await NutritionPlan.findOne({ userId, status: "ACTIVE" }).sort({ version: -1 });
  if (!nutritionPlan) {
    nutritionPlan = await NutritionPlan.create({ _id: id("nutrition-plan"), userId, version: 1, effectiveDate: localDate(-30), targets: { energyKcal: 2450, proteinG: 155, carbohydratesG: 285, fatG: 75, fiberG: 32, waterMl: 2900, micronutrients: [] }, priorities: ["Белтъчини във всяко основно хранене", "Зеленчуци и фибри", "Редовна хидратация"], recommendationIds: [], generationSource: "DETERMINISTIC", status: "ACTIVE" });
  }

  let workoutPlan = await WorkoutPlanModel.findOne({ userId, status: "ACTIVE" }).sort({ version: -1 });
  if (!workoutPlan) {
    const strengthDays = new Map<number, { name: string; exercises: Array<{ exerciseId: string; sets: number; repetitions: string; restSeconds: number; suggestedWeightKg: number | null; alternatives: string[] }> }>([
      [1, { name: "Горна част", exercises: [{ exerciseId: "dumbbell-floor-press", sets: 3, repetitions: "8–10", restSeconds: 90, suggestedWeightKg: 14, alternatives: ["push-up"] }, { exerciseId: "one-arm-dumbbell-row", sets: 3, repetitions: "10", restSeconds: 90, suggestedWeightKg: 16, alternatives: [] }, { exerciseId: "dumbbell-shoulder-press", sets: 3, repetitions: "8–10", restSeconds: 75, suggestedWeightKg: 10, alternatives: ["push-up"] }] }],
      [3, { name: "Долна част", exercises: [{ exerciseId: "goblet-squat", sets: 3, repetitions: "10", restSeconds: 90, suggestedWeightKg: 20, alternatives: ["reverse-lunge"] }, { exerciseId: "dumbbell-romanian-deadlift", sets: 3, repetitions: "10", restSeconds: 90, suggestedWeightKg: 18, alternatives: ["glute-bridge"] }, { exerciseId: "reverse-lunge", sets: 3, repetitions: "8 на крак", restSeconds: 75, suggestedWeightKg: 8, alternatives: ["goblet-squat"] }] }],
      [5, { name: "Цяло тяло", exercises: [{ exerciseId: "goblet-squat", sets: 3, repetitions: "8", restSeconds: 90, suggestedWeightKg: 22, alternatives: ["reverse-lunge"] }, { exerciseId: "push-up", sets: 3, repetitions: "8–12", restSeconds: 60, suggestedWeightKg: null, alternatives: ["dumbbell-floor-press"] }, { exerciseId: "front-plank", sets: 3, repetitions: "40 сек", restSeconds: 45, suggestedWeightKg: null, alternatives: ["dead-bug"] }] }],
    ]);
    const days = Array.from({ length: 7 }, (_, index) => {
      const dayOfWeek = index + 1;
      const strength = strengthDays.get(dayOfWeek);
      return strength ? { dayOfWeek, nameBg: strength.name, recoveryDay: false, estimatedDurationMinutes: 45, targetMuscles: dayOfWeek === 1 ? ["Гърди", "Гръб", "Рамене"] : dayOfWeek === 3 ? ["Квадрицепси", "Седалище", "Задно бедро"] : ["Цяло тяло"], warmupGuidanceBg: ["5–8 минути леко раздвижване.", "Една лека подготвителна серия."], exercises: strength.exercises.map((exercise) => ({ ...exercise, suggestedIntensity: "2 повторения в резерв" })) } : { dayOfWeek, nameBg: "Ден за възстановяване", recoveryDay: true, estimatedDurationMinutes: 0, targetMuscles: [], warmupGuidanceBg: [], exercises: [] };
    });
    workoutPlan = await WorkoutPlanModel.create({ _id: id("workout-plan"), userId, nameBg: "Силов план за 3 дни", version: 1, objectiveBg: "Постепенно подобряване на силата и техниката с три тренировки седмично.", effectiveDate: localDate(-30), days, status: "ACTIVE", generationSource: "DETERMINISTIC", sourceDataRevision: user.dataRevision, model: null, promptVersion: null });
  }

  const mealImage = await ensureImage(userId, "FOOD_UPLOAD", `${marker}:food`, await readFile("public/images/meal.jpg"), localDate(-1));
  const yogurtImage = await ensureImage(userId, "FOOD_UPLOAD", `${marker}:food:yogurt`, await readFile("public/images/seed-yogurt-bowl.png"), localDate(-2));
  const chickenImage = await ensureImage(userId, "FOOD_UPLOAD", `${marker}:food:chicken`, await readFile("public/images/seed-chicken-rice.png"), localDate(-3));
  const oatmealImage = await ensureImage(userId, "FOOD_UPLOAD", `${marker}:food:oatmeal`, await readFile("public/images/seed-oatmeal.png"), localDate(-4));
  const progressSvg = Buffer.from(`<svg width="900" height="1200" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#e7f5ed"/><stop offset="1" stop-color="#b8ddc7"/></linearGradient></defs><rect width="900" height="1200" fill="url(#g)"/><circle cx="450" cy="430" r="210" fill="#168a57" opacity=".14"/><path d="M180 800 L330 650 L470 720 L690 470" fill="none" stroke="#168a57" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/><circle cx="180" cy="800" r="28" fill="#168a57"/><circle cx="330" cy="650" r="28" fill="#168a57"/><circle cx="470" cy="720" r="28" fill="#168a57"/><circle cx="690" cy="470" r="28" fill="#168a57"/><rect x="250" y="950" width="400" height="48" rx="24" fill="#173c2b" opacity=".85"/></svg>`);
  const progressBuffer = await sharp(progressSvg).png().toBuffer();
  await ensureImage(userId, "PROGRESS_PHOTO", `${marker}:progress`, progressBuffer, localDate(-1));

  const scannedMeals = [
    {
      scanId: id("scan-salmon"), image: mealImage, name: "Сьомга с киноа", category: "LUNCH", totals: [nutrient("energy", 546, "kcal"), nutrient("protein", 43.1, "g"), nutrient("carbohydrates", 38.3, "g"), nutrient("fat", 19.2, "g"), nutrient("fiber", 5, "g"), nutrient("vitamin-d", 20.8, "µg"), nutrient("vitamin-b12", 5.1, "µg"), nutrient("omega-3", 3.7, "g"), nutrient("magnesium", 115, "mg")],
      ingredients: [
        { foodId: "salmon-grilled", nameBg: "Сьомга на скара", quantity: 160, unit: "g", preparation: "На скара", nutrients: [nutrient("energy", 330, "kcal"), nutrient("protein", 35.2, "g"), nutrient("fat", 19.2, "g"), nutrient("vitamin-d", 20.8, "µg"), nutrient("vitamin-b12", 5.1, "µg"), nutrient("omega-3", 3.7, "g")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "quinoa-cooked", nameBg: "Сварена киноа", quantity: 180, unit: "g", preparation: "Сварена", nutrients: [nutrient("energy", 216, "kcal"), nutrient("protein", 7.9, "g"), nutrient("carbohydrates", 38.3, "g"), nutrient("fiber", 5, "g"), nutrient("magnesium", 115, "mg")], dataSource: "REFERENCE_DATABASE", estimated: false },
      ],
    },
    {
      scanId: id("scan-yogurt"), image: yogurtImage, name: "Кисело мляко с плодове и орехи", category: "BREAKFAST", totals: [nutrient("energy", 455, "kcal"), nutrient("protein", 14.2, "g"), nutrient("carbohydrates", 48, "g"), nutrient("fat", 22.5, "g"), nutrient("fiber", 8.2, "g"), nutrient("calcium", 303, "mg"), nutrient("vitamin-c", 30, "mg"), nutrient("potassium", 510, "mg"), nutrient("omega-3", 1.8, "g")],
      ingredients: [
        { foodId: "yogurt-plain", nameBg: "Кисело мляко", quantity: 250, unit: "g", preparation: null, nutrients: [nutrient("energy", 153, "kcal"), nutrient("protein", 8.8, "g"), nutrient("fat", 8.3, "g"), nutrient("calcium", 303, "mg")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "berries-mixed", nameBg: "Боровинки и малини", quantity: 120, unit: "g", preparation: "Сурови", nutrients: [nutrient("energy", 60, "kcal"), nutrient("carbohydrates", 14.4, "g"), nutrient("fiber", 6, "g"), nutrient("vitamin-c", 30, "mg")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "banana", nameBg: "Банан", quantity: 100, unit: "g", preparation: "Нарязан", nutrients: [nutrient("energy", 89, "kcal"), nutrient("carbohydrates", 22.8, "g"), nutrient("fiber", 2.2, "g"), nutrient("potassium", 358, "mg")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "walnuts", nameBg: "Орехи", quantity: 24, unit: "g", preparation: "Натрошени", nutrients: [nutrient("energy", 153, "kcal"), nutrient("protein", 3.7, "g"), nutrient("fat", 14.2, "g"), nutrient("omega-3", 1.8, "g")], dataSource: "REFERENCE_DATABASE", estimated: false },
      ],
    },
    {
      scanId: id("scan-chicken"), image: chickenImage, name: "Пилешко филе с кафяв ориз и зеленчуци", category: "DINNER", totals: [nutrient("energy", 618, "kcal"), nutrient("protein", 63, "g"), nutrient("carbohydrates", 57, "g"), nutrient("fat", 15, "g"), nutrient("fiber", 8.5, "g"), nutrient("vitamin-c", 150, "mg"), nutrient("folate", 130, "µg"), nutrient("magnesium", 100, "mg")],
      ingredients: [
        { foodId: "chicken-breast-grilled", nameBg: "Пилешко филе на скара", quantity: 180, unit: "g", preparation: "На скара", nutrients: [nutrient("energy", 297, "kcal"), nutrient("protein", 55.8, "g"), nutrient("fat", 6.5, "g")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "brown-rice-cooked", nameBg: "Сварен кафяв ориз", quantity: 180, unit: "g", preparation: "Сварен", nutrients: [nutrient("energy", 221, "kcal"), nutrient("protein", 4.9, "g"), nutrient("carbohydrates", 46.1, "g"), nutrient("fiber", 2.9, "g"), nutrient("magnesium", 79, "mg")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "broccoli-cooked", nameBg: "Броколи", quantity: 120, unit: "g", preparation: "Задушени", nutrients: [nutrient("energy", 42, "kcal"), nutrient("protein", 2.9, "g"), nutrient("carbohydrates", 8.6, "g"), nutrient("fiber", 4, "g"), nutrient("vitamin-c", 78, "mg"), nutrient("folate", 130, "µg")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "red-pepper", nameBg: "Червена чушка", quantity: 80, unit: "g", preparation: "Задушена", nutrients: [nutrient("energy", 25, "kcal"), nutrient("carbohydrates", 4.8, "g"), nutrient("fiber", 1.6, "g"), nutrient("vitamin-c", 72, "mg")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "olive-oil", nameBg: "Зехтин", quantity: 4, unit: "g", preparation: null, nutrients: [nutrient("energy", 35, "kcal"), nutrient("fat", 4, "g")], dataSource: "REFERENCE_DATABASE", estimated: false },
      ],
    },
    {
      scanId: id("scan-oatmeal"), image: oatmealImage, name: "Овесена каша с ябълка, семена и фъстъчено масло", category: "BREAKFAST", totals: [nutrient("energy", 505, "kcal"), nutrient("protein", 16.5, "g"), nutrient("carbohydrates", 63, "g"), nutrient("fat", 22, "g"), nutrient("fiber", 10.5, "g"), nutrient("magnesium", 190, "mg"), nutrient("iron", 3.2, "mg"), nutrient("zinc", 2.4, "mg")],
      ingredients: [
        { foodId: "oats-cooked", nameBg: "Овесена каша", quantity: 250, unit: "g", preparation: "Сварена", nutrients: [nutrient("energy", 178, "kcal"), nutrient("protein", 6.3, "g"), nutrient("carbohydrates", 30, "g"), nutrient("fiber", 4.3, "g"), nutrient("magnesium", 68, "mg"), nutrient("iron", 2.3, "mg")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "apple", nameBg: "Ябълка", quantity: 120, unit: "g", preparation: "Нарязана", nutrients: [nutrient("energy", 62, "kcal"), nutrient("carbohydrates", 16.6, "g"), nutrient("fiber", 2.9, "g")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "pumpkin-seeds", nameBg: "Тиквени семки", quantity: 20, unit: "g", preparation: "Сурови", nutrients: [nutrient("energy", 112, "kcal"), nutrient("protein", 6, "g"), nutrient("fat", 9.8, "g"), nutrient("magnesium", 118, "mg"), nutrient("zinc", 1.5, "mg")], dataSource: "REFERENCE_DATABASE", estimated: false },
        { foodId: "peanut-butter", nameBg: "Фъстъчено масло", quantity: 26, unit: "g", preparation: null, nutrients: [nutrient("energy", 153, "kcal"), nutrient("protein", 6.5, "g"), nutrient("fat", 12.2, "g"), nutrient("magnesium", 44, "mg"), nutrient("zinc", 0.9, "mg")], dataSource: "REFERENCE_DATABASE", estimated: false },
      ],
    },
  ];
  for (const meal of scannedMeals) await FoodScan.updateOne({ _id: meal.scanId }, { $set: { userId, privateImageId: meal.image._id, status: "CONFIRMED", mealNameBg: meal.name, ingredients: meal.ingredients, uncertainty: { confidence: 0.94, notesBg: [] }, structuredResult: { source: marker, verifiedSeed: true }, model: "seeded-verified-reference", promptVersion: "demo-v2", errorCode: null, errorMessageBg: null } }, { upsert: true });

  const mealTemplates = scannedMeals;
  for (let index = 0; index < 12; index += 1) {
    const template = mealTemplates[index % mealTemplates.length];
    const date = localDate(-index);
    await MealModel.updateOne({ userId, mealId: `${marker}-meal-${index}` }, { $set: { nameBg: template.name, category: template.category, consumedAt: dateAt(-index), localDate: date, timeZone: "Europe/Sofia", foodScanId: index < mealTemplates.length ? template.scanId : null, privateImageId: index < mealTemplates.length ? template.image._id : null, ingredients: template.ingredients, totalNutrients: template.totals, dataCompleteness: 1, corrections: [], notes: `Демонстрационен запис ${index + 1}`, originatingPlannedMealId: null } }, { upsert: true });
    await WaterLog.updateOne({ _id: id(`water-${index}`) }, { $set: { userId, amountMl: 500 + (index % 3) * 250, recordedAt: dateAt(-index), localDate: date, timeZone: "Europe/Sofia" } }, { upsert: true });
  }
  const favoriteMeal = scannedMeals[2];
  await Favorite.updateOne({ userId, kind: "MEAL", referenceId: id("favorite-chicken-meal").toHexString() }, { $set: { snapshot: { nameBg: favoriteMeal.name, category: "dinner", ingredients: favoriteMeal.ingredients.map((item, index) => ({ id: `${favoriteMeal.scanId}:${index}`, name: item.nameBg, serving: `${item.quantity} ${item.unit}`, quantity: 1, preparation: item.preparation ?? "", calories: item.nutrients.find((value) => value.nutrientId === "energy")?.amount ?? 0, protein: item.nutrients.find((value) => value.nutrientId === "protein")?.amount ?? 0, carbs: item.nutrients.find((value) => value.nutrientId === "carbohydrates")?.amount ?? 0, fat: item.nutrients.find((value) => value.nutrientId === "fat")?.amount ?? 0, fiber: item.nutrients.find((value) => value.nutrientId === "fiber")?.amount ?? 0 })) } }, $setOnInsert: { userId, kind: "MEAL", referenceId: id("favorite-chicken-meal").toHexString() } }, { upsert: true });

  const measurementRows = [
    ["WEIGHT", 84.2, "kg", -70], ["WEIGHT", 83.5, "kg", -42], ["WEIGHT", 82.9, "kg", -21], ["WEIGHT", 82.4, "kg", -1],
    ["WAIST", 91, "cm", -42], ["WAIST", 88.5, "cm", -1], ["CHEST", 104, "cm", -1], ["ARM", 36.5, "cm", -1],
  ] as const;
  for (const [type, value, unit, offset] of measurementRows) await MeasurementModel.updateOne({ _id: id(`measurement-${type}-${offset}`) }, { $set: { userId, type, value, unit, measuredAt: dateAt(offset), notes: "Демонстрационно измерване" } }, { upsert: true });

  const sessionIds: Types.ObjectId[] = [];
  for (let index = 0; index < 3; index += 1) {
    const sessionId = id(`workout-session-${index}`);
    const setId = id(`workout-set-${index}`);
    sessionIds.push(sessionId);
    const weight = 18 + index * 2;
    const repetitions = 10;
    await WorkoutSessionModel.updateOne({ _id: sessionId }, { $set: { userId, workoutPlanId: workoutPlan._id, workoutDayId: workoutPlan.days.find((day: { recoveryDay: boolean }) => !day.recoveryDay)?._id ?? null, workoutNameBg: "Долна част", localDate: localDate(-(index * 7 + 2)), timeZone: "Europe/Sofia", status: "COMPLETED", startedAt: new Date(dateAt(-(index * 7 + 2)).getTime() - 46 * 60_000), endedAt: dateAt(-(index * 7 + 2)), pausedAt: null, pausedDurationSeconds: 120, exercises: [{ exerciseId: "goblet-squat", prescriptionSnapshot: { exerciseId: "goblet-squat", nameBg: "Гоблет клек", instructionsBg: ["Стегни корпуса.", "Коленете следват посоката на пръстите."], targetMuscles: ["Квадрицепси", "Седалище"], measurementType: "WEIGHT_REPS", sets: 3, repetitions: "10", restSeconds: 90, suggestedIntensity: "2 повторения в резерв", suggestedWeightKg: weight, alternatives: ["reverse-lunge"] }, sets: [1, 2, 3].map((setNumber) => ({ _id: setNumber === 3 ? setId : id(`workout-${index}-set-${setNumber}`), setNumber, weightKg: weight, repetitions, completed: true, recordedAt: dateAt(-(index * 7 + 2)) })), skipped: false, replacementExerciseId: null, notes: null }], restTimer: null, notes: "Демонстрационна завършена тренировка", summary: { completedSets: 3, completedSetCount: 3, completedExerciseCount: 1, repetitions: 30, trainingVolumeKg: weight * 30, totalDurationSeconds: 2640 }, completionKey: `${marker}:completion:${index}` } }, { upsert: true });
    await RecoveryCheckIn.updateOne({ _id: id(`recovery-${index}`) }, { $set: { userId, sessionId, localDate: localDate(-(index * 7 + 1)), workoutDifficulty: 6 + index, energy: 4, fatigue: 2 + Math.min(index, 2), muscleSoreness: 1 + index, discomfort: null, sleepHours: 7.5 - index * 0.25 } }, { upsert: true });
  }
  await PersonalRecord.updateOne({ _id: id("personal-record") }, { $set: { userId, exerciseId: "goblet-squat", recordType: "WEIGHT", value: 22, unit: "kg", sessionId: sessionIds[2], setId: id("workout-set-2"), achievedAt: dateAt(-16) } }, { upsert: true });

  for (let index = 0; index < 7; index += 1) {
    await DailyAdherence.updateOne({ userId, localDate: localDate(-(index + 1)) }, { $set: { timeZone: "Europe/Sofia", nutritionPlanId: nutritionPlan._id, nutritionPlanVersion: nutritionPlan.version, workoutPlanId: workoutPlan._id, workoutPlanVersion: workoutPlan.version, policyVersion: "2026-01", pathway: "CALORIE", diaryCompletedAt: dateAt(-(index + 1)), diaryCompleteness: 1, energyRecordedKcal: 2350 + index * 10, energyTargetKcal: nutritionPlan.targets.energyKcal, nutritionQualified: true, workoutQualified: [1, 3, 5].includes(new Date(dateAt(-(index + 1))).getUTCDay() || 7), approvedRestOrRecovery: true, wellnessCheckInCompleted: true, qualified: true, evaluationStatus: "FINALIZED", finalizedAt: dateAt(-(index + 1)), inputRevision: user.dataRevision, audit: { source: marker } } }, { upsert: true });
  }
  await UserStreak.updateOne({ userId }, { $set: { currentStreak: 7, longestStreak: 7, lastQualifyingDate: localDate(-1), lastEvaluatedDate: localDate(-1) } }, { upsert: true });

  await FoodRecommendation.updateOne({ _id: id("recommendation") }, { $set: { userId, type: "NEXT_MEAL", localDate: localDate(0), mealId: null, nameBg: "Киноа с тиквени семки", ingredients: [], suggestedPortion: "1 средна порция", nutritionalContribution: [nutrient("protein", 18, "g"), nutrient("fiber", 9, "g")], explanationBg: "Предложението допълва записаното за деня с растителни белтъчини и фибри.", relevantNutrients: ["protein", "fiber"], status: "ACTIVE", generatedImageId: null, imageStatus: "NOT_REQUESTED", expiresAt: dateAt(2), aiMetadata: { generationSource: "DEMO_SEED", marker } } }, { upsert: true });
  await ReportModel.updateOne({ _id: id("weekly-report") }, { $set: { userId, type: "WEEKLY", startDate: localDate(-7), endDate: localDate(-1), nutritionSummary: { averageEnergyKcal: 2380, loggedDays: 7, targetEnergyKcal: nutritionPlan.targets.energyKcal }, micronutrientSummary: {}, workoutSummary: { completedWorkouts: 2, totalDurationMinutes: 88 }, strengthSummary: { gobletSquatBestKg: 22 }, recoverySummary: { averageSleepHours: 7.25 }, personalizationSummary: { source: marker }, recommendationsBg: ["Продължи с постепенно увеличаване на натоварването.", "Поддържай редовния прием на вода."], dataCompleteness: 0.9, generationMetadata: { source: "DETERMINISTIC_DEMO" } } }, { upsert: true });
  const notificationRows = [
    ["PERSONAL_RECORD", "Нов личен рекорд", "Гоблет клек: 22 кг."],
    ["REPORT_READY", "Седмичният доклад е готов", "Прегледай реалните записи за последните 7 дни."],
    ["STREAK", "7 последователни дни", "Продължаваш да изграждаш устойчив навик."],
  ];
  for (let index = 0; index < notificationRows.length; index += 1) {
    const [type, titleBg, messageBg] = notificationRows[index];
    await NotificationModel.updateOne({ _id: id(`notification-${index}`) }, { $set: { userId, type, titleBg, messageBg, relatedEntityType: null, relatedEntityId: null, relatedLocalDate: localDate(-index), readAt: index === 2 ? dateAt(-1) : null, scheduledAt: null, deduplicationKey: `${marker}:notification:${index}` } }, { upsert: true });
  }

  user.dataRevision += 1;
  await user.save();
  console.log(`Rich demo data is ready for ${TARGET_EMAIL}: 12 meals, 4 confirmed scans, 5 private images, 8 measurements, 3 workouts, 7 adherence days, favorite recipe, report and notifications.`);
  await mongoose.disconnect();
}

main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.message : "Rich demo seed failed.");
  await mongoose.disconnect();
  process.exitCode = 1;
});
