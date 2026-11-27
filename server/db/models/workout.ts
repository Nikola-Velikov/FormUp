import { Schema, Types } from "mongoose";
import { getModel } from "../model";

const exerciseSchema = new Schema(
  {
    exerciseId: { type: String, required: true, unique: true },
    nameBg: { type: String, required: true },
    nameEn: { type: String, default: null },
    aliases: { type: [String], default: [] },
    descriptionBg: { type: String, required: true },
    instructionsBg: { type: [String], default: [] },
    primaryMuscles: { type: [String], required: true },
    secondaryMuscles: { type: [String], default: [] },
    equipment: { type: [String], default: [] },
    difficulty: { type: String, required: true },
    exerciseType: { type: String, enum: ["WEIGHTED", "BODYWEIGHT", "ASSISTED", "TIMED", "DISTANCE", "CARDIO"], required: true },
    measurementType: { type: String, enum: ["WEIGHT_REPS", "REPS", "TIME", "DISTANCE_TIME"], required: true },
    demonstrationReference: { type: String, default: null },
    alternatives: { type: [String], default: [] },
    safetyGuidanceBg: { type: [String], default: [] },
  },
  { timestamps: true, strict: "throw" },
);
exerciseSchema.index({ nameBg: "text", nameEn: "text", aliases: "text" });

const prescribedExerciseSchema = new Schema(
  {
    exerciseId: { type: String, required: true },
    nameBg: { type: String, default: null },
    instructionsBg: { type: [String], default: [] },
    targetMuscles: { type: [String], default: [] },
    measurementType: { type: String, enum: ["WEIGHT_REPS", "REPS", "TIME", "DISTANCE_TIME"], default: "REPS" },
    sets: { type: Number, required: true, min: 1, max: 20 },
    repetitions: { type: String, required: true },
    restSeconds: { type: Number, required: true, min: 0, max: 1800 },
    suggestedIntensity: { type: String, default: null },
    suggestedWeightKg: { type: Number, default: null },
    alternatives: { type: [String], default: [] },
  },
  { _id: true, strict: "throw" },
);

const workoutDaySchema = new Schema(
  {
    dayOfWeek: { type: Number, required: true, min: 1, max: 7 },
    nameBg: { type: String, required: true },
    recoveryDay: { type: Boolean, default: false },
    estimatedDurationMinutes: { type: Number, min: 0, max: 300, required: true },
    targetMuscles: { type: [String], default: [] },
    warmupGuidanceBg: { type: [String], default: [] },
    exercises: { type: [prescribedExerciseSchema], default: [] },
  },
  { _id: true, strict: "throw" },
);

const workoutPlanSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    nameBg: { type: String, required: true },
    version: { type: Number, required: true, min: 1 },
    objectiveBg: { type: String, required: true },
    effectiveDate: { type: String, required: true },
    days: { type: [workoutDaySchema], default: [] },
    status: { type: String, enum: ["DRAFT", "ACTIVE", "SUPERSEDED"], default: "DRAFT" },
    previousPlanId: { type: Types.ObjectId, ref: "WorkoutPlan", default: null },
    generationSource: { type: String, enum: ["GEMINI", "DETERMINISTIC", "USER"], default: "GEMINI" },
    sourceDataRevision: { type: Number, required: true, default: 1 },
    model: { type: String, default: null },
    promptVersion: { type: String, default: null },
  },
  { timestamps: true, strict: "throw" },
);
workoutPlanSchema.index({ userId: 1, version: 1 }, { unique: true });

const performedSetSchema = new Schema(
  {
    setNumber: { type: Number, required: true, min: 1 },
    weightKg: { type: Number, default: null, min: 0 },
    repetitions: { type: Number, default: null, min: 0 },
    durationSeconds: { type: Number, default: null, min: 0 },
    distanceMeters: { type: Number, default: null, min: 0 },
    assistanceKg: { type: Number, default: null, min: 0 },
    addedResistanceKg: { type: Number, default: null, min: 0 },
    completed: { type: Boolean, default: false },
    difficulty: { type: Number, min: 1, max: 10, default: null },
    repetitionsInReserve: { type: Number, min: 0, max: 10, default: null },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: true, strict: "throw" },
);

const performedExerciseSchema = new Schema(
  {
    exerciseId: { type: String, required: true },
    prescriptionSnapshot: { type: prescribedExerciseSchema, required: true },
    sets: { type: [performedSetSchema], default: [] },
    skipped: { type: Boolean, default: false },
    replacementExerciseId: { type: String, default: null },
    notes: { type: String, maxlength: 2000, default: null },
  },
  { _id: true, strict: "throw" },
);

const restTimerSchema = new Schema(
  {
    status: { type: String, enum: ["RUNNING", "PAUSED"], required: true },
    exerciseIndex: { type: Number, required: true, min: 0 },
    setNumber: { type: Number, required: true, min: 1 },
    endsAt: { type: Date, default: null },
    remainingSeconds: { type: Number, required: true, min: 0, max: 3600 },
  },
  { _id: false, strict: "throw" },
);

const workoutSessionSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    workoutPlanId: { type: Types.ObjectId, ref: "WorkoutPlan", default: null },
    dailyPlanId: { type: Types.ObjectId, ref: "DailyPlan", default: null },
    workoutDayId: { type: Types.ObjectId, default: null },
    workoutNameBg: { type: String, maxlength: 200, default: "Тренировъчна сесия" },
    localDate: { type: String, required: true, index: true },
    timeZone: { type: String, default: "Europe/Sofia" },
    status: { type: String, enum: ["ACTIVE", "PAUSED", "COMPLETED", "ABANDONED"], default: "ACTIVE" },
    startedAt: { type: Date, required: true, default: Date.now },
    endedAt: { type: Date, default: null },
    pausedAt: { type: Date, default: null },
    pausedDurationSeconds: { type: Number, default: 0 },
    activeSessionKey: { type: String, default: undefined },
    exercises: { type: [performedExerciseSchema], default: [] },
    restTimer: { type: restTimerSchema, default: null },
    notes: { type: String, maxlength: 3000, default: null },
    summary: { type: Schema.Types.Mixed, default: null },
    completionKey: { type: String },
  },
  { timestamps: true, strict: "throw" },
);
workoutSessionSchema.index({ userId: 1, localDate: 1 });
workoutSessionSchema.index(
  { activeSessionKey: 1 },
  { unique: true, partialFilterExpression: { activeSessionKey: { $type: "string" } } },
);
workoutSessionSchema.index(
  { userId: 1, completionKey: 1 },
  { unique: true, partialFilterExpression: { completionKey: { $type: "string" } } },
);

const personalRecordSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    exerciseId: { type: String, required: true },
    recordType: { type: String, enum: ["WEIGHT", "REPETITIONS", "VOLUME", "DURATION", "DISTANCE", "ESTIMATED_1RM"], required: true },
    value: { type: Number, required: true },
    unit: { type: String, required: true },
    sessionId: { type: Types.ObjectId, ref: "WorkoutSession", required: true },
    setId: { type: Types.ObjectId, default: null },
    achievedAt: { type: Date, required: true },
  },
  { timestamps: true, strict: "throw" },
);
personalRecordSchema.index({ userId: 1, exerciseId: 1, recordType: 1, achievedAt: -1 });

const recoveryCheckInSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    sessionId: { type: Types.ObjectId, ref: "WorkoutSession", default: null },
    localDate: { type: String, required: true },
    workoutDifficulty: { type: Number, min: 1, max: 10, default: null },
    energy: { type: Number, min: 1, max: 5, required: true },
    fatigue: { type: Number, min: 1, max: 5, required: true },
    muscleSoreness: { type: Number, min: 0, max: 5, required: true },
    discomfort: { type: String, maxlength: 1000, default: null },
    sleepHours: { type: Number, min: 0, max: 24, default: null },
  },
  { timestamps: true, strict: "throw" },
);

const measurementSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: ["WEIGHT", "WAIST", "CHEST", "ARM", "HIPS", "CUSTOM"], required: true },
    value: { type: Number, required: true },
    unit: { type: String, enum: ["kg", "cm", "lb", "in"], required: true },
    measuredAt: { type: Date, required: true },
    notes: { type: String, maxlength: 1000, default: null },
  },
  { timestamps: true, strict: "throw" },
);

export const ExerciseCatalog = getModel("ExerciseCatalog", exerciseSchema);
export const WorkoutPlanModel = getModel("WorkoutPlan", workoutPlanSchema);
export const WorkoutSessionModel = getModel("WorkoutSession", workoutSessionSchema);
export const PersonalRecord = getModel("PersonalRecord", personalRecordSchema);
export const RecoveryCheckIn = getModel("RecoveryCheckIn", recoveryCheckInSchema);
export const MeasurementModel = getModel("Measurement", measurementSchema);
