import { requireUser } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { inspectEmailVerification, requestEmailVerification } from "@/server/services/email-verification-service";

export const runtime = "nodejs";

export async function GET() {
  return withApiHandler(async () => {
    const { user } = await requireUser();
    return Response.json({ data: await inspectEmailVerification(user._id) });
  });
}

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    return Response.json({ data: await requestEmailVerification(user._id) }, { status: 202 });
  });
}
