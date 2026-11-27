import { Schema } from "mongoose";

export const nutrientValueSchema = new Schema(
  {
    nutrientId: { type: String, required: true, trim: true },
    amount: { type: Number, default: null },
    unit: { type: String, required: true, trim: true },
    estimated: { type: Boolean, default: false },
    source: { type: String, default: null },
  },
  { _id: false, strict: "throw" },
);

export const ingredientSnapshotSchema = new Schema(
  {
    foodId: { type: String, default: null },
    nameBg: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, required: true },
    preparation: { type: String, default: null },
    nutrients: { type: [nutrientValueSchema], default: [] },
    dataSource: { type: String, default: null },
    estimated: { type: Boolean, default: false },
  },
  { _id: true, strict: "throw" },
);

export const nutritionTargetsSchema = new Schema(
  {
    energyKcal: { type: Number, default: null },
    proteinG: { type: Number, default: null },
    carbohydratesG: { type: Number, default: null },
    fatG: { type: Number, default: null },
    fiberG: { type: Number, default: null },
    waterMl: { type: Number, default: null },
    micronutrients: { type: [nutrientValueSchema], default: [] },
  },
  { _id: false, strict: "throw" },
);

export const imageStatusValues = [
  "NOT_REQUESTED",
  "QUEUED",
  "PROCESSING",
  "READY",
  "FAILED",
  "DISABLED",
] as const;

export const planningStatusValues = ["PRELIMINARY", "UPDATED", "INSUFFICIENT_DATA"] as const;
export const processingStatusValues = ["IDLE", "QUEUED", "PROCESSING", "FAILED"] as const;
