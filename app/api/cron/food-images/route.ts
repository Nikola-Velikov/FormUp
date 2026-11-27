import { withApiHandler } from "@/server/http/errors";
import { assertCronSecret } from "@/server/http/security";
import { processNextFoodImageJob } from "@/server/services/food-image-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertCronSecret(request);
    const processed: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const id = await processNextFoodImageJob();
      if (!id) break;
      processed.push(id.toString());
    }
    return Response.json({ processed });
  });
}
