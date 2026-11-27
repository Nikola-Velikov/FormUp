import { createHash } from "node:crypto";
import { normalizeFoodName } from "./nutrition";

const ingredientAliases = new Map<string, string>([
  ["кисело мляко", "yogurt"],
  ["гръцко кисело мляко", "greek-yogurt"],
  ["greek yogurt", "greek-yogurt"],
  ["овесени ядки", "oats"],
  ["oats", "oats"],
  ["боровинки", "blueberries"],
  ["blueberries", "blueberries"],
  ["сьомга", "salmon"],
  ["salmon", "salmon"],
  ["киноа", "quinoa"],
  ["quinoa", "quinoa"],
]);

export type ImageSignatureInput = {
  ingredients: Array<{ id?: string | null; name: string }>;
  preparation?: string | null;
  composition?: string | null;
  presentation: string;
  styleVersion?: string;
  promptVersion?: string;
};

function canonicalIngredient(ingredient: { id?: string | null; name: string }) {
  if (ingredient.id) return ingredient.id.trim().toLocaleLowerCase("en-US");
  const normalized = normalizeFoodName(ingredient.name);
  return ingredientAliases.get(normalized) ?? normalized;
}

export function buildImageSignature(input: ImageSignatureInput) {
  return {
    ingredients: [...new Set(input.ingredients.map(canonicalIngredient))].sort(),
    preparation: normalizeFoodName(input.preparation ?? "unspecified"),
    composition: normalizeFoodName(input.composition ?? "standard"),
    presentation: normalizeFoodName(input.presentation),
    styleVersion: input.styleVersion ?? "formup-food-v1",
    promptVersion: input.promptVersion ?? "food-image-v1",
  };
}

export function imageCacheKey(input: ImageSignatureInput) {
  const canonical = JSON.stringify(buildImageSignature(input));
  return createHash("sha256").update(canonical).digest("hex");
}
