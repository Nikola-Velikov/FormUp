import { clientFingerprint, enforceRateLimit } from "@/server/auth/rate-limit";
import { passwordResetRequestSchema } from "@/server/auth/schemas";
import { withApiHandler } from "@/server/http/errors";
import { parseJson } from "@/server/http/request";
import { assertTrustedOrigin } from "@/server/http/security";
import { createPasswordReset } from "@/server/services/auth-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    await enforceRateLimit(clientFingerprint(request, "password-reset"), 5, 60 * 60 * 1000);
    const input = await parseJson(request, passwordResetRequestSchema);
    const delivery = await createPasswordReset(input.email);
    return Response.json({
      message: "Ако съществува акаунт с този адрес, ще получиш инструкции за възстановяване.",
      deliveryConfigured: delivery.delivered,
      developmentToken: delivery.token,
    });
  });
}
