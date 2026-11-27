import { addCalendarDays } from "./dates";

export type AdherencePolicy = {
  version: string;
  nutritionTolerancePercent: number;
  requiredMonthlyPercent: number;
  minimumEligibleDays: number;
  rewardPercent: number;
};

export type DailyAdherenceInput = {
  pathway: "CALORIE" | "BALANCED_ROUTINE";
  diaryCompleted: boolean;
  diaryCompleteness: number;
  energyRecordedKcal: number | null;
  energyTargetKcal: number | null;
  completedScheduledWorkout: boolean;
  approvedRestOrRecovery: boolean;
  wellnessCheckInCompleted: boolean;
};

export function evaluateDailyAdherence(input: DailyAdherenceInput, policy: AdherencePolicy) {
  const tolerance = policy.nutritionTolerancePercent / 100;
  const hasReliableDiary = input.diaryCompleted && input.diaryCompleteness >= 0.75;
  const energyLower = input.energyTargetKcal === null ? null : input.energyTargetKcal * (1 - tolerance);
  const energyUpper = input.energyTargetKcal === null ? null : input.energyTargetKcal * (1 + tolerance);
  const calorieQualified =
    hasReliableDiary &&
    input.energyRecordedKcal !== null &&
    energyLower !== null &&
    energyUpper !== null &&
    input.energyRecordedKcal >= energyLower &&
    input.energyRecordedKcal <= energyUpper;
  const balancedRoutineQualified =
    input.diaryCompleted &&
    input.diaryCompleteness >= 0.5 &&
    input.wellnessCheckInCompleted;
  const nutritionQualified = input.pathway === "CALORIE" ? calorieQualified : balancedRoutineQualified;
  const workoutQualified = input.completedScheduledWorkout || input.approvedRestOrRecovery;
  return {
    nutritionQualified,
    workoutQualified,
    qualified: nutritionQualified && workoutQualified,
    energyLower,
    energyUpper,
  };
}

export function calculateRewardEligibility(eligibleDayCount: number, successfulDayCount: number, policy: AdherencePolicy) {
  const requiredSuccessfulDays = Math.ceil((eligibleDayCount * policy.requiredMonthlyPercent) / 100);
  const adherencePercentage = eligibleDayCount ? (successfulDayCount / eligibleDayCount) * 100 : 0;
  const enoughDays = eligibleDayCount >= policy.minimumEligibleDays;
  return {
    eligibleDayCount,
    successfulDayCount,
    requiredSuccessfulDays,
    adherencePercentage,
    eligible: enoughDays && successfulDayCount >= requiredSuccessfulDays,
    enoughDays,
  };
}

export function reconstructStreak(records: Array<{ localDate: string; qualified: boolean }>, today: string) {
  const ordered = [...records].sort((left, right) => left.localDate.localeCompare(right.localDate));
  let running = 0;
  let longest = 0;
  let previousDate: string | null = null;
  let lastQualifyingDate: string | null = null;
  for (const record of ordered) {
    if (!record.qualified) {
      running = 0;
      previousDate = record.localDate;
      continue;
    }
    running = previousDate && addCalendarDays(previousDate, 1) === record.localDate ? running + 1 : 1;
    longest = Math.max(longest, running);
    previousDate = record.localDate;
    lastQualifyingDate = record.localDate;
  }
  const current = lastQualifyingDate && (lastQualifyingDate === today || addCalendarDays(lastQualifyingDate, 1) === today) ? running : 0;
  return { currentStreak: current, longestStreak: longest, lastQualifyingDate };
}
