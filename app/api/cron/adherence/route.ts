import { Subscription, UserProfile } from "@/server/db/models";
import { addCalendarDays, localDateForInstant } from "@/server/domain/dates";
import { withApiHandler } from "@/server/http/errors";
import { assertCronSecret } from "@/server/http/security";
import { evaluateAdherenceForDate } from "@/server/services/adherence-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertCronSecret(request);
    const subscriptions = await Subscription.find({ entitlementActive: true }).select("userId").lean();
    const results: Array<{ userId: string; status: "FINALIZED" | "FAILED" }> = [];
    for (const subscription of subscriptions) {
      try {
        const profile = await UserProfile.findOne({ userId: subscription.userId }).select("timeZone").lean();
        const yesterday = addCalendarDays(localDateForInstant(new Date(), profile?.timeZone ?? "Europe/Sofia"), -1);
        await evaluateAdherenceForDate(subscription.userId, yesterday, { finalize: true });
        results.push({ userId: subscription.userId.toString(), status: "FINALIZED" });
      } catch {
        results.push({ userId: subscription.userId.toString(), status: "FAILED" });
      }
    }
    return Response.json({ processed: results.length, results });
  });
}
