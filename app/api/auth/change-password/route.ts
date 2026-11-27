import { z } from "zod";
import { passwordSchema } from "@/server/auth/schemas";
import { requireUser, revokeAllSessions } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { parseJson } from "@/server/http/request";
import { assertTrustedOrigin } from "@/server/http/security";
import { changePassword } from "@/server/services/auth-service";

export const runtime = "nodejs";

const schema = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema });

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    const input = await parseJson(request, schema);
    await changePassword(user._id, input.currentPassword, input.newPassword);
    await revokeAllSessions(user._id);
    return Response.json({ ok: true });
  });
}
