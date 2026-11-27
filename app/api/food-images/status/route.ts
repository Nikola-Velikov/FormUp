import { z } from "zod";
import { requireEntitlement } from "@/server/auth/session";
import { GeneratedFoodImage } from "@/server/db/models";
import { withApiHandler } from "@/server/http/errors";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    await requireEntitlement();
    const { ids } = z.object({ ids: z.array(z.string()).min(1).max(50) }).parse(await request.json());
    const images = await GeneratedFoodImage.find({ _id: { $in: ids } }).select("status altBg aiGenerated errorCode updatedAt").lean();
    return Response.json({ data: images });
  });
}
