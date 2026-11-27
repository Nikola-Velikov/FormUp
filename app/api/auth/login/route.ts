import { clientFingerprint, enforceRateLimit } from "@/server/auth/rate-limit";
import { loginSchema } from "@/server/auth/schemas";
import { createSession } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { parseJson } from "@/server/http/request";
import { assertTrustedOrigin } from "@/server/http/security";
import { authenticateUser } from "@/server/services/auth-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    await enforceRateLimit(clientFingerprint(request, "login"), 10, 15 * 60 * 1000);
    const input = await parseJson(request, loginSchema);
    const user = await authenticateUser(input.email, input.password);
    await createSession(user._id, request);
    return Response.json({ user: { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email } });
  });
}
