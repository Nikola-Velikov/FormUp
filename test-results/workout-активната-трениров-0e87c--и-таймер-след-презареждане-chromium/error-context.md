# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: workout.spec.ts >> активната тренировка пази серии, часовник и таймер след презареждане
- Location: e2e\workout.spec.ts:212:1

# Error details

```
Test timeout of 120000ms exceeded.
```

```
Error: page.waitForResponse: Test timeout of 120000ms exceeded.
```

# Test source

```ts
  117 |     mongoose.connection.collection("sessions").deleteMany({ userId }),
  118 |     mongoose.connection.collection("subscriptions").deleteMany({ userId }),
  119 |     mongoose.connection.collection("notifications").deleteMany({ userId }),
  120 |     mongoose.connection.collection("personalrecords").deleteMany({ userId }),
  121 |     mongoose.connection.collection("workoutsessions").deleteMany({ userId }),
  122 |     mongoose.connection.collection("workoutplans").deleteMany({ userId }),
  123 |     mongoose.connection.collection("nutritionplans").deleteMany({ userId }),
  124 |     mongoose.connection.collection("favorites").deleteMany({ userId }),
  125 |     mongoose.connection.collection("meals").deleteMany({ userId }),
  126 |     mongoose.connection.collection("users").deleteOne({ _id: userId }),
  127 |     mongoose.connection.collection("adherenceevents").deleteMany({ userId }),
  128 |     mongoose.connection.collection("streakstates").deleteMany({ userId }),
  129 |     mongoose.connection.collection("foodscans").deleteMany({ userId }),
  130 |     mongoose.connection.collection("privatefiles").deleteMany({ ownerId: userId }),
  131 |   ]);
  132 |   if (gridFsFileIds.length) await Promise.all([
  133 |     mongoose.connection.collection("private_images.files").deleteMany({ _id: { $in: gridFsFileIds } }),
  134 |     mongoose.connection.collection("private_images.chunks").deleteMany({ files_id: { $in: gridFsFileIds } }),
  135 |   ]);
  136 |   if (sessionIds.length) await mongoose.connection.collection("recoverycheckins").deleteMany({ sessionId: { $in: sessionIds } });
  137 |   await mongoose.disconnect();
  138 | });
  139 | 
  140 | test("качването на снимка се запазва и реалният Gemini анализ връща структуриран резултат", async ({ page }) => {
  141 |   test.setTimeout(120_000);
  142 |   await page.goto("/login?next=/app/scan");
  143 |   await page.getByLabel("Имейл", { exact: true }).fill(email);
  144 |   await page.getByLabel("Парола", { exact: true }).fill(password);
  145 |   const loginResponsePromise = page.waitForResponse((response) => response.url().endsWith("/api/auth/login") && response.request().method() === "POST");
  146 |   await page.getByRole("button", { name: "Вход", exact: true }).click();
  147 |   expect((await loginResponsePromise).status()).toBe(200);
  148 |   await expect(page).toHaveURL(/\/app\/scan/, { timeout: 15_000 });
  149 | 
  150 |   const upload = page.locator('input[type="file"]');
  151 |   await expect(upload).toHaveCount(1);
  152 |   await upload.setInputFiles("public/images/meal.jpg");
  153 |   await expect(page.getByAltText("Избрана снимка на храна", { exact: true })).toBeVisible();
  154 |   const scanResponsePromise = page.waitForResponse((response) => response.url().endsWith("/api/food-scans") && response.request().method() === "POST");
  155 |   await page.getByRole("button", { name: "Анализирай", exact: true }).click();
  156 |   const scanResponse = await scanResponsePromise;
  157 |   expect(scanResponse.status(), JSON.stringify(await scanResponse.json())).toBe(201);
  158 |   await expect(page.getByLabel("Име на храненето", { exact: true })).toBeVisible({ timeout: 60_000 });
  159 |   await expect(page.getByRole("button", { name: "Потвърди и добави в дневника", exact: true })).toBeEnabled();
  160 | });
  161 | 
  162 | test("снимка без храна показва ясно отделно състояние", async ({ page }) => {
  163 |   await page.goto("/login?next=/app/scan");
  164 |   await page.getByLabel("Имейл", { exact: true }).fill(email);
  165 |   await page.getByLabel("Парола", { exact: true }).fill(password);
  166 |   await page.getByRole("button", { name: "Вход", exact: true }).click();
  167 |   await expect(page).toHaveURL(/\/app\/scan/, { timeout: 15_000 });
  168 |   await page.route("**/api/food-scans", async (route) => {
  169 |     if (route.request().method() !== "POST") return route.continue();
  170 |     await route.fulfill({
  171 |       status: 201,
  172 |       contentType: "application/json",
  173 |       body: JSON.stringify({ data: { _id: new Types.ObjectId().toHexString(), status: "NOT_FOOD", mealNameBg: null, ingredients: [], errorCode: "NOT_FOOD", errorMessageBg: "На снимката се вижда тренировъчна сцена, а не храна или напитка." } }),
  174 |     });
  175 |   });
  176 |   await page.locator('input[type="file"]').setInputFiles("public/images/workout.jpg");
  177 |   await page.getByRole("button", { name: "Анализирай", exact: true }).click();
  178 |   await expect(page.getByText("Това не изглежда като храна", { exact: true })).toBeVisible();
  179 |   await expect(page.getByText(/тренировъчна сцена/)).toBeVisible();
  180 |   await expect(page.getByRole("button", { name: "Потвърди и добави в дневника", exact: true })).toHaveCount(0);
  181 | });
  182 | 
  183 | test("бъдещият ден показва реална цел, таблото отваря плана и любимата рецепта може да се добави", async ({ page }) => {
  184 |   const tomorrow = new Date();
  185 |   tomorrow.setDate(tomorrow.getDate() + 1);
  186 |   const tomorrowDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" }).format(tomorrow);
  187 |   await page.goto(`/login?next=${encodeURIComponent(`/app?date=${tomorrowDate}`)}`);
  188 |   await page.getByLabel("Имейл", { exact: true }).fill(email);
  189 |   await page.getByLabel("Парола", { exact: true }).fill(password);
  190 |   await page.getByRole("button", { name: "Вход", exact: true }).click();
  191 |   await expect(page).toHaveURL(new RegExp(`/app\\?date=${tomorrowDate}`), { timeout: 15_000 });
  192 |   await expect(page.getByText(/Предварителна цел от активния ти план/)).toBeVisible();
  193 |   await expect(page.getByText(/2[\s\u00a0]?450/).first()).toBeVisible();
  194 |   await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  195 |   await page.goto("/app");
  196 |   await page.getByRole("link", { name: "Започни тренировка", exact: true }).first().click();
  197 |   await expect(page).toHaveURL(/\/app\/workout$/);
  198 | 
  199 |   await page.goto("/app/nutrition");
  200 |   await page.getByRole("button", { name: "Добави хранене", exact: true }).click();
  201 |   await page.getByLabel("Търси в каталога и любимите рецепти", { exact: true }).fill("пилешка купа");
  202 |   await page.getByRole("button", { name: /Любима пилешка купа/ }).click();
  203 |   const createMeal = page.waitForResponse((response) => response.url().endsWith("/api/meals") && response.request().method() === "POST");
  204 |   await page.getByRole("button", { name: "Добави в дневника", exact: true }).click();
  205 |   const createMealResponse = await createMeal;
  206 |   expect(createMealResponse.status()).toBe(201);
  207 |   const createdMeal = await createMealResponse.json();
  208 |   const energy = createdMeal.data.totalNutrients.find((nutrient: { nutrientId: string; amount: number }) => nutrient.nutrientId === "energy")?.amount ?? 0;
  209 |   expect(energy).toBeGreaterThan(0);
  210 | });
  211 | 
  212 | test("активната тренировка пази серии, часовник и таймер след презареждане", async ({ page }) => {
  213 |   test.setTimeout(120_000);
  214 |   await page.goto("/login?next=/app/workout");
  215 |   await page.getByLabel("Имейл", { exact: true }).fill(email);
  216 |   await page.getByLabel("Парола", { exact: true }).fill(password);
> 217 |   const loginResponsePromise = page.waitForResponse((response) => response.url().endsWith("/api/auth/login") && response.request().method() === "POST");
      |                                     ^ Error: page.waitForResponse: Test timeout of 120000ms exceeded.
  218 |   await page.getByRole("button", { name: "Вход", exact: true }).click();
  219 |   const loginResponse = await loginResponsePromise;
  220 |   expect(loginResponse.status()).toBe(200);
  221 |   await expect.poll(async () => (await page.request.get("/api/auth/session")).json()).toMatchObject({ authenticated: true, entitlement: { active: true } });
  222 |   await expect(page).toHaveURL(/\/app\/workout/, { timeout: 15_000 });
  223 |   await expect(page.getByRole("heading", { name: "Проверка на тренировъчна сесия", exact: true })).toBeVisible();
  224 |   const startResponsePromise = page.waitForResponse((response) => response.url().endsWith("/api/workouts/sessions") && response.request().method() === "POST");
  225 |   await page.getByRole("button", { name: "Започни тренировка", exact: true }).click();
  226 |   const startResponse = await startResponsePromise;
  227 |   expect(startResponse.status(), JSON.stringify(await startResponse.json())).toBe(201);
  228 |   await expect(page).toHaveURL(/\/app\/workout\/session\//, { timeout: 15_000 });
  229 |   await expect(page.getByRole("heading", { name: "Тестова силова тренировка", exact: true })).toBeVisible();
  230 | 
  231 |   const replacementSelect = page.getByLabel("Замени Гоблет клек", { exact: true });
  232 |   await expect(replacementSelect).toContainText("Напад назад");
  233 |   await expect(replacementSelect).not.toContainText("reverse-lunge");
  234 | 
  235 |   await page.getByLabel("Тегло за серия 1", { exact: true }).fill("12.5");
  236 |   await page.getByLabel("Повторения за серия 1", { exact: true }).fill("8");
  237 |   await page.getByRole("button", { name: "Завърши серията", exact: true }).click();
  238 |   await expect(page.getByText("Почивка между сериите", { exact: true })).toBeVisible();
  239 |   await expect(page.getByRole("button", { name: "Отмени серията", exact: true })).toBeVisible();
  240 | 
  241 |   await page.reload();
  242 |   await expect(page.getByText("Почивка между сериите", { exact: true })).toBeVisible();
  243 |   await expect(page.getByRole("button", { name: "Отмени серията", exact: true })).toBeVisible();
  244 | 
  245 |   await page.getByRole("button", { name: "Пауза", exact: true }).click();
  246 |   await expect(page.getByText("Тренировката е на пауза", { exact: true })).toBeVisible();
  247 |   await page.getByRole("button", { name: "Продължи", exact: true }).click();
  248 |   await expect(page.getByText("Активно време", { exact: true })).toBeVisible();
  249 | 
  250 |   await page.getByRole("button", { name: "Завърши", exact: true }).click();
  251 |   await page.waitForURL(/\/app\/workout\/summary\//);
  252 |   await expect(page.getByRole("heading", { name: "Завършена тренировка", exact: true })).toBeVisible();
  253 |   await expect(page.getByText("1 завършени серии", { exact: false })).toBeVisible();
  254 |   await page.goto("/app/workout");
  255 |   await expect(page.getByRole("button", { name: "Завършена днес", exact: true })).toBeDisabled();
  256 | });
  257 | 
```