import "server-only";
import { randomUUID } from "node:crypto";
import { getEnv, requireEnv } from "@/server/config/env";
import { imageCacheKey, buildImageSignature, type ImageSignatureInput } from "@/server/domain/image-signature";
import { AiUsage, FoodImageJob, GeneratedFoodImage } from "@/server/db/models";
import { connectToDatabase } from "@/server/db/mongoose";
import { FOOD_IMAGE_STYLE, promptVersions } from "@/server/ai/prompts";
import { generateImage } from "@/server/ai/gemini";
import { storeGeneratedImage } from "@/server/storage/gridfs";

export async function resolveFoodImage(input: ImageSignatureInput & { mealNameBg: string; visualDescription: string }) {
  await connectToDatabase();
  const cacheKey = imageCacheKey(input);
  const existing = await GeneratedFoodImage.findOne({ cacheKey });
  if (existing) {
    await GeneratedFoodImage.updateOne({ _id: existing._id }, { $inc: { usageCount: 1 }, $set: { lastAccessedAt: new Date() } });
    return existing;
  }
  const env = getEnv();
  const status = env.AI_IMAGE_GENERATION_ENABLED ? "QUEUED" : "DISABLED";
  const signature = buildImageSignature(input);
  const prompt = `${FOOD_IMAGE_STYLE}\nMeal: ${input.visualDescription}\nPreparation: ${input.preparation ?? "unspecified"}. Presentation: ${input.presentation}. Include only these ingredients: ${signature.ingredients.join(", ")}.`;
  const image = await GeneratedFoodImage.create({
    cacheKey,
    normalizedSignature: signature,
    ingredientIds: input.ingredients.map((item) => item.id).filter(Boolean),
    normalizedIngredientNames: signature.ingredients,
    preparationMethod: input.preparation ?? null,
    visualComposition: input.visualDescription,
    presentationCategory: input.presentation,
    model: getEnv().GEMINI_IMAGE_MODEL ?? "UNCONFIGURED",
    promptVersion: promptVersions.foodImage,
    generationPrompt: prompt,
    status,
    altBg: `Илюстративно изображение на ${input.mealNameBg}, генерирано с изкуствен интелект.`,
  });
  if (status === "QUEUED") {
    await FoodImageJob.updateOne(
      { cacheKey },
      {
        $setOnInsert: {
          generatedImageId: image._id,
          sanitizedMealDescription: input.visualDescription,
          ingredientSignature: signature.ingredients,
          model: requireEnv("GEMINI_IMAGE_MODEL"),
          promptVersion: promptVersions.foodImage,
        },
      },
      { upsert: true },
    );
  }
  return image;
}

export async function processNextFoodImageJob(workerId = randomUUID()) {
  await connectToDatabase();
  const env = getEnv();
  await FoodImageJob.updateMany(
    { status: "PROCESSING", leaseExpiresAt: { $lte: new Date() } },
    { $set: { status: "QUEUED", workerId: null, leaseExpiresAt: null, errorCode: "LEASE_EXPIRED" } },
  );
  const processingCount = await FoodImageJob.countDocuments({ status: "PROCESSING", leaseExpiresAt: { $gt: new Date() } });
  if (processingCount >= env.AI_IMAGE_MAX_CONCURRENT_JOBS) return null;
  const now = new Date();
  const job = await FoodImageJob.findOneAndUpdate(
    {
      status: { $in: ["QUEUED", "FAILED"] },
      nextEligibleAttemptAt: { $lte: now },
      attemptCount: { $lt: 3 },
      $or: [{ leaseExpiresAt: null }, { leaseExpiresAt: { $lte: now } }],
    },
    {
      $set: { status: "PROCESSING", workerId, processingStartedAt: now, leaseExpiresAt: new Date(Date.now() + 2 * 60 * 1000) },
      $inc: { attemptCount: 1 },
    },
    { returnDocument: "after", sort: { createdAt: 1 } },
  );
  if (!job) return null;
  const image = await GeneratedFoodImage.findById(job.generatedImageId).select("+generationPrompt");
  if (!image) {
    await FoodImageJob.updateOne({ _id: job._id }, { $set: { status: "FAILED", errorCode: "IMAGE_RECORD_MISSING" } });
    return null;
  }
  const usage = await AiUsage.create({
    operationType: "FOOD_IMAGE_GENERATION",
    requestId: randomUUID(),
    model: job.model,
    promptVersion: job.promptVersion,
    status: "PROCESSING",
  });
  try {
    const generated = await generateImage(image.generationPrompt);
    const stored = await storeGeneratedImage(generated, image.cacheKey);
    await GeneratedFoodImage.updateOne(
      { _id: image._id },
      {
        $set: {
          status: "READY",
          ...stored,
          lastSuccessfulGenerationAt: new Date(),
          errorCode: null,
        },
      },
    );
    await FoodImageJob.updateOne({ _id: job._id }, { $set: { status: "COMPLETED", completedAt: new Date(), leaseExpiresAt: null } });
    await AiUsage.updateOne({ _id: usage._id }, { $set: { status: "COMPLETED", completedAt: new Date() } });
    return image._id;
  } catch (error) {
    const terminal = job.attemptCount >= job.maxAttempts;
    const backoffMinutes = Math.min(60, 2 ** job.attemptCount);
    await FoodImageJob.updateOne(
      { _id: job._id },
      {
        $set: {
          status: terminal ? "FAILED" : "QUEUED",
          nextEligibleAttemptAt: new Date(Date.now() + backoffMinutes * 60_000),
          leaseExpiresAt: null,
          errorCode: "GENERATION_FAILED",
        },
      },
    );
    if (terminal) await GeneratedFoodImage.updateOne({ _id: image._id }, { $set: { status: "FAILED", errorCode: "GENERATION_FAILED" } });
    await AiUsage.updateOne({ _id: usage._id }, { $set: { status: "FAILED", completedAt: new Date(), errorCategory: "GENERATION_FAILED" } });
    throw error;
  }
}
