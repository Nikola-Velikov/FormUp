import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { getVerifiedCheckoutStatus } from "@/server/services/stripe-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withApiHandler(async () => {
    const { user } = await requireUser();
    const sessionId = z.string().min(1).parse(new URL(request.url).searchParams.get("sessionId"));
    return Response.json({ data: await getVerifiedCheckoutStatus(user._id, sessionId) });
  });
}
