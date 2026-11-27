import "server-only";
import Stripe from "stripe";
import { Types } from "mongoose";
import {
  DailyAdherence,
  NotificationModel,
  Subscription,
  SubscriptionReward,
  UserProfile,
} from "@/server/db/models";
import { calculateRewardEligibility } from "@/server/domain/adherence";
import { addCalendarDays, localDateForInstant } from "@/server/domain/dates";
import { currentAdherencePolicy } from "@/server/services/adherence-service";
import { getEnv, requireEnv } from "@/server/config/env";
import { ApiError } from "@/server/http/errors";

let client: Stripe | undefined;
const stripe = () => (client ??= new Stripe(requireEnv("STRIPE_SECRET_KEY"), { maxNetworkRetries: 2, timeout: 20_000 }));

async function rewardNotification(userId: Types.ObjectId, key: string, titleBg: string, messageBg: string, rewardId: Types.ObjectId) {
  await NotificationModel.updateOne(
    { userId, deduplicationKey: key },
    {
      $setOnInsert: {
        userId,
        deduplicationKey: key,
        type: "SUBSCRIPTION_REWARD",
        titleBg,
        messageBg,
        relatedEntityType: "SubscriptionReward",
        relatedEntityId: rewardId.toHexString(),
      },
    },
    { upsert: true },
  );
}

export async function evaluateCurrentReward(userId: Types.ObjectId, options: { apply?: boolean } = {}) {
  const [subscription, profile] = await Promise.all([
    Subscription.findOne({ userId }),
    UserProfile.findOne({ userId }).select("timeZone").lean(),
  ]);
  if (!subscription?.stripeSubscriptionId || !subscription.stripeCustomerId) {
    throw new ApiError(409, "CONFLICT", "Няма активен Stripe абонамент за оценяване.");
  }
  if (subscription.status !== "ACTIVE" || !subscription.entitlementActive) {
    throw new ApiError(409, "CONFLICT", "Наградата се изчислява само за активен платен период.");
  }
  if (subscription.plan !== "MONTHLY") throw new ApiError(409, "CONFLICT", "Наградата е достъпна само за месечен абонамент.");
  if (!subscription.currentPeriodStart || !subscription.currentPeriodEnd) {
    throw new ApiError(409, "CONFLICT", "Липсват потвърдени граници на периода за таксуване.");
  }
  if (subscription.trialEnd && subscription.currentPeriodStart < subscription.trialEnd) {
    throw new ApiError(409, "CONFLICT", "Пробният период не участва в наградата за постоянство.");
  }
  const timeZone = profile?.timeZone ?? "Europe/Sofia";
  const startDate = localDateForInstant(subscription.currentPeriodStart, timeZone);
  const endExclusive = localDateForInstant(subscription.currentPeriodEnd, timeZone);
  const endDate = addCalendarDays(endExclusive, -1);
  const records = await DailyAdherence.find({
    userId,
    localDate: { $gte: startDate, $lte: endDate },
    evaluationStatus: "FINALIZED",
  }).lean();
  const policy = currentAdherencePolicy();
  const calculation = calculateRewardEligibility(records.length, records.filter((record) => record.qualified).length, policy);
  const periodComplete = subscription.currentPeriodEnd.getTime() - Date.now() <= 72 * 60 * 60 * 1000;
  const status = periodComplete ? (calculation.eligible ? "EARNED" : "NOT_ELIGIBLE") : "IN_PROGRESS";
  const idempotencyKey = `${subscription.stripeSubscriptionId}:${subscription.currentPeriodStart.toISOString()}:${policy.version}`;
  const existingReward = await SubscriptionReward.findOne({ idempotencyKey });
  if (existingReward && ["APPLICATION_PENDING", "APPLIED", "REDEEMED"].includes(existingReward.status)) return existingReward;
  const reward = await SubscriptionReward.findOneAndUpdate(
    { idempotencyKey },
    {
      $set: {
        userId,
        stripeCustomerId: subscription.stripeCustomerId,
        stripeSubscriptionId: subscription.stripeSubscriptionId,
        periodStart: subscription.currentPeriodStart,
        periodEnd: subscription.currentPeriodEnd,
        eligibleDayCount: calculation.eligibleDayCount,
        successfulDayCount: calculation.successfulDayCount,
        requiredSuccessfulDays: calculation.requiredSuccessfulDays,
        adherencePercentage: calculation.adherencePercentage,
        policyVersion: policy.version,
        rewardPercentage: policy.rewardPercent,
        status,
        targetRenewalAt: subscription.currentPeriodEnd,
      },
      $setOnInsert: { idempotencyKey },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
  );
  if (status === "EARNED") {
    await rewardNotification(
      userId,
      `reward-earned:${reward.id}`,
      "Постоянството ти се отплати!",
      `Спечели ${policy.rewardPercent}% отстъпка от следващото месечно подновяване.`,
      reward._id,
    );
  }
  if (options.apply && status === "EARNED") return applyRewardDiscount(reward._id);
  return reward;
}

export async function applyRewardDiscount(rewardId: Types.ObjectId) {
  const reward = await SubscriptionReward.findOneAndUpdate(
    { _id: rewardId, status: { $in: ["EARNED", "FAILED"] }, $or: [{ nextEligibleAttemptAt: null }, { nextEligibleAttemptAt: { $lte: new Date() } }] },
    { $set: { status: "APPLICATION_PENDING", leaseExpiresAt: new Date(Date.now() + 2 * 60_000) }, $inc: { attemptCount: 1 } },
    { returnDocument: "after" },
  );
  if (!reward) return SubscriptionReward.findById(rewardId);
  const env = getEnv();
  try {
    const couponId = requireEnv("STRIPE_CONSISTENCY_COUPON_ID");
    const coupon = await stripe().coupons.retrieve(couponId);
    if (coupon.deleted || coupon.duration !== "once" || coupon.percent_off !== env.CONSISTENCY_REWARD_PERCENT) {
      throw new Error("Coupon configuration does not match policy");
    }
    await stripe().subscriptions.update(
      reward.stripeSubscriptionId,
      { discounts: [{ coupon: couponId }] },
      { idempotencyKey: `formup-reward:${reward.id}` },
    );
    const preview = await stripe().invoices.createPreview({ subscription: reward.stripeSubscriptionId });
    reward.status = "APPLIED";
    reward.stripeDiscountId = couponId;
    reward.confirmedInvoiceAmountMinor = preview.amount_due;
    reward.appliedAt = new Date();
    reward.leaseExpiresAt = null;
    reward.failureCode = null;
    await reward.save();
    await Promise.all([
      Subscription.updateOne(
        { stripeSubscriptionId: reward.stripeSubscriptionId },
        { $set: { activeRewardId: reward._id, upcomingInvoiceAmountMinor: preview.amount_due, upcomingInvoiceId: preview.id ?? null } },
      ),
      rewardNotification(
        reward.userId,
        `reward-applied:${reward.id}`,
        "Отстъпката е приложена",
        "Stripe потвърди 10% отстъпка за следващото ти месечно подновяване.",
        reward._id,
      ),
    ]);
    return reward;
  } catch {
    const terminal = reward.attemptCount >= 5;
    reward.status = "FAILED";
    reward.failureCode = terminal ? "APPLICATION_RETRY_LIMIT" : "STRIPE_APPLICATION_FAILED";
    reward.nextEligibleAttemptAt = terminal ? null : new Date(Date.now() + Math.min(3600, 2 ** reward.attemptCount * 60) * 1000);
    reward.leaseExpiresAt = null;
    await reward.save();
    return reward;
  }
}

export async function getRewardOverview(userId: Types.ObjectId) {
  const [subscription, rewards] = await Promise.all([
    Subscription.findOne({ userId }).lean(),
    SubscriptionReward.find({ userId }).sort({ periodEnd: -1 }).limit(24).lean(),
  ]);
  return { subscription, current: rewards[0] ?? null, history: rewards };
}

export async function acknowledgeReward(userId: Types.ObjectId, rewardId: string) {
  const reward = await SubscriptionReward.findOneAndUpdate(
    { _id: rewardId, userId },
    { $set: { acknowledgedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!reward) throw new ApiError(404, "NOT_FOUND", "Наградата не е намерена.");
  return reward;
}

export async function processRewardQueue() {
  const subscriptions = await Subscription.find({
    plan: "MONTHLY",
    status: "ACTIVE",
    entitlementActive: true,
    currentPeriodEnd: { $lte: new Date(Date.now() + 72 * 60 * 60 * 1000), $gt: new Date() },
  }).select("userId").lean();
  const results: Array<{ userId: string; status: string }> = [];
  for (const subscription of subscriptions) {
    try {
      const reward = await evaluateCurrentReward(subscription.userId, { apply: true });
      results.push({ userId: subscription.userId.toString(), status: reward?.status ?? "SKIPPED" });
    } catch {
      results.push({ userId: subscription.userId.toString(), status: "FAILED" });
    }
  }
  return results;
}
