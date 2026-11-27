import { createSession } from "@/server/auth/session";
import { clientFingerprint, enforceRateLimit } from "@/server/auth/rate-limit";
import { registerSchema } from "@/server/auth/schemas";
import { withApiHandler } from "@/server/http/errors";
import { parseJson } from "@/server/http/request";
import { assertTrustedOrigin } from "@/server/http/security";
import { registerUser } from "@/server/services/auth-service";
import { requestEmailVerification } from "@/server/services/email-verification-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    await enforceRateLimit(clientFingerprint(request, "register"), 8, 15 * 60 * 1000);
    const input = await parseJson(request, registerSchema);
    const user = await registerUser(input);
    await createSession(user._id, request);
    const verification = await requestEmailVerification(user._id);
    return Response.json(
      { user: { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, emailVerified: false }, verification },
      { status: 201 },
    );
  });
}
