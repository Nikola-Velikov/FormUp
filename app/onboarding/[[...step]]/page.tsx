import { Onboarding } from "@/components/onboarding";
import { getSessionContext } from "@/server/auth/session";
import { redirect } from "next/navigation";
export default async function Page({
  params,
}: {
  params: Promise<{ step?: string[] }>;
}) {
  const context = await getSessionContext();
  if (!context) redirect("/login?next=/onboarding");
  if (!context.user.emailVerifiedAt) redirect("/verify-email");
  if (context.subscription?.entitlementActive) redirect("/app");
  const { step } = await params;
  return <Onboarding results={step?.[0] === "results"} />;
}
