export type MealCategory = "breakfast" | "lunch" | "dinner" | "snacks";
export type Status = "optimal" | "attention" | "low" | "unavailable";

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  avatar?: string;
}
export interface UserProfile {
  userId: string;
  age: number;
  units: "metric" | "imperial";
  goals: string[];
  dietaryPreferences: string[];
  trainingDays: number;
  isMinor: boolean;
}
export interface NutritionTargets {
  calories: number | null;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  water: number;
}
export interface Nutrient {
  id: string;
  name: string;
  category: "vitamin" | "mineral" | "other";
  amount: number | null;
  target: number;
  unit: string;
  status: Status;
  trend: number[];
  role: string;
  sources: string[];
}
export interface Food {
  id: string;
  name: string;
  serving: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  image?: string;
}
export interface FoodIngredient extends Food {
  quantity: number;
  preparation: string;
}
export interface Meal {
  id: string;
  name: string;
  category: MealCategory;
  time: string;
  date: string;
  ingredients: FoodIngredient[];
  image: string;
  favorite?: boolean;
}
export interface FoodScan {
  id: string;
  image: string;
  mealName: string;
  weight: number;
  confidence: number;
  ingredients: FoodIngredient[];
  status: "idle" | "analyzing" | "complete" | "error";
}
export interface FoodRecommendation {
  id: string;
  title: string;
  food: Food;
  reason: string;
  nutrients: string[];
  saved?: boolean;
}
export interface Exercise {
  id: string;
  name: string;
  muscle: string;
  equipment: string;
  difficulty: string;
  type: "weighted" | "bodyweight" | "assisted" | "time" | "distance" | "cardio";
  image: string;
  instructions: string[];
}
export interface ExerciseSet {
  id: string;
  weight?: number;
  reps?: number;
  seconds?: number;
  distance?: number;
  complete: boolean;
  rir?: number;
}
export interface WorkoutDay {
  id: string;
  day: string;
  title: string;
  muscles: string[];
  duration: number;
  exerciseIds: string[];
  status: "upcoming" | "today" | "complete" | "recovery";
}
export interface WorkoutPlan {
  id: string;
  name: string;
  objective: string;
  days: WorkoutDay[];
}
export interface WorkoutSession {
  id: string;
  workoutDayId: string;
  startedAt: string;
  elapsed: number;
  currentExercise: number;
  sets: Record<string, ExerciseSet[]>;
  status: "active" | "paused" | "complete" | "saved";
}
export interface PersonalRecord {
  id: string;
  exerciseId: string;
  date: string;
  label: string;
  value: number;
  unit: string;
}
export interface RecoveryCheckIn {
  date: string;
  energy: number;
  fatigue: number;
  soreness: number;
  sleep: number;
}
export interface ProgressPhoto {
  id: string;
  date: string;
  angle: "front" | "side" | "back";
  image: string;
  note?: string;
}
export interface Measurement {
  id: string;
  date: string;
  weight?: number;
  waist?: number;
  chest?: number;
  arm?: number;
}
export interface AdaptiveInsight {
  id: string;
  date: string;
  category: string;
  observation: string;
  recommendation: string;
  explanation: string;
}
export interface PlanAdjustment {
  id: string;
  date: string;
  area: string;
  previous: string;
  proposed: string;
  reason: string;
  status: "pending" | "accepted" | "rejected" | "modified";
}
export interface Report {
  id: string;
  period: string;
  title: string;
  date: string;
  highlights: string[];
}
export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  time: string;
  read: boolean;
}
export interface Subscription {
  plan: "monthly" | "annual" | "none";
  price: number;
  renewal?: string;
  status: "active" | "trial" | "none";
}

export type DashboardMode = "historical" | "current" | "future";
export type PlanningStatus =
  | "preliminary"
  | "updating"
  | "updated"
  | "insufficient";

export interface PlannedMeal {
  id: string;
  category: MealCategory;
  name: string;
  portion: string;
  image: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  nutrients: string[];
  explanation: string;
  ingredients: string[];
  saved?: boolean;
}

export interface PlannedWorkout {
  id: string;
  title: string;
  muscles: string[];
  duration: number;
  exercises: Array<{
    exerciseId: string;
    name: string;
    sets: number;
    repetitions: string;
    suggestedWeight?: string;
    rest: string;
  }>;
  recoveryNote: string;
  adjustment?: PlanAdjustment;
}

export interface DailyDashboardData {
  date: string;
  mode: DashboardMode;
  planningStatus?: PlanningStatus;
  lastUpdated?: string;
  planVersion?: number;
  nutritionTargets: NutritionTargets;
  targetNote?: string;
  recordedMeals: Meal[];
  suggestedMeals: PlannedMeal[];
  water: number;
  workout?: WorkoutDay;
  plannedWorkout?: PlannedWorkout;
  nutrientPriorities: Nutrient[];
  insightTitle: string;
  insight: string;
  recoveryFeedback?: string;
}
