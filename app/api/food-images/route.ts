import { z } from "zod";
import { requireEntitlement } from "@/server/auth/session";
import { ApiError, withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { resolveFoodImage } from "@/server/services/food-image-service";
import { enforceRateLimit } from "@/server/auth/rate-limit";
import { getEnv } from "@/server/config/env";
import { DailyPlan, FoodRecommendation, GeneratedFoodImage } from "@/server/db/models";
import { imageCacheKey, type ImageSignatureInput } from "@/server/domain/image-signature";

export const runtime = "nodejs";

const requestSchema = z
  .object({
    recommendationId: z.string().optional(),
    dailyPlanId: z.string().optional(),
    plannedMealId: z.string().optional(),
  })
  .refine((value) => Boolean(value.recommendationId) !== Boolean(value.dailyPlanId && value.plannedMealId), {
    message: "Посочи препоръка или планирано хранене.",
  });

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireEntitlement();
    const reference = requestSchema.parse(await request.json());
    let mealNameBg: string;
    let ingredients: Array<{ id?: string | null; name: string }>;
    let preparation: string | null = null;
    const presentation = "чиния";
    if (reference.recommendationId) {
      const recommendation = await FoodRecommendation.findOne({ _id: reference.recommendationId, userId: user._id }).lean();
      if (!recommendation) throw new ApiError(404, "NOT_FOUND", "Препоръката не е намерена.");
      mealNameBg = recommendation.nameBg;
      ingredients = recommendation.ingredients.map((item: { foodId?: string | null; nameBg: string }) => ({ id: item.foodId, name: item.nameBg }));
    } else {
      const plan = await DailyPlan.findOne({ _id: reference.dailyPlanId, userId: user._id, active: true }).lean();
      const meal = plan?.suggestedMeals.find((item: { plannedMealId: string }) => item.plannedMealId === reference.plannedMealId);
      if (!meal) throw new ApiError(404, "NOT_FOUND", "Планираното хранене не е намерено.");
      mealNameBg = meal.nameBg;
      preparation = meal.preparationBg;
      ingredients = meal.ingredients.map((item: { foodId?: string | null; nameBg: string }) => ({ id: item.foodId, name: item.nameBg }));
    }
    if (!ingredients.length) throw new ApiError(409, "CONFLICT", "Липсват структурирани съставки за надеждно изображение.");
    const signature: ImageSignatureInput = { ingredients, preparation, presentation };
    const cached = await GeneratedFoodImage.exists({ cacheKey: imageCacheKey(signature) });
    if (!cached) {
      const env = getEnv();
      await Promise.all([
        enforceRateLimit(`food-image:user:${user._id}`, env.AI_IMAGE_MAX_GENERATIONS_PER_USER_PER_DAY, 24 * 60 * 60 * 1000),
        enforceRateLimit("food-image:global", env.AI_IMAGE_MAX_GENERATIONS_PER_DAY, 24 * 60 * 60 * 1000),
      ]);
    }
    const image = await resolveFoodImage({
      ...signature,
      mealNameBg,
      visualDescription: `${mealNameBg}: ${ingredients.map((item) => item.name).join(", ")}`,
    });
    if (reference.recommendationId) {
      await FoodRecommendation.updateOne(
        { _id: reference.recommendationId, userId: user._id },
        { $set: { generatedImageId: image._id, imageStatus: image.status } },
      );
    } else {
      await DailyPlan.updateOne(
        { _id: reference.dailyPlanId, userId: user._id, "suggestedMeals.plannedMealId": reference.plannedMealId },
        { $set: { "suggestedMeals.$.generatedImageId": image._id, "suggestedMeals.$.imageCacheKey": image.cacheKey, "suggestedMeals.$.imageStatus": image.status } },
      );
    }
    return Response.json({ data: image }, { status: image.status === "READY" ? 200 : 202 });
  });
}
