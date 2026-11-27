import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { User } from "@/server/db/models";
import { withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { updateOwnedSingleton } from "@/server/services/application-service";
import { ensureNutritionPlan } from "@/server/services/plan-generation-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    const input = z.object({ profile: z.unknown(), preferences: z.unknown() }).parse(await request.json());
    const [profile, preferences] = await Promise.all([
      updateOwnedSingleton("profile", user._id, input.profile),
      updateOwnedSingleton("preferences", user._id, input.preferences),
    ]);
    const nutritionPlan = await ensureNutritionPlan(user._id);
    await User.updateOne({ _id: user._id }, { $set: { onboardingCompletedAt: new Date() } });
    return Response.json({ data: { profile, preferences, nutritionPlan, completed: true } });
  });
}
