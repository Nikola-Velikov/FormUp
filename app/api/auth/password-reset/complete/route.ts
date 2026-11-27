import { clientFingerprint, enforceRateLimit } from "@/server/auth/rate-limit";
import { passwordResetCompleteSchema } from "@/server/auth/schemas";
import { withApiHandler } from "@/server/http/errors";
import { parseJson } from "@/server/http/request";
import { assertTrustedOrigin } from "@/server/http/security";
import { completePasswordReset } from "@/server/services/auth-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    await enforceRateLimit(clientFingerprint(request, "password-reset-complete"), 8, 60 * 60 * 1000);
    const input = await parseJson(request, passwordResetCompleteSchema);
    await completePasswordReset(input.token, input.password);
    return Response.json({ ok: true });
  });
}
