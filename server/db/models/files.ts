import { Schema, Types } from "mongoose";
import { getModel } from "../model";
import { imageStatusValues } from "./shared";

const privateFileSchema = new Schema(
  {
    ownerId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    gridFsFileId: { type: Types.ObjectId, required: true, unique: true },
    kind: { type: String, enum: ["FOOD_UPLOAD", "PROGRESS_PHOTO", "PROFILE_PHOTO", "CUSTOM_FOOD"], required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    checksum: { type: String, required: true },
    localDate: { type: String, default: null },
    category: { type: String, default: null },
    notes: { type: String, maxlength: 1000, default: null },
  },
  { timestamps: true, strict: "throw" },
);

const generatedFoodImageSchema = new Schema(
  {
    cacheKey: { type: String, required: true, unique: true },
    normalizedSignature: { type: Schema.Types.Mixed, required: true },
    ingredientIds: { type: [String], default: [] },
    normalizedIngredientNames: { type: [String], default: [] },
    preparationMethod: { type: String, default: null },
    visualComposition: { type: String, required: true },
    presentationCategory: { type: String, required: true },
    model: { type: String, required: true },
    promptVersion: { type: String, required: true },
    generationPrompt: { type: String, required: true, select: false },
    gridFsFileId: { type: Types.ObjectId, default: null },
    mimeType: { type: String, default: null },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    size: { type: Number, default: null },
    checksum: { type: String, default: null },
    status: { type: String, enum: imageStatusValues, default: "QUEUED" },
    altBg: { type: String, required: true },
    aiGenerated: { type: Boolean, default: true },
    lastAccessedAt: { type: Date, default: null },
    lastSuccessfulGenerationAt: { type: Date, default: null },
    usageCount: { type: Number, default: 0 },
    estimatedCost: { type: Number, default: null },
    errorCode: { type: String, default: null },
  },
  { timestamps: true, strict: "throw" },
);

const foodImageJobSchema = new Schema(
  {
    cacheKey: { type: String, required: true, unique: true },
    generatedImageId: { type: Types.ObjectId, ref: "GeneratedFoodImage", required: true },
    sanitizedMealDescription: { type: String, required: true },
    ingredientSignature: { type: [String], required: true },
    status: { type: String, enum: ["QUEUED", "PROCESSING", "COMPLETED", "FAILED", "CANCELLED"], default: "QUEUED" },
    attemptCount: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    nextEligibleAttemptAt: { type: Date, default: Date.now },
    processingStartedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    leaseExpiresAt: { type: Date, default: null },
    workerId: { type: String, default: null },
    model: { type: String, required: true },
    promptVersion: { type: String, required: true },
    errorCode: { type: String, default: null },
  },
  { timestamps: true, strict: "throw" },
);
foodImageJobSchema.index({ status: 1, nextEligibleAttemptAt: 1, leaseExpiresAt: 1 });

const aiUsageSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", default: null, index: true },
    operationType: { type: String, required: true },
    requestId: { type: String, required: true, unique: true },
    targetDate: { type: String, default: null },
    model: { type: String, required: true },
    promptVersion: { type: String, required: true },
    status: { type: String, enum: ["PROCESSING", "COMPLETED", "FAILED"], required: true },
    inputRevision: { type: Number, default: null },
    completedAt: { type: Date, default: null },
    errorCategory: { type: String, default: null },
    inputTokens: { type: Number, default: null },
    outputTokens: { type: Number, default: null },
    estimatedCost: { type: Number, default: null },
  },
  { timestamps: true, strict: "throw" },
);
aiUsageSchema.index({ userId: 1, operationType: 1, createdAt: -1 });

const rateLimitSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    count: { type: Number, default: 1 },
    resetAt: { type: Date, required: true },
  },
  { timestamps: true, strict: "throw" },
);
rateLimitSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

export const PrivateFile = getModel("PrivateFile", privateFileSchema);
export const GeneratedFoodImage = getModel("GeneratedFoodImage", generatedFoodImageSchema);
export const FoodImageJob = getModel("FoodImageJob", foodImageJobSchema);
export const AiUsage = getModel("AiUsage", aiUsageSchema);
export const RateLimit = getModel("RateLimit", rateLimitSchema);
