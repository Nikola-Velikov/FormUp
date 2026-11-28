import { loadEnvConfig } from "@next/env";
import mongoose, { Types } from "mongoose";
import { Favorite, MealModel, User } from "../server/db/models";
import { connectToDatabase } from "../server/db/mongoose";

loadEnvConfig(process.cwd());

const targetEmail = "vvelikov.nikola@gmail.com";

const nutrientAmount = (items: Array<{ nutrientId: string; amount: number | null }> | undefined, id: string) =>
  items?.find((item) => item.nutrientId === id)?.amount ?? 0;

async function main() {
  await connectToDatabase();
  const user = await User.findOne({ normalizedEmail: targetEmail });
  if (!user) throw new Error(`Account ${targetEmail} was not found.`);

  const favorites = await Favorite.find({ userId: user._id, kind: "MEAL" });
  let updatedFavorites = 0;
  let repairedMeals = 0;

  for (const favorite of favorites) {
    if (!Types.ObjectId.isValid(favorite.referenceId)) continue;
    const source = await MealModel.findOne({ _id: favorite.referenceId, userId: user._id }).lean();
    if (!source) continue;

    const ingredients = source.ingredients.map((item: { foodId?: string | null; nameBg: string; quantity: number; unit: string; preparation?: string | null; nutrients?: Array<{ nutrientId: string; amount: number | null }> }, index: number) => ({
      id: item.foodId ?? `${source._id}:${index}`,
      name: item.nameBg,
      serving: `${item.quantity} ${item.unit}`,
      quantity: 1,
      preparation: item.preparation ?? "",
      calories: nutrientAmount(item.nutrients, "energy"),
      protein: nutrientAmount(item.nutrients, "protein"),
      carbs: nutrientAmount(item.nutrients, "carbohydrates"),
      fat: nutrientAmount(item.nutrients, "fat"),
      fiber: nutrientAmount(item.nutrients, "fiber"),
    }));
    const categoryMap: Record<string, string> = { BREAKFAST: "breakfast", LUNCH: "lunch", DINNER: "dinner", SNACK: "snacks" };
    const category = categoryMap[source.category];
    favorite.snapshot = {
      nameBg: source.nameBg,
      category,
      ingredients,
      illustrativeImageId: source.illustrativeImageId?.toString() ?? null,
      privateImageId: source.privateImageId?.toString() ?? null,
    };
    await favorite.save();
    updatedFavorites += 1;

    const candidates = await MealModel.find({ userId: user._id, nameBg: source.nameBg, _id: { $ne: source._id } });
    for (const candidate of candidates) {
      const energy = nutrientAmount(candidate.totalNutrients, "energy");
      const needsNutrition = energy <= 0;
      const sourceImageId = source.illustrativeImageId?.toString() ?? source.privateImageId?.toString() ?? null;
      const candidateImageId = candidate.illustrativeImageId?.toString() ?? candidate.privateImageId?.toString() ?? null;
      const needsImage = Boolean(sourceImageId) && candidateImageId !== sourceImageId;
      if (!needsNutrition && !needsImage) continue;
      if (needsNutrition) {
        candidate.ingredients = source.ingredients as never;
        candidate.totalNutrients = source.totalNutrients as never;
        candidate.dataCompleteness = source.dataCompleteness;
      }
      if (needsImage) {
        candidate.illustrativeImageId = source.illustrativeImageId ?? null;
        candidate.privateImageId = source.illustrativeImageId ? null : source.privateImageId ?? null;
      }
      candidate.foodScanId = null;
      candidate.notes = candidate.notes ? `${candidate.notes}\nПоправено от запазената рецепта.` : "Поправено от запазената рецепта.";
      await candidate.save();
      repairedMeals += 1;
    }
  }

  console.log(`Favorite meal repair complete for ${targetEmail}: ${updatedFavorites} favorites enriched, ${repairedMeals} zero-value meals repaired.`);
  await mongoose.disconnect();
}

main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.message : "Favorite meal repair failed.");
  await mongoose.disconnect();
  process.exitCode = 1;
});
