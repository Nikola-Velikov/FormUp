# Phase 2 handoff

## Delivered

- MongoDB/Mongoose models and indexes for accounts, sessions, preferences, subscriptions, nutrition, workouts, planning, reports, notifications, files, jobs, usage, and rate limits.
- Argon2id passwords, opaque hashed session tokens, secure cookies, reset tokens, logout-all, origin checks, rate limits, and generic production errors.
- Stripe Checkout, Billing Portal, signed/idempotent webhook processing, and database-backed entitlements.
- Deterministic portion scaling, nutrient aggregation, training volume, estimated 1RM, local-date handling, and report aggregation.
- Date-aware daily plans with immutable versions, source fingerprints, stale-response rejection, fallback behavior, and explicit planned-versus-actual dashboard data.
- Gemini structured food recognition and planning adapters; generated food image caching, GridFS storage, persistent jobs, leases, retry/backoff, and cron workers.
- Owner-checked private images, metadata stripping/resizing, JSON export, and confirmed account deletion.
- Bulgarian terminology refinement across the existing interface.

## Phase 3 connection work

The existing Phase 1 components deliberately still consume `lib/mock-data.ts` and browser state. Replace those adapters with the documented APIs incrementally; keep optimistic state distinct from server truth and retain the planned/actual discriminator.

Recommended order: authentication and subscription → account/settings → dashboard/daily plan → meals and water → scanner/files → workout sessions → progress/reports/notifications → generated images.

## External verification status

The code compiles and automated local checks cover deterministic rules. Live MongoDB, Stripe Checkout/webhooks, SMTP, Gemini recognition, and Gemini image generation require project credentials and have not been represented as live-verified in this repository.

Local verification result: 3 Vitest files / 9 tests passed; ESLint, strict TypeScript, and the Next.js production build passed. The standard suite makes no paid API calls and does not connect to a production database.

## Operations

- Schedule `POST /api/cron/daily-plans` and `POST /api/cron/food-images` with `Authorization: Bearer $CRON_SECRET`.
- Do not enable `DEV_ACCESS_ENABLED` in production; startup rejects it.
- Use a replica set if multi-document transactions are added later. Current critical operations use idempotency and recoverable states without assuming transaction support.
