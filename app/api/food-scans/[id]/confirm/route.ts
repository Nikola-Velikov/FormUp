import { z } from "zod";
import { requireEntitlement } from "@/server/auth/session";
import { FoodScan, MealModel } from "@/server/db/models";
import { ApiError, withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import { createMeal } from "@/server/services/application-service";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await requireEntitlement();
    const { id } = await context.params;
    const input = z.object({
      nameBg: z.string().min(1).max(200),
      category: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]),
      consumedAt: z.coerce.date(),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      timeZone: z.string().default("Europe/Sofia"),
      ingredients: z.array(z.unknown()).optional(),
    }).parse(await request.json());
    const existingMeal = await MealModel.findOne({ userId: user._id, foodScanId: id });
    if (existingMeal) return Response.json({ data: existingMeal });
    const scan = await FoodScan.findOneAndUpdate(
      { _id: id, userId: user._id, status: "READY" },
      { $set: { status: "CONFIRMING" } },
      { returnDocument: "after" },
    );
    if (!scan) throw new ApiError(404, "NOT_FOUND", "Готовият анализ не е намерен.");
    try {
      const meal = await createMeal(user._id, {
        ...input,
        foodScanId: scan.id,
        privateImageId: scan.privateImageId.toString(),
        ingredients: input.ingredients ?? scan.ingredients.map((item: { toObject: () => unknown }) => item.toObject()),
      });
      scan.status = "CONFIRMED";
      await scan.save();
      return Response.json({ data: meal }, { status: 201 });
    } catch (error) {
      await FoodScan.updateOne({ _id: scan._id, status: "CONFIRMING" }, { $set: { status: "READY" } });
      throw error;
    }
  });
}
