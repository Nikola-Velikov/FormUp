"use client";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, LoaderCircle, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest, localDate } from "@/lib/api-client";
import { useStore } from "./providers";
import { Card, CardHead, EmptyState, PageIntro } from "./ui";

type PlanDay = { _id: string; dayOfWeek: number; nameBg: string; recoveryDay: boolean; targetMuscles: string[]; estimatedDurationMinutes: number; exercises: Array<{ exerciseId?: string; catalogExerciseId?: string; nameBg?: string; sets?: number; repetitions?: string }> };
type WorkoutPlan = { _id: string; nameBg: string; objectiveBg?: string; version: number; days: PlanDay[] };
type PrescribedExercise = { exerciseId: string; nameBg?: string | null; instructionsBg?: string[]; targetMuscles?: string[]; measurementType?: "WEIGHT_REPS" | "REPS" | "TIME" | "DISTANCE_TIME"; sets: number; repetitions: string; restSeconds: number; suggestedWeightKg?: number | null; alternatives: string[] };
type PerformedSet = { setNumber: number; weightKg?: number | null; repetitions?: number | null; durationSeconds?: number | null; distanceMeters?: number | null; completed: boolean };
type SessionExercise = { exerciseId: string; prescriptionSnapshot: PrescribedExercise; sets: PerformedSet[]; skipped: boolean };
type Session = { _id: string; workoutDayId?: string | null; workoutNameBg?: string; localDate: string; status: "ACTIVE" | "PAUSED" | "COMPLETED" | "ABANDONED"; startedAt: string; endedAt?: string | null; pausedAt?: string | null; pausedDurationSeconds: number; exercises: SessionExercise[]; restTimer?: { status: "RUNNING" | "PAUSED"; exerciseIndex: number; setNumber: number; endsAt?: string | null; remainingSeconds: number } | null; summary?: { totalDurationSeconds?: number; completedSetCount?: number; completedExerciseCount?: number; repetitions?: number; trainingVolumeKg?: number } };
type ExerciseOption = { exerciseId: string; nameBg: string };

const durationLabel = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remainder = safe % 60;
  return [hours, minutes, remainder].map((value) => String(value).padStart(2, "0")).join(":");
};

export function WorkoutPage({ section, id }: { section?: string; id?: string }) {
  if (section === "session" && id) return <ActiveSession requestedDayId={id} />;
  if (section === "summary" && id) return <SessionSummary id={id} />;
  return <WorkoutOverview planOnly={section === "plan"} />;
}

function WorkoutOverview({ planOnly }: { planOnly: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const plan = useQuery({ queryKey: ["workout-plan"], queryFn: () => apiRequest<WorkoutPlan | null>("/api/workouts/plan") });
  const sessions = useQuery({ queryKey: ["workout-sessions"], queryFn: () => apiRequest<Session[]>("/api/workouts/sessions?limit=20") });
  const { toast } = useStore();
  const [starting, setStarting] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const attemptedGeneration = useRef(false);
  const generatePlan = useCallback(async () => {
    setGenerating(true);
    setGenerationError("");
    try {
      const generated = await apiRequest<WorkoutPlan>("/api/workouts/plan/generate", { method: "POST", body: "{}" });
      queryClient.setQueryData(["workout-plan"], generated);
    } catch (cause) {
      setGenerationError(cause instanceof Error ? cause.message : "Тренировъчният план не можа да бъде подготвен.");
    } finally {
      setGenerating(false);
    }
  }, [queryClient]);
  useEffect(() => {
    if (plan.isFetched && !plan.data && !attemptedGeneration.current) {
      attemptedGeneration.current = true;
      void generatePlan();
    }
  }, [generatePlan, plan.data, plan.isFetched]);
  const start = async (day: PlanDay) => {
    if (!plan.data) return;
    setStarting(day._id);
    try {
      const session = await apiRequest<Session>("/api/workouts/sessions", { method: "POST", body: JSON.stringify({ localDate: localDate(), timeZone: "Europe/Sofia", workoutPlanId: plan.data._id, workoutDayId: day._id, workoutNameBg: day.nameBg, exercises: day.exercises }) });
      router.push(`/app/workout/session/${session._id}`);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Тренировката не беше стартирана.");
      setStarting("");
    }
  };
  if (plan.isLoading) return <div className="page"><LoaderCircle className="spin" /></div>;
  return <div className="page">
    <PageIntro eyebrow={planOnly ? "Тренировъчен план" : "Тренировки"} title={plan.data?.nameBg ?? "Моят тренировъчен план"} description={plan.data?.objectiveBg ?? "Тук се показва активният ти тренировъчен план и действително записаните сесии."} />
    {!plan.data ? <Card>{generating ? <p className="muted"><LoaderCircle className="spin" size={18} /> Подготвяме персонализирания ти тренировъчен план…</p> : generationError ? <><p className="error-text" role="alert">{generationError}</p><button className="btn" onClick={() => void generatePlan()}><RotateCcw size={16} />Опитай отново</button></> : <EmptyState title="Все още няма активен план" body="Завърши персонализацията, за да подготвим началния ти план." />}</Card> : <div className="grid grid-2">
      {plan.data.days.map((day) => {
        const today = localDate();
        const completed = sessions.data?.some((session) => session.workoutDayId === day._id && session.localDate === today && session.status === "COMPLETED");
        const active = sessions.data?.find((session) => session.workoutDayId === day._id && session.localDate === today && ["ACTIVE", "PAUSED"].includes(session.status));
        return <Card key={day._id}><CardHead title={day.nameBg} /><span className="badge">Ден {day.dayOfWeek}</span><p className="muted">{day.recoveryDay ? "Възстановяване" : `${day.targetMuscles.join(", ")} · ${day.estimatedDurationMinutes} мин`}</p>{!day.recoveryDay && <><p className="small">{day.exercises.length} упражнения</p><button className={`btn ${completed ? "completed" : ""}`} disabled={Boolean(starting) || Boolean(completed)} onClick={() => active ? router.push(`/app/workout/session/${active._id}`) : void start(day)}>{starting === day._id ? <LoaderCircle className="spin" size={16} /> : completed ? <Check size={16} /> : <Play size={16} />}{completed ? "Завършена днес" : active ? "Продължи тренировката" : "Започни тренировка"}</button></>}</Card>;
      })}
    </div>}
    {!planOnly && <Card style={{ marginTop: 18 }}><CardHead title="Последни тренировки" />{sessions.data?.length ? sessions.data.map((session) => <Link className="list-item" href={`/app/workout/summary/${session._id}`} key={session._id}><div style={{ flex: 1 }}><strong>{new Intl.DateTimeFormat("bg-BG", { dateStyle: "medium" }).format(new Date(session.startedAt))}</strong><div className="small muted">{session.status === "COMPLETED" ? "Завършена" : session.status === "ACTIVE" ? "Активна" : session.status}</div></div></Link>) : <p className="muted small">Все още няма записани тренировки.</p>}</Card>}
  </div>;
}

function ActiveSession({ requestedDayId }: { requestedDayId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useQuery({ queryKey: ["workout-session", requestedDayId], queryFn: () => apiRequest<Session>(`/api/workouts/sessions/${requestedDayId}`) });
  const exerciseCatalog = useQuery({ queryKey: ["exercise-options"], queryFn: () => apiRequest<ExerciseOption[]>("/api/exercises?limit=100"), staleTime: 30 * 60_000 });
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState("");
  const [now, setNow] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { weight: string; repetitions: string; duration: string; distance: string }>>({});
  useEffect(() => {
    if (session.data?.status !== "ACTIVE" && session.data?.restTimer?.status !== "RUNNING") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [session.data?.restTimer?.status, session.data?.status]);
  if (session.isLoading) return <div className="page"><LoaderCircle className="spin" /></div>;
  if (!session.data) return <div className="page"><EmptyState title="Тренировката не е намерена" body="Стартирай тренировка от активния план." /></div>;
  const endTime = session.data.status === "COMPLETED" || session.data.status === "ABANDONED"
    ? new Date(session.data.endedAt ?? session.data.startedAt).getTime()
    : session.data.status === "PAUSED"
      ? new Date(session.data.pausedAt ?? session.data.startedAt).getTime()
      : now ?? new Date(session.data.startedAt).getTime();
  const elapsed = (endTime - new Date(session.data.startedAt).getTime()) / 1000 - session.data.pausedDurationSeconds;
  const rest = session.data.restTimer;
  const restRemaining = rest?.status === "RUNNING" && rest.endsAt
    ? Math.max(0, Math.ceil((new Date(rest.endsAt).getTime() - (now ?? new Date(session.data.startedAt).getTime())) / 1000))
    : rest?.remainingSeconds ?? 0;
  const changeDraft = (key: string, field: "weight" | "repetitions" | "duration" | "distance", value: string) => {
    setDrafts((current) => {
      const previous = current[key] ?? { weight: "", repetitions: "", duration: "", distance: "" };
      return { ...current, [key]: { ...previous, [field]: value } };
    });
  };
  const recordSet = async (exerciseIndex: number, setNumber: number, completed = true) => {
    const exercise = session.data!.exercises[exerciseIndex];
    const key = `${exerciseIndex}:${setNumber}`;
    const draft = drafts[key] ?? { weight: String(exercise.prescriptionSnapshot.suggestedWeightKg ?? ""), repetitions: exercise.prescriptionSnapshot.repetitions.match(/\d+/)?.[0] ?? "", duration: "", distance: "" };
    setRecording(key);
    try {
      const updated = await apiRequest<Session>(`/api/workouts/sessions/${session.data!._id}/sets`, {
        method: "POST",
        body: JSON.stringify({
          exerciseIndex,
          set: {
            setNumber,
            weightKg: draft.weight ? Number(draft.weight) : null,
            repetitions: draft.repetitions ? Number(draft.repetitions) : null,
            durationSeconds: draft.duration ? Number(draft.duration) : null,
            distanceMeters: draft.distance ? Number(draft.distance) : null,
            completed,
          },
        }),
      });
      queryClient.setQueryData(["workout-session", requestedDayId], updated);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Серията не беше записана.");
    } finally {
      setRecording("");
    }
  };
  const restAction = async (action: "pause" | "resume" | "add" | "skip") => {
    setBusy(true);
    try {
      const updated = await apiRequest<Session>(`/api/workouts/sessions/${session.data!._id}/rest-timer`, { method: "POST", body: JSON.stringify({ action, ...(action === "add" ? { seconds: 30 } : {}) }) });
      queryClient.setQueryData(["workout-session", requestedDayId], updated);
      setNow(Date.now());
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Таймерът за почивка не беше променен.");
    } finally {
      setBusy(false);
    }
  };
  const updateExercise = async (exerciseIndex: number, action: "skip" | "unskip" | "add-set" | "remove-set" | "replace", replacementExerciseId?: string) => {
    setBusy(true);
    try {
      const updated = await apiRequest<Session>(`/api/workouts/sessions/${session.data!._id}/exercises/${exerciseIndex}`, { method: "POST", body: JSON.stringify({ action, replacementExerciseId }) });
      queryClient.setQueryData(["workout-session", requestedDayId], updated);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Упражнението не беше променено.");
    } finally {
      setBusy(false);
    }
  };
  const changeStatus = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/workouts/sessions/${session.data!._id}/${session.data!.status === "PAUSED" ? "resume" : "pause"}`, { method: "POST", body: "{}" });
      await session.refetch();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Състоянието на тренировката не беше променено.");
    } finally {
      setBusy(false);
    }
  };
  const complete = async () => {
    setBusy(true);
    try {
      const completed = await apiRequest<Session>(`/api/workouts/sessions/${session.data!._id}/complete`, { method: "POST", body: JSON.stringify({ completionKey: `web:${session.data!._id}` }) });
      router.push(`/app/workout/summary/${completed._id}`);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Тренировката не беше завършена.");
      setBusy(false);
    }
  };
  const exerciseNames = new Map((exerciseCatalog.data ?? []).map((item) => [item.exerciseId, item.nameBg]));
  return <div className="page">
    <PageIntro eyebrow="Активна тренировка" title={session.data.workoutNameBg ?? "Тренировъчна сесия"} description="Записвай само действително изпълнените серии. Часовникът се възстановява от записаните времена на сесията." />
    <div className="grid grid-3">
      <Card><CardHead title="Време" /><strong style={{ fontSize: 34, fontVariantNumeric: "tabular-nums" }}>{durationLabel(elapsed)}</strong><p className="muted small">{session.data.status === "PAUSED" ? "Тренировката е на пауза" : "Активно време"}</p></Card>
      <Card><CardHead title="Прогрес" /><strong style={{ fontSize: 28 }}>{session.data.exercises.reduce((sum, exercise) => sum + exercise.sets.filter((set) => set.completed).length, 0)}</strong><p className="muted small">завършени серии</p></Card>
      <Card><CardHead title="Управление" /><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button className="btn secondary" disabled={busy} onClick={() => void changeStatus()}><RotateCcw size={16} />{session.data.status === "PAUSED" ? "Продължи" : "Пауза"}</button><button className="btn" disabled={busy} onClick={() => void complete()}><Check size={16} />Завърши</button></div></Card>
    </div>
    {rest && <Card style={{ marginTop: 18 }}><CardHead title="Почивка между сериите" /><strong style={{ fontSize: 30, fontVariantNumeric: "tabular-nums" }}>{durationLabel(restRemaining)}</strong><div className="quick-actions"><button className="btn secondary" disabled={busy || restRemaining <= 0} onClick={() => void restAction(rest.status === "RUNNING" ? "pause" : "resume")}>{rest.status === "RUNNING" ? "Пауза на почивката" : "Продължи почивката"}</button><button className="btn secondary" disabled={busy} onClick={() => void restAction("add")}>+30 сек</button><button className="btn ghost" disabled={busy} onClick={() => void restAction("skip")}>Пропусни почивката</button></div></Card>}
    <div className="grid" style={{ marginTop: 18 }}>
      {session.data.exercises.map((exercise, exerciseIndex) => <Card key={`${exercise.exerciseId}-${exerciseIndex}`}><CardHead title={exercise.prescriptionSnapshot.nameBg ?? "Упражнение"} /><p className="small muted">{exercise.prescriptionSnapshot.targetMuscles?.join(", ")} · {exercise.prescriptionSnapshot.sets} серии · {exercise.prescriptionSnapshot.repetitions}</p><div className="quick-actions"><button className="btn ghost" disabled={busy} onClick={() => void updateExercise(exerciseIndex, exercise.skipped ? "unskip" : "skip")}>{exercise.skipped ? "Включи упражнението" : "Пропусни упражнението"}</button><button className="btn ghost" disabled={busy || exercise.skipped} onClick={() => void updateExercise(exerciseIndex, "add-set")}>Добави серия</button><button className="btn ghost" disabled={busy || exercise.skipped || exercise.prescriptionSnapshot.sets <= 1} onClick={() => void updateExercise(exerciseIndex, "remove-set")}>Премахни серия</button>{exercise.prescriptionSnapshot.alternatives?.length ? <select aria-label={`Замени ${exercise.prescriptionSnapshot.nameBg ?? "упражнението"}`} className="input" disabled={busy || exercise.skipped || exercise.sets.some((set) => set.completed) || exerciseCatalog.isLoading} defaultValue="" onChange={(event) => { if (event.target.value) void updateExercise(exerciseIndex, "replace", event.target.value); }}><option value="">Замени с…</option>{exercise.prescriptionSnapshot.alternatives.map((id) => <option value={id} key={id}>{exerciseNames.get(id) ?? "Алтернативно упражнение"}</option>)}</select> : null}</div>{exercise.skipped ? <p className="muted">Упражнението е пропуснато и няма да бъде отчетено като изпълнено.</p> : <>{exercise.prescriptionSnapshot.instructionsBg?.length ? <ol className="small muted">{exercise.prescriptionSnapshot.instructionsBg.map((instruction) => <li key={instruction}>{instruction}</li>)}</ol> : null}<div className="grid" style={{ gap: 10 }}>{Array.from({ length: exercise.prescriptionSnapshot.sets }, (_, index) => index + 1).map((setNumber) => {
        const key = `${exerciseIndex}:${setNumber}`;
        const completed = exercise.sets.find((set) => set.setNumber === setNumber && set.completed);
        const draft = drafts[key] ?? { weight: String(exercise.prescriptionSnapshot.suggestedWeightKg ?? ""), repetitions: exercise.prescriptionSnapshot.repetitions.match(/\d+/)?.[0] ?? "", duration: "", distance: "" };
        return <div className="list-item" key={key}><strong>Серия {setNumber}</strong>{exercise.prescriptionSnapshot.measurementType === "WEIGHT_REPS" && <input className="input" style={{ maxWidth: 110 }} type="number" min="0" step="0.5" aria-label={`Тегло за серия ${setNumber}`} value={completed?.weightKg ?? draft.weight} disabled={Boolean(completed)} onChange={(event) => changeDraft(key, "weight", event.target.value)} />}{["WEIGHT_REPS", "REPS"].includes(exercise.prescriptionSnapshot.measurementType ?? "REPS") && <input className="input" style={{ maxWidth: 100 }} type="number" min="0" aria-label={`Повторения за серия ${setNumber}`} value={completed?.repetitions ?? draft.repetitions} disabled={Boolean(completed)} onChange={(event) => changeDraft(key, "repetitions", event.target.value)} />}{exercise.prescriptionSnapshot.measurementType === "TIME" && <input className="input" style={{ maxWidth: 110 }} type="number" min="0" placeholder="сек" value={completed?.durationSeconds ?? draft.duration} disabled={Boolean(completed)} onChange={(event) => changeDraft(key, "duration", event.target.value)} />}{exercise.prescriptionSnapshot.measurementType === "DISTANCE_TIME" && <input className="input" style={{ maxWidth: 120 }} type="number" min="0" placeholder="метри" value={completed?.distanceMeters ?? draft.distance} disabled={Boolean(completed)} onChange={(event) => changeDraft(key, "distance", event.target.value)} />}<button className={completed ? "btn secondary" : "btn"} disabled={recording === key || session.data!.status !== "ACTIVE"} onClick={() => void recordSet(exerciseIndex, setNumber, !completed)}>{completed ? <><RotateCcw size={16} />Отмени серията</> : recording === key ? <LoaderCircle className="spin" size={16} /> : "Завърши серията"}</button></div>;
      })}</div></>}</Card>)}
    </div>
  </div>;
}

function SessionSummary({ id }: { id: string }) {
  const summary = useQuery({ queryKey: ["workout-summary", id], queryFn: () => apiRequest<Session["summary"]>(`/api/workouts/sessions/${id}/summary`) });
  return <div className="page"><PageIntro eyebrow="Резултат" title="Завършена тренировка" description="Обобщението е изчислено от действително записаните серии." /><Card><CardHead title="Обобщение" />{summary.data ? <><p><strong>{summary.data.completedSetCount ?? 0}</strong> завършени серии</p><p><strong>{Math.round((summary.data.totalDurationSeconds ?? 0) / 60)}</strong> минути</p></> : <p className="muted">Няма налично обобщение.</p>}<Link className="btn secondary" href="/app/workout">Към тренировките</Link></Card></div>;
}
