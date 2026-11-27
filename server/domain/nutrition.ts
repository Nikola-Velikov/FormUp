export type NutrientAmount = {
  nutrientId: string;
  amount: number | null;
  unit: string;
  estimated?: boolean;
  source?: string | null;
};

export type IngredientNutrition = {
  quantity: number;
  referenceQuantity: number;
  nutrients: NutrientAmount[];
};

const massToGrams: Record<string, number> = {
  kg: 1000,
  g: 1,
  mg: 0.001,
  µg: 0.000001,
  mcg: 0.000001,
};

export function convertMass(value: number, from: string, to: string) {
  const fromFactor = massToGrams[from];
  const toFactor = massToGrams[to];
  if (!fromFactor || !toFactor) throw new Error(`Unsupported mass conversion: ${from} -> ${to}`);
  return (value * fromFactor) / toFactor;
}

export function scaleNutrients(nutrients: NutrientAmount[], factor: number): NutrientAmount[] {
  if (!Number.isFinite(factor) || factor < 0) throw new Error("Invalid nutrient scaling factor");
  return nutrients.map((nutrient) => ({
    ...nutrient,
    amount: nutrient.amount === null ? null : nutrient.amount * factor,
  }));
}

export function calculateIngredientNutrition(input: IngredientNutrition) {
  if (input.referenceQuantity <= 0) throw new Error("Reference quantity must be positive");
  return scaleNutrients(input.nutrients, input.quantity / input.referenceQuantity);
}

export function aggregateNutrients(groups: NutrientAmount[][]): NutrientAmount[] {
  const aggregate = new Map<string, NutrientAmount & { known: boolean }>();
  for (const group of groups) {
    for (const nutrient of group) {
      const key = `${nutrient.nutrientId}:${nutrient.unit}`;
      const current = aggregate.get(key) ?? { ...nutrient, amount: 0, known: false };
      if (nutrient.amount !== null) {
        current.amount = (current.amount ?? 0) + nutrient.amount;
        current.known = true;
      }
      current.estimated = Boolean(current.estimated || nutrient.estimated);
      aggregate.set(key, current);
    }
  }
  return [...aggregate.values()].map(({ known, ...nutrient }) => ({
    ...nutrient,
    amount: known ? nutrient.amount : null,
  }));
}

export function nutrientCompleteness(nutrients: NutrientAmount[], requiredIds: string[]) {
  if (!requiredIds.length) return 1;
  const known = new Set(nutrients.filter((item) => item.amount !== null).map((item) => item.nutrientId));
  return requiredIds.filter((id) => known.has(id)).length / requiredIds.length;
}

export function containsRestrictedIngredient(
  ingredientNames: string[],
  allergies: string[],
  intolerances: string[],
) {
  const restricted = [...allergies, ...intolerances].map(normalizeFoodName);
  return ingredientNames.some((name) => {
    const normalized = normalizeFoodName(name);
    return restricted.some((item) => normalized.includes(item) || item.includes(normalized));
  });
}

export function normalizeFoodName(value: string) {
  return value
    .normalize("NFKD")
    .toLocaleLowerCase("bg-BG")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
