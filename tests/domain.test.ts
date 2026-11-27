import { describe, expect, it } from "vitest";
import { addCalendarDays, assertLocalDate, compareLocalDates } from "../server/domain/dates";
import { imageCacheKey } from "../server/domain/image-signature";
import { aggregateNutrients, calculateIngredientNutrition, containsRestrictedIngredient, convertMass } from "../server/domain/nutrition";
import { estimateOneRepMax, summarizeWorkout } from "../server/domain/workout";

describe("deterministic domain rules", () => {
  it("handles calendar dates without local-time arithmetic", () => {
    expect(addCalendarDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(compareLocalDates("2026-11-27", "2026-11-28")).toBeLessThan(0);
    expect(() => assertLocalDate("2026-02-30")).toThrow();
  });

  it("scales and aggregates nutrients while preserving unknown values", () => {
    const half = calculateIngredientNutrition({
      quantity: 50,
      referenceQuantity: 100,
      nutrients: [{ nutrientId: "protein", amount: 20, unit: "g" }],
    });
    expect(half[0].amount).toBe(10);
    expect(aggregateNutrients([half, [{ nutrientId: "protein", amount: null, unit: "g" }]])[0].amount).toBe(10);
    expect(convertMass(1.5, "kg", "g")).toBe(1500);
    expect(containsRestrictedIngredient(["Кисело мляко"], ["мляко"], [])).toBe(true);
  });

  it("uses comparable weighted sets for estimated strength", () => {
    expect(estimateOneRepMax(30, 10)).toBeCloseTo(40);
    expect(estimateOneRepMax(30, 15)).toBeNull();
    expect(summarizeWorkout([{ completed: true, weightKg: 20, repetitions: 10 }]).trainingVolumeKg).toBe(200);
  });

  it("reuses image keys for equivalent ingredient order", () => {
    const first = imageCacheKey({ ingredients: [{ name: "Сьомга" }, { name: "Киноа" }], preparation: "На скара", presentation: "купа" });
    const second = imageCacheKey({ ingredients: [{ name: "Киноа" }, { name: "Сьомга" }], preparation: "На скара", presentation: "купа" });
    const english = imageCacheKey({ ingredients: [{ name: "quinoa" }, { name: "salmon" }], preparation: "На скара", presentation: "купа" });
    const different = imageCacheKey({ ingredients: [{ name: "Киноа" }, { name: "Пилешко" }], preparation: "На скара", presentation: "купа" });
    expect(first).toBe(second);
    expect(first).toBe(english);
    expect(first).not.toBe(different);
  });
});
