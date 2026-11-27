import {
  AuthPage,
  LegalPage,
  VerifyEmailPage,
} from "@/components/public-pages";
import { SubscriptionPage } from "@/components/subscription-page";
export default async function PublicPage({
  params,
}: {
  params: Promise<{ public: string }>;
}) {
  const { public: slug } = await params;
  if (["login", "register", "forgot-password", "reset-password"].includes(slug))
    return <AuthPage kind={slug} />;
  if (slug === "subscription") return <SubscriptionPage />;
  if (slug === "verify-email") return <VerifyEmailPage />;
  if (slug === "privacy" || slug === "terms") return <LegalPage kind={slug} />;
  return <AuthPage kind="login" />;
}
