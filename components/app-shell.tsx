"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  Camera,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardList,
  Dumbbell,
  Home,
  Leaf,
  Moon,
  ScanLine,
  Settings,
  Sun,
  UtensilsCrossed,
} from "lucide-react";
import type { ReactNode } from "react";
import { localDate } from "@/lib/api-client";
import { bg, formatDate } from "@/lib/i18n/bg";
import { useStore } from "./providers";

const nav = [
  [bg.nav.home, "/app", Home],
  [bg.nav.nutrition, "/app/nutrition", UtensilsCrossed],
  [bg.nav.scanner, "/app/scan", ScanLine],
  [bg.nav.workout, "/app/workout", Dumbbell],
  [bg.nav.progress, "/app/progress", ChartNoAxesCombined],
  [bg.nav.reports, "/app/reports", ClipboardList],
  [bg.nav.settings, "/app/settings", Settings],
] as const;
export const pageTitle = (path: string) => {
  if (path === "/app") return bg.common.today;
  const segment = path.split("/").filter(Boolean).pop() ?? "app";
  const titles: Record<string, string> = {
    nutrition: "Хранене",
    diary: "Хранителен дневник",
    plan: "План",
    foods: "Храни",
    micronutrients: "Микронутриенти",
    recommendations: "Препоръки",
    scan: "Сканиране на храна",
    results: "Резултати",
    workout: "Моите тренировки",
    exercises: "Упражнения",
    progress: "Прогрес",
    strength: "Силов прогрес",
    activity: "Активност",
    calendar: "Календар",
    photos: "Снимки на прогреса",
    measurements: "Измервания",
    reports: "Доклади",
    notifications: "Известия",
    profile: "Профил",
    settings: "Настройки",
    account: "Акаунт",
    privacy: "Поверителност",
    subscription: "Абонамент",
  };
  return titles[segment] ?? "FormUp";
};

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { notifications, theme, toggleTheme, user } = useStore();
  const initials = user ? `${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`.toLocaleUpperCase("bg-BG") : "";
  const active = (href: string) =>
    href === "/app" ? path === href : path.startsWith(href);
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark">
            <Leaf size={19} />
          </span>
          FormUp
        </Link>
        <nav className="nav-list" aria-label="Основна навигация">
          {nav.map(([label, href, Icon]) => (
            <Link
              key={href}
              href={href}
              className={`nav-link ${active(href) ? "active" : ""}`}
            >
              <Icon size={19} />
              {label}
            </Link>
          ))}
        </nav>
        <Link href="/app/profile" className="profile-chip">
          <span className="avatar">{initials}</span>
          <span style={{ minWidth: 0 }}>
            <strong className="small" style={{ display: "block" }}>
              {user ? `${user.firstName} ${user.lastName}` : "Профил"}
            </strong>
            <span className="tiny muted">Виж профила</span>
          </span>
          <ChevronDown size={15} />
        </Link>
      </aside>
      <main className="main">
        <header className="topbar">
          <div>
            <h1>{pageTitle(path)}</h1>
            <span className="small muted small-date">
              {formatDate(localDate(), {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </span>
          </div>
          <div className="top-actions">
            <button
              className="icon-btn"
              onClick={toggleTheme}
              aria-label="Смени цветовата тема"
            >
              {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button
              className="icon-btn"
              onClick={() => router.push("/app/notifications")}
              aria-label="Известия"
            >
              <Bell size={18} />
              {notifications.some((n) => !n.read) && (
                <i className="notification-dot" />
              )}
            </button>
            <button
              className="avatar"
              onClick={() => router.push("/app/profile")}
              aria-label="Отвори профила"
            >
              {initials}
            </button>
          </div>
        </header>
        {children}
      </main>
      <nav className="mobile-nav" aria-label="Мобилна навигация">
        <Link
          className={`mobile-link ${path === "/app" ? "active" : ""}`}
          href="/app"
        >
          <Home size={20} />
          Начало
        </Link>
        <Link
          className={`mobile-link ${path.includes("nutrition") ? "active" : ""}`}
          href="/app/nutrition"
        >
          <UtensilsCrossed size={20} />
          Хранене
        </Link>
        <Link className="mobile-link" href="/app/scan">
          <span className="mobile-scan">
            <Camera size={23} />
          </span>
          Сканирай
        </Link>
        <Link
          className={`mobile-link ${path.includes("workout") ? "active" : ""}`}
          href="/app/workout"
        >
          <Dumbbell size={20} />
          Тренировка
        </Link>
        <Link
          className={`mobile-link ${path.includes("progress") ? "active" : ""}`}
          href="/app/progress"
        >
          <Activity size={20} />
          Прогрес
        </Link>
      </nav>
    </div>
  );
}
