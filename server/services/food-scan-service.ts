import "server-only";
import { z } from "zod";
import { Types } from "mongoose";
import { fileTypeFromBuffer } from "file-type";
import { generateStructured } from "@/server/ai/gemini";
import { promptVersions } from "@/server/ai/prompts";
import { getEnv } from "@/server/config/env";
import { FoodScan, UserPreferences } from "@/server/db/models";
import { readPrivateImage, uploadPrivateImage } from "@/server/storage/gridfs";
import { ApiError } from "@/server/http/errors";

const scanResultSchema = z.object({
  isFood: z.boolean(),
  nonFoodReasonBg: z.string().min(1).max(300).nullable(),
  mealNameBg: z.string().min(1).max(200),
  confidence: z.number().min(0).max(1),
  ingredients: z.array(z.object({
    nameBg: z.string().min(1).max(200),
    quantity: z.number().nonnegative(),
    unit: z.string().min(1).max(30),
    preparation: z.string().max(120).nullable(),
    confidence: z.number().min(0).max(1),
    estimated: z.literal(true),
    nutrients: z.array(z.object({
      nutrientId: z.enum(["energy", "protein", "carbohydrates", "fat", "fiber"]),
      amount: z.number().nonnegative().nullable(),
      unit: z.string(),
      estimated: z.literal(true),
    })).max(5),
  })).max(12),
  uncertaintyBg: z.array(z.string().max(300)).max(10),
});

const scanJsonSchema = {
  type: "object",
  required: ["isFood", "nonFoodReasonBg", "mealNameBg", "confidence", "ingredients", "uncertaintyBg"],
  properties: {
    isFood: { type: "boolean" },
    nonFoodReasonBg: { type: "string", nullable: true },
    mealNameBg: { type: "string" },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    ingredients: {
      type: "array",
      items: {
        type: "object",
        required: ["nameBg", "quantity", "unit", "preparation", "confidence", "estimated", "nutrients"],
        properties: {
          nameBg: { type: "string" },
          quantity: { type: "number", minimum: 0 },
          unit: { type: "string" },
          preparation: { type: "string", nullable: true },
          confidence: { type: "number", minimum: 0, maximum: 1 },
          estimated: { type: "boolean" },
          nutrients: {
            type: "array",
            items: {
              type: "object",
              required: ["nutrientId", "amount", "unit", "estimated"],
              properties: {
              nutrientId: { type: "string", enum: ["energy", "protein", "carbohydrates", "fat", "fiber"] },
                amount: { type: "number", nullable: true },
                unit: { type: "string" },
                estimated: { type: "boolean" },
              },
            },
          },
        },
      },
    },
    uncertaintyBg: { type: "array", items: { type: "string" } },
  },
};

export async function scanFoodImage(userId: Types.ObjectId, image: File) {
  const input = Buffer.from(await image.arrayBuffer());
  const detectedType = await fileTypeFromBuffer(input);
  if (!detectedType || !["image/jpeg", "image/png", "image/webp"].includes(detectedType.mime)) {
    throw new ApiError(415, "INVALID_INPUT", "Поддържат се JPEG, PNG и WebP изображения.");
  }
  const stored = await uploadPrivateImage({ ownerId: userId, kind: "FOOD_UPLOAD", buffer: input });
  const scan = await FoodScan.create({ userId, privateImageId: stored._id, status: "PROCESSING" });
  return analyzeStoredFoodScan(userId, scan.id);
}

export async function analyzeStoredFoodScan(userId: Types.ObjectId, scanId: string) {
  const scan = await FoodScan.findOneAndUpdate(
    { _id: scanId, userId, status: { $in: ["PROCESSING", "FAILED", "UPLOADED"] } },
    { $set: { status: "PROCESSING", errorCode: null, errorMessageBg: null } },
    { returnDocument: "after" },
  );
  if (!scan) throw new ApiError(409, "CONFLICT", "Анализът не може да бъде стартиран отново.");
  const env = getEnv();
  if (!env.GEMINI_API_KEY || !env.GEMINI_MODEL) {
    scan.status = "FAILED";
    scan.errorCode = "AI_NOT_CONFIGURED";
    scan.errorMessageBg = "Разпознаването на храна не е конфигурирано.";
    await scan.save();
    return scan;
  }
  const [preferences, image] = await Promise.all([
    UserPreferences.findOne({ userId }).lean(),
    readPrivateImage(scan.privateImageId.toString(), userId),
  ]);
  try {
    const result = await generateStructured({
      prompt: `Първо реши дали снимката показва храна или напитка. Ако не показва, върни isFood=false, кратка причина на български, ingredients=[] и mealNameBg="Неразпозната храна". Ако показва храна, върни isFood=true, nonFoodReasonBg=null, консервативни количества и само energy(kcal), protein, carbohydrates, fat и fiber(g). Всичко е estimated=true. Отбележи несигурното. Алергии: ${(preferences?.allergies ?? []).join(", ") || "няма"}.`,
      schema: scanResultSchema,
      jsonSchema: scanJsonSchema,
      image: { data: image.buffer, mimeType: image.metadata.mimeType },
      timeoutMs: 40_000,
    });
    if (!result.isFood || result.ingredients.length === 0) {
      scan.status = "NOT_FOOD";
      scan.mealNameBg = null;
      scan.ingredients = [] as never;
      scan.uncertainty = { confidence: result.confidence, notesBg: result.uncertaintyBg };
      scan.structuredResult = result;
      scan.model = env.GEMINI_MODEL;
      scan.promptVersion = promptVersions.foodRecognition;
      scan.errorCode = "NOT_FOOD";
      scan.errorMessageBg = result.nonFoodReasonBg ?? "Снимката не изглежда като храна или напитка.";
      await scan.save();
      return scan;
    }
    scan.status = "READY";
    scan.mealNameBg = result.mealNameBg;
    scan.ingredients = result.ingredients.map((item) => ({
      nameBg: item.nameBg,
      quantity: item.quantity,
      unit: item.unit,
      preparation: item.preparation,
      nutrients: item.nutrients,
      estimated: true,
      dataSource: "GEMINI_IMAGE_ESTIMATE",
    })) as never;
    scan.uncertainty = { confidence: result.confidence, notesBg: result.uncertaintyBg };
    scan.structuredResult = result;
    scan.model = env.GEMINI_MODEL;
    scan.promptVersion = promptVersions.foodRecognition;
    scan.errorCode = null;
    scan.errorMessageBg = null;
    await scan.save();
    return scan;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Анализът не беше успешен.";
    scan.status = "FAILED";
    scan.errorCode = "RECOGNITION_FAILED";
    scan.errorMessageBg = message;
    await scan.save();
    return scan;
  }
}
