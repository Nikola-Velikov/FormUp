import { Schema, Types } from "mongoose";
import { getModel } from "../model";

const emailVerificationTokenSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    email: { type: String, required: true, lowercase: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    deliveryStatus: { type: String, enum: ["PENDING", "SENT", "FAILED"], default: "PENDING" },
    deliveryProvider: { type: String, enum: ["EMAILJS"], default: "EMAILJS" },
    deliveryReference: { type: String, default: null },
    deliveryFailureCode: { type: String, default: null },
    lastDeliveryAttemptAt: { type: Date, default: null },
  },
  { timestamps: true, strict: "throw" },
);
emailVerificationTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
emailVerificationTokenSchema.index({ userId: 1, consumedAt: 1, revokedAt: 1, createdAt: -1 });

const dailyAdherenceSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    localDate: { type: String, required: true },
    timeZone: { type: String, required: true, default: "Europe/Sofia" },
    nutritionPlanId: { type: Types.ObjectId, ref: "NutritionPlan", default: null },
    nutritionPlanVersion: { type: Number, default: null },
    workoutPlanId: { type: Types.ObjectId, ref: "WorkoutPlan", default: null },
    workoutPlanVersion: { type: Number, default: null },
    policyVersion: { type: String, required: true },
    pathway: { type: String, enum: ["CALORIE", "BALANCED_ROUTINE"], required: true },
    diaryCompletedAt: { type: Date, default: null },
    diaryCompleteness: { type: Number, min: 0, max: 1, default: 0 },
    energyRecordedKcal: { type: Number, min: 0, default: null },
    energyTargetKcal: { type: Number, min: 0, default: null },
    nutritionQualified: { type: Boolean, default: false },
    workoutQualified: { type: Boolean, default: false },
    approvedRestOrRecovery: { type: Boolean, default: false },
    wellnessCheckInCompleted: { type: Boolean, default: false },
    qualified: { type: Boolean, default: false },
    evaluationStatus: { type: String, enum: ["PENDING", "FINALIZED", "REOPENED"], default: "PENDING" },
    finalizedAt: { type: Date, default: null },
    inputRevision: { type: Number, required: true },
    audit: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, strict: "throw" },
);
dailyAdherenceSchema.index({ userId: 1, localDate: 1 }, { unique: true });
dailyAdherenceSchema.index({ userId: 1, evaluationStatus: 1, localDate: 1 });

const userStreakSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, unique: true },
    currentStreak: { type: Number, min: 0, default: 0 },
    longestStreak: { type: Number, min: 0, default: 0 },
    lastQualifyingDate: { type: String, default: null },
    lastEvaluatedDate: { type: String, default: null },
  },
  { timestamps: true, strict: "throw" },
);

const subscriptionRewardSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    stripeCustomerId: { type: String, required: true },
    stripeSubscriptionId: { type: String, required: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    eligibleDayCount: { type: Number, min: 0, required: true },
    successfulDayCount: { type: Number, min: 0, required: true },
    adherencePercentage: { type: Number, min: 0, max: 100, required: true },
    requiredSuccessfulDays: { type: Number, min: 0, required: true },
    policyVersion: { type: String, required: true },
    rewardPercentage: { type: Number, min: 0, max: 100, required: true },
    status: {
      type: String,
      enum: ["IN_PROGRESS", "EARNED", "APPLICATION_PENDING", "APPLIED", "REDEEMED", "FAILED", "EXPIRED", "NOT_ELIGIBLE"],
      required: true,
    },
    idempotencyKey: { type: String, required: true, unique: true },
    stripeDiscountId: { type: String, default: null },
    targetInvoiceId: { type: String, default: null },
    targetRenewalAt: { type: Date, default: null },
    confirmedInvoiceAmountMinor: { type: Number, min: 0, default: null },
    appliedAt: { type: Date, default: null },
    redeemedAt: { type: Date, default: null },
    acknowledgedAt: { type: Date, default: null },
    failureCode: { type: String, default: null },
    attemptCount: { type: Number, min: 0, default: 0 },
    nextEligibleAttemptAt: { type: Date, default: null },
    leaseExpiresAt: { type: Date, default: null },
  },
  { timestamps: true, strict: "throw" },
);
subscriptionRewardSchema.index({ stripeSubscriptionId: 1, periodStart: 1, periodEnd: 1 }, { unique: true });
subscriptionRewardSchema.index({ status: 1, nextEligibleAttemptAt: 1, leaseExpiresAt: 1 });

export const EmailVerificationToken = getModel("EmailVerificationToken", emailVerificationTokenSchema);
export const DailyAdherence = getModel("DailyAdherence", dailyAdherenceSchema);
export const UserStreak = getModel("UserStreak", userStreakSchema);
export const SubscriptionReward = getModel("SubscriptionReward", subscriptionRewardSchema);
