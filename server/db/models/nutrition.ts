import { Schema, Types } from "mongoose";
import { getModel } from "../model";
import { ingredientSnapshotSchema, nutrientValueSchema, nutritionTargetsSchema } from "./shared";

const nutrientDefinitionSchema = new Schema(
  {
    nutrientId: { type: String, required: true, unique: true },
    nameBg: { type: String, required: true },
    nameEn: { type: String, default: null },
    category: { type: String, enum: ["ENERGY", "MACRONUTRIENT", "VITAMIN", "MINERAL", "OTHER"], required: true },
    unit: { type: String, required: true },
    descriptionBg: { type: String, required: true },
    foodSourcesBg: { type: [String], default: [] },
    referenceInfo: { type: Schema.Types.Mixed, default: {} },
    upperLimitInfo: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true, strict: "throw" },
);

const foodCatalogSchema = new Schema(
  {
    foodId: { type: String, required: true, unique: true },
    nameBg: { type: String, required: true },
    nameEn: { type: String, default: null },
    aliases: { type: [String], default: [] },
    searchAliases: { type: [String], default: [] },
    category: { type: String, required: true },
    preparation: { type: String, default: null },
    standardQuantity: { value: { type: Number, required: true }, unit: { type: String, required: true } },
    nutrients: { type: [nutrientValueSchema], default: [] },
    dataSource: { type: String, required: true },
    sourceIdentifier: { type: String, default: null },
    estimated: { type: Boolean, default: false },
    dataQuality: { type: String, enum: ["VERIFIED", "IMPORTED", "ESTIMATED", "INCOMPLETE"], default: "INCOMPLETE" },
    barcode: { type: String, default: null, index: true, sparse: true },
    generatedImageId: { type: Types.ObjectId, ref: "GeneratedFoodImage", default: null },
  },
  { timestamps: true, strict: "throw" },
);
foodCatalogSchema.index({ nameBg: "text", nameEn: "text", aliases: "text", searchAliases: "text" });

const customFoodSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    nameBg: { type: String, required: true },
    servingSize: { type: Number, required: true, min: 0 },
    servingUnit: { type: String, required: true },
    nutrients: { type: [nutrientValueSchema], default: [] },
    notes: { type: String, maxlength: 2000, default: null },
    privateImageId: { type: Types.ObjectId, ref: "PrivateFile", default: null },
  },
  { timestamps: true, strict: "throw" },
);
customFoodSchema.index({ userId: 1, createdAt: -1 });

const foodScanSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    privateImageId: { type: Types.ObjectId, ref: "PrivateFile", required: true },
    status: { type: String, enum: ["UPLOADED", "PROCESSING", "READY", "FAILED", "NOT_FOOD", "CONFIRMING", "CONFIRMED"], default: "UPLOADED" },
    mealNameBg: { type: String, default: null },
    ingredients: { type: [ingredientSnapshotSchema], default: [] },
    uncertainty: { type: Schema.Types.Mixed, default: null },
    structuredResult: { type: Schema.Types.Mixed, default: null },
    model: { type: String, default: null },
    promptVersion: { type: String, default: null },
    errorCode: { type: String, default: null },
    errorMessageBg: { type: String, default: null },
  },
  { timestamps: true, strict: "throw" },
);

const mealSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    mealId: { type: String, required: true },
    nameBg: { type: String, required: true },
    category: { type: String, enum: ["BREAKFAST", "LUNCH", "DINNER", "SNACK"], required: true },
    consumedAt: { type: Date, required: true },
    localDate: { type: String, required: true, index: true },
    timeZone: { type: String, default: "Europe/Sofia" },
    foodScanId: { type: Types.ObjectId, ref: "FoodScan", default: null },
    privateImageId: { type: Types.ObjectId, ref: "PrivateFile", default: null },
    illustrativeImageId: { type: Types.ObjectId, ref: "GeneratedFoodImage", default: null },
    ingredients: { type: [ingredientSnapshotSchema], default: [] },
    totalNutrients: { type: [nutrientValueSchema], default: [] },
    dataCompleteness: { type: Number, min: 0, max: 1, default: 0 },
    corrections: { type: [Schema.Types.Mixed], default: [] },
    notes: { type: String, maxlength: 2000, default: null },
    originatingPlannedMealId: { type: String, default: null },
  },
  { timestamps: true, strict: "throw" },
);
mealSchema.index({ userId: 1, mealId: 1 }, { unique: true });
mealSchema.index({ userId: 1, localDate: 1, consumedAt: 1 });
mealSchema.index(
  { userId: 1, foodScanId: 1 },
  { unique: true, partialFilterExpression: { foodScanId: { $type: "objectId" } } },
);

const favoriteSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, enum: ["FOOD", "MEAL"], required: true },
    referenceId: { type: String, required: true },
    snapshot: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true, strict: "throw" },
);
favoriteSchema.index({ userId: 1, kind: 1, referenceId: 1 }, { unique: true });

const waterLogSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    amountMl: { type: Number, required: true, min: 1, max: 5000 },
    recordedAt: { type: Date, required: true, default: Date.now },
    localDate: { type: String, required: true, index: true },
    timeZone: { type: String, default: "Europe/Sofia" },
  },
  { timestamps: true, strict: "throw" },
);

const nutritionPlanSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    effectiveDate: { type: String, required: true },
    targets: { type: nutritionTargetsSchema, required: true },
    priorities: { type: [String], default: [] },
    recommendationIds: { type: [Types.ObjectId], ref: "FoodRecommendation", default: [] },
    generationSource: { type: String, enum: ["DETERMINISTIC", "GEMINI", "USER", "COMBINED"], required: true },
    status: { type: String, enum: ["DRAFT", "ACTIVE", "SUPERSEDED"], default: "DRAFT" },
    previousPlanId: { type: Types.ObjectId, ref: "NutritionPlan", default: null },
  },
  { timestamps: true, strict: "throw" },
);
nutritionPlanSchema.index({ userId: 1, version: 1 }, { unique: true });
nutritionPlanSchema.index({ userId: 1, status: 1 });

const foodRecommendationSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: ["IMPROVE_MEAL", "NEXT_MEAL", "DAILY", "NUTRIENT", "FUTURE_MEAL"], required: true },
    localDate: { type: String, default: null, index: true },
    mealId: { type: Types.ObjectId, ref: "Meal", default: null },
    nameBg: { type: String, required: true },
    ingredients: { type: [ingredientSnapshotSchema], default: [] },
    suggestedPortion: { type: String, default: null },
    nutritionalContribution: { type: [nutrientValueSchema], default: [] },
    explanationBg: { type: String, required: true },
    relevantNutrients: { type: [String], default: [] },
    status: { type: String, enum: ["ACTIVE", "SAVED", "DISMISSED", "EXPIRED"], default: "ACTIVE" },
    generatedImageId: { type: Types.ObjectId, ref: "GeneratedFoodImage", default: null },
    imageStatus: { type: String, default: "NOT_REQUESTED" },
    expiresAt: { type: Date, default: null },
    aiMetadata: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true, strict: "throw" },
);

export const NutrientDefinition = getModel("NutrientDefinition", nutrientDefinitionSchema);
export const FoodCatalog = getModel("FoodCatalog", foodCatalogSchema);
export const CustomFood = getModel("CustomFood", customFoodSchema);
export const FoodScan = getModel("FoodScan", foodScanSchema);
export const MealModel = getModel("Meal", mealSchema);
export const Favorite = getModel("Favorite", favoriteSchema);
export const WaterLog = getModel("WaterLog", waterLogSchema);
export const NutritionPlan = getModel("NutritionPlan", nutritionPlanSchema);
export const FoodRecommendation = getModel("FoodRecommendation", foodRecommendationSchema);
