import { requireEntitlement } from "@/server/auth/session";
import { GeneratedFoodImage } from "@/server/db/models";
import { ApiError, withApiHandler } from "@/server/http/errors";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApiHandler(async () => {
    await requireEntitlement();
    const image = await GeneratedFoodImage.findById((await context.params).id).select("status altBg aiGenerated errorCode updatedAt").lean();
    if (!image) throw new ApiError(404, "NOT_FOUND", "Изображението не е намерено.");
    return Response.json({ data: image });
  });
}
