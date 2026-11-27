import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";
import { DailyPlan, MealModel, NotificationModel, WorkoutPlanModel, WorkoutSessionModel } from "../server/db/models";

loadEnvConfig(process.cwd());

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required.");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8_000 });
  const models = [DailyPlan, MealModel, NotificationModel, WorkoutPlanModel, WorkoutSessionModel];
  for (const model of models) await model.createIndexes();
  const counts = await Promise.all(models.map((model) => model.estimatedDocumentCount()));
  console.log(`Audit indexes created safely. Checked ${models.length} collections with ${counts.reduce((sum, count) => sum + count, 0)} records.`);
  await mongoose.disconnect();
}

main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.message : "Audit migration failed.");
  await mongoose.disconnect();
  process.exitCode = 1;
});
