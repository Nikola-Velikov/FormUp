import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { beginEmailChange } from "@/server/services/email-verification-service";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    const { email } = z.object({ email: z.email() }).parse(await request.json());
    return Response.json({ data: await beginEmailChange(user._id, email) }, { status: 202 });
  });
}
