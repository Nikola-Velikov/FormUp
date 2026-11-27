# FormUp Phase 3 — предаване

## Реализирано

- Потвърждение на имейл с EmailJS, еднократни хеширани токени, повторно изпращане и смяна на адрес.
- Строг Stripe checkout в EUR: 9,99 € месечно, 59,99 € годишно, еднократен 7-дневен пробен период и задължителен начин на плащане.
- Webhook синхронизация за checkout, абонаменти, фактури, неуспешни плащания и край на пробния период.
- Дневно оценяване, поредици и 10% еднократна награда за следващо месечно подновяване.
- Реални API операции за основния дневник, вода, известия, dashboard, onboarding и защитена навигация.
- GridFS, Gemini анализ/генериране на изображения и останалите Phase 2 домейн услуги остават активни зад entitlement gate.

## Пускане

1. Попълни `.env.local` по `.env.example`.
2. Изпълни `npm run migrate:phase3` и `npm run seed`.
3. Настрой Stripe prices/coupon и webhook към `/api/stripe/webhook`.
4. Настрой EmailJS според `EMAIL_VERIFICATION_SETUP.md`.
5. Планирай POST задачите `/api/cron/daily-plans`, `/api/cron/adherence`, `/api/cron/rewards` и `/api/cron/food-images` с `Authorization: Bearer $CRON_SECRET`.
6. Изпълни `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` и при наличен браузър `npm run test:e2e`.

Външните услуги не могат да бъдат потвърдени на живо без реални MongoDB, Stripe, EmailJS и Gemini идентификатори. Приложението показва конфигурационна грешка вместо фиктивен успех.
