import { Schema, Types, type InferSchemaType } from "mongoose";
import { getModel } from "../model";

const userSchema = new Schema(
  {
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true },
    normalizedEmail: { type: String, required: true, trim: true, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    status: { type: String, enum: ["ACTIVE", "DISABLED", "PENDING_DELETION"], default: "ACTIVE" },
    role: { type: String, enum: ["USER", "ADMIN"], default: "USER" },
    emailVerifiedAt: { type: Date, default: null },
    pendingEmail: { type: String, lowercase: true, default: null },
    verificationRequiredSince: { type: Date, default: Date.now },
    termsAcceptedAt: { type: Date, default: null },
    privacyAcceptedAt: { type: Date, default: null },
    onboardingCompletedAt: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    dataRevision: { type: Number, default: 1 },
  },
  {
    timestamps: true,
    strict: "throw",
    toJSON: {
      transform: (_doc, ret) => {
        const safe = ret as Record<string, unknown>;
        delete safe.passwordHash;
        return safe;
      },
    },
  },
);
userSchema.index({ normalizedEmail: 1 }, { unique: true });

const sessionSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true },
    lastActivityAt: { type: Date, required: true, default: Date.now },
    revokedAt: { type: Date, default: null },
    userAgent: { type: String, maxlength: 500, default: null },
    ipHash: { type: String, default: null },
  },
  { timestamps: true, strict: "throw" },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ userId: 1, revokedAt: 1 });

const passwordResetSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true, strict: "throw" },
);
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const userProfileSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, unique: true },
    birthDate: { type: Date, default: null },
    sex: { type: String, enum: ["FEMALE", "MALE", "OTHER", "UNSPECIFIED"], default: "UNSPECIFIED" },
    heightCm: { type: Number, min: 80, max: 260, default: null },
    weightKg: { type: Number, min: 20, max: 500, default: null },
    activityLevel: { type: String, default: "MODERATE" },
    measurementSystem: { type: String, enum: ["METRIC", "IMPERIAL"], default: "METRIC" },
    timeZone: { type: String, default: "Europe/Sofia" },
    locale: { type: String, default: "bg-BG" },
    profileImageId: { type: Types.ObjectId, ref: "PrivateFile", default: null },
    isMinor: { type: Boolean, default: false },
    progressPhotosEligible: { type: Boolean, default: true },
  },
  { timestamps: true, strict: "throw" },
);

const userPreferencesSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, unique: true },
    primaryGoal: { type: String, default: null },
    secondaryGoals: { type: [String], default: [] },
    dietaryPatterns: { type: [String], default: [] },
    allergies: { type: [String], default: [] },
    intolerances: { type: [String], default: [] },
    dislikedFoods: { type: [String], default: [] },
    mealFrequency: { type: Number, min: 1, max: 8, default: 4 },
    eatingSchedule: { type: Map, of: String, default: {} },
    cookingPreferences: { type: [String], default: [] },
    nutritionPriorities: { type: [String], default: [] },
    calorieTrackingEnabled: { type: Boolean, default: true },
    trainingExperience: { type: String, default: "BEGINNER" },
    trainingEnvironment: { type: String, default: "GYM" },
    equipment: { type: [String], default: [] },
    trainingDays: { type: [Number], default: [] },
    preferredDurationMinutes: { type: Number, min: 10, max: 240, default: 45 },
    targetMuscleGroups: { type: [String], default: [] },
    preferredExerciseTypes: { type: [String], default: [] },
    exercisesToAvoid: { type: [String], default: [] },
    physicalLimitations: { type: [String], default: [] },
  },
  { timestamps: true, strict: "throw" },
);

const settingsSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, unique: true },
    theme: { type: String, enum: ["LIGHT", "DARK", "SYSTEM"], default: "SYSTEM" },
    locale: { type: String, default: "bg-BG" },
    timeZone: { type: String, default: "Europe/Sofia" },
    measurementSystem: { type: String, enum: ["METRIC", "IMPERIAL"], default: "METRIC" },
    notificationPreferences: { type: Map, of: Boolean, default: {} },
    privacyPreferences: { type: Map, of: Boolean, default: {} },
    reminderPreferences: { type: Map, of: String, default: {} },
  },
  { timestamps: true, strict: "throw" },
);

const onboardingDraftSchema = new Schema(
  {
    provisionalIdHash: { type: String, required: true, unique: true, select: false },
    userId: { type: Types.ObjectId, ref: "User", default: null, index: true },
    completedSteps: { type: [Number], default: [] },
    answers: { type: Schema.Types.Mixed, default: {} },
    preview: { type: Schema.Types.Mixed, default: null },
    expiresAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true, strict: "throw" },
);
onboardingDraftSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const subscriptionSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, unique: true },
    stripeCustomerId: { type: String },
    stripeSubscriptionId: { type: String },
    stripePriceId: { type: String, default: null },
    plan: { type: String, enum: ["MONTHLY", "YEARLY", "NONE"], default: "NONE" },
    status: { type: String, default: "INACTIVE" },
    billingInterval: { type: String, enum: ["MONTH", "YEAR", null], default: null },
    currentPeriodStart: { type: Date, default: null },
    currentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, default: false },
    entitlementActive: { type: Boolean, default: false },
    lastVerifiedEventAt: { type: Date, default: null },
    currency: { type: String, enum: ["eur"], default: "eur" },
    standardPriceMinor: { type: Number, min: 0, default: null },
    trialEligible: { type: Boolean, default: true },
    trialConsumed: { type: Boolean, default: false },
    trialStart: { type: Date, default: null },
    trialEnd: { type: Date, default: null },
    nextPaymentAt: { type: Date, default: null },
    upcomingInvoiceAmountMinor: { type: Number, min: 0, default: null },
    upcomingInvoiceId: { type: String, default: null },
    latestInvoiceStatus: { type: String, default: null },
    activeRewardId: { type: Types.ObjectId, ref: "SubscriptionReward", default: null },
  },
  { timestamps: true, strict: "throw" },
);
subscriptionSchema.index(
  { stripeCustomerId: 1 },
  { unique: true, partialFilterExpression: { stripeCustomerId: { $type: "string" } } },
);
subscriptionSchema.index(
  { stripeSubscriptionId: 1 },
  { unique: true, partialFilterExpression: { stripeSubscriptionId: { $type: "string" } } },
);

const checkoutAttemptSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", default: null, index: true },
    onboardingDraftId: { type: Types.ObjectId, ref: "OnboardingDraft", default: null },
    stripeCheckoutSessionId: { type: String, required: true, unique: true },
    selectedPlan: { type: String, enum: ["MONTHLY", "YEARLY"], required: true },
    stripePriceId: { type: String, required: true },
    currency: { type: String, enum: ["eur"], required: true },
    amountMinor: { type: Number, min: 0, required: true },
    trialRequested: { type: Boolean, default: false },
    status: { type: String, enum: ["OPEN", "COMPLETE", "EXPIRED"], default: "OPEN" },
    expiresAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
    associatedAt: { type: Date, default: null },
  },
  { timestamps: true, strict: "throw" },
);
checkoutAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const stripeWebhookEventSchema = new Schema(
  {
    eventId: { type: String, required: true, unique: true },
    type: { type: String, required: true },
    status: { type: String, enum: ["PROCESSING", "PROCESSED", "FAILED"], default: "PROCESSING" },
    processedAt: { type: Date, default: null },
    errorCode: { type: String, default: null },
  },
  { timestamps: true, strict: "throw" },
);

export type UserDocument = InferSchemaType<typeof userSchema>;
export const User = getModel("User", userSchema);
export const Session = getModel("Session", sessionSchema);
export const PasswordReset = getModel("PasswordReset", passwordResetSchema);
export const UserProfile = getModel("UserProfile", userProfileSchema);
export const UserPreferences = getModel("UserPreferences", userPreferencesSchema);
export const UserSettings = getModel("UserSettings", settingsSchema);
export const OnboardingDraft = getModel("OnboardingDraft", onboardingDraftSchema);
export const Subscription = getModel("Subscription", subscriptionSchema);
export const CheckoutAttempt = getModel("CheckoutAttempt", checkoutAttemptSchema);
export const StripeWebhookEvent = getModel("StripeWebhookEvent", stripeWebhookEventSchema);
