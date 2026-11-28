import { expect, test } from "@playwright/test";
import { loadEnvConfig } from "@next/env";
import argon2 from "argon2";
import mongoose, { Types } from "mongoose";

loadEnvConfig(process.cwd());

test.use({ userAgent: `FormUp-E2E-${Date.now()}` });

const email = `workout-${Date.now()}@example.invalid`;
const password = "Workout-test-42";
const userId = new Types.ObjectId();
const planId = new Types.ObjectId();
const dayId = new Types.ObjectId();
const favoriteId = new Types.ObjectId();

test.beforeAll(async () => {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required for workout e2e tests.");
  await mongoose.connect(process.env.MONGODB_URI);
  const now = new Date();
  await mongoose.connection.collection("users").insertOne({
    _id: userId,
    firstName: "Тест",
    lastName: "Тренировка",
    email,
    normalizedEmail: email,
    passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
    status: "ACTIVE",
    role: "USER",
    emailVerifiedAt: now,
    verificationRequiredSince: now,
    termsAcceptedAt: now,
    privacyAcceptedAt: now,
    dataRevision: 1,
    createdAt: now,
    updatedAt: now,
  });
  await mongoose.connection.collection("subscriptions").insertOne({
    userId,
    provider: "STRIPE",
    plan: "MONTHLY",
    status: "ACTIVE",
    entitlementActive: true,
    currentPeriodStart: now,
    currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    createdAt: now,
    updatedAt: now,
  });
  await mongoose.connection.collection("workoutplans").insertOne({
    _id: planId,
    userId,
    nameBg: "Проверка на тренировъчна сесия",
    version: 1,
    objectiveBg: "Проверка с реално съхранени действия.",
    effectiveDate: "2026-11-27",
    days: [{
      _id: dayId,
      dayOfWeek: 5,
      nameBg: "Тестова силова тренировка",
      recoveryDay: false,
      estimatedDurationMinutes: 20,
      targetMuscles: ["Квадрицепси"],
      warmupGuidanceBg: ["Кратко общо загряване."],
      exercises: [{
        _id: new Types.ObjectId(),
        exerciseId: "goblet-squat",
        sets: 1,
        repetitions: "8",
        restSeconds: 90,
        suggestedIntensity: "Умерено",
        suggestedWeightKg: 10,
        alternatives: ["reverse-lunge"],
      }],
    }],
    status: "ACTIVE",
    previousPlanId: null,
    generationSource: "USER",
    sourceDataRevision: 1,
    model: null,
    promptVersion: null,
    createdAt: now,
    updatedAt: now,
  });
  await mongoose.connection.collection("nutritionplans").insertOne({
    userId,
    version: 1,
    effectiveDate: "2026-11-01",
    targets: { energyKcal: 2450, proteinG: 155, carbohydratesG: 285, fatG: 75, fiberG: 32, waterMl: 2900, micronutrients: [] },
    priorities: [],
    recommendationIds: [],
    generationSource: "DETERMINISTIC",
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  });
  await mongoose.connection.collection("favorites").insertOne({
    _id: favoriteId,
    userId,
    kind: "MEAL",
    referenceId: new Types.ObjectId().toHexString(),
    snapshot: {
      nameBg: "Любима пилешка купа",
      category: "lunch",
      ingredients: [{ id: "chicken-breast-grilled", name: "Пилешко филе", serving: "150 g", quantity: 1, preparation: "На скара", calories: 248, protein: 46.5, carbs: 0, fat: 5.4, fiber: 0 }],
    },
    createdAt: now,
    updatedAt: now,
  });
});

test.afterAll(async () => {
  const sessions = await mongoose.connection.collection("workoutsessions").find({ userId }).project({ _id: 1 }).toArray();
  const sessionIds = sessions.map((session) => session._id);
  const privateFiles = await mongoose.connection.collection("privatefiles").find({ ownerId: userId }).project({ gridFsFileId: 1 }).toArray();
  const gridFsFileIds = privateFiles.map((file) => file.gridFsFileId);
  await Promise.all([
    mongoose.connection.collection("sessions").deleteMany({ userId }),
    mongoose.connection.collection("subscriptions").deleteMany({ userId }),
    mongoose.connection.collection("notifications").deleteMany({ userId }),
    mongoose.connection.collection("personalrecords").deleteMany({ userId }),
    mongoose.connection.collection("workoutsessions").deleteMany({ userId }),
    mongoose.connection.collection("workoutplans").deleteMany({ userId }),
    mongoose.connection.collection("nutritionplans").deleteMany({ userId }),
    mongoose.connection.collection("favorites").deleteMany({ userId }),
    mongoose.connection.collection("meals").deleteMany({ userId }),
    mongoose.connection.collection("users").deleteOne({ _id: userId }),
    mongoose.connection.collection("adherenceevents").deleteMany({ userId }),
    mongoose.connection.collection("streakstates").deleteMany({ userId }),
    mongoose.connection.collection("foodscans").deleteMany({ userId }),
    mongoose.connection.collection("privatefiles").deleteMany({ ownerId: userId }),
  ]);
  if (gridFsFileIds.length) await Promise.all([
    mongoose.connection.collection("private_images.files").deleteMany({ _id: { $in: gridFsFileIds } }),
    mongoose.connection.collection("private_images.chunks").deleteMany({ files_id: { $in: gridFsFileIds } }),
  ]);
  if (sessionIds.length) await mongoose.connection.collection("recoverycheckins").deleteMany({ sessionId: { $in: sessionIds } });
  await mongoose.disconnect();
});

test("качването на снимка се запазва и реалният Gemini анализ връща структуриран резултат", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/login?next=/app/scan");
  await page.getByLabel("Имейл", { exact: true }).fill(email);
  await page.getByLabel("Парола", { exact: true }).fill(password);
  const loginResponsePromise = page.waitForResponse((response) => response.url().endsWith("/api/auth/login") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Вход", exact: true }).click();
  expect((await loginResponsePromise).status()).toBe(200);
  await expect(page).toHaveURL(/\/app\/scan/, { timeout: 15_000 });

  const upload = page.locator('input[type="file"]');
  await expect(upload).toHaveCount(1);
  await upload.setInputFiles("public/images/meal.jpg");
  await expect(page.getByAltText("Избрана снимка на храна", { exact: true })).toBeVisible();
  const scanResponsePromise = page.waitForResponse((response) => response.url().endsWith("/api/food-scans") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Анализирай", exact: true }).click();
  const scanResponse = await scanResponsePromise;
  expect(scanResponse.status(), JSON.stringify(await scanResponse.json())).toBe(201);
  await expect(page.getByLabel("Име на храненето", { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Потвърди и добави в дневника", exact: true })).toBeEnabled();
});

test("снимка без храна показва ясно отделно състояние", async ({ page }) => {
  await page.goto("/login?next=/app/scan");
  await page.getByLabel("Имейл", { exact: true }).fill(email);
  await page.getByLabel("Парола", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Вход", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/scan/, { timeout: 15_000 });
  await page.route("**/api/food-scans", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ data: { _id: new Types.ObjectId().toHexString(), status: "NOT_FOOD", mealNameBg: null, ingredients: [], errorCode: "NOT_FOOD", errorMessageBg: "На снимката се вижда тренировъчна сцена, а не храна или напитка." } }),
    });
  });
  await page.locator('input[type="file"]').setInputFiles("public/images/workout.jpg");
  await page.getByRole("button", { name: "Анализирай", exact: true }).click();
  await expect(page.getByText("Това не изглежда като храна", { exact: true })).toBeVisible();
  await expect(page.getByText(/тренировъчна сцена/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Потвърди и добави в дневника", exact: true })).toHaveCount(0);
});

test("бъдещият ден показва реална цел, таблото отваря плана и любимата рецепта може да се добави", async ({ page }) => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" }).format(tomorrow);
  await page.goto(`/login?next=${encodeURIComponent(`/app?date=${tomorrowDate}`)}`);
  await page.getByLabel("Имейл", { exact: true }).fill(email);
  await page.getByLabel("Парола", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Вход", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/app\\?date=${tomorrowDate}`), { timeout: 15_000 });
  await expect(page.getByText(/Предварителна цел от активния ти план/)).toBeVisible();
  await expect(page.getByText(/2[\s\u00a0]?450/).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.goto("/app");
  await page.getByRole("link", { name: "Започни тренировка", exact: true }).first().click();
  await expect(page).toHaveURL(/\/app\/workout$/);

  await page.goto("/app/nutrition");
  await page.getByRole("button", { name: "Добави хранене", exact: true }).click();
  await page.getByLabel("Търси в каталога и любимите рецепти", { exact: true }).fill("пилешка купа");
  await page.getByRole("button", { name: /Любима пилешка купа/ }).click();
  const createMeal = page.waitForResponse((response) => response.url().endsWith("/api/meals") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Добави в дневника", exact: true }).click();
  const createMealResponse = await createMeal;
  expect(createMealResponse.status()).toBe(201);
  const createdMeal = await createMealResponse.json();
  const energy = createdMeal.data.totalNutrients.find((nutrient: { nutrientId: string; amount: number }) => nutrient.nutrientId === "energy")?.amount ?? 0;
  expect(energy).toBeGreaterThan(0);
});

test("активната тренировка пази серии, часовник и таймер след презареждане", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/login?next=/app/workout");
  await page.getByLabel("Имейл", { exact: true }).fill(email);
  await page.getByLabel("Парола", { exact: true }).fill(password);
  const loginResponsePromise = page.waitForResponse((response) => response.url().endsWith("/api/auth/login") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Вход", exact: true }).click();
  const loginResponse = await loginResponsePromise;
  expect(loginResponse.status()).toBe(200);
  await expect.poll(async () => (await page.request.get("/api/auth/session")).json()).toMatchObject({ authenticated: true, entitlement: { active: true } });
  await expect(page).toHaveURL(/\/app\/workout/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Проверка на тренировъчна сесия", exact: true })).toBeVisible();
  const startResponsePromise = page.waitForResponse((response) => response.url().endsWith("/api/workouts/sessions") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Започни тренировка", exact: true }).click();
  const startResponse = await startResponsePromise;
  expect(startResponse.status(), JSON.stringify(await startResponse.json())).toBe(201);
  await expect(page).toHaveURL(/\/app\/workout\/session\//, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Тестова силова тренировка", exact: true })).toBeVisible();

  const replacementSelect = page.getByLabel("Замени Гоблет клек", { exact: true });
  await expect(replacementSelect).toContainText("Напад назад");
  await expect(replacementSelect).not.toContainText("reverse-lunge");

  await page.getByLabel("Тегло за серия 1", { exact: true }).fill("12.5");
  await page.getByLabel("Повторения за серия 1", { exact: true }).fill("8");
  await page.getByRole("button", { name: "Завърши серията", exact: true }).click();
  await expect(page.getByText("Почивка между сериите", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Отмени серията", exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText("Почивка между сериите", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Отмени серията", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Пауза", exact: true }).click();
  await expect(page.getByText("Тренировката е на пауза", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Продължи", exact: true }).click();
  await expect(page.getByText("Активно време", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Завърши", exact: true }).click();
  await page.waitForURL(/\/app\/workout\/summary\//);
  await expect(page.getByRole("heading", { name: "Завършена тренировка", exact: true })).toBeVisible();
  await expect(page.getByText("1 завършени серии", { exact: false })).toBeVisible();
  await page.goto("/app/workout");
  await expect(page.getByRole("button", { name: "Завършена днес", exact: true })).toBeDisabled();
});
