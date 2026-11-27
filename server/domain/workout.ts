export type CompletedSet = {
  completed: boolean;
  weightKg?: number | null;
  repetitions?: number | null;
  durationSeconds?: number | null;
  distanceMeters?: number | null;
};

export function calculateTrainingVolume(sets: CompletedSet[]) {
  return sets.reduce((total, set) => {
    if (!set.completed || !set.weightKg || !set.repetitions) return total;
    return total + set.weightKg * set.repetitions;
  }, 0);
}

export function estimateOneRepMax(weightKg: number, repetitions: number) {
  if (weightKg <= 0 || repetitions <= 0 || repetitions > 12) return null;
  if (repetitions === 1) return weightKg;
  return weightKg * (1 + repetitions / 30); // Epley formula, suitable for low-repetition weighted sets.
}

export function summarizeWorkout(sets: CompletedSet[]) {
  const completed = sets.filter((set) => set.completed);
  const repetitions = completed.reduce((sum, set) => sum + (set.repetitions ?? 0), 0);
  const durationSeconds = completed.reduce((sum, set) => sum + (set.durationSeconds ?? 0), 0);
  const distanceMeters = completed.reduce((sum, set) => sum + (set.distanceMeters ?? 0), 0);
  const highestWeightKg = completed.reduce<number | null>(
    (highest, set) => (set.weightKg === null || set.weightKg === undefined ? highest : Math.max(highest ?? 0, set.weightKg)),
    null,
  );
  return {
    completedSets: completed.length,
    repetitions,
    trainingVolumeKg: calculateTrainingVolume(completed),
    durationSeconds,
    distanceMeters,
    highestWeightKg,
  };
}
