import { getSessionContext } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";

export const runtime = "nodejs";

export async function GET() {
  return withApiHandler(async () => {
    const context = await getSessionContext();
    if (!context) return Response.json({ authenticated: false });
    const { user, subscription } = context;
    return Response.json({
      authenticated: true,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        emailVerified: Boolean(user.emailVerifiedAt),
        pendingEmail: user.pendingEmail ?? null,
      },
      entitlement: {
        active: subscription?.entitlementActive ?? false,
        status: subscription?.status ?? "INACTIVE",
        plan: subscription?.plan ?? "NONE",
        trialEnd: subscription?.trialEnd ?? null,
        nextPaymentAt: subscription?.nextPaymentAt ?? null,
      },
    });
  });
}
