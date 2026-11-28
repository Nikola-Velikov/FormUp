import type { AppNotification, FoodIngredient, Meal, MealCategory } from "@/lib/types";

type DbNutrient = { nutrientId: string; amount: number | null; unit: string };
type DbIngredient = {
  nameBg: string;
  quantity: number;
  unit: string;
  preparation?: string | null;
  nutrients?: DbNutrient[];
};
export type DbMeal = {
  _id: string;
  nameBg: string;
  category: "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK";
  consumedAt: string;
  localDate: string;
  ingredients: DbIngredient[];
  privateImageId?: string | null;
  illustrativeImageId?: string | null;
};

const categories: Record<DbMeal["category"], MealCategory> = {
  BREAKFAST: "breakfast",
  LUNCH: "lunch",
  DINNER: "dinner",
  SNACK: "snacks",
};
const categoryToApi: Record<MealCategory, DbMeal["category"]> = {
  breakfast: "BREAKFAST",
  lunch: "LUNCH",
  dinner: "DINNER",
  snacks: "SNACK",
};

function nutrient(items: DbNutrient[] | undefined, id: string) {
  return items?.find((item) => item.nutrientId === id)?.amount ?? 0;
}

export function mapMeal(value: DbMeal): Meal {
  return {
    id: value._id,
    name: value.nameBg,
    category: categories[value.category],
    time: new Intl.DateTimeFormat("bg-BG", { hour: "2-digit", minute: "2-digit" }).format(new Date(value.consumedAt)),
    date: value.localDate,
    image: value.illustrativeImageId
      ? `/api/food-images/${value.illustrativeImageId}`
      : value.privateImageId
        ? `/api/files/${value.privateImageId}`
        : "/images/meal-placeholder.svg",
    ingredients: value.ingredients.map((item, index) => ({
      id: `${value._id}:${index}`,
      name: item.nameBg,
      serving: `${item.quantity} ${item.unit}`,
      quantity: 1,
      preparation: item.preparation ?? "",
      calories: nutrient(item.nutrients, "energy"),
      protein: nutrient(item.nutrients, "protein"),
      carbs: nutrient(item.nutrients, "carbohydrates"),
      fat: nutrient(item.nutrients, "fat"),
      fiber: nutrient(item.nutrients, "fiber"),
    })),
  };
}

export function mealToApi(meal: Meal) {
  const consumedAt = new Date(`${meal.date}T${meal.time || "12:00"}:00`);
  const illustrativeImageId = meal.image.match(/^\/api\/food-images\/([a-f\d]{24})$/i)?.[1] ?? null;
  const privateImageId = meal.image.match(/^\/api\/files\/([a-f\d]{24})$/i)?.[1] ?? null;
  const ingredients = meal.ingredients.map((item: FoodIngredient) => {
    const serving = item.serving.match(/^\s*(\d+(?:[.,]\d+)?)\s+(.+)$/);
    const baseQuantity = serving ? Number(serving[1].replace(",", ".")) : 1;
    const multiplier = item.quantity;
    return {
      foodId: item.id || null,
      nameBg: item.name,
      quantity: baseQuantity * multiplier,
      unit: serving?.[2] ?? (item.serving || "порция"),
      preparation: item.preparation || null,
      estimated: true,
      dataSource: "USER_ENTRY",
      nutrients: [
        { nutrientId: "energy", amount: item.calories * multiplier, unit: "kcal", estimated: true },
        { nutrientId: "protein", amount: item.protein * multiplier, unit: "g", estimated: true },
        { nutrientId: "carbohydrates", amount: item.carbs * multiplier, unit: "g", estimated: true },
        { nutrientId: "fat", amount: item.fat * multiplier, unit: "g", estimated: true },
        { nutrientId: "fiber", amount: item.fiber * multiplier, unit: "g", estimated: true },
      ],
    };
  });
  return {
    nameBg: meal.name,
    category: categoryToApi[meal.category],
    consumedAt: Number.isNaN(consumedAt.getTime()) ? new Date().toISOString() : consumedAt.toISOString(),
    localDate: meal.date,
    timeZone: "Europe/Sofia",
    illustrativeImageId,
    privateImageId,
    ingredients,
  };
}

export type DbNotification = {
  _id: string;
  type: string;
  titleBg: string;
  messageBg: string;
  createdAt: string;
  readAt?: string | null;
};

export function mapNotification(value: DbNotification): AppNotification {
  return {
    id: value._id,
    type: value.type,
    title: value.titleBg,
    body: value.messageBg,
    time: new Intl.DateTimeFormat("bg-BG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value.createdAt)),
    read: Boolean(value.readAt),
  };
}
