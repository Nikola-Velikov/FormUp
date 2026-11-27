import { AppShell } from "@/components/app-shell";
import { redirect } from "next/navigation";
import { Notifications, Reports, SettingsPage } from "@/components/app-pages";
import { Dashboard } from "@/components/dashboard";
import { NutritionPage } from "@/components/nutrition";
import { ProgressPage } from "@/components/progress";
import { ScannerPage } from "@/components/scanner";
import { WorkoutPage } from "@/components/workout";
import { getSessionContext } from "@/server/auth/session";
import { getEnv } from "@/server/config/env";
import { addCalendarDays, localDateForInstant } from "@/server/domain/dates";
export default async function Page({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const context = await getSessionContext();
  const devAccess = getEnv().NODE_ENV !== "production" && getEnv().DEV_ACCESS_ENABLED;
  if (!context) redirect("/login?next=/app");
  if (!devAccess && !context.user.emailVerifiedAt) redirect("/verify-email");
  if (!devAccess && !context.subscription?.entitlementActive) redirect("/subscription");
  const { slug = [] } = await params;
  const [root, section, id] = slug;
  if (root === "adaptive-engine") redirect(`/app?date=${addCalendarDays(localDateForInstant(new Date(), "Europe/Sofia"), 1)}`);
  let body: React.ReactNode = <Dashboard />;
  if (root === "nutrition") body = <NutritionPage section={section} id={id} />;
  else if (root === "scan")
    body = <ScannerPage results={section === "results"} />;
  else if (root === "workout") body = <WorkoutPage section={section} id={id} />;
  else if (root === "progress")
    body = <ProgressPage section={section} id={id} />;
  else if (root === "reports") body = <Reports id={section} />;
  else if (root === "notifications") body = <Notifications />;
  else if (root === "profile") body = <SettingsPage profile />;
  else if (root === "settings") body = <SettingsPage section={section} />;
  return <AppShell>{body}</AppShell>;
}
