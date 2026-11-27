import "server-only";
import { Types } from "mongoose";
import {
  AdaptiveAnalysis,
  AiUsage,
  CheckoutAttempt,
  CustomFood,
  DailyPlan,
  Favorite,
  FoodImageJob,
  FoodRecommendation,
  FoodScan,
  MealModel,
  MeasurementModel,
  NotificationModel,
  NutritionPlan,
  OnboardingDraft,
  PasswordReset,
  PersonalRecord,
  PlanAdjustmentModel,
  PrivateFile,
  RecoveryCheckIn,
  ReportModel,
  Session,
  Subscription,
  User,
  UserPreferences,
  UserProfile,
  UserSettings,
  WaterLog,
  WorkoutPlanModel,
  WorkoutSessionModel,
} from "@/server/db/models";
import { deletePrivateImage } from "@/server/storage/gridfs";
import { cancelSubscriptionForAccountDeletion } from "@/server/services/stripe-service";
import { getEnv } from "@/server/config/env";

const ownedCollections = {
  profile: UserProfile,
  preferences: UserPreferences,
  settings: UserSettings,
  subscription: Subscription,
  meals: MealModel,
  foodScans: FoodScan,
  customFoods: CustomFood,
  favorites: Favorite,
  water: WaterLog,
  nutritionPlans: NutritionPlan,
  recommendations: FoodRecommendation,
  workoutPlans: WorkoutPlanModel,
  workoutSessions: WorkoutSessionModel,
  personalRecords: PersonalRecord,
  recovery: RecoveryCheckIn,
  measurements: MeasurementModel,
  dailyPlans: DailyPlan,
  adaptiveAnalyses: AdaptiveAnalysis,
  planAdjustments: PlanAdjustmentModel,
  reports: ReportModel,
  notifications: NotificationModel,
} as const;

export async function exportAccountData(userId: Types.ObjectId) {
  const user = await User.findById(userId).lean();
  const entries = await Promise.all(
    Object.entries(ownedCollections).map(async ([key, model]) => [key, await model.find({ userId }).lean()] as const),
  );
  return {
    exportedAt: new Date().toISOString(),
    formatVersion: 1,
    account: user,
    ...Object.fromEntries(entries),
  };
}

export async function permanentlyDeleteAccount(userId: Types.ObjectId) {
  await User.updateOne({ _id: userId }, { $set: { status: "PENDING_DELETION" } });
  if (getEnv().STRIPE_SECRET_KEY) await cancelSubscriptionForAccountDeletion(userId);
  const files = await PrivateFile.find({ ownerId: userId }).select("_id").lean();
  for (const file of files) {
    await deletePrivateImage(file._id.toString(), userId);
  }
  await Promise.all([
    ...Object.values(ownedCollections).map((model) => model.deleteMany({ userId })),
    Session.deleteMany({ userId }),
    PasswordReset.deleteMany({ userId }),
    CheckoutAttempt.deleteMany({ userId }),
    OnboardingDraft.deleteMany({ userId }),
    AiUsage.deleteMany({ userId }),
  ]);
  // Image jobs and generated images are shared by content signature and contain no personal identifiers.
  await FoodImageJob.updateMany({ workerId: userId.toHexString() }, { $set: { workerId: null } });
  await User.deleteOne({ _id: userId });
}
