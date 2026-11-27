"use client";

import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Camera,
  Check,
  ChevronRight,
  Clock3,
  Droplets,
  Dumbbell,
  Lightbulb,
  Plus,
  RefreshCw,
  Save,
  UtensilsCrossed,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { dashboardService, TODAY } from "@/lib/dashboard-service";
import { apiRequest } from "@/lib/api-client";
import { bg, formatDate, formatNumber, mealCategoryLabel } from "@/lib/i18n/bg";
import type { Meal, PlannedMeal, PlanningStatus } from "@/lib/types";
import { useStore } from "./providers";
import { Card, CardHead, PageIntro, Progress } from "./ui";

const dateAtOffset = (offset: number) => {
  const value = new Date(`${TODAY}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
};
const dates = Array.from({ length: 8 }, (_, index) => dateAtOffset(index - 4));
const mealTotal = (meal: Meal, key: "calories" | "protein" | "carbs" | "fat") =>
  meal.ingredients.reduce(
    (sum, ingredient) => sum + ingredient[key] * ingredient.quantity,
    0,
  );

const statusCopy: Record<PlanningStatus, { label: string; body: string }> = {
  preliminary: {
    label: bg.planning.preliminary,
    body: bg.planning.adaptingBody,
  },
  updating: { label: bg.planning.updating, body: bg.planning.adaptingBody },
  updated: {
    label: bg.planning.updated,
    body: "Последната информация от днешния ден вече е включена в плана.",
  },
  insufficient: {
    label: bg.planning.insufficient,
    body: bg.planning.insufficientBody,
  },
};

export function Dashboard() {
  const searchParams = useSearchParams();
  const { addWater, toast, user } = useStore();
  const initialDate = searchParams.get("date");
  const [selectedDate, setSelectedDate] = useState(
    initialDate && dates.includes(initialDate) ? initialDate : TODAY,
  );
  const [acceptedChange, setAcceptedChange] = useState<boolean | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["daily-dashboard", selectedDate],
    queryFn: () => dashboardService.getDay({ date: selectedDate }),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const engagement = useQuery({
    queryKey: ["engagement-overview"],
    queryFn: async () => {
      const [streak, rewards] = await Promise.all([
        apiRequest<{ currentStreak: number; longestStreak: number }>("/api/streak"),
        apiRequest<{ current: { _id: string; status: string; adherencePercentage: number; rewardPercentage: number; acknowledgedAt?: string | null } | null }>("/api/rewards"),
      ]);
      return { streak, rewards };
    },
  });

  useEffect(() => {
    window.history.replaceState(null, "", `/app?date=${selectedDate}`);
  }, [selectedDate]);

  const recordedTotals = useMemo(() => {
    const items = data?.recordedMeals ?? [];
    return {
      calories: items.reduce(
        (sum, meal) => sum + mealTotal(meal, "calories"),
        0,
      ),
      protein: items.reduce((sum, meal) => sum + mealTotal(meal, "protein"), 0),
      carbs: items.reduce((sum, meal) => sum + mealTotal(meal, "carbs"), 0),
      fat: items.reduce((sum, meal) => sum + mealTotal(meal, "fat"), 0),
    };
  }, [data]);

  if (isLoading || !data) {
    return (
      <div className="page" aria-live="polite">
        <div className="skeleton" style={{ height: 120, marginBottom: 18 }} />
        <div className="grid grid-3">
          <div className="skeleton span-2" style={{ height: 330 }} />
          <div className="skeleton" style={{ height: 330 }} />
        </div>
        <span className="sr-only">Зареждаме избрания ден…</span>
      </div>
    );
  }

  const future = data.mode === "future";
  const historical = data.mode === "historical";
  const tomorrowDate = dateAtOffset(1);
  const tomorrow = selectedDate === tomorrowDate;
  const title = future
    ? tomorrow
      ? "Твоят план за утре"
      : `План за ${formatDate(selectedDate, { day: "numeric", month: "long" })}`
    : historical
      ? formatDate(selectedDate, {
          weekday: "long",
          day: "numeric",
          month: "long",
        })
      : `Здравей${user?.firstName ? `, ${user.firstName}` : ""}`;
  const description = future
    ? tomorrow
      ? "Планът ти се адаптира според храненето, тренировките и възстановяването ти днес."
      : bg.planning.distantBody
    : historical
      ? "Преглед на действително записаните хранения, активност и възстановяване за този ден."
      : "Виж какво си записала днес и какво остава до дневните ти цели.";
  const targets = data.nutritionTargets;
  const displayMacros = future
    ? {
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: 0,
      }
    : { ...recordedTotals, fiber: historical ? 25 : 19 };

  return (
    <div className="page">
      <PageIntro
        eyebrow={
          future
            ? "Персонализиран дневен план"
            : historical
              ? "История на деня"
              : "Дневен преглед"
        }
        title={title}
        description={description}
        action={
          !future ? (
            <button
              className="btn secondary"
              onClick={() => setSelectedDate(tomorrowDate)}
            >
              Виж плана за утре
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-2" style={{ marginBottom: 18 }}>
        <Card>
          <span className="eyebrow">Поредица</span>
          <strong style={{ display: "block", fontSize: 28 }}>{engagement.data?.streak.currentStreak ?? 0} последователни дни</strong>
          <span className="small muted">Най-добра поредица: {engagement.data?.streak.longestStreak ?? 0} дни</span>
        </Card>
        <Card>
          <span className="eyebrow">Награда за постоянство</span>
          <strong style={{ display: "block", fontSize: 22 }}>
            {engagement.data?.rewards.current
              ? `${Math.round(engagement.data.rewards.current.adherencePercentage)}% изпълнение`
              : "Периодът още се натрупва"}
          </strong>
          <span className="small muted">При месечен план: 10% за следващото подновяване при поне 80% успешни допустими дни.</span>
        </Card>
      </div>

      {engagement.data?.rewards.current &&
        ["EARNED", "APPLICATION_PENDING", "APPLIED"].includes(engagement.data.rewards.current.status) &&
        !engagement.data.rewards.current.acknowledgedAt && (
          <div className="card" role="status" style={{ marginBottom: 18, borderColor: "var(--brand)" }}>
            <CardHead title="Постоянството ти се отплаща" />
            <p>Спечели {engagement.data.rewards.current.rewardPercentage}% отстъпка за следващото месечно подновяване. Stripe ще я приложи еднократно.</p>
            <button className="btn secondary" onClick={async () => {
              await apiRequest(`/api/rewards/${engagement.data!.rewards.current!._id}/acknowledge`, { method: "POST", body: "{}" });
              await engagement.refetch();
            }}>Разбрах</button>
          </div>
        )}

      <div
        className="week"
        style={{ marginBottom: 18 }}
        aria-label="Избор на дата"
      >
        {dates.map((date) => (
          <button
            key={date}
            className={`day ${date === selectedDate ? "active" : ""}`}
            onClick={() => setSelectedDate(date)}
            aria-pressed={date === selectedDate}
            aria-label={formatDate(date, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          >
            <span className="tiny">
              {formatDate(date, { weekday: "short" })}
            </span>
            <strong>{formatDate(date, { day: "numeric" })}</strong>
            {date === TODAY && <span className="tiny">Днес</span>}
          </button>
        ))}
      </div>

      <motion.div
        key={selectedDate}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="grid grid-3"
      >
        {future && data.planningStatus && (
          <Card className="span-2 planning-status">
            <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
              <span
                className={`status-pulse ${data.planningStatus === "updating" ? "active" : ""}`}
              />
              <div>
                <strong>{statusCopy[data.planningStatus].label}</strong>
                <p
                  className="small muted"
                  style={{ margin: "5px 0 0", lineHeight: 1.6 }}
                >
                  {tomorrow
                    ? statusCopy[data.planningStatus].body
                    : bg.planning.distantBody}
                </p>
              </div>
            </div>
          </Card>
        )}

        <Card className="span-2 feature">
          <CardHead
            title={future ? "Планиран прием" : "Хранене за деня"}
            action={
              <Link
                href={`/app/nutrition?date=${selectedDate}`}
                className="btn ghost"
              >
                Подробности <ChevronRight size={16} />
              </Link>
            }
          />
          <div className="grid grid-2" style={{ alignItems: "center" }}>
            <div
              className={`ring ${future ? "planned-ring" : ""}`}
              style={
                {
                  "--value": `${Math.min(100, ((displayMacros.calories ?? 0) / (targets.calories ?? 2200)) * 100)}%`,
                } as React.CSSProperties
              }
            >
              <div className="ring-content">
                <strong>
                  {displayMacros.calories === null ? "—" : formatNumber(Math.round(displayMacros.calories))}
                </strong>
                <span className="small muted">
                  {targets.calories === null ? "целта се изчислява" : `от ${formatNumber(targets.calories)}`}{" "}
                  kcal
                </span>
              </div>
            </div>
            <div className="grid" style={{ gap: 15 }}>
              {[
                [bg.nutrients.protein, displayMacros.protein, targets.protein],
                [bg.nutrients.carbs, displayMacros.carbs, targets.carbs],
                [bg.nutrients.fat, displayMacros.fat, targets.fat],
                [bg.nutrients.fiber, displayMacros.fiber, targets.fiber],
              ].map(([name, value, target]) => (
                <div key={name as string}>
                  <div className="metric">
                    <strong>{name}</strong>
                    <span>
                      {Math.round(value as number)} / {target} г
                    </span>
                  </div>
                  <Progress
                    value={
                      (target as number) > 0 ? ((value as number) / (target as number)) * 100 : 0
                    }
                  />
                </div>
              ))}
              {future && (
                <span className="tiny muted">{data.targetNote ?? "Показаните стойности са препоръчителни цели, а не отчетен прием."}</span>
              )}
            </div>
          </div>
        </Card>

        <Card className="insight">
          <div
            className="badge"
            style={{ background: "rgba(255,255,255,.12)", color: "#dff7e8" }}
          >
            <Lightbulb size={14} />{" "}
            {future ? "Най-важното за плана" : "Препоръка за деня"}
          </div>
          <h3 style={{ fontSize: 22, margin: "22px 0 8px", maxWidth: 300 }}>
            {data.insightTitle}
          </h3>
          <p>{data.insight}</p>
          <Link
            href={`/app/nutrition/recommendations?date=${selectedDate}`}
            className="btn"
            style={{ background: "#e9f8ef", color: "#113f29", marginTop: 9 }}
          >
            Виж препоръките
          </Link>
        </Card>

        <WorkoutCard
          data={data}
          selectedDate={selectedDate}
          historical={historical}
          future={future}
        />

        <Card>
          <CardHead
            title={future ? "Хидратация" : "Прием на вода"}
            action={<Droplets size={19} color="var(--brand)" />}
          />
          {future ? (
            <>
              <strong style={{ fontSize: 28 }}>
                0 <span className="muted">/ {formatNumber(targets.water)} мл</span>
              </strong>
              <p className="small muted">Приемът ще се отчита, когато започне денят.</p>
              <Progress value={0} />
            </>
          ) : (
            <>
              <strong style={{ fontSize: 28 }}>
                {formatNumber(data.water)}
              </strong>
              <span className="muted"> / {formatNumber(targets.water)} мл</span>
              <div style={{ margin: "14px 0" }}>
                <Progress value={(data.water / targets.water) * 100} />
              </div>
              {!historical && (
                <div className="quick-actions">
                  <button
                    className="quick-action"
                    onClick={() => addWater(250)}
                  >
                    <Plus size={15} />
                    250 мл
                  </button>
                  <button
                    className="quick-action"
                    onClick={() => addWater(500)}
                  >
                    <Plus size={15} />
                    500 мл
                  </button>
                </div>
              )}
            </>
          )}
        </Card>

        {future ? (
          <SuggestedMeals
            meals={data.suggestedMeals}
            selectedDate={selectedDate}
            onAction={toast}
          />
        ) : (
          <RecordedMeals
            meals={data.recordedMeals}
            selectedDate={selectedDate}
          />
        )}

        <Card>
          <CardHead
            title={future ? "Хранителни приоритети" : "Микронутриенти"}
            action={
              <Link
                className="btn ghost"
                href={`/app/nutrition/micronutrients?date=${selectedDate}`}
              >
                Виж всички
              </Link>
            }
          />
          <div className="grid" style={{ gap: 13 }}>
            {data.nutrientPriorities.slice(0, 5).map((nutrient) => (
              <div key={nutrient.id}>
                <div className="metric">
                  <strong>{nutrient.name}</strong>
                  <span>
                    {future
                      ? `${nutrient.target} ${nutrient.unit}`
                      : `${Math.round(((nutrient.amount ?? 0) / nutrient.target) * 100)}%`}
                  </span>
                </div>
                {future ? (
                  <span className="tiny muted">
                    Източници: {nutrient.sources.join(", ")}
                  </span>
                ) : (
                  <Progress
                    value={((nutrient.amount ?? 0) / nutrient.target) * 100}
                  />
                )}
              </div>
            ))}
          </div>
          {future && (
            <p className="tiny muted" style={{ lineHeight: 1.5 }}>
              Това са хранителни приоритети според записаните данни, а не
              установени дефицити.
            </p>
          )}
        </Card>

        {!future && !historical && (
          <Card className="span-2">
            <CardHead title="Бързи действия" />
            <div className="quick-actions">
              <Link href="/app/scan" className="quick-action">
                <Camera size={16} />
                Сканирай храна
              </Link>
              <Link href="/app/nutrition/foods" className="quick-action">
                <UtensilsCrossed size={16} />
                Добави храна
              </Link>
              <Link href="/app/workout" className="quick-action">
                <Dumbbell size={16} />
                Започни тренировка
              </Link>
              <button className="quick-action" onClick={() => addWater(250)}>
                <Droplets size={16} />
                Добави вода
              </button>
              <button
                className="quick-action"
                onClick={() => setSelectedDate(tomorrowDate)}
              >
                <Clock3 size={16} />
                Виж плана за утре
              </button>
            </div>
          </Card>
        )}

        {future &&
          data.plannedWorkout?.adjustment &&
          acceptedChange === null && (
            <Card className="span-2">
              <CardHead
                title="Предложена промяна в тренировката"
                action={<span className="badge">Нужно е потвърждение</span>}
              />
              <p>{data.plannedWorkout.adjustment.reason}</p>
              <p className="small muted">
                Предлагаме: {data.plannedWorkout.adjustment.proposed}
              </p>
              <div className="quick-actions">
                <button
                  className="btn"
                  onClick={() => {
                    setAcceptedChange(true);
                    toast("Промяната е приета");
                  }}
                >
                  <Check size={16} />
                  Приеми
                </button>
                <button
                  className="btn secondary"
                  onClick={() => {
                    setAcceptedChange(false);
                    toast("Текущият план е запазен");
                  }}
                >
                  Запази текущия план
                </button>
              </div>
            </Card>
          )}
      </motion.div>
    </div>
  );
}

function RecordedMeals({
  meals,
  selectedDate,
}: {
  meals: Meal[];
  selectedDate: string;
}) {
  return (
    <Card className="span-2">
      <CardHead
        title="Записани хранения"
        action={
          <Link
            className="btn ghost"
            href={`/app/nutrition/diary?date=${selectedDate}`}
          >
            Отвори дневника
          </Link>
        }
      />
      {meals.map((meal) => (
        <div className="meal-row" key={meal.id}>
          <Image
            src={meal.image}
            alt=""
            width={120}
            height={90}
            className="meal-img"
          />
          <div>
            <h4>{meal.name}</h4>
            <div className="macro-line">
              <span>{meal.time}</span>
              <span>{Math.round(mealTotal(meal, "calories"))} kcal</span>
              <span>{Math.round(mealTotal(meal, "protein"))} г протеини</span>
            </div>
          </div>
          <Link
            href={`/app/nutrition/meal/${meal.id}?date=${selectedDate}`}
            className="icon-btn"
            aria-label={`Отвори ${meal.name}`}
          >
            <ChevronRight size={17} />
          </Link>
        </div>
      ))}
    </Card>
  );
}

function SuggestedMeals({
  meals,
  selectedDate,
  onAction,
}: {
  meals: PlannedMeal[];
  selectedDate: string;
  onAction: (message: string) => void;
}) {
  return (
    <Card className="span-2">
      <CardHead
        title="Предложени хранения"
        action={
          <span className="badge neutral">Само предложения · не са в дневника</span>
        }
      />
      {meals.map((meal) => (
        <div className="meal-row suggested-meal" key={meal.id}>
          <Image
            src={meal.image}
            alt=""
            width={120}
            height={90}
            className="meal-img"
          />
          <div>
            <span className="tiny muted">
              {mealCategoryLabel(meal.category)} · {meal.portion}
            </span>
            <h4>{meal.name}</h4>
            <div className="macro-line">
              <span>{meal.calories} kcal</span>
              <span>{meal.protein} г протеини</span>
              <span>{meal.nutrients.join(" · ")}</span>
            </div>
            <p className="tiny muted" style={{ marginBottom: 0 }}>
              {meal.explanation}
            </p>
          </div>
          <div className="quick-actions meal-actions">
            <button
              className="icon-btn"
              aria-label={`Запази предложението ${meal.name}`}
              onClick={() =>
                onAction(
                  "Предложението е запазено. То не е добавено в дневника.",
                )
              }
            >
              <Save size={16} />
            </button>
            <button
              className="icon-btn"
              aria-label={`Поискай алтернатива за ${meal.name}`}
              onClick={() =>
                onAction(
                  "Подготвихме алтернативно предложение със сходна хранителна стойност.",
                )
              }
            >
              <RefreshCw size={16} />
            </button>
            <Link
              className="icon-btn"
              aria-label={`Виж съставките на ${meal.name}`}
              href={`/app/nutrition/recommendations?date=${selectedDate}`}
            >
              <ChevronRight size={16} />
            </Link>
          </div>
        </div>
      ))}
    </Card>
  );
}

function WorkoutCard({
  data,
  selectedDate,
  historical,
  future,
}: {
  data: Awaited<ReturnType<typeof dashboardService.getDay>>;
  selectedDate: string;
  historical: boolean;
  future: boolean;
}) {
  const planned = data.plannedWorkout;
  const workout = data.workout;
  const title = future ? planned?.title : workout?.title;
  const duration = future ? planned?.duration : workout?.duration;
  const muscles = future ? planned?.muscles : workout?.muscles;
  const count = future
    ? planned?.exercises.length
    : workout?.exerciseIds.length;
  return (
    <Card
      className="image-card span-2"
      style={{ backgroundImage: "url('/images/workout.jpg')" }}
    >
      <div>
        <span className="badge">
          {future
            ? "Утрешната тренировка · планирана"
            : historical
              ? "Завършена тренировка"
              : "Днешната тренировка"}{" "}
          · {duration} мин
        </span>
        <h3 style={{ fontSize: 25, margin: "11px 0 5px" }}>{title}</h3>
        <p style={{ margin: "0 0 12px", color: "#d6e4db" }}>
          {count} упражнения · {muscles?.join(" + ")}
        </p>
        {future && planned && (
          <div className="planned-exercises">
            {planned.exercises.map((exercise) => (
              <span key={exercise.exerciseId}>
                {exercise.name}: {exercise.sets} серии × {exercise.repetitions}
              </span>
            ))}
            <p>{planned.recoveryNote}</p>
          </div>
        )}
        <Link
          className="btn"
          href={
            future
              ? `/app/workout/plan?date=${selectedDate}`
              : historical
                ? `/app/progress/calendar?date=${selectedDate}`
                : "/app/workout"
          }
        >
          <Dumbbell size={17} />
          {future
            ? "Виж упражненията"
            : historical
              ? "Виж резултатите"
              : "Започни тренировка"}
        </Link>
      </div>
    </Card>
  );
}
