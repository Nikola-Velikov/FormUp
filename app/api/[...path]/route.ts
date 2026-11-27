import { z } from "zod";
import { requireEntitlement, requireUser } from "@/server/auth/session";
import { connectToDatabase } from "@/server/db/mongoose";
import { CustomFood, DailyPlan, Favorite, FoodRecommendation, MealModel, NotificationModel, ReportModel, Subscription, WorkoutSessionModel } from "@/server/db/models";
import { ApiError, withApiHandler } from "@/server/http/errors";
import { assertTrustedOrigin } from "@/server/http/security";
import {
  addWater,
  completeWorkout,
  createMeal,
  createSimpleResource,
  deleteMeal,
  deleteSimpleResource,
  getAccountOverview,
  nutritionSummary,
  readCollection,
  recordWorkoutSet,
  searchFoods,
  startWorkout,
  updateWorkoutExercise,
  updateWorkoutRestTimer,
  updateMeal,
  updateOwnedSingleton,
} from "@/server/services/application-service";
import { getDashboard, getOrCreateDailyPlan, getSavedDailyPlan, respondToAdjustment } from "@/server/services/daily-planning-service";
import { createBillingPortal, createCheckout } from "@/server/services/stripe-service";
import { generateReport } from "@/server/services/report-service";
import { ensureWorkoutPlan } from "@/server/services/plan-generation-service";
import { completeNutritionDiary, getAdherenceStatus, getStreak } from "@/server/services/adherence-service";
import { acknowledgeReward, getRewardOverview } from "@/server/services/reward-service";
import {
  barcodeLookup,
  changeRecommendationStatus,
  confirmPlannedMeal,
  createRecommendation,
  duplicateMeal,
  getDailyPlanStatus,
  getExercise,
  getFoodDetails,
  getNotificationUnreadCount,
  getNutritionPlan,
  getOwnedProfilePart,
  getScan,
  progressOverview,
  updateGoals,
  updatePlannedMeal,
  updateScan,
  updateWorkoutStatus,
} from "@/server/services/extended-api-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ path: string[] }> };

async function parts(context: RouteContext) {
  return (await context.params).path ?? [];
}

async function jsonBody(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) throw new ApiError(415, "INVALID_INPUT", "Очаква се JSON заявка.");
  try {
    return await request.json() as unknown;
  } catch {
    throw new ApiError(400, "INVALID_INPUT", "Тялото на заявката не е валиден JSON.");
  }
}

function ok(data: unknown, init?: ResponseInit) {
  return Response.json({ data }, init);
}

export async function GET(request: Request, context: RouteContext) {
  return withApiHandler(async () => {
    const path = await parts(context);
    const url = new URL(request.url);
    const session = path.join("/") === "account" || path.join("/") === "subscription"
      ? await requireUser()
      : await requireEntitlement();
    const userId = session.user._id;

    if (path[0] === "dashboard") {
      const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(url.searchParams.get("date"));
      return ok(await getDashboard(userId, date));
    }
    if (path[0] === "adherence" && path[1]) return ok(await getAdherenceStatus(userId, path[1]));
    if (path.join("/") === "streak") return ok(await getStreak(userId));
    if (path.join("/") === "rewards") return ok(await getRewardOverview(userId));
    if (path.join("/") === "daily-plans/history") return ok(await DailyPlan.find({ userId }).sort({ localDate: -1, version: -1 }).limit(100).lean());
    if (path[0] === "daily-plans" && path[1] && path[2] === "status") return ok(await getDailyPlanStatus(userId, path[1]));
    if (path[0] === "daily-plans" && path[1] && path.length === 2) return ok(await getSavedDailyPlan(userId, path[1]));
    if (path.join("/") === "nutrition/summary") {
      return ok(await nutritionSummary(userId, z.string().parse(url.searchParams.get("date"))));
    }
    if (path.join("/") === "foods/search") return ok(await searchFoods(userId, url.searchParams.get("q") ?? ""));
    if (path.join("/") === "foods/barcode") return ok(await barcodeLookup(url.searchParams.get("value") ?? ""));
    if (path[0] === "foods" && path[1]) return ok(await getFoodDetails(path[1]));
    if (path[0] === "food-scans" && path[1]) return ok(await getScan(userId, path[1]));
    if (path[0] === "meals" && path[1]) {
      const meal = await MealModel.findOne({ _id: path[1], userId }).lean();
      if (!meal) throw new ApiError(404, "NOT_FOUND", "Храненето не е намерено.");
      return ok(meal);
    }
    if (path[0] === "exercises" && path[1]) return ok(await getExercise(path[1]));
    if (path[0] === "workouts" && path[1] === "sessions" && path[2]) {
      const session = await WorkoutSessionModel.findOne({ _id: path[2], userId }).lean();
      if (!session) throw new ApiError(404, "NOT_FOUND", "Тренировката не е намерена.");
      return ok(path[3] === "summary" ? session.summary : session);
    }
    if (path[0] === "reports" && path[1]) {
      const report = await ReportModel.findOne({ _id: path[1], userId }).lean();
      if (!report) throw new ApiError(404, "NOT_FOUND", "Докладът не е намерен.");
      return ok(report);
    }
    if (path.join("/") === "notifications/unread-count") return ok(await getNotificationUnreadCount(userId));
    if (path[0] === "progress") return ok(await progressOverview(userId, url.searchParams));
    if (path.join("/") === "nutrition/plan") return ok(await getNutritionPlan(userId));
    if (path.join("/") === "nutrition/targets") return ok((await getNutritionPlan(userId))?.targets ?? null);
    if (["profile", "preferences", "settings", "goals"].includes(path[0]) && path.length === 1) {
      return ok(await getOwnedProfilePart(userId, path[0] as "profile" | "preferences" | "settings" | "goals"));
    }
    if (path.join("/") === "account") return ok(await getAccountOverview(userId));
    if (path.join("/") === "subscription") return ok(await Subscription.findOne({ userId }).lean());
    const collectionMap: Record<string, string> = {
      meals: "meals",
      favorites: "favorites",
      "custom-foods": "custom-foods",
      recommendations: "recommendations",
      "workouts/sessions": "workout-sessions",
      "workouts/plan": "current-workout-plan",
      measurements: "measurements",
      "personal-records": "personal-records",
      recovery: "recovery",
      reports: "reports",
      notifications: "notifications",
      exercises: "exercises",
      nutrients: "nutrients",
    };
    const resource = collectionMap[path.join("/")];
    if (resource) return ok(await readCollection(resource, userId, url.searchParams));
    throw new ApiError(404, "NOT_FOUND", "API адресът не е намерен.");
  });
}

export async function POST(request: Request, context: RouteContext) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const path = await parts(context);
    const joined = path.join("/");
    const session = joined.startsWith("stripe/") ? await requireUser() : await requireEntitlement();
    const userId = session.user._id;
    const body = await jsonBody(request);

    if (joined === "stripe/checkout") {
      const { plan } = z.object({ plan: z.enum(["MONTHLY", "YEARLY"]) }).parse(body);
      return ok(await createCheckout(userId, plan), { status: 201 });
    }
    if (joined === "stripe/portal") return ok(await createBillingPortal(userId), { status: 201 });
    if (path[0] === "adherence" && path[1] && path[2] === "complete") {
      return ok(await completeNutritionDiary(userId, path[1]));
    }
    if (path[0] === "rewards" && path[1] && path[2] === "acknowledge") {
      return ok(await acknowledgeReward(userId, path[1]));
    }
    if (path[0] === "daily-plans" && path[1] && path[2] === "refresh") {
      const current = await DailyPlan.findOne({ userId, localDate: path[1], active: true });
      if (current?.nextEligibleGenerationAt && current.nextEligibleGenerationAt > new Date()) {
        throw new ApiError(429, "RATE_LIMITED", "Планът е обновен наскоро. Опитай отново след няколко минути.");
      }
      return ok(await getOrCreateDailyPlan(userId, path[1], { refresh: true }));
    }
    if (path[0] === "daily-plans" && path[1] && path[2] === "meals" && path[3] && path[4] === "confirm") {
      return ok(await confirmPlannedMeal(userId, path[1], path[3], body), { status: 201 });
    }
    if (path[0] === "daily-plans" && path[1] && path[2] === "meals" && path[3] && path[4] === "alternatives") {
      return ok(await createRecommendation(userId, { type: "FUTURE_MEAL", localDate: path[1] }), { status: 201 });
    }
    if (path[0] === "adjustments" && path[1] && path[2] === "respond") {
      const { action } = z.object({ action: z.enum(["ACCEPT", "REJECT"]) }).parse(body);
      return ok(await respondToAdjustment(userId, path[1], action));
    }
    if (joined === "meals") return ok(await createMeal(userId, body), { status: 201 });
    if (path[0] === "meals" && path[1] && path[2] === "duplicate") return ok(await duplicateMeal(userId, path[1], body), { status: 201 });
    if (joined === "nutrition/water") return ok(await addWater(userId, body), { status: 201 });
    if (joined === "workouts/plan/generate") return ok(await ensureWorkoutPlan(userId), { status: 201 });
    if (joined === "workouts/sessions") return ok(await startWorkout(userId, body), { status: 201 });
    if (path[0] === "workouts" && path[1] === "sessions" && path[2] && path[3] === "sets") {
      return ok(await recordWorkoutSet(userId, path[2], body), { status: 201 });
    }
    if (path[0] === "workouts" && path[1] === "sessions" && path[2] && path[3] === "rest-timer") {
      return ok(await updateWorkoutRestTimer(userId, path[2], body));
    }
    if (path[0] === "workouts" && path[1] === "sessions" && path[2] && path[3] === "exercises" && path[4]) {
      return ok(await updateWorkoutExercise(userId, path[2], z.coerce.number().int().nonnegative().parse(path[4]), body));
    }
    if (path[0] === "workouts" && path[1] === "sessions" && path[2] && path[3] === "complete") {
      return ok(await completeWorkout(userId, path[2], body));
    }
    if (path[0] === "workouts" && path[1] === "sessions" && path[2] && ["pause", "resume", "abandon"].includes(path[3])) {
      return ok(await updateWorkoutStatus(userId, path[2], path[3] as "pause" | "resume" | "abandon"));
    }
    if (joined === "recommendations/generate") return ok(await createRecommendation(userId, body), { status: 201 });
    if (path[0] === "recommendations" && path[1] && ["save", "dismiss"].includes(path[2])) {
      return ok(await changeRecommendationStatus(userId, path[1], path[2] === "save" ? "SAVED" : "DISMISSED"));
    }
    if (path[0] === "recommendations" && path[1] && path[2] === "alternatives") {
      const original = await FoodRecommendation.findOne({ _id: path[1], userId }).lean();
      if (!original) throw new ApiError(404, "NOT_FOUND", "Препоръката не е намерена.");
      return ok(await createRecommendation(userId, { type: original.type, localDate: original.localDate ?? undefined }), { status: 201 });
    }
    if (["favorites", "custom-foods", "measurements", "recovery"].includes(joined)) {
      return ok(await createSimpleResource(joined, userId, body), { status: 201 });
    }
    if (joined === "notifications/read-all") {
      await NotificationModel.updateMany({ userId, readAt: null }, { $set: { readAt: new Date() } });
      return ok({ updated: true });
    }
    if (joined === "reports/generate") return ok(await generateReport(userId, body), { status: 201 });
    if (path[0] === "notifications" && path[1] && path[2] === "read") {
      const notification = await NotificationModel.findOneAndUpdate({ _id: path[1], userId }, { $set: { readAt: new Date() } }, { returnDocument: "after" });
      if (!notification) throw new ApiError(404, "NOT_FOUND", "Известието не е намерено.");
      return ok(notification);
    }
    throw new ApiError(404, "NOT_FOUND", "API адресът не е намерен.");
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const path = await parts(context);
    const { user } = await requireEntitlement();
    const body = await jsonBody(request);
    if (path[0] === "meals" && path[1]) return ok(await updateMeal(user._id, path[1], body));
    if (path[0] === "food-scans" && path[1]) return ok(await updateScan(user._id, path[1], body));
    if (path[0] === "daily-plans" && path[1] && path[2] === "meals" && path[3]) return ok(await updatePlannedMeal(user._id, path[1], path[3], body));
    if (path[0] === "goals" && path.length === 1) return ok(await updateGoals(user._id, body));
    if (path[0] === "custom-foods" && path[1]) {
      const input = z.object({ nameBg: z.string().min(1).max(200).optional(), servingSize: z.number().positive().optional(), servingUnit: z.string().min(1).max(30).optional(), notes: z.string().max(2000).nullable().optional() }).parse(body);
      const food = await CustomFood.findOneAndUpdate({ _id: path[1], userId: user._id }, { $set: input }, { returnDocument: "after", runValidators: true });
      if (!food) throw new ApiError(404, "NOT_FOUND", "Храната не е намерена.");
      return ok(food);
    }
    if (["profile", "preferences", "settings"].includes(path[0]) && path.length === 1) {
      return ok(await updateOwnedSingleton(path[0] as "profile" | "preferences" | "settings", user._id, body));
    }
    throw new ApiError(404, "NOT_FOUND", "API адресът не е намерен.");
  });
}

export async function DELETE(request: Request, context: RouteContext) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const path = await parts(context);
    const { user } = await requireEntitlement();
    if (path[0] === "meals" && path[1]) await deleteMeal(user._id, path[1]);
    else if (path[0] === "notifications" && path[1]) {
      const notification = await NotificationModel.findOneAndDelete({ _id: path[1], userId: user._id });
      if (!notification) throw new ApiError(404, "NOT_FOUND", "Известието не е намерено.");
    }
    else if (path[0] === "favorites" && path[1] === "by-reference" && path[2]) {
      await Favorite.findOneAndDelete({ userId: user._id, kind: "MEAL", referenceId: path[2] });
    }
    else if (["favorites", "custom-foods", "measurements"].includes(path[0]) && path[1]) {
      await deleteSimpleResource(path[0], user._id, path[1]);
    } else throw new ApiError(404, "NOT_FOUND", "API адресът не е намерен.");
    return new Response(null, { status: 204 });
  });
}
