import { expect, test } from "@playwright/test";

test("публичната навигация и входът са на български", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/FormUp/);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Добре дошъл отново" })).toBeVisible();
  await expect(page.getByLabel("Имейл")).toBeVisible();
  await expect(page.getByRole("button", { name: "Вход" })).toBeVisible();
  await expect(page.getByText("Приеми условията, за да продължиш")).toHaveCount(0);
});

test("условията са само в регистрацията, а грешките са червени", async ({ page }) => {
  await page.goto("/register");
  await expect(page.getByRole("checkbox", { name: /Приемам.*Условията.*Политиката за поверителност/ })).toBeVisible();

  await page.goto("/login");
  await page.getByLabel("Имейл").fill(`missing-${Date.now()}@example.invalid`);
  await page.getByLabel("Парола", { exact: true }).fill("Missing-user-42");
  await page.getByRole("button", { name: "Вход" }).click();
  const error = page.getByText("Невалиден имейл или парола.", { exact: true });
  await expect(error).toHaveText("Невалиден имейл или парола.");
  await expect(error).toHaveCSS("color", "rgb(180, 35, 24)");
});

test("защитена страница насочва към вход без сесия", async ({ page }) => {
  await page.goto("/app", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/login\?next=\/app/);
});

test("операторите за rate limit и сесия не причиняват CastError", async ({ request }) => {
  const invalidRegistration = await request.post("/api/auth/register", { data: {} });
  expect(invalidRegistration.status()).toBe(400);

  const session = await request.get("/api/auth/session", {
    headers: { cookie: "formup_session=invalid-regression-token" },
  });
  expect(session.status()).toBe(200);
  await expect(session.json()).resolves.toMatchObject({ authenticated: false });
});
