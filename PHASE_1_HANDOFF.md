# FormUp Phase 1 Handoff

## Scope and status

The Phase 1 frontend is a complete, navigable Next.js application with Bulgarian user-facing copy, typed mock data, and browser-local persistence. Authentication, database operations, AI analysis, payments, secure uploads, and server-side personalization remain intentionally mocked or deferred.

## Refined experience

- All public, onboarding, subscription, application, report, notification, and settings interfaces are localized in Bulgarian. The document language is `bg`, and dates and numbers use `bg-BG` formatting.
- The Home dashboard is the single daily planning surface. Its Monday-first date selector covers historical, current, tomorrow, and later future dates while preserving one visual layout.
- Historical dates show recorded nutrition, hydration, workouts, and insights.
- Today shows the editable diary and current progress.
- Tomorrow shows nutrition targets, suggested meals, nutrient priorities, a planned workout, recovery guidance, explanations, and user-controlled adjustment actions. Suggested food is never presented as consumed.
- Later dates show clearly labeled preliminary plans without fabricated confidence percentages.
- Meal changes trigger a simulated `updating` → `updated` planning state. The data contract also supports `preliminary` and `insufficient` states.
- The standalone Adaptive Engine navigation and UI were removed. Legacy `/app/adaptive-engine` URLs redirect to `/app?date=2026-11-28`.

## Architecture

- `lib/i18n/bg.ts` centralizes shared Bulgarian labels and locale-aware date/number formatting.
- `lib/types.ts` defines `DailyDashboardData`, dashboard modes, planning states, planned meals, and planned workouts in addition to the existing product domain.
- `lib/dashboard-service.ts` is the typed date-aware mock boundary. Replace this implementation with a backend adapter without changing dashboard component contracts.
- `components/dashboard.tsx` renders all date modes, owns URL date synchronization, and keeps recorded meals separate from future suggestions.
- `components/providers.tsx` manages browser-local demo state and the simulated planning refresh lifecycle.
- Other domain surfaces remain separated across scanner, nutrition, workout, progress, reports, notifications, and settings components.

## Main routes

Public routes: `/`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/onboarding`, `/onboarding/results`, `/subscription`, `/privacy`, `/terms`.

Application routes are rooted at `/app`, with nutrition, scanner, workout, progress, reports, notifications, profile, and settings subroutes. The selected dashboard date is stored as the `date` query parameter, for example `/app?date=2026-11-28`.

## Backend seams for later phases

- Replace `DashboardService.getDay` with a date-aware endpoint returning recorded data and planned data as distinct fields.
- Persist planning status, version, explanation, timestamps, and user decisions; do not infer consumed meals from suggestions.
- Connect meal CRUD, scans, workout sessions, recovery check-ins, nutrient summaries, reports, notifications, subscriptions, exports, and deletion requests to authenticated APIs.
- Add secure media storage and age/consent enforcement before enabling production progress photos.

## Verification

Run `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`. Unit coverage verifies current-day data, separation of future suggestions from recorded meals, and preliminary later-date behavior.
