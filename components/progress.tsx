"use client";
import Image from "next/image";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Plus, Trash2, Trophy } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { apiRequest, localDate } from "@/lib/api-client";
import { ActivityChart, MuscleChart, NutritionChart, StrengthChart } from "./charts";
import { useStore } from "./providers";
import { Card, CardHead, EmptyState, Modal, PageIntro } from "./ui";

type NutrientValue = { nutrientId: string; amount: number | null; unit: string };
type PersonalRecord = { _id: string; exerciseId: string; recordType: string; value: number; unit: string; achievedAt: string; sessionId: string };
type ProgressData = {
  period: { startDate: string; endDate: string };
  nutrition: { meals: number; daysLogged: number; nutrients: NutrientValue[]; daily: Array<{ date: string; nutrients: NutrientValue[] }>; water: Array<{ _id: string; amountMl: number }> };
  activity: { completedWorkouts: number; daily: Array<{ date: string; workouts: number; durationSeconds: number; completedSets: number }>; muscleDistribution: Array<{ name: string; value: number }> };
  recovery: Array<{ _id: string; localDate: string; energy: number; fatigue: number; muscleSoreness: number }>;
  measurements: MeasurementRow[];
  personalRecords: PersonalRecord[];
};
type Exercise = { exerciseId: string; nameBg: string; exerciseType: string; primaryMuscles: string[]; measurementType: string };
type NutrientDefinition = { nutrientId: string; nameBg: string; category: string; unit: string; descriptionBg: string; foodSourcesBg: string[] };
type MeasurementRow = { _id: string; type: "WEIGHT" | "WAIST" | "CHEST" | "ARM" | "HIPS" | "CUSTOM"; value: number; unit: "kg" | "cm" | "lb" | "in"; measuredAt: string; notes?: string | null };
type Photo = { _id: string; localDate?: string | null; category?: string | null; notes?: string | null; createdAt: string };

function dateOffset(offset: number) {
  const value = new Date(`${localDate()}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}

function useProgress() {
  const startDate = dateOffset(-29);
  const endDate = localDate();
  return useQuery({ queryKey: ["progress-overview", startDate, endDate], queryFn: () => apiRequest<ProgressData>(`/api/progress?startDate=${startDate}&endDate=${endDate}`), staleTime: 60_000 });
}

const tabs = <div className="tabs" style={{ marginBottom: 18 }}><Link className="tab" href="/app/progress">Преглед</Link><Link className="tab" href="/app/progress/nutrition">Хранене</Link><Link className="tab" href="/app/progress/micronutrients">Микронутриенти</Link><Link className="tab" href="/app/progress/strength">Сила</Link><Link className="tab" href="/app/progress/activity">Активност</Link><Link className="tab" href="/app/progress/calendar">Календар</Link><Link className="tab" href="/app/progress/photos">Снимки</Link><Link className="tab" href="/app/progress/measurements">Измервания</Link></div>;

function nutrientAmount(items: NutrientValue[], id: string) {
  return items.find((item) => item.nutrientId === id)?.amount ?? null;
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("bg-BG", { dateStyle: "medium" }).format(new Date(date.length === 10 ? `${date}T12:00:00Z` : date));
}

export function ProgressPage({ section, id }: { section?: string; id?: string }) {
  if (section === "nutrition") return <NutritionStats />;
  if (section === "micronutrients") return <MicroStats />;
  if (section === "strength") return <Strength id={id} />;
  if (section === "activity") return <Activity />;
  if (section === "calendar") return <Calendar />;
  if (section === "photos") return <Photos />;
  if (section === "measurements") return <Measurements />;
  return <Overview />;
}

function Overview() {
  const query = useProgress();
  const data = query.data;
  return <div className="page"><PageIntro eyebrow="Прогрес" title="Реалните ти записи на едно място" description="Статистиката се изчислява само от потвърдени хранения, завършени тренировки и записани измервания." />{tabs}{query.isLoading ? <Card><p className="muted">Зареждаме записите…</p></Card> : !data ? <EmptyState title="Няма налични данни" body="Запиши хранене или тренировка, за да започне проследяването." /> : <><div className="grid grid-4"><Card><span className="small muted">Хранения</span><strong style={{ fontSize: 30, display: "block" }}>{data.nutrition.meals}</strong></Card><Card><span className="small muted">Дни с дневник</span><strong style={{ fontSize: 30, display: "block" }}>{data.nutrition.daysLogged}</strong></Card><Card><span className="small muted">Завършени тренировки</span><strong style={{ fontSize: 30, display: "block" }}>{data.activity.completedWorkouts}</strong></Card><Card><span className="small muted">Лични рекорди</span><strong style={{ fontSize: 30, display: "block" }}>{data.personalRecords.length}</strong></Card></div><div className="grid grid-2" style={{ marginTop: 18 }}><Card><CardHead title="Хранене за последните 30 дни" /><NutritionChart /></Card><Card><CardHead title="Тренировъчна активност" /><ActivityChart /></Card><Card><CardHead title="Силови постижения" /><StrengthChart /></Card><Card><CardHead title="Разпределение по мускулни групи" /><MuscleChart /></Card></div></>}</div>;
}

function NutritionStats() {
  const data = useProgress().data;
  const nutrients = data?.nutrition.nutrients ?? [];
  const water = data?.nutrition.water.reduce((sum, item) => sum + item.amountMl, 0) ?? 0;
  return <div className="page"><PageIntro eyebrow="Хранителна статистика" title="Прием според записаните хранения" description="Липсващите хранителни стойности не се представят като нулев прием." />{tabs}<div className="grid grid-3"><Card className="span-2"><CardHead title="Калории" /><NutritionChart /></Card><Card><CardHead title="Общо за периода" />{[["Енергия", nutrientAmount(nutrients, "energy"), "kcal"], ["Белтъчини", nutrientAmount(nutrients, "protein"), "g"], ["Въглехидрати", nutrientAmount(nutrients, "carbohydrates"), "g"], ["Мазнини", nutrientAmount(nutrients, "fat"), "g"], ["Фибри", nutrientAmount(nutrients, "fiber"), "g"], ["Вода", water, "мл"]].map(([label, value, unit]) => <div className="list-item" key={String(label)}><span>{label}</span><strong>{value === null ? "Няма данни" : `${Math.round(Number(value))} ${unit}`}</strong></div>)}</Card></div></div>;
}

function MicroStats() {
  const [q, setQ] = useState("");
  const definitions = useQuery({ queryKey: ["nutrient-definitions"], queryFn: () => apiRequest<NutrientDefinition[]>("/api/nutrients?limit=100") });
  const recorded = useProgress().data?.nutrition.nutrients ?? [];
  const list = (definitions.data ?? []).filter((item) => ["VITAMIN", "MINERAL", "OTHER"].includes(item.category) && item.nameBg.toLocaleLowerCase("bg-BG").includes(q.toLocaleLowerCase("bg-BG")));
  return <div className="page"><PageIntro eyebrow="Микронутриенти" title="Витамини и минерали от реалните записи" description="Показваме стойност само когато записаните храни съдържат такава информация; не допълваме липсващи данни." />{tabs}<Card style={{ marginBottom: 18 }}><div className="field" style={{ margin: 0 }}><label>Търси хранително вещество</label><input className="input" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Витамин или минерал" /></div></Card>{list.length ? <div className="grid grid-3">{list.map((definition) => { const value = recorded.find((item) => item.nutrientId === definition.nutrientId); return <Card key={definition.nutrientId}><CardHead title={definition.nameBg} action={<span className="badge neutral">{definition.category === "VITAMIN" ? "Витамин" : definition.category === "MINERAL" ? "Минерал" : "Друго"}</span>} /><strong style={{ fontSize: 25 }}>{value?.amount === null || value?.amount === undefined ? "Няма данни" : `${Math.round(value.amount * 100) / 100} ${value.unit}`}</strong><p className="small muted">{definition.descriptionBg}</p>{definition.foodSourcesBg.length ? <p className="tiny muted">Източници: {definition.foodSourcesBg.join(", ")}</p> : null}</Card>; })}</div> : <EmptyState title="Няма налични данни за микронутриенти" body="Каталогът или записаните храни не съдържат проверени стойности за този избор." />}</div>;
}

function Strength({ id }: { id?: string }) {
  const [q, setQ] = useState("");
  const exercises = useQuery({ queryKey: ["exercise-catalog"], queryFn: () => apiRequest<Exercise[]>("/api/exercises?limit=100") });
  const records = useProgress().data?.personalRecords ?? [];
  const byExercise = useMemo(() => new Map((exercises.data ?? []).map((exercise) => [exercise.exerciseId, exercise])), [exercises.data]);
  if (id) {
    const exercise = byExercise.get(id);
    const history = records.filter((record) => record.exerciseId === id).sort((left, right) => new Date(right.achievedAt).getTime() - new Date(left.achievedAt).getTime());
    return <div className="page"><PageIntro eyebrow="Силов прогрес" title={exercise?.nameBg ?? id} description="Показани са само действително постигнати лични резултати." />{history.length ? <div className="grid grid-3"><Card className="span-2"><CardHead title="Представяне във времето" /><StrengthChart /></Card><Card><CardHead title="Най-добри резултати" />{history.map((record) => <div className="list-item" key={record._id}><div><strong>{record.value} {record.unit}</strong><div className="tiny muted">{formatDate(record.achievedAt)} · {record.recordType}</div></div></div>)}</Card></div> : <EmptyState title="Все още няма резултати" body="Завърши поне една серия от това упражнение." />}</div>;
  }
  const exerciseIds = [...new Set(records.map((record) => record.exerciseId))];
  const visible = exerciseIds.map((exerciseId) => byExercise.get(exerciseId) ?? { exerciseId, nameBg: exerciseId, exerciseType: "", primaryMuscles: [], measurementType: "" }).filter((exercise) => exercise.nameBg.toLocaleLowerCase("bg-BG").includes(q.toLocaleLowerCase("bg-BG")));
  return <div className="page"><PageIntro eyebrow="Силов прогрес" title="Постижения по упражнения" description="Няма изкуствени криви или начални стойности — всяка точка идва от завършена серия." />{tabs}<Card style={{ marginBottom: 18 }}><div className="field" style={{ margin: 0 }}><label>Търси упражнение</label><input className="input" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Име на упражнение" /></div></Card>{visible.length ? <div className="grid grid-3">{visible.map((exercise) => { const best = records.filter((record) => record.exerciseId === exercise.exerciseId).sort((left, right) => right.value - left.value)[0]; return <Link href={`/app/progress/strength/${exercise.exerciseId}`} key={exercise.exerciseId}><Card><CardHead title={exercise.nameBg} action={<Trophy size={17} color="var(--brand)" />} /><p className="small muted">{exercise.primaryMuscles.join(", ")}</p><div className="list-item"><span>Най-добър запис</span><strong>{best.value} {best.unit}</strong></div></Card></Link>; })}</div> : <EmptyState title="Все още няма силови резултати" body="Личните рекорди ще се появят след завършена тренировка." />}</div>;
}

function Activity() {
  const data = useProgress().data;
  const totalSeconds = data?.activity.daily.reduce((sum, day) => sum + day.durationSeconds, 0) ?? 0;
  const totalSets = data?.activity.daily.reduce((sum, day) => sum + day.completedSets, 0) ?? 0;
  return <div className="page"><PageIntro eyebrow="Активност" title="Постоянство и тренировъчен баланс" description="Всички стойности са изчислени от завършени тренировъчни сесии." />{tabs}<div className="grid grid-3"><Card className="span-2"><CardHead title="Завършени серии по дни" /><ActivityChart /></Card><Card><CardHead title="Общо за периода" /><div className="list-item"><span>Тренировки</span><strong>{data?.activity.completedWorkouts ?? 0}</strong></div><div className="list-item"><span>Активно време</span><strong>{Math.round(totalSeconds / 60)} мин</strong></div><div className="list-item"><span>Серии</span><strong>{totalSets}</strong></div></Card><Card className="span-2"><CardHead title="Натоварване по мускулни групи" /><MuscleChart /></Card></div></div>;
}

function Calendar() {
  const data = useProgress().data;
  const dates = new Set([...(data?.nutrition.daily.map((day) => day.date) ?? []), ...(data?.activity.daily.map((day) => day.date) ?? []), ...(data?.nutrition.water.map((day) => day._id) ?? [])]);
  const rows = [...dates].sort().reverse();
  return <div className="page"><PageIntro eyebrow="Календар" title="История на записаната активност" description="Празните дни остават празни и не се представят като неуспех." />{tabs}<Card><CardHead title="Последните 30 дни" />{rows.length ? rows.map((date) => { const nutrition = data?.nutrition.daily.find((day) => day.date === date); const activity = data?.activity.daily.find((day) => day.date === date); const water = data?.nutrition.water.find((day) => day._id === date)?.amountMl ?? 0; return <div className="list-item" key={date}><div><strong>{formatDate(date)}</strong><div className="small muted">{nutrition ? "Записано хранене" : "Без хранене"} · {activity ? `${activity.workouts} тренировка` : "Без тренировка"} · {water} мл вода</div></div></div>; }) : <p className="muted small">Все още няма записана активност.</p>}</Card></div>;
}

function Photos() {
  const queryClient = useQueryClient();
  const { toast } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const profile = useQuery({
    queryKey: ["profile"],
    queryFn: () => apiRequest<{ progressPhotosEligible?: boolean } | null>("/api/profile"),
  });
  const canUpload = profile.data?.progressPhotosEligible === true;
  const photos = useQuery({ queryKey: ["progress-photos"], queryFn: () => apiRequest<Photo[]>("/api/files") });
  const add = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("image", file);
      form.set("kind", "PROGRESS_PHOTO");
      form.set("localDate", localDate());
      form.set("category", "front");
      const response = await fetch("/api/files", { method: "POST", credentials: "same-origin", body: form });
      const payload = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(payload.error?.message ?? "Снимката не беше запазена.");
      await queryClient.invalidateQueries({ queryKey: ["progress-photos"] });
      toast("Снимката е запазена защитено в профила ти.");
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Снимката не беше запазена."); } finally { setBusy(false); }
  };
  const remove = async (id: string) => { await apiRequest(`/api/files/${id}`, { method: "DELETE" }); await queryClient.invalidateQueries({ queryKey: ["progress-photos"] }); };
  return <div className="page"><PageIntro eyebrow="Снимки на прогреса" title="Лична хронология под твой контрол" description="Снимките са частни, достъпни само за твоя профил и не се използват за оценка на външния вид." action={canUpload ? <><input hidden ref={input} type="file" accept="image/jpeg,image/png,image/webp" capture="user" onChange={(event) => void add(event.target.files?.[0])} /><button className="btn" disabled={busy} onClick={() => input.current?.click()}><Camera size={17} />Добави снимка</button></> : undefined} />{tabs}{profile.isLoading ? <Card><p className="muted">Проверяваме наличността на функцията…</p></Card> : profile.isError ? <Card><p className="error-text">Правото за добавяне на снимки не можа да бъде проверено.</p></Card> : <>{!canUpload && <Card><p className="muted small">Добавянето на снимки не е активирано за профила ти.</p></Card>}{photos.isLoading ? <Card><p className="muted">Зареждаме снимките…</p></Card> : photos.isError ? <Card><p className="error-text">Снимките не можаха да бъдат заредени.</p></Card> : photos.data?.length ? <div className="grid grid-3">{photos.data.map((photo) => <Card key={photo._id} style={{ padding: 0, overflow: "hidden" }}><Image src={`/api/files/${photo._id}`} alt="Лична снимка на прогреса" width={500} height={650} unoptimized style={{ height: 340, width: "100%", objectFit: "cover" }} /><div style={{ padding: 18 }}><strong>{formatDate(photo.localDate ?? photo.createdAt)}</strong><button className="icon-btn" aria-label="Изтрий снимката" onClick={() => void remove(photo._id)}><Trash2 size={16} /></button></div></Card>)}</div> : <Card><EmptyState title="Все още няма лични снимки" body="Добавянето на снимки е напълно незадължително." /></Card>}</>}</div>;
}

function Measurements() {
  const queryClient = useQueryClient();
  const { toast } = useStore();
  const rows = useQuery({ queryKey: ["measurements"], queryFn: () => apiRequest<MeasurementRow[]>("/api/measurements?limit=100") });
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<MeasurementRow["type"]>("WEIGHT");
  const [value, setValue] = useState("");
  const unit = type === "WEIGHT" ? "kg" : "cm";
  const save = async () => { const numeric = Number(value); if (!Number.isFinite(numeric) || numeric <= 0) return; await apiRequest("/api/measurements", { method: "POST", body: JSON.stringify({ type, value: numeric, unit, measuredAt: new Date().toISOString() }) }); await queryClient.invalidateQueries({ queryKey: ["measurements"] }); await queryClient.invalidateQueries({ queryKey: ["progress-overview"] }); setOpen(false); setValue(""); toast("Измерването е записано."); };
  const remove = async (id: string) => { await apiRequest(`/api/measurements/${id}`, { method: "DELETE" }); await queryClient.invalidateQueries({ queryKey: ["measurements"] }); };
  const labels: Record<MeasurementRow["type"], string> = { WEIGHT: "Тегло", WAIST: "Талия", CHEST: "Гръдна обиколка", ARM: "Ръка", HIPS: "Ханш", CUSTOM: "Друго" };
  return <div className="page"><PageIntro eyebrow="Измервания" title="Допълнителен контекст за прогреса" description="Измерванията са по избор и не се използват като единствена мярка за успех." action={<button className="btn" onClick={() => setOpen(true)}><Plus size={16} />Добави измерване</button>} />{tabs}<Card><CardHead title="История" />{rows.data?.length ? rows.data.map((row) => <div className="list-item" key={row._id}><div><strong>{labels[row.type]} · {row.value} {row.unit}</strong><div className="tiny muted">{formatDate(row.measuredAt)}</div></div><button className="icon-btn" aria-label="Изтрий измерването" onClick={() => void remove(row._id)}><Trash2 size={16} /></button></div>) : <p className="muted small">Все още няма записани измервания.</p>}</Card>{open && <Modal title="Добави измерване" onClose={() => setOpen(false)}><div className="field"><label>Вид</label><select className="select" value={type} onChange={(event) => setType(event.target.value as MeasurementRow["type"])}>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div><div className="field"><label>Стойност ({unit})</label><input className="input" type="number" min="0" step="0.1" value={value} onChange={(event) => setValue(event.target.value)} /></div><button className="btn" style={{ width: "100%" }} disabled={!value} onClick={() => void save()}>Запази измерването</button></Modal>}</div>;
}
