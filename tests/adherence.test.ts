import { describe, expect, it } from "vitest";
import { calculateRewardEligibility, evaluateDailyAdherence, reconstructStreak, type AdherencePolicy } from "../server/domain/adherence";

const policy: AdherencePolicy = {
  version: "test",
  nutritionTolerancePercent: 10,
  requiredMonthlyPercent: 80,
  minimumEligibleDays: 14,
  rewardPercent: 10,
};

describe("правила за постоянство", () => {
  it("приема включително границите ±10% и отхвърля стойности извън тях", () => {
    const base = { pathway: "CALORIE" as const, diaryCompleted: true, diaryCompleteness: 1, energyTargetKcal: 2000, completedScheduledWorkout: true, approvedRestOrRecovery: false, wellnessCheckInCompleted: false };
    expect(evaluateDailyAdherence({ ...base, energyRecordedKcal: 1800 }, policy).qualified).toBe(true);
    expect(evaluateDailyAdherence({ ...base, energyRecordedKcal: 2200 }, policy).qualified).toBe(true);
    expect(evaluateDailyAdherence({ ...base, energyRecordedKcal: 1799 }, policy).qualified).toBe(false);
    expect(evaluateDailyAdherence({ ...base, energyRecordedKcal: 2201 }, policy).qualified).toBe(false);
  });

  it("използва балансиран режим без калорийна цел за непълнолетни и изключено следене", () => {
    const result = evaluateDailyAdherence({ pathway: "BALANCED_ROUTINE", diaryCompleted: true, diaryCompleteness: 0.5, energyRecordedKcal: null, energyTargetKcal: null, completedScheduledWorkout: false, approvedRestOrRecovery: true, wellnessCheckInCompleted: true }, policy);
    expect(result.qualified).toBe(true);
  });

  it("закръгля необходимите успешни дни нагоре за реалната дължина на периода", () => {
    expect(calculateRewardEligibility(28, 23, policy).requiredSuccessfulDays).toBe(23);
    expect(calculateRewardEligibility(30, 24, policy).requiredSuccessfulDays).toBe(24);
    expect(calculateRewardEligibility(31, 25, policy).requiredSuccessfulDays).toBe(25);
    expect(calculateRewardEligibility(13, 13, policy).eligible).toBe(false);
  });

  it("възстановява текущата и най-дългата поредица от финализирани дни", () => {
    expect(reconstructStreak([
      { localDate: "2026-11-23", qualified: true },
      { localDate: "2026-11-24", qualified: true },
      { localDate: "2026-11-25", qualified: false },
      { localDate: "2026-11-26", qualified: true },
    ], "2026-11-27")).toEqual({ currentStreak: 1, longestStreak: 2, lastQualifyingDate: "2026-11-26" });
  });
});
