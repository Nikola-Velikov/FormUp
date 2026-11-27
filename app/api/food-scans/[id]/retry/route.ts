import { requireEntitlement } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { analyzeStoredFoodScan } from "@/server/services/food-scan-service";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireEntitlement();
    const { id } = await context.params;
    return Response.json({ data: await analyzeStoredFoodScan(user._id, id) });
  });
}
