"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight, Download, FileText, LogOut, Moon, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { apiRequest, localDate } from "@/lib/api-client";
import { ActivityChart, NutritionChart, StrengthChart } from "./charts";
import { useStore } from "./providers";
import { Card, CardHead, Modal, PageIntro } from "./ui";

type StoredReport = { _id: string; type: "WEEKLY" | "MONTHLY"; startDate: string; endDate: string; nutritionSummary: Record<string, unknown> | null; workoutSummary: Record<string, unknown> | null; recoverySummary: Record<string, unknown> | null; recommendationsBg: string[]; dataCompleteness: number };
type AccountOverview = {
  user: { firstName: string; lastName: string; email: string };
  profile: { birthDate?: string | null; heightCm?: number | null; weightKg?: number | null; measurementSystem?: "METRIC" | "IMPERIAL"; timeZone?: string } | null;
  preferences: { dietaryPatterns?: string[]; allergies?: string[]; intolerances?: string[]; mealFrequency?: number; trainingEnvironment?: string; trainingDays?: number[]; preferredDurationMinutes?: number; equipment?: string[] } | null;
  settings: { notificationPreferences?: Record<string, boolean>; measurementSystem?: "METRIC" | "IMPERIAL" } | null;
  subscription: { plan?: string; status?: string; entitlementActive?: boolean; currentPeriodEnd?: string | null; cancelAtPeriodEnd?: boolean } | null;
};

const reportFieldLabels: Record<string, string> = {
  mealsLogged: "Записани хранения",
  daysWithMeals: "Дни със записано хранене",
  averageEnergyKcal: "Среден дневен енергиен прием",
  loggedDays: "Дни с данни",
  targetEnergyKcal: "Дневна енергийна цел",
  completedWorkouts: "Завършени тренировки",
  completedSets: "Завършени серии",
  totalDurationMinutes: "Общо време за тренировки",
  energy: "Средна енергия",
  fatigue: "Средна умора",
  muscleSoreness: "Средна мускулна треска",
  averageSleepHours: "Среден сън",
};

function reportValue(key: string, value: unknown) {
  if (typeof value === "boolean") return value ? "Да" : "Не";
  if (typeof value === "number") {
    const formatted = new Intl.NumberFormat("bg-BG", { maximumFractionDigits: 1 }).format(value);
    if (["averageEnergyKcal", "targetEnergyKcal"].includes(key)) return `${formatted} kcal`;
    if (key === "totalDurationMinutes") return `${formatted} мин`;
    if (key === "averageSleepHours") return `${formatted} часа`;
    return formatted;
  }
  return String(value);
}

function summaryRows(value: Record<string, unknown> | null | undefined) {
  const rows = Object.entries(value ?? {}).filter(([, item]) => ["string", "number", "boolean"].includes(typeof item));
  return rows.length ? rows.map(([key, item]) => <div className="list-item" key={key}><span>{reportFieldLabels[key] ?? key.replace(/([a-zа-я])([A-ZА-Я])/g, "$1 $2")}</span><strong>{reportValue(key, item)}</strong></div>) : <p className="muted small">Няма достатъчно данни за този раздел.</p>;
}

export function Reports({ id }: { id?: string }) {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["reports"], queryFn: () => apiRequest<StoredReport[]>("/api/reports?limit=100"), enabled: !id });
  const detail = useQuery({ queryKey: ["report", id], queryFn: () => apiRequest<StoredReport>(`/api/reports/${id}`), enabled: Boolean(id) });
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const generate = async () => {
    setGenerating(true);
    setError("");
    const endDate = localDate();
    const start = new Date(`${endDate}T12:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 6);
    try {
      await apiRequest("/api/reports/generate", { method: "POST", body: JSON.stringify({ type: "WEEKLY", startDate: start.toISOString().slice(0, 10), endDate }) });
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Докладът не беше създаден.");
    } finally { setGenerating(false); }
  };
  if (id) {
    const report = detail.data;
    return <div className="page"><PageIntro eyebrow="Доклад" title={report ? `${report.type === "WEEKLY" ? "Седмичен" : "Месечен"} доклад` : "Зареждане на доклада"} description={report ? `${report.startDate} – ${report.endDate}` : ""} action={<button className="btn secondary" onClick={() => window.print()}><FileText size={16} />Отпечатай доклада</button>} />{report ? <div className="grid grid-2"><Card><CardHead title="Хранене" /><NutritionChart period={report} />{summaryRows(report.nutritionSummary)}</Card><Card><CardHead title="Тренировки" /><ActivityChart period={report} />{summaryRows(report.workoutSummary)}</Card><Card><CardHead title="Силов прогрес" /><StrengthChart period={report} /></Card><Card><CardHead title="Пълнота на данните" /><strong style={{ fontSize: 28 }}>{Math.round(report.dataCompleteness * 100)}%</strong></Card><Card><CardHead title="Възстановяване" />{summaryRows(report.recoverySummary)}</Card><Card><CardHead title="Препоръки" />{report.recommendationsBg.length ? report.recommendationsBg.map((recommendation) => <div className="list-item" key={recommendation}><Check size={16} color="var(--brand)" /><span>{recommendation}</span></div>) : <p className="muted">Няма препоръки за този период.</p>}</Card></div> : detail.isLoading ? <Card><p className="muted">Зареждаме доклада…</p></Card> : <Card><p className="error-text">Докладът не е намерен.</p></Card>}</div>;
  }
  return <div className="page"><PageIntro eyebrow="Доклади" title="Твоите реални обобщения" description="Докладите се изчисляват от записаните хранения, тренировки и възстановяване." action={<button className="btn" disabled={generating} onClick={() => void generate()}>{generating ? "Създаваме…" : "Създай седмичен доклад"}</button>} />{error && <p className="error-text" role="alert">{error}</p>}{list.data?.length ? <div className="grid grid-2">{list.data.map((report) => <Link href={`/app/reports/${report._id}`} key={report._id}><Card><div className="card-head"><span className="badge">{report.type === "WEEKLY" ? "Седмичен" : "Месечен"}</span><span className="small muted">{report.startDate} – {report.endDate}</span></div><h3>Доклад за периода</h3><span className="btn ghost">Прочети доклада <ChevronRight size={16} /></span></Card></Link>)}</div> : list.isLoading ? <Card><p className="muted">Зареждаме докладите…</p></Card> : <Card><p className="muted">Все още няма създадени доклади.</p></Card>}</div>;
}

export function Notifications() {
  const { notifications, readNotification, deleteNotification } = useStore();
  return <div className="page"><PageIntro eyebrow="Известия" title="Важните промени на едно място" description="Промени в плана, напомняния, рекорди и доклади." action={<button className="btn secondary" onClick={() => readNotification()}>Отбележи всички като прочетени</button>} /><Card>{notifications.length ? notifications.map((notification) => <div className="list-item" key={notification.id} style={{ opacity: notification.read ? 0.65 : 1 }}><button style={{ flex: 1, textAlign: "left", background: "none", border: 0 }} onClick={() => readNotification(notification.id)}><strong>{notification.title}</strong><div className="small muted">{notification.body}</div><div className="tiny muted">{notification.time}</div></button><button className="icon-btn" aria-label="Изтрий известието" onClick={() => deleteNotification(notification.id)}><Trash2 size={16} /></button></div>) : <p className="muted">Няма известия.</p>}</Card></div>;
}

const settingsNav = [["", "Настройки"], ["account", "Профил"], ["nutrition", "Хранене"], ["workout", "Тренировки"], ["notifications", "Известия"], ["privacy", "Поверителност"], ["subscription", "Абонамент"]] as const;

export function SettingsPage({ section, profile = false }: { section?: string; profile?: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { refreshData, theme, toggleTheme, toast } = useStore();
  const account = useQuery({ queryKey: ["account-overview"], queryFn: () => apiRequest<AccountOverview>("/api/account") });
  const selected = profile ? "account" : section ?? "";
  const [form, setForm] = useState<Record<string, string>>({});
  const [notificationPreferences, setNotificationPreferences] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"logout" | "delete" | null>(null);
  const [deleteText, setDeleteText] = useState("");
  useEffect(() => {
    const value = account.data;
    if (!value) return;
    setForm({ firstName: value.user.firstName, lastName: value.user.lastName, email: value.user.email, birthDate: value.profile?.birthDate?.slice(0, 10) ?? "", heightCm: String(value.profile?.heightCm ?? ""), weightKg: String(value.profile?.weightKg ?? ""), dietaryPatterns: value.preferences?.dietaryPatterns?.join(", ") ?? "", allergies: value.preferences?.allergies?.join(", ") ?? "", intolerances: value.preferences?.intolerances?.join(", ") ?? "", mealFrequency: String(value.preferences?.mealFrequency ?? 4), trainingEnvironment: value.preferences?.trainingEnvironment ?? "GYM", trainingDays: value.preferences?.trainingDays?.join(",") ?? "", preferredDurationMinutes: String(value.preferences?.preferredDurationMinutes ?? 45), equipment: value.preferences?.equipment?.join(", ") ?? "", measurementSystem: value.settings?.measurementSystem ?? value.profile?.measurementSystem ?? "METRIC" });
    setNotificationPreferences(value.settings?.notificationPreferences ?? {});
  }, [account.data]);
  const field = (name: string, value: string) => setForm((current) => ({ ...current, [name]: value }));
  const split = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);
  const save = async () => {
    setBusy(true);
    try {
      if (selected === "" || selected === "account") {
        await Promise.all([
          apiRequest("/api/account", { method: "PATCH", body: JSON.stringify({ firstName: form.firstName, lastName: form.lastName }) }),
          apiRequest("/api/profile", { method: "PATCH", body: JSON.stringify({ birthDate: form.birthDate || null, heightCm: form.heightCm ? Number(form.heightCm) : null, weightKg: form.weightKg ? Number(form.weightKg) : null, measurementSystem: form.measurementSystem }) }),
        ]);
      } else if (selected === "nutrition") await apiRequest("/api/preferences", { method: "PATCH", body: JSON.stringify({ dietaryPatterns: split(form.dietaryPatterns ?? ""), allergies: split(form.allergies ?? ""), intolerances: split(form.intolerances ?? ""), mealFrequency: Number(form.mealFrequency) }) });
      else if (selected === "workout") await apiRequest("/api/preferences", { method: "PATCH", body: JSON.stringify({ trainingEnvironment: form.trainingEnvironment, trainingDays: split(form.trainingDays ?? "").map(Number).filter((day) => day >= 1 && day <= 7), preferredDurationMinutes: Number(form.preferredDurationMinutes), equipment: split(form.equipment ?? "") }) });
      else if (selected === "notifications") await apiRequest("/api/settings", { method: "PATCH", body: JSON.stringify({ notificationPreferences }) });
      await queryClient.invalidateQueries({ queryKey: ["account-overview"] });
      await refreshData();
      toast("Промените са запазени.");
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Промените не бяха запазени."); } finally { setBusy(false); }
  };
  const logout = async () => { await apiRequest("/api/auth/logout", { method: "POST", body: "{}" }); router.push("/login"); router.refresh(); };
  const removeAccount = async () => { await apiRequest("/api/account", { method: "DELETE", body: JSON.stringify({ confirmation: deleteText }) }); router.push("/"); router.refresh(); };
  const notificationLabels: Record<string, string> = { workoutReminders: "Напомняния за тренировки", mealReminders: "Напомняния за хранене", weeklyReports: "Седмични доклади", planUpdates: "Промени в плана", personalRecords: "Лични рекорди" };
  return <div className="page"><PageIntro eyebrow={profile ? "Личен профил" : "Настройки"} title={profile ? "Твоят профил" : settingsNav.find(([path]) => path === selected)?.[1] ?? "Настройки"} description="Данните се зареждат и запазват в твоя профил." />{!profile && <div className="tabs" style={{ marginBottom: 18 }}>{settingsNav.map(([path, label]) => <Link href={`/app/settings${path ? `/${path}` : ""}`} className={`tab ${selected === path ? "active" : ""}`} key={path}>{label}</Link>)}</div>}{account.isLoading ? <Card><p className="muted">Зареждаме настройките…</p></Card> : <div className="grid grid-3"><Card className="span-2"><CardHead title={selected === "nutrition" ? "Предпочитания за хранене" : selected === "workout" ? "Предпочитания за тренировки" : selected === "notifications" ? "Известия" : selected === "privacy" ? "Поверителност и данни" : selected === "subscription" ? "Абонамент" : "Лични данни"} />{(selected === "" || selected === "account") && <><div className="grid grid-2"><TextField label="Име" value={form.firstName} onChange={(value) => field("firstName", value)} /><TextField label="Фамилия" value={form.lastName} onChange={(value) => field("lastName", value)} /></div><TextField label="Имейл" value={form.email} readOnly /><div className="grid grid-3"><TextField label="Дата на раждане" type="date" value={form.birthDate} onChange={(value) => field("birthDate", value)} /><TextField label="Ръст (см)" type="number" value={form.heightCm} onChange={(value) => field("heightCm", value)} /><TextField label="Тегло (кг)" type="number" value={form.weightKg} onChange={(value) => field("weightKg", value)} /></div></>}{selected === "nutrition" && <><TextField label="Начини на хранене (разделени със запетая)" value={form.dietaryPatterns} onChange={(value) => field("dietaryPatterns", value)} /><TextField label="Алергии" value={form.allergies} onChange={(value) => field("allergies", value)} /><TextField label="Непоносимости" value={form.intolerances} onChange={(value) => field("intolerances", value)} /><TextField label="Брой хранения" type="number" value={form.mealFrequency} onChange={(value) => field("mealFrequency", value)} /></>}{selected === "workout" && <><TextField label="Място за тренировки" value={form.trainingEnvironment} onChange={(value) => field("trainingEnvironment", value)} /><TextField label="Тренировъчни дни (1–7)" value={form.trainingDays} onChange={(value) => field("trainingDays", value)} /><TextField label="Продължителност (минути)" type="number" value={form.preferredDurationMinutes} onChange={(value) => field("preferredDurationMinutes", value)} /><TextField label="Оборудване" value={form.equipment} onChange={(value) => field("equipment", value)} /></>}{selected === "notifications" && Object.entries(notificationLabels).map(([key, label]) => <label className="list-item" key={key}><span>{label}</span><input type="checkbox" checked={notificationPreferences[key] ?? false} onChange={(event) => setNotificationPreferences((current) => ({ ...current, [key]: event.target.checked }))} /></label>)}{selected === "privacy" && <><p className="small muted">Можеш да изтеглиш копие на данните си или да изтриеш акаунта и свързаните записи.</p><Link className="btn secondary" href="/api/account/export"><Download size={16} />Изтегли данните</Link><button className="btn danger" onClick={() => setConfirm("delete")}><Trash2 size={16} />Изтрий акаунта</button></>}{selected === "subscription" && <><div className="list-item"><span>План</span><strong>{account.data?.subscription?.plan ?? "NONE"}</strong></div><div className="list-item"><span>Състояние</span><strong>{account.data?.subscription?.status ?? "INACTIVE"}</strong></div><div className="list-item"><span>Достъп</span><strong>{account.data?.subscription?.entitlementActive ? "Активен" : "Неактивен"}</strong></div>{account.data?.subscription?.currentPeriodEnd && <div className="list-item"><span>Текущ период до</span><strong>{new Intl.DateTimeFormat("bg-BG", { dateStyle: "medium" }).format(new Date(account.data.subscription.currentPeriodEnd))}</strong></div>}</>}{!["privacy", "subscription"].includes(selected) && <button className="btn" disabled={busy} onClick={() => void save()}>{busy ? "Запазваме…" : "Запази промените"}</button>}</Card><Card><CardHead title="Външен вид" /><button className="btn secondary" onClick={toggleTheme}><Moon size={16} />{theme === "light" ? "Тъмна тема" : "Светла тема"}</button><div className="field"><label>Мерни единици</label><select className="select" value={form.measurementSystem ?? "METRIC"} onChange={(event) => field("measurementSystem", event.target.value)}><option value="METRIC">Метрични</option><option value="IMPERIAL">Имперски</option></select></div><button className="btn secondary" onClick={() => setConfirm("logout")}><LogOut size={16} />Изход</button></Card></div>}{confirm && <Modal title={confirm === "delete" ? "Изтриване на акаунта" : "Изход от FormUp"} onClose={() => setConfirm(null)}>{confirm === "delete" ? <><p className="small muted">Въведи ИЗТРИЙ, за да потвърдиш необратимото изтриване.</p><input className="input" value={deleteText} onChange={(event) => setDeleteText(event.target.value)} /><button className="btn danger" disabled={deleteText !== "ИЗТРИЙ"} onClick={() => void removeAccount()}>Изтрий окончателно</button></> : <button className="btn" onClick={() => void logout()}>Потвърди изхода</button>}</Modal>}</div>;
}

function TextField({ label, value = "", type = "text", readOnly = false, onChange }: { label: string; value?: string; type?: string; readOnly?: boolean; onChange?: (value: string) => void }) {
  return <div className="field"><label>{label}</label><input className="input" type={type} value={value} readOnly={readOnly} onChange={(event) => onChange?.(event.target.value)} /></div>;
}
