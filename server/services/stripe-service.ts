import "server-only";
import Stripe from "stripe";
import { Types } from "mongoose";
import { CheckoutAttempt, NotificationModel, StripeWebhookEvent, Subscription, SubscriptionReward, User } from "@/server/db/models";
import { connectToDatabase } from "@/server/db/mongoose";
import { getEnv, requireEnv } from "@/server/config/env";
import { ApiError } from "@/server/http/errors";

let stripeClient: { secretKey: string; client: Stripe } | undefined;

function stripe() {
  const secretKey = requireEnv("STRIPE_SECRET_KEY");
  if (!stripeClient || stripeClient.secretKey !== secretKey) {
    stripeClient = { secretKey, client: new Stripe(secretKey, { maxNetworkRetries: 2, timeout: 20_000 }) };
  }
  return stripeClient.client;
}

type ExpectedPrice = { amount: number; interval: "month" | "year" };

async function resolveConfiguredPrice(identifier: string, expected: ExpectedPrice) {
  if (identifier.startsWith("price_")) return stripe().prices.retrieve(identifier);
  if (!identifier.startsWith("prod_")) {
    throw new ApiError(503, "EXTERNAL_SERVICE_ERROR", "Невалиден Stripe идентификатор за абонаментна цена.");
  }
  const prices = await stripe().prices.list({ product: identifier, active: true, type: "recurring", limit: 100 });
  const matches = prices.data.filter((price) =>
    price.currency === "eur" &&
    price.unit_amount === expected.amount &&
    price.recurring?.interval === expected.interval &&
    price.recurring.interval_count === 1,
  );
  if (matches.length !== 1) {
    throw new ApiError(
      503,
      "EXTERNAL_SERVICE_ERROR",
      `Stripe продуктът трябва да има точно една активна цена от ${(expected.amount / 100).toFixed(2)} EUR на ${expected.interval === "month" ? "месец" : "година"}.`,
    );
  }
  return matches[0];
}

export async function createCheckout(userId: Types.ObjectId, plan: "MONTHLY" | "YEARLY") {
  await connectToDatabase();
  const env = getEnv();
  const user = await User.findById(userId).lean();
  if (!user) throw new ApiError(404, "NOT_FOUND", "Акаунтът не е намерен.");
  if (!user.emailVerifiedAt) throw new ApiError(403, "EMAIL_UNVERIFIED", "Потвърди имейл адреса си, преди да избереш абонамент.");
  const current = await Subscription.findOne({ userId }).lean();
  if (current?.entitlementActive) throw new ApiError(409, "CONFLICT", "Вече имаш активен абонамент.");
  const expected: ExpectedPrice = plan === "MONTHLY" ? { amount: 999, interval: "month" } : { amount: 5999, interval: "year" };
  const configuredId = plan === "MONTHLY" ? requireEnv("STRIPE_MONTHLY_PRICE_ID") : requireEnv("STRIPE_YEARLY_PRICE_ID");
  const price = await resolveConfiguredPrice(configuredId, expected);
  const priceId = price.id;
  if (!price.active || price.currency !== "eur" || price.unit_amount !== expected.amount || price.recurring?.interval !== expected.interval) {
    throw new ApiError(503, "EXTERNAL_SERVICE_ERROR", "Настройката на цената в Stripe не съответства на обявения план.");
  }
  const trialRequested = current?.trialEligible !== false && !current?.trialConsumed;
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    customer: current?.stripeCustomerId ?? undefined,
    customer_email: current?.stripeCustomerId ? undefined : user.email,
    client_reference_id: userId.toHexString(),
    metadata: { userId: userId.toHexString(), plan, trialRequested: String(trialRequested) },
    subscription_data: {
      metadata: { userId: userId.toHexString(), plan },
      ...(trialRequested ? {
        trial_period_days: env.TRIAL_DURATION_DAYS,
        trial_settings: { end_behavior: { missing_payment_method: "cancel" as const } },
      } : {}),
    },
    payment_method_collection: "always",
    success_url: `${env.APP_URL}/subscription?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.APP_URL}/subscription?checkout=cancelled`,
  }, { idempotencyKey: `checkout:${userId.toHexString()}:${plan}:${Math.floor(Date.now() / 300_000)}` });
  await CheckoutAttempt.create({
    userId,
    stripeCheckoutSessionId: session.id,
    selectedPlan: plan,
    stripePriceId: priceId,
    currency: "eur",
    amountMinor: expected.amount,
    trialRequested,
    status: "OPEN",
    expiresAt: new Date((session.expires_at ?? Math.floor(Date.now() / 1000) + 1800) * 1000),
  });
  return { checkoutUrl: session.url, sessionId: session.id, trialRequested };
}

export async function getAvailablePlans() {
  const env = getEnv();
  const configured = [
    env.STRIPE_MONTHLY_PRICE_ID ? { identifier: env.STRIPE_MONTHLY_PRICE_ID, expected: { amount: 999, interval: "month" } as const } : null,
    env.STRIPE_YEARLY_PRICE_ID ? { identifier: env.STRIPE_YEARLY_PRICE_ID, expected: { amount: 5999, interval: "year" } as const } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);
  if (!configured.length || !env.STRIPE_SECRET_KEY) return [];
  const prices = await Promise.all(configured.map((item) => resolveConfiguredPrice(item.identifier, item.expected)));
  return prices.map((price, index) => ({
    id: price.id,
    amount: price.unit_amount,
    currency: price.currency,
    interval: price.recurring?.interval ?? null,
    active: price.active,
    valid: price.active && price.currency === "eur" && price.unit_amount === configured[index].expected.amount && price.recurring?.interval === configured[index].expected.interval,
  }));
}

export async function getVerifiedCheckoutStatus(userId: Types.ObjectId, sessionId: string) {
  await connectToDatabase();
  const attempt = await CheckoutAttempt.findOne({ userId, stripeCheckoutSessionId: sessionId }).lean();
  if (!attempt) throw new ApiError(404, "NOT_FOUND", "Плащането не е намерено за този акаунт.");
  const session = await stripe().checkout.sessions.retrieve(sessionId);
  if (session.client_reference_id !== userId.toHexString()) {
    throw new ApiError(403, "FORBIDDEN", "Stripe сесията не принадлежи на този акаунт.");
  }

  if (session.status === "complete") {
    const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
    if (subscriptionId) {
      const subscription = await stripe().subscriptions.retrieve(subscriptionId);
      if (subscription.metadata.userId !== userId.toHexString()) {
        throw new ApiError(503, "EXTERNAL_SERVICE_ERROR", "Stripe абонаментът не съдържа валидна връзка с акаунта.");
      }
      await persistSubscription(subscription);
      await CheckoutAttempt.updateOne(
        { _id: attempt._id },
        { $set: { status: "COMPLETE", completedAt: attempt.completedAt ?? new Date(), associatedAt: new Date() } },
      );
    }
  }

  const entitlement = await Subscription.findOne({ userId }).select("entitlementActive").lean();
  return {
    checkoutStatus: session.status,
    paymentStatus: session.payment_status,
    associated: entitlement?.entitlementActive === true,
  };
}

export async function createBillingPortal(userId: Types.ObjectId) {
  const subscription = await Subscription.findOne({ userId }).lean();
  if (!subscription?.stripeCustomerId) throw new ApiError(409, "CONFLICT", "Няма свързан профил за плащане.");
  const portal = await stripe().billingPortal.sessions.create({
    customer: subscription.stripeCustomerId,
    return_url: `${getEnv().APP_URL}/app/settings`,
  });
  return { portalUrl: portal.url };
}

export async function cancelSubscriptionForAccountDeletion(userId: Types.ObjectId) {
  const subscription = await Subscription.findOne({ userId });
  if (!subscription?.stripeSubscriptionId) return;
  await stripe().subscriptions.cancel(subscription.stripeSubscriptionId);
  subscription.status = "CANCELED";
  subscription.entitlementActive = false;
  subscription.cancelAtPeriodEnd = false;
  subscription.lastVerifiedEventAt = new Date();
  await subscription.save();
}

function subscriptionDates(value: Stripe.Subscription) {
  const item = value.items.data[0];
  return {
    currentPeriodStart: item?.current_period_start ? new Date(item.current_period_start * 1000) : null,
    currentPeriodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000) : null,
  };
}

async function persistSubscription(value: Stripe.Subscription) {
  const userId = value.metadata.userId;
  const customerId = typeof value.customer === "string" ? value.customer : value.customer.id;
  const existing = userId && Types.ObjectId.isValid(userId)
    ? await Subscription.findOne({ userId })
    : await Subscription.findOne({ stripeCustomerId: customerId });
  if (!existing && (!userId || !Types.ObjectId.isValid(userId))) return;
  const price = value.items.data[0]?.price;
  if (price && price.currency !== "eur") throw new Error("Stripe subscription currency must be EUR");
  const active = ["active", "trialing"].includes(value.status);
  const trialStart = value.trial_start ? new Date(value.trial_start * 1000) : null;
  const trialEnd = value.trial_end ? new Date(value.trial_end * 1000) : null;
  const dates = subscriptionDates(value);
  await Subscription.findOneAndUpdate(
    existing ? { _id: existing._id } : { userId: new Types.ObjectId(userId) },
    {
      $set: {
        stripeCustomerId: customerId,
        stripeSubscriptionId: value.id,
        stripePriceId: price?.id ?? null,
        plan: price?.recurring?.interval === "year" ? "YEARLY" : "MONTHLY",
        billingInterval: price?.recurring?.interval === "year" ? "YEAR" : "MONTH",
        currency: "eur",
        standardPriceMinor: price?.unit_amount ?? null,
        status: value.status.toUpperCase(),
        entitlementActive: active,
        cancelAtPeriodEnd: value.cancel_at_period_end,
        lastVerifiedEventAt: new Date(),
        trialStart,
        trialEnd,
        trialConsumed: Boolean(trialStart) || existing?.trialConsumed === true,
        trialEligible: trialStart ? false : existing?.trialEligible ?? true,
        nextPaymentAt: trialEnd && trialEnd > new Date() ? trialEnd : dates.currentPeriodEnd,
        ...dates,
      },
    },
    { upsert: true, returnDocument: "after" },
  );
}

function invoiceSubscriptionId(invoice: Stripe.Invoice) {
  const subscription = invoice.parent?.subscription_details?.subscription;
  return typeof subscription === "string" ? subscription : subscription?.id ?? null;
}

async function notifySubscription(userId: Types.ObjectId, key: string, titleBg: string, messageBg: string) {
  await NotificationModel.updateOne(
    { userId, deduplicationKey: key },
    { $setOnInsert: { userId, deduplicationKey: key, type: "SUBSCRIPTION", titleBg, messageBg } },
    { upsert: true },
  );
}

async function persistInvoice(invoice: Stripe.Invoice, outcome: "PAID" | "FAILED" | "UPCOMING") {
  const subscriptionId = invoiceSubscriptionId(invoice);
  const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  const subscription = await Subscription.findOne(subscriptionId
    ? { stripeSubscriptionId: subscriptionId }
    : { stripeCustomerId: customerId });
  if (!subscription) return;
  subscription.latestInvoiceStatus = invoice.status ?? outcome;
  if (outcome === "UPCOMING") {
    subscription.upcomingInvoiceId = invoice.id;
    subscription.upcomingInvoiceAmountMinor = invoice.amount_due;
  }
  await subscription.save();
  if (outcome === "PAID") {
    if (subscription.activeRewardId) {
      await SubscriptionReward.updateOne(
        { _id: subscription.activeRewardId, status: "APPLIED" },
        { $set: { status: "REDEEMED", redeemedAt: new Date(), stripeInvoiceId: invoice.id, confirmedInvoiceAmountMinor: invoice.amount_paid } },
      );
      subscription.activeRewardId = null;
      await subscription.save();
    }
    await notifySubscription(subscription.userId, `invoice-paid:${invoice.id}`, "Плащането е успешно", "Абонаментът ти е подновен успешно.");
  }
  if (outcome === "FAILED") {
    await notifySubscription(subscription.userId, `invoice-failed:${invoice.id}`, "Неуспешно плащане", "Stripe не успя да обработи плащането. Провери начина си на плащане.");
  }
}

export async function handleStripeWebhook(rawBody: string, signature: string | null) {
  if (!signature) throw new ApiError(400, "INVALID_INPUT", "Липсва Stripe подпис.");
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(rawBody, signature, requireEnv("STRIPE_WEBHOOK_SECRET"));
  } catch {
    throw new ApiError(400, "INVALID_INPUT", "Невалиден Stripe подпис.");
  }
  await connectToDatabase();
  const existing = await StripeWebhookEvent.findOne({ eventId: event.id });
  if (existing?.status === "PROCESSED" || existing?.status === "PROCESSING") return { duplicate: true };
  if (existing) {
    existing.status = "PROCESSING";
    existing.errorCode = null;
    await existing.save();
  } else {
    try {
      await StripeWebhookEvent.create({ eventId: event.id, type: event.type, status: "PROCESSING" });
    } catch {
      return { duplicate: true };
    }
  }
  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      await CheckoutAttempt.updateOne(
        { stripeCheckoutSessionId: session.id },
        { $set: { status: "COMPLETE", completedAt: new Date(), associatedAt: new Date() } },
      );
      if (typeof session.subscription === "string") {
        const subscription = await stripe().subscriptions.retrieve(session.subscription);
        await persistSubscription(subscription);
      }
    }
    if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      await persistSubscription(event.data.object);
    }
    if (event.type === "invoice.paid") await persistInvoice(event.data.object, "PAID");
    if (event.type === "invoice.payment_failed") await persistInvoice(event.data.object, "FAILED");
    if (event.type === "invoice.upcoming") await persistInvoice(event.data.object, "UPCOMING");
    if (event.type === "customer.subscription.trial_will_end") {
      const value = event.data.object;
      const customerId = typeof value.customer === "string" ? value.customer : value.customer.id;
      const subscription = await Subscription.findOne({ $or: [{ stripeSubscriptionId: value.id }, { stripeCustomerId: customerId }] });
      if (subscription) {
        await notifySubscription(subscription.userId, `trial-ending:${value.id}:${value.trial_end}`, "Пробният период приключва скоро", "След края на 7-дневния пробен период започва платеният ти абонамент.");
      }
    }
    await StripeWebhookEvent.updateOne({ eventId: event.id }, { $set: { status: "PROCESSED", processedAt: new Date(), errorCode: null } });
    return { duplicate: false };
  } catch (error) {
    await StripeWebhookEvent.updateOne({ eventId: event.id }, { $set: { status: "FAILED", errorCode: "PROCESSING_FAILED" } });
    throw error;
  }
}
