import { randomBytes, createHmac } from "node:crypto";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { OnboardingDraft } from "@/server/db/models";
import { requireEnv } from "@/server/config/env";
import { ApiError, withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";

export const runtime = "nodejs";

const draftInput = z.object({ completedSteps: z.array(z.number().int().min(0).max(20)).max(21), answers: z.record(z.string(), z.unknown()) });
const tokenHash = (token: string) => createHmac("sha256", requireEnv("SESSION_SECRET")).update(`onboarding:${token}`).digest("hex");

export async function GET() {
  return withApiHandler(async () => {
    const { user } = await requireUser();
    const draft = await OnboardingDraft.findOne({ userId: user._id, completedAt: null }).sort({ updatedAt: -1 }).lean();
    return Response.json({ data: draft });
  });
}

export async function POST(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    const input = draftInput.parse(await request.json());
    const token = randomBytes(32).toString("base64url");
    const draft = await OnboardingDraft.create({
      provisionalIdHash: tokenHash(token), userId: user._id, ...input,
      preview: null, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    return Response.json({
      data: {
        draft: { id: draft.id, completedSteps: draft.completedSteps, answers: draft.answers, preview: draft.preview, expiresAt: draft.expiresAt },
        provisionalToken: token,
      },
    }, { status: 201 });
  });
}

export async function PATCH(request: Request) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireUser();
    const input = draftInput.partial().parse(await request.json());
    const draft = await OnboardingDraft.findOneAndUpdate(
      { userId: user._id, completedAt: null, expiresAt: { $gt: new Date() } },
      { $set: input },
      { returnDocument: "after", sort: { updatedAt: -1 }, runValidators: true },
    );
    if (!draft) throw new ApiError(404, "NOT_FOUND", "Черновата за персонализация не е намерена.");
    return Response.json({ data: draft });
  });
}
