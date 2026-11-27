"use client";
import Link from "next/link";
import { Check, Leaf, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api-client";

type Plan = { id: string; amount: number | null; currency: string; interval: string | null; active: boolean; valid: boolean };

export function SubscriptionPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [annual, setAnnual] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const returnedSessionId = searchParams.get("session_id");
        if (searchParams.get("checkout") === "success" && returnedSessionId) {
          for (let attempt = 0; attempt < 8; attempt += 1) {
            const checkout = await apiRequest<{ associated: boolean }>(`/api/stripe/checkout-status?sessionId=${encodeURIComponent(returnedSessionId)}`);
            if (checkout.associated) return router.replace("/app");
            await new Promise((resolve) => window.setTimeout(resolve, 1500));
          }
          setError("Плащането е прието, но потвърждението още се обработва. Обнови страницата след малко.");
        }
        const session = await apiRequest<{ authenticated: boolean; user?: { emailVerified: boolean }; entitlement?: { active: boolean } }>("/api/auth/session");
        if (!session.authenticated) return router.replace("/login?next=/subscription");
        if (!session.user?.emailVerified) return router.replace("/verify-email");
        if (session.entitlement?.active) return router.replace("/app");
        setPlans(await apiRequest<Plan[]>("/api/stripe/plans"));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Плановете не могат да бъдат заредени.");
      } finally {
        setLoading(false);
      }
    })();
  }, [router, searchParams]);

  const checkout = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ checkoutUrl: string | null }>("/api/stripe/checkout", {
        method: "POST",
        body: JSON.stringify({ plan: annual ? "YEARLY" : "MONTHLY" }),
      });
      if (!result.checkoutUrl) throw new Error("Stripe не върна адрес за плащане.");
      window.location.assign(result.checkoutUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Плащането не може да започне.");
      setBusy(false);
    }
  };

  const selected = plans.find((plan) => plan.interval === (annual ? "year" : "month"));
  const configured = Boolean(selected?.valid);

  return (
    <div className="onboarding">
      <div className="onboarding-nav">
        <Link href="/" className="brand" style={{ padding: 0 }}><span className="brand-mark"><Leaf size={18} /></span>FormUp</Link>
        <span className="badge neutral"><Lock size={13} />Защитено плащане чрез Stripe</span>
      </div>
      <main style={{ width: "min(1040px,100%)", margin: "50px auto" }}>
        <div style={{ textAlign: "center", maxWidth: 720, margin: "auto" }}>
          <span className="eyebrow">7 дни безплатен пробен период</span>
          <h1 style={{ fontSize: "clamp(36px,6vw,58px)", letterSpacing: -2, margin: "14px 0" }}>Всичко във FormUp с един абонамент.</h1>
          <p className="muted" style={{ lineHeight: 1.7 }}>За пробния период се изисква начин на плащане. След 7 дни абонаментът се подновява автоматично, освен ако не го прекратиш преди това.</p>
          {searchParams.get("checkout") === "cancelled" && <p className="error-text">Плащането беше прекъснато. Не е извършено таксуване.</p>}
          <div className="tabs" style={{ margin: "25px auto" }}>
            <button className={`tab ${!annual ? "active" : ""}`} onClick={() => setAnnual(false)}>Месечно</button>
            <button className={`tab ${annual ? "active" : ""}`} onClick={() => setAnnual(true)}>Годишно · спестяваш 59,89 €</button>
          </div>
        </div>
        <div className="grid grid-2" style={{ alignItems: "start", marginTop: 40 }}>
          <section className="price-card" style={{ maxWidth: "none" }}>
            <span className="badge">{annual ? "Най-изгодно" : "Гъвкав план"}</span>
            <div style={{ marginTop: 20 }}><span className="price">{annual ? "59,99 €" : "9,99 €"}</span><span> / {annual ? "година" : "месец"}</span></div>
            <ul>{["Сканиране и хранителен дневник", "Персонализирани хранителни насоки", "Тренировъчни планове и проследяване", "Прогрес, възстановяване и доклади", "Награда за постоянство при месечен план"].map((item) => <li key={item}><Check size={16} style={{ display: "inline", verticalAlign: "middle", marginRight: 8 }} />{item}</li>)}</ul>
            <button className="btn" style={{ width: "100%", background: "white", color: "#173c2b" }} disabled={loading || busy || !configured} onClick={checkout}>{busy ? "Отваряме Stripe…" : "Започни 7-дневния пробен период"}</button>
            {!loading && !configured && <p className="small" style={{ color: "white" }}>Планът временно не е достъпен, защото цената в Stripe не е настроена коректно.</p>}
            {error && <p className="error-text" role="alert">{error}</p>}
          </section>
          <section className="card">
            <h3>Ясни условия и пълен контрол</h3>
            {[
              [ShieldCheck, "Без такса през първите 7 дни", "Stripe събира начин на плащане, но първото таксуване е след пробния период."],
              [Lock, "Прекратяване по всяко време", "Управляваш абонамента от защитения портал на Stripe."],
              [Check, "10% награда за постоянство", "При месечен план и поне 80% успешни допустими дни отстъпката важи еднократно за следващото подновяване."],
            ].map(([Icon, title, body]) => <div className="list-item" key={title as string}><Icon size={20} color="var(--brand)" /><div style={{ flex: 1 }}><strong>{title as string}</strong><div className="small muted">{body as string}</div></div></div>)}
            <p className="small muted">Пробният период не участва в изчисляването на наградата. Отстъпките не се натрупват.</p>
          </section>
        </div>
      </main>
    </div>
  );
}
