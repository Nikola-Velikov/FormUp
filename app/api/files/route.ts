import { z } from "zod";
import { requireEntitlement } from "@/server/auth/session";
import { withApiHandler, ApiError } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { uploadPrivateImage } from "@/server/storage/gridfs";
import { PrivateFile, UserProfile } from "@/server/db/models";

export const runtime = "nodejs";

export async function GET() {
  return withApiHandler(async () => {
    const { user } = await requireEntitlement();
    const files = await PrivateFile.find({ ownerId: user._id, kind: "PROGRESS_PHOTO" })
      .select("kind mimeType size width height localDate category notes createdAt")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return Response.json({ data: files });
  });
}

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireEntitlement();
    const form = await request.formData();
    const image = form.get("image");
    if (!(image instanceof File)) throw new ApiError(400, "INVALID_INPUT", "Добави изображение.");
    const kind = z.enum(["PROGRESS_PHOTO", "PROFILE_PHOTO", "CUSTOM_FOOD"]).parse(form.get("kind"));
    if (kind === "PROGRESS_PHOTO") {
      const profile = await UserProfile.findOne({ userId: user._id }).select("progressPhotosEligible").lean();
      if (!profile?.progressPhotosEligible) throw new ApiError(403, "FORBIDDEN", "Снимките на прогреса не са достъпни за този профил.");
    }
    const file = await uploadPrivateImage({
      ownerId: user._id,
      kind,
      buffer: Buffer.from(await image.arrayBuffer()),
      localDate: form.get("localDate")?.toString(),
      category: form.get("category")?.toString(),
      notes: form.get("notes")?.toString(),
    });
    return Response.json({ data: file }, { status: 201 });
  });
}
