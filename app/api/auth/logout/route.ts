import { revokeCurrentSession } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    await revokeCurrentSession();
    return Response.json({ ok: true });
  });
}
