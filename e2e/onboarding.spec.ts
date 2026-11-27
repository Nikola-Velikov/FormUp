import { expect, test } from "@playwright/test";
import { loadEnvConfig } from "@next/env";
import argon2 from "argon2";
import mongoose, { Types } from "mongoose";

loadEnvConfig(process.cwd());

const email = `onboarding-${Date.now()}@example.invalid`;
const password = "Onboarding-test-42";
const userId = new Types.ObjectId();

test.beforeAll(async () => {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required for onboarding e2e tests.");
  await mongoose.connect(process.env.MONGODB_URI);
  const now = new Date();
  await mongoose.connection.collection("users").insertOne({
    _id: userId,
    firstName: "Тест",
    lastName: "Персонализация",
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
});

test.afterAll(async () => {
  await Promise.all([
    mongoose.connection.collection("onboardingdrafts").deleteMany({ userId }),
    mongoose.connection.collection("sessions").deleteMany({ userId }),
    mongoose.connection.collection("subscriptions").deleteMany({ userId }),
    mongoose.connection.collection("userpreferences").deleteMany({ userId }),
    mongoose.connection.collection("userprofiles").deleteMany({ userId }),
    mongoose.connection.collection("usersettings").deleteMany({ userId }),
    mongoose.connection.collection("users").deleteOne({ _id: userId }),
  ]);
  await mongoose.disconnect();
});

test("личните данни и измерванията следват избора на мерни единици", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Имейл", { exact: true }).fill(email);
  await page.getByLabel("Парола", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Вход", exact: true }).click();
  await page.waitForURL(/\/subscription/);

  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Започни персонализацията", exact: true }).click();
  await page.getByRole("button", { name: "Продължи", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Мерни единици", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Метрична система", exact: true }).click();
  await page.getByRole("button", { name: "Продължи", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Основни данни", exact: true })).toBeVisible();
  await expect(page.getByLabel("Дата на раждане", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Пол за персонализиране на изчисленията", { exact: true })).toBeVisible();

  await page.getByLabel("Дата на раждане", { exact: true }).fill("1995-06-15");
  await page.getByLabel("Пол за персонализиране на изчисленията", { exact: true }).selectOption("UNSPECIFIED");
  await page.getByRole("button", { name: "Продължи", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ръст и тегло", exact: true })).toBeVisible();
  await expect(page.getByLabel("Ръст (см)", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Тегло (кг) — по желание", { exact: true })).toBeVisible();
  await page.getByLabel("Ръст (см)", { exact: true }).fill("178");
  await page.getByLabel("Тегло (кг) — по желание", { exact: true }).fill("75.5");
  await expect(page.getByRole("button", { name: "Продължи", exact: true })).toBeEnabled();
});
