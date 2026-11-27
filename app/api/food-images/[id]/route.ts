import { Types } from "mongoose";
import { requireEntitlement } from "@/server/auth/session";
import { GeneratedFoodImage } from "@/server/db/models";
import { ApiError, withApiHandler } from "@/server/http/errors";
import { readGeneratedImage } from "@/server/storage/gridfs";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApiHandler(async () => {
    await requireEntitlement();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new ApiError(404, "NOT_FOUND", "Изображението не е намерено.");
    const image = await GeneratedFoodImage.findOneAndUpdate({ _id: id, status: "READY" }, { $inc: { usageCount: 1 }, $set: { lastAccessedAt: new Date() } }, { returnDocument: "after" });
    if (!image?.gridFsFileId) throw new ApiError(404, "NOT_FOUND", "Изображението не е готово.");
    const buffer = await readGeneratedImage(image.gridFsFileId);
    return new Response(new Uint8Array(buffer), {
      headers: { "content-type": image.mimeType ?? "image/webp", "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff" },
    });
  });
}
