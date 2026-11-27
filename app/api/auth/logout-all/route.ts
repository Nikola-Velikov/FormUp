import { requireUser, revokeAllSessions } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    await revokeAllSessions(user._id);
    return Response.json({ ok: true });
  });
}
