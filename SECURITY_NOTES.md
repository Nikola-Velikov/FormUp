# Security notes

- Passwords use Argon2id; raw passwords and reset/session tokens are never stored.
- Sessions use high-entropy opaque tokens, HMAC hashes in MongoDB, HttpOnly/SameSite cookies, expiry, activity updates, and revocation.
- Mutation routes enforce the configured application origin. Authentication and AI-heavy paths are Mongo-backed rate limited.
- Mongoose uses strict schemas, filter sanitization, validated Object IDs, ownership filters, unique indexes, and TTL indexes.
- Subscription access is database-backed and changed by verified Stripe webhooks. Development bypass is rejected in production.
- Private images are type-detected from bytes, pixel/size limited, re-encoded to WebP by Sharp, stripped of metadata, stored in private GridFS, and served only after owner checks.
- Generated image cache signatures contain meal composition only. Prompts exclude personal data.
- AI results are schema validated, treated as estimates, and never used for authorization or silent completion of user actions.
- Account export omits password hashes and token hashes. Account deletion requires an exact confirmation phrase, cancels Stripe when configured, deletes private GridFS bytes, revokes sessions, and removes owned records.
- Logs use request IDs and generic client errors. Do not add raw tokens, food images, health notes, Stripe payloads, or AI prompts to application logs.

Remaining deployment responsibilities include TLS, secret rotation, CSP/security headers at the hosting layer, MongoDB backups and least-privilege credentials, Stripe endpoint monitoring, retention policy review, and legal review for the target markets.
