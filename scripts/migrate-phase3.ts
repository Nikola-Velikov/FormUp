import { loadEnvConfig } from "@next/env";
import { connectToDatabase } from "../server/db/mongoose";
import { NotificationModel, Subscription, UserPreferences, WorkoutSessionModel } from "../server/db/models";

loadEnvConfig(process.cwd());

async function migrate() {
  await connectToDatabase();
  const [subscriptions, preferences, notifications] = await Promise.all([
    Subscription.updateMany(
      { currency: { $exists: false } },
      { $set: { currency: "eur", trialEligible: true, trialConsumed: false } },
    ),
    UserPreferences.updateMany(
      { calorieTrackingEnabled: { $exists: false } },
      { $set: { calorieTrackingEnabled: true } },
    ),
    NotificationModel.updateMany({ deduplicationKey: null }, { $unset: { deduplicationKey: "" } }),
  ]);
  await Promise.all([
    Subscription.syncIndexes(),
    UserPreferences.syncIndexes(),
    NotificationModel.syncIndexes(),
    WorkoutSessionModel.syncIndexes(),
  ]);
  console.log({ subscriptions: subscriptions.modifiedCount, preferences: preferences.modifiedCount, notifications: notifications.modifiedCount });
  process.exit(0);
}

migrate().catch((error) => {
  console.error(error);
  process.exit(1);
});
