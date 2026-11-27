# FormUp

FormUp is a Bulgarian-language nutrition, training, recovery, and progress application built with Next.js App Router, React, strict TypeScript, MongoDB/Mongoose, Stripe, and Google Gemini.

Phase 3 connects the authenticated user journey to MongoDB and the production-oriented services: EmailJS verification, Stripe EUR subscriptions and trials, private GridFS images, deterministic nutrition/training calculations, date-aware daily plans, adherence streaks, consistency rewards, multimodal food recognition, generated food images, reports, notifications, exports, and account deletion.

## Local setup

1. Copy `.env.example` to `.env.local` and fill the required values.
2. Start MongoDB.
3. Install dependencies and seed reference data:

```bash
npm install
npm run seed
npm run dev
```

Open `http://localhost:3000`. Set `DEV_ACCESS_ENABLED=true` only for local UI/API development without Stripe. Production rejects that setting.

## Verification

```bash
npm test
npm run lint
npm run typecheck
npm run build
npm run test:e2e
```

## Important boundaries

- Planned meals and workouts are never treated as completed or consumed records.
- Gemini model identifiers are environment configuration, not source constants.
- AI output is schema-validated and cannot replace deterministic calculations.
- The Adaptive Engine is internal planning logic. `/app/adaptive-engine` remains a redirect to the date-aware Home dashboard.
- Private uploads require an authenticated owner and are served with private cache headers.
- Stripe webhooks, not checkout redirects, determine subscription entitlement.

See [PHASE_3_HANDOFF.md](./PHASE_3_HANDOFF.md), [EMAIL_VERIFICATION_SETUP.md](./EMAIL_VERIFICATION_SETUP.md), [CONSISTENCY_REWARD_ARCHITECTURE.md](./CONSISTENCY_REWARD_ARCHITECTURE.md), and [API_DOCUMENTATION.md](./API_DOCUMENTATION.md).
