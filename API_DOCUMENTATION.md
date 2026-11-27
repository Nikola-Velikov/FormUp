# API documentation

## Phase 3 additions

- `GET|POST /api/auth/email-verification`; `POST /api/auth/email-verification/confirm`
- `PATCH /api/auth/email` for a verified email change
- `GET /api/adherence/:date`; `POST /api/adherence/:date/complete`
- `GET /api/streak`; `GET /api/rewards`; `POST /api/rewards/:id/acknowledge`
- Cron: `POST /api/cron/adherence` and `POST /api/cron/rewards`

Private application endpoints require an authenticated, email-verified user with an active Stripe entitlement. Account, verification, onboarding and subscription setup endpoints require authentication but intentionally do not require an active entitlement.

Responses use `{ "data": ... }`; errors use `{ "error": { "code", "message", "requestId" } }`. Mutations require a trusted origin. App endpoints require an active entitlement except account, onboarding, billing, and auth flows. Dates use `YYYY-MM-DD` in the user's timezone.

## Authentication and account

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | Create/authenticate an account and set an opaque HttpOnly cookie |
| POST | `/api/auth/logout`, `/api/auth/logout-all` | Revoke one/all sessions |
| GET | `/api/auth/session` | Current session and entitlement |
| POST | `/api/auth/change-password` | Change password and revoke old sessions |
| POST | `/api/auth/password-reset/request`, `/complete` | Single-use expiring reset flow |
| GET/DELETE | `/api/account` | Account overview / confirmed permanent deletion (`confirmation: "ИЗТРИЙ"`) |
| GET | `/api/account/export` | Download user data as JSON |
| POST | `/api/onboarding/complete` | Persist validated profile and preferences |
| PATCH | `/api/profile`, `/api/preferences`, `/api/settings` | Update owned settings |

Onboarding progress is available through `GET/POST/PATCH /api/onboarding/draft`; `POST /api/onboarding/preview` creates a bounded pre-subscription preview. Goals use `GET/PATCH /api/goals`.

## Billing

- `POST /api/stripe/checkout` — `{plan:"MONTHLY"|"YEARLY"}`.
- `POST /api/stripe/portal` — creates a Stripe Billing Portal session.
- `POST /api/stripe/webhook` — raw signed Stripe body; idempotent by event ID.
- `GET /api/stripe/plans`, `/api/stripe/checkout-status?sessionId=...` — verified plan and checkout information.
- `GET /api/subscription` — current database entitlement.

## Daily planning and dashboard

- `GET /api/dashboard?date=YYYY-MM-DD` returns `mode`, `actual`, and `planned` as separate fields.
- `GET /api/daily-plans/:date` returns the saved active version without starting AI generation.
- `GET /api/daily-plans/:date/status`, `/api/daily-plans/history` expose bounded processing and version history.
- `POST /api/daily-plans/:date/refresh` is cooldown-protected.
- `POST /api/adjustments/:id/respond` accepts `{action:"ACCEPT"|"REJECT"}`.
- Planned meals support alternatives, selection-state updates, and explicit confirmation into an actual meal.

## Nutrition

- `GET/POST /api/meals`, `PATCH/DELETE /api/meals/:id`.
- `GET /api/nutrition/summary?date=...`, `POST /api/nutrition/water`.
- `GET /api/foods/search?q=...`.
- `GET /api/foods/:id`, `/api/foods/barcode?value=...`.
- `GET/POST/DELETE /api/favorites`, `/api/custom-foods`.
- `GET /api/recommendations`.
- `POST /api/recommendations/generate`; save, dismiss, and alternatives are reference-bound operations.
- `POST /api/food-scans` as multipart `image`; `POST /api/food-scans/:id/confirm` turns reviewed results into an actual meal.

## Training, progress, and reporting

- `GET /api/workouts/plan`, `GET/POST /api/workouts/sessions`.
- `POST /api/workouts/sessions/:id/sets`; `POST /api/workouts/sessions/:id/complete` requires a completion key.
- `GET /api/exercises`, `/api/personal-records`, `/api/recovery`, `/api/measurements`.
- `POST /api/recovery`, `/api/measurements`; delete owned measurements by ID.
- `GET /api/reports`; `POST /api/reports/generate` with type and date range.
- `GET /api/notifications`; read one or all with `/read` and `/read-all`.

## Images and workers

- `POST /api/files` multipart owner upload; `GET/DELETE /api/files/:id`.
- `POST /api/food-images` accepts an owned `recommendationId` or daily-plan/planned-meal reference, resolves a deterministic cache signature, and may return HTTP 202. It is not a free-text image endpoint.
- `GET /api/food-images/:id` serves a ready generated image.
- `GET /api/food-images/:id/status`, `POST /api/food-images/status`, and `POST /api/food-images/:id/retry` support bounded polling and controlled retries.
- `POST /api/cron/food-images`, `/api/cron/daily-plans` require the cron bearer secret.
