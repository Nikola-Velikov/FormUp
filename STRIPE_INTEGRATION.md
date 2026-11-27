# Stripe integration

> Phase 3: prices are validated server-side as active recurring EUR prices with exact amounts 999 cents/month and 5999 cents/year. Eligible accounts receive one 7-day trial and Checkout always collects a payment method. Promotion codes are disabled so the consistency reward cannot be stacked.

Configure `STRIPE_CONSISTENCY_COUPON_ID` as a 10% coupon with `duration=once`. Subscribe the webhook endpoint to `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.trial_will_end`, `invoice.upcoming`, `invoice.paid`, and `invoice.payment_failed`.

Checkout supports monthly and yearly price IDs from environment configuration. The server creates Stripe-hosted subscription Checkout sessions with the FormUp user ID in Checkout and subscription metadata. A database `CheckoutAttempt` records correlation and expiration.

The success redirect does not grant access. `/api/stripe/webhook` verifies the raw request body with `STRIPE_WEBHOOK_SECRET`, reserves the unique event ID, then updates the subscription from `checkout.session.completed` and `customer.subscription.*` events. Only `active` and `trialing` statuses set `entitlementActive=true`.

The Billing Portal is used for payment-method changes and normal cancellation. Account deletion immediately cancels a linked Stripe subscription before personal records are removed when Stripe is configured.

For local testing, forward Stripe CLI events to `http://localhost:3000/api/stripe/webhook` and put the CLI signing secret in `.env.local`. Live verification requires real/test Stripe credentials and configured products/prices.
