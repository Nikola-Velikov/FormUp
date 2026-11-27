import { withApiHandler } from "@/server/http/errors";
import { handleStripeWebhook } from "@/server/services/stripe-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    const rawBody = await request.text();
    const result = await handleStripeWebhook(rawBody, request.headers.get("stripe-signature"));
    return Response.json({ received: true, ...result });
  });
}
