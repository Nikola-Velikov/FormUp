import { requireEntitlement } from "@/server/auth/session";
import { FoodImageJob, GeneratedFoodImage } from "@/server/db/models";
import { ApiError, withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { enforceRateLimit } from "@/server/auth/rate-limit";
import { getEnv } from "@/server/config/env";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireEntitlement();
    const image = await GeneratedFoodImage.findById((await context.params).id);
    if (!image) throw new ApiError(404, "NOT_FOUND", "Изображението не е намерено.");
    if (image.status !== "FAILED") throw new ApiError(409, "CONFLICT", "Повторен опит е възможен само след неуспешно генериране.");
    const job = await FoodImageJob.findOne({ generatedImageId: image._id });
    if (!job || job.attemptCount >= job.maxAttempts) throw new ApiError(409, "CONFLICT", "Лимитът за повторни опити е достигнат.");
    const env = getEnv();
    await Promise.all([
      enforceRateLimit(`food-image:user:${user._id}`, env.AI_IMAGE_MAX_GENERATIONS_PER_USER_PER_DAY, 24 * 60 * 60 * 1000),
      enforceRateLimit("food-image:global", env.AI_IMAGE_MAX_GENERATIONS_PER_DAY, 24 * 60 * 60 * 1000),
    ]);
    job.status = "QUEUED";
    job.nextEligibleAttemptAt = new Date();
    job.errorCode = null;
    await job.save();
    image.status = "QUEUED";
    image.errorCode = null;
    await image.save();
    return Response.json({ data: { status: image.status } }, { status: 202 });
  });
}
