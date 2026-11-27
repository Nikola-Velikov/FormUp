import { requireEntitlement } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { deletePrivateImage, readPrivateImage } from "@/server/storage/gridfs";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApiHandler(async () => {
    const { user } = await requireEntitlement();
    const { id } = await context.params;
    const image = await readPrivateImage(id, user._id);
    return new Response(new Uint8Array(image.buffer), {
      headers: { "content-type": image.metadata.mimeType, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
    });
  });
}

export async function DELETE(request: Request, context: Context) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireEntitlement();
    await deletePrivateImage((await context.params).id, user._id);
    return new Response(null, { status: 204 });
  });
}
