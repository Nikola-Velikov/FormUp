import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { confirmEmailVerification } from "@/server/services/email-verification-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    const { token } = z.object({ token: z.string().min(32).max(500) }).parse(await request.json());
    return Response.json({ data: await confirmEmailVerification(user._id, token) });
  });
}
