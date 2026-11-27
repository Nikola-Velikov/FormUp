import { Subscription, UserProfile } from "@/server/db/models";
import { addCalendarDays, localDateForInstant } from "@/server/domain/dates";
import { withApiHandler } from "@/server/http/errors";
import { assertCronSecret } from "@/server/http/security";
import { getOrCreateDailyPlan } from "@/server/services/daily-planning-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertCronSecret(request);
    const subscriptions = await Subscription.find({ entitlementActive: true }).select("userId").lean();
    const results: Array<{ userId: string; status: "READY" | "FAILED" }> = [];
    for (const subscription of subscriptions) {
      try {
        const profile = await UserProfile.findOne({ userId: subscription.userId }).select("timeZone").lean();
        const targetDate = addCalendarDays(localDateForInstant(new Date(), profile?.timeZone ?? "Europe/Sofia"), 1);
        await getOrCreateDailyPlan(subscription.userId, targetDate);
        results.push({ userId: subscription.userId.toString(), status: "READY" });
      } catch {
        results.push({ userId: subscription.userId.toString(), status: "FAILED" });
      }
    }
    return Response.json({ processed: results.length, results });
  });
}
