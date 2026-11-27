import { withApiHandler } from "@/server/http/errors";
import { assertCronSecret } from "@/server/http/security";
import { processRewardQueue } from "@/server/services/reward-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertCronSecret(request);
    const results = await processRewardQueue();
    return Response.json({ processed: results.length, results });
  });
}
