import { Schema, Types } from "mongoose";
import { getModel } from "../model";
import {
  imageStatusValues,
  ingredientSnapshotSchema,
  nutrientValueSchema,
  nutritionTargetsSchema,
  planningStatusValues,
  processingStatusValues,
} from "./shared";

const plannedMealSchema = new Schema(
  {
    plannedMealId: { type: String, required: true },
    category: { type: String, enum: ["BREAKFAST", "LUNCH", "DINNER", "SNACK"], required: true },
    nameBg: { type: String, required: true },
    ingredients: { type: [ingredientSnapshotSchema], default: [] },
    suggestedPortion: { type: String, required: true },
    preparationBg: { type: String, default: null },
    estimatedNutrients: { type: [nutrientValueSchema], default: [] },
    relevantNutrients: { type: [String], default: [] },
    explanationBg: { type: String, required: true },
    generatedImageId: { type: Types.ObjectId, ref: "GeneratedFoodImage", default: null },
    imageCacheKey: { type: String, default: null },
    imageStatus: { type: String, enum: imageStatusValues, default: "NOT_REQUESTED" },
    imageAltBg: { type: String, default: null },
    userSelectionState: { type: String, enum: ["DEFAULT", "REPLACED", "LOCKED", "DISMISSED"], default: "DEFAULT" },
  },
  { _id: true, strict: "throw" },
);

const plannedWorkoutSchema = new Schema(
  {
    workoutId: { type: String, required: true },
    nameBg: { type: String, required: true },
    recoveryDay: { type: Boolean, default: false },
    targetMuscles: { type: [String], default: [] },
    estimatedDurationMinutes: { type: Number, min: 0, max: 300, required: true },
    exercises: { type: [Schema.Types.Mixed], default: [] },
    warmupGuidanceBg: { type: [String], default: [] },
    recoveryConsiderationsBg: { type: [String], default: [] },
    baselineWorkoutId: { type: Types.ObjectId, ref: "WorkoutPlan", default: null },
    adaptationExplanationBg: { type: String, default: null },
    pendingWorkloadChanges: { type: [Schema.Types.Mixed], default: [] },
  },
  { _id: false, strict: "throw" },
);

const dailyPlanSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    dailyPlanId: { type: String, required: true },
    localDate: { type: String, required: true },
    timeZone: { type: String, required: true, default: "Europe/Sofia" },
    version: { type: Number, required: true, min: 1 },
    active: { type: Boolean, default: true },
    baselineNutritionPlanId: { type: Types.ObjectId, ref: "NutritionPlan", default: null },
    baselineWorkoutPlanId: { type: Types.ObjectId, ref: "WorkoutPlan", default: null },
    planningStatus: { type: String, enum: planningStatusValues, required: true },
    processingStatus: { type: String, enum: processingStatusValues, default: "IDLE" },
    sourceDataRevision: { type: Number, required: true },
    sourceFingerprint: { type: String, required: true },
    sourceAnalysisId: { type: Types.ObjectId, ref: "AdaptiveAnalysis", default: null },
    plannedNutritionTargets: { type: nutritionTargetsSchema, required: true },
    nutritionalPriorities: { type: [String], default: [] },
    suggestedMeals: { type: [plannedMealSchema], default: [] },
    plannedWorkout: { type: plannedWorkoutSchema, default: null },
    recoveryRecommendationsBg: { type: [String], default: [] },
    explanationBg: { type: String, required: true },
    pendingAdjustmentIds: { type: [Types.ObjectId], ref: "PlanAdjustment", default: [] },
    lastSuccessfulUpdateAt: { type: Date, default: null },
    lastGenerationAttemptAt: { type: Date, default: null },
    nextEligibleGenerationAt: { type: Date, default: null },
    previousDailyPlanId: { type: Types.ObjectId, ref: "DailyPlan", default: null },
  },
  { timestamps: true, strict: "throw" },
);
dailyPlanSchema.index({ userId: 1, localDate: 1, version: 1 }, { unique: true });
dailyPlanSchema.index({ userId: 1, localDate: 1, active: 1 }, { unique: true, partialFilterExpression: { active: true } });

const adaptiveAnalysisSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    analysisType: { type: String, required: true },
    sourceLocalDate: { type: String, required: true },
    targetLocalDate: { type: String, required: true },
    inputSummary: { type: Schema.Types.Mixed, required: true },
    sourceDataRevision: { type: Number, required: true },
    observations: { type: [Schema.Types.Mixed], default: [] },
    dataCompleteness: { type: Number, min: 0, max: 1, required: true },
    recommendations: { type: Schema.Types.Mixed, default: {} },
    nutritionAdjustments: { type: [Schema.Types.Mixed], default: [] },
    workoutAdjustments: { type: [Schema.Types.Mixed], default: [] },
    recoveryRecommendationsBg: { type: [String], default: [] },
    explanationBg: { type: String, required: true },
    model: { type: String, required: true },
    promptVersion: { type: String, required: true },
    status: { type: String, enum: ["PROCESSING", "COMPLETED", "FAILED", "STALE"], required: true },
  },
  { timestamps: true, strict: "throw" },
);

const planAdjustmentSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    adaptiveAnalysisId: { type: Types.ObjectId, ref: "AdaptiveAnalysis", required: true },
    dailyPlanId: { type: Types.ObjectId, ref: "DailyPlan", required: true },
    area: { type: String, enum: ["NUTRITION", "WORKOUT"], required: true },
    previousValues: { type: Schema.Types.Mixed, required: true },
    proposedValues: { type: Schema.Types.Mixed, required: true },
    explanationBg: { type: String, required: true },
    status: { type: String, enum: ["PENDING", "ACCEPTED", "REJECTED", "MODIFIED", "SUPERSEDED"], default: "PENDING" },
    userResponse: { type: Schema.Types.Mixed, default: null },
    acceptedAt: { type: Date, default: null },
    effectiveDate: { type: String, required: true },
  },
  { timestamps: true, strict: "throw" },
);

const reportSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: ["WEEKLY", "MONTHLY"], required: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    nutritionSummary: { type: Schema.Types.Mixed, default: {} },
    micronutrientSummary: { type: Schema.Types.Mixed, default: {} },
    workoutSummary: { type: Schema.Types.Mixed, default: {} },
    strengthSummary: { type: Schema.Types.Mixed, default: {} },
    recoverySummary: { type: Schema.Types.Mixed, default: {} },
    personalizationSummary: { type: Schema.Types.Mixed, default: {} },
    recommendationsBg: { type: [String], default: [] },
    dataCompleteness: { type: Number, min: 0, max: 1, required: true },
    generationMetadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, strict: "throw" },
);
reportSchema.index({ userId: 1, type: 1, startDate: 1, endDate: 1 }, { unique: true });

const notificationSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, required: true },
    titleBg: { type: String, required: true },
    messageBg: { type: String, required: true },
    relatedEntityType: { type: String, default: null },
    relatedEntityId: { type: String, default: null },
    relatedLocalDate: { type: String, default: null },
    readAt: { type: Date, default: null },
    scheduledAt: { type: Date, default: null },
    deduplicationKey: { type: String, default: undefined },
  },
  { timestamps: true, strict: "throw" },
);
notificationSchema.index(
  { userId: 1, deduplicationKey: 1 },
  { unique: true, partialFilterExpression: { deduplicationKey: { $type: "string" } } },
);

export const DailyPlan = getModel("DailyPlan", dailyPlanSchema);
export const AdaptiveAnalysis = getModel("AdaptiveAnalysis", adaptiveAnalysisSchema);
export const PlanAdjustmentModel = getModel("PlanAdjustment", planAdjustmentSchema);
export const ReportModel = getModel("Report", reportSchema);
export const NotificationModel = getModel("Notification", notificationSchema);
