"use client";
import { useQuery } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiRequest, localDate } from "@/lib/api-client";

type NutrientValue = { nutrientId: string; amount: number | null; unit: string };
type ProgressData = {
  nutrition: { daily: Array<{ date: string; nutrients: NutrientValue[] }> };
  activity: {
    daily: Array<{ date: string; workouts: number; durationSeconds: number; completedSets: number }>;
    muscleDistribution: Array<{ name: string; value: number }>;
  };
  personalRecords: Array<{ exerciseId: string; recordType: string; value: number; unit: string; achievedAt: string }>;
};
type ProgressPeriod = { startDate: string; endDate: string };

const tip = {
  contentStyle: {
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    color: "var(--text)",
    fontSize: 12,
  },
};

function dateOffset(offset: number) {
  const date = new Date(`${localDate()}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function useProgressData(period?: ProgressPeriod) {
  const startDate = period?.startDate ?? dateOffset(-29);
  const endDate = period?.endDate ?? localDate();
  return useQuery({
    queryKey: ["progress-overview", startDate, endDate],
    queryFn: () => apiRequest<ProgressData>(`/api/progress?startDate=${startDate}&endDate=${endDate}`),
    staleTime: 60_000,
  });
}

function dayLabel(date: string) {
  return new Intl.DateTimeFormat("bg-BG", { day: "2-digit", month: "2-digit" }).format(new Date(`${date}T12:00:00Z`));
}

function EmptyChart() {
  return <div className="chart-wrap" style={{ display: "grid", placeItems: "center" }}><p className="muted small">Все още няма достатъчно записани данни.</p></div>;
}

export function NutritionChart({ metric = "calories", period }: { metric?: "calories" | "protein"; period?: ProgressPeriod }) {
  const query = useProgressData(period);
  const nutrientId = metric === "calories" ? "energy" : "protein";
  const data = (query.data?.nutrition.daily ?? []).map((item) => ({
    day: dayLabel(item.date),
    value: item.nutrients.find((nutrient) => nutrient.nutrientId === nutrientId)?.amount ?? null,
  }));
  if (!data.length) return <EmptyChart />;
  return <div className="chart-wrap"><ResponsiveContainer><AreaChart data={data}><defs><linearGradient id={`green-${metric}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#168252" stopOpacity={0.32} /><stop offset="1" stopColor="#168252" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} /><YAxis hide /><Tooltip {...tip} /><Area type="monotone" dataKey="value" name={metric === "calories" ? "Калории" : "Белтъчини"} stroke="#168252" strokeWidth={3} fill={`url(#green-${metric})`} /></AreaChart></ResponsiveContainer></div>;
}

export function StrengthChart({ period }: { period?: ProgressPeriod }) {
  const query = useProgressData(period);
  const preferred = query.data?.personalRecords.filter((record) => record.recordType === "ESTIMATED_1RM") ?? [];
  const source = preferred.length ? preferred : query.data?.personalRecords.filter((record) => record.recordType === "WEIGHT") ?? [];
  const data = source.slice().sort((left, right) => new Date(left.achievedAt).getTime() - new Date(right.achievedAt).getTime()).map((record) => ({ day: dayLabel(record.achievedAt.slice(0, 10)), value: record.value, exercise: record.exerciseId }));
  if (!data.length) return <EmptyChart />;
  return <div className="chart-wrap"><ResponsiveContainer><LineChart data={data}><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} /><YAxis hide /><Tooltip {...tip} /><Line type="monotone" dataKey="value" name="Силов показател" stroke="#168252" strokeWidth={3} dot={{ r: 4, fill: "#168252" }} /></LineChart></ResponsiveContainer></div>;
}

export function ActivityChart({ period }: { period?: ProgressPeriod }) {
  const query = useProgressData(period);
  const data = (query.data?.activity.daily ?? []).map((item) => ({ day: dayLabel(item.date), sets: item.completedSets, minutes: Math.round(item.durationSeconds / 60) }));
  if (!data.length) return <EmptyChart />;
  return <div className="chart-wrap"><ResponsiveContainer><BarChart data={data}><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} /><YAxis hide /><Tooltip {...tip} /><Bar dataKey="sets" name="Завършени серии" fill="#168252" radius={[8, 8, 2, 2]} /></BarChart></ResponsiveContainer></div>;
}

export function MuscleChart() {
  const data = useProgressData().data?.activity.muscleDistribution ?? [];
  const colors = ["#168252", "#4fab77", "#86c89f", "#d8a64a", "#517d66", "#8e6b31"];
  if (!data.length) return <EmptyChart />;
  return <div className="chart-wrap"><ResponsiveContainer><PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius={58} outerRadius={92} paddingAngle={3}>{data.map((item, index) => <Cell key={item.name} fill={colors[index % colors.length]} />)}</Pie><Tooltip {...tip} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} /></PieChart></ResponsiveContainer></div>;
}
