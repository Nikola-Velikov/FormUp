import { withApiHandler } from "@/server/http/errors";
import { getAvailablePlans } from "@/server/services/stripe-service";

export const runtime = "nodejs";

export async function GET() {
  return withApiHandler(async () => Response.json({ data: await getAvailablePlans() }));
}
