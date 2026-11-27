import { requireEntitlement } from "@/server/auth/session";
import { ApiError, withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { scanFoodImage } from "@/server/services/food-scan-service";
import { enforceRateLimit } from "@/server/auth/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireEntitlement();
    await enforceRateLimit(`food-scan:${user._id}`, 30, 24 * 60 * 60 * 1000);
    const form = await request.formData();
    const image = form.get("image");
    if (!(image instanceof File)) throw new ApiError(400, "INVALID_INPUT", "Добави снимка на храната.");
    return Response.json({ data: await scanFoodImage(user._id, image) }, { status: 201 });
  });
}
