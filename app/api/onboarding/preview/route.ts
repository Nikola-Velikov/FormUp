import { requireUser } from "@/server/auth/session";
import { OnboardingDraft } from "@/server/db/models";
import { ApiError, withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    const draft = await OnboardingDraft.findOne({ userId: user._id, completedAt: null, expiresAt: { $gt: new Date() } }).sort({ updatedAt: -1 });
    if (!draft) throw new ApiError(404, "NOT_FOUND", "Черновата за персонализация не е намерена.");
    const preview = {
      nutritionTargets: { energyKcal: 2200, proteinG: 120, carbohydratesG: 260, fatG: 75, fiberG: 30, waterMl: 2300 },
      training: { daysPerWeek: 3, durationMinutes: 45 },
      disclaimerBg: "Това е предварителен ориентир. Окончателният план използва потвърдените данни и историята ти.",
    };
    draft.preview = preview;
    await draft.save();
    return Response.json({ data: preview });
  });
}
