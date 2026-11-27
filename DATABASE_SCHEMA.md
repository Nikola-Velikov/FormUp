# Database schema

All collections use Mongoose timestamps. User-owned collections contain `userId`; private files use `ownerId`. Object IDs are never accepted as authorization by themselves.

| Area | Collections | Important indexes/invariants |
|---|---|---|
| Account | users, sessions, passwordresets, userprofiles, userpreferences, usersettings, onboardingdrafts | unique normalized email; hashed opaque tokens; TTL session/reset/draft expiration; one profile/preferences/settings per user |
| Billing | subscriptions, checkoutattempts, stripewebhookevents | one subscription per user; unique Stripe IDs and webhook event IDs; checkout TTL |
| Nutrition | nutrientdefinitions, foodcatalogs, customfoods, foodscans, meals, favorites, waterlogs, nutritionplans, foodrecommendations | unique catalog IDs; user/date meal indexes; unique favorite; plan versions |
| Training | exercisecatalogs, workoutplans, workoutsessions, personalrecords, recoverycheckins, measurements | exercise search; plan version; session/date; unique completion idempotency key |
| Planning | dailyplans, adaptiveanalyses, planadjustments, reports, notifications | unique user/date/version; one active daily plan per user/date; unique report period |
| Files and jobs | privatefiles, generatedfoodimages, foodimagejobs, aiusages, ratelimits | unique GridFS ID/cache key/job key/request ID; job status/lease index; rate-limit TTL |

## Daily plan versioning

`DailyPlan` stores `sourceDataRevision` and a SHA-256 `sourceFingerprint`. A new version deactivates the previous active version. The partial unique index on `{userId, localDate, active:true}` prevents two active plans for one date. A delayed AI response is rejected when the user revision changes.

## Planned versus actual

Suggested meals and planned workouts are embedded snapshots in `dailyplans`. Actual intake is only in `meals`; actual training is only in `workoutsessions`. No background process copies a suggestion into an actual record.

## Image storage

Binary data lives in GridFS buckets `private_images` and `generated_food_images`. Metadata and ownership live in MongoDB models. Generated images are shared only by a sanitized content signature; personal goals, dates, and user IDs are excluded from that signature.
