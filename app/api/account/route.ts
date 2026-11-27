import { z } from "zod";
import { clearSessionCookie, requireUser } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { getAccountOverview } from "@/server/services/application-service";
import { permanentlyDeleteAccount } from "@/server/services/account-data-service";

export const runtime = "nodejs";

export async function GET() {
  return withApiHandler(async () => {
    const { user } = await requireUser();
    return Response.json({ data: await getAccountOverview(user._id) });
  });
}

export async function PATCH(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    const input = z.object({ firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80) }).parse(await request.json());
    user.firstName = input.firstName;
    user.lastName = input.lastName;
    await user.save();
    return Response.json({ data: { firstName: user.firstName, lastName: user.lastName, email: user.email } });
  });
}

export async function DELETE(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    const body = z.object({ confirmation: z.literal("ИЗТРИЙ") }).parse(await request.json());
    void body;
    await permanentlyDeleteAccount(user._id);
    await clearSessionCookie();
    return new Response(null, { status: 204 });
  });
}
