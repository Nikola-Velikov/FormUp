"use client";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Eye, EyeOff, Leaf, Lock, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useStore } from "./providers";
import { apiRequest } from "@/lib/api-client";

const authSchema = z
  .object({
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    email: z.email("Въведи валиден имейл адрес"),
    password: z.string().min(10, "Използвай поне 10 знака"),
    confirm: z.string().optional(),
    terms: z.boolean().optional(),
  })
  .superRefine((value, context) => {
    if (value.confirm !== undefined && value.password !== value.confirm)
      context.addIssue({
        code: "custom",
        path: ["confirm"],
        message: "Паролите не съвпадат",
      });
  });
const registerAuthSchema = authSchema.superRefine((value, context) => {
    if (value.terms !== true)
      context.addIssue({
        code: "custom",
        path: ["terms"],
        message: "Приеми условията, за да продължиш",
      });
  });
type AuthData = z.infer<typeof authSchema>;

export function AuthPage({ kind }: { kind: string }) {
  const { toast } = useStore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [show, setShow] = useState(false);
  const [success, setSuccess] = useState(false);
  const [formError, setFormError] = useState("");
  const register = kind === "register",
    forgot = kind === "forgot-password",
    reset = kind === "reset-password";
  const schema = forgot
    ? (z.object({ email: z.email("Въведи валиден имейл адрес") }) as never)
    : register
      ? registerAuthSchema
      : authSchema;
  const {
    register: field,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AuthData>({
    resolver: zodResolver(schema),
    defaultValues: register ? { terms: false } : {},
  });
  const submit = async (data: AuthData) => {
    setFormError("");
    try {
      if (forgot) {
        await apiRequest("/api/auth/password-reset/request", { method: "POST", body: JSON.stringify({ email: data.email }) });
        setSuccess(true);
        return;
      }
      if (reset) {
        const token = searchParams.get("token");
        if (!token) throw new Error("Линкът за възстановяване е непълен.");
        await apiRequest("/api/auth/password-reset/complete", { method: "POST", body: JSON.stringify({ token, password: data.password }) });
        toast("Паролата е променена успешно.");
        router.replace("/login");
        return;
      }
      if (register) {
        await apiRequest("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            firstName: data.firstName,
            lastName: data.lastName,
            email: data.email,
            password: data.password,
            confirmPassword: data.confirm,
            termsAccepted: data.terms === true,
          }),
        });
        router.replace("/verify-email");
        return;
      }
      await apiRequest("/api/auth/login", { method: "POST", body: JSON.stringify({ email: data.email, password: data.password }) });
      const session = await apiRequest<{ user: { emailVerified: boolean }; entitlement: { active: boolean } }>("/api/auth/session");
      const next = searchParams.get("next");
      router.replace(!session.user.emailVerified ? "/verify-email" : !session.entitlement.active ? "/subscription" : next?.startsWith("/") ? next : "/app");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Заявката не беше изпълнена.");
    }
  };
  const heading = register
    ? "Създай своя FormUp акаунт"
    : forgot
      ? "Възстанови паролата си"
      : reset
        ? "Избери нова парола"
        : "Добре дошъл отново";
  return (
    <div className="auth-page">
      <aside className="auth-art">
        <Link href="/" className="brand" style={{ color: "white", padding: 0 }}>
          <span className="brand-mark">
            <Leaf size={18} />
          </span>
          FormUp
        </Link>
        <blockquote>
          „Хранене, тренировки и възстановяване в един план, който се адаптира
          към теб.“
        </blockquote>
      </aside>
      <main className="auth-form-wrap">
        <form className="auth-form" onSubmit={handleSubmit(submit)}>
          <Link href="/" className="brand" style={{ padding: 0 }}>
            <span className="brand-mark">
              <Leaf size={18} />
            </span>
            FormUp
          </Link>
          {success ? (
            <div style={{ padding: "45px 0" }}>
              <span className="brand-mark">
                <Check size={19} />
              </span>
              <h1>{forgot ? "Провери имейла си" : "Всичко е готово"}</h1>
              <p>
                {forgot
                  ? "Ако има акаунт с този адрес, ще получиш инструкции за възстановяване."
                  : "Всичко е готово."}
              </p>
              <Link className="btn" href={register ? "/onboarding" : "/app"}>
                Продължи
              </Link>
            </div>
          ) : (
            <>
              <h1>{heading}</h1>
              <p>
                {forgot
                  ? "Въведи имейла си и ще ти изпратим защитена връзка за възстановяване."
                  : register
                    ? "Започни с основните данни. Персонализацията е следващата стъпка."
                    : reset
                      ? "Използвай силна парола, която не използваш другаде."
                      : "Продължи към своя персонализиран план за хранене и тренировки."}
              </p>
              {register && (
                <div className="grid grid-2">
                  <Field label="Име" error={errors.firstName?.message}>
                    <input
                      className="input"
                      {...field("firstName")}
                      autoComplete="given-name"
                    />
                  </Field>
                  <Field label="Фамилия" error={errors.lastName?.message}>
                    <input
                      className="input"
                      {...field("lastName")}
                      autoComplete="family-name"
                    />
                  </Field>
                </div>
              )}
              {!reset && (
                <Field label="Имейл" error={errors.email?.message}>
                  <input
                    className="input"
                    type="email"
                    aria-label="Имейл"
                    {...field("email")}
                    autoComplete="email"
                  />
                </Field>
              )}
              {!forgot && (
                <Field
                  label={reset ? "Нова парола" : "Парола"}
                  error={errors.password?.message}
                >
                  <div className="password-wrap">
                    <input
                      className="input"
                      type={show ? "text" : "password"}
                      aria-label={reset ? "Нова парола" : "Парола"}
                      {...field("password")}
                      autoComplete={
                        register ? "new-password" : "current-password"
                      }
                    />
                    <button
                      className="password-toggle"
                      type="button"
                      onClick={() => setShow(!show)}
                      aria-label="Покажи или скрий паролата"
                    >
                      {show ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  <span className="tiny muted">
                    Използвай поне 10 знака с букви и цифри.
                  </span>
                </Field>
              )}
              {(register || reset) && (
                <Field
                  label="Потвърди паролата"
                  error={errors.confirm?.message}
                >
                  <input
                    className="input"
                    type={show ? "text" : "password"}
                    {...field("confirm")}
                  />
                </Field>
              )}
              {register && (
                <label
                  className="small terms-consent"
                  style={{
                    display: "flex",
                    gap: 9,
                    alignItems: "flex-start",
                    margin: "8px 0 20px",
                  }}
                >
                  <input type="checkbox" aria-invalid={Boolean(errors.terms)} {...field("terms")} />
                  Приемам{" "}
                  <Link href="/terms" style={{ color: "var(--brand)" }}>
                    Условията
                  </Link>{" "}
                  и{" "}
                  <Link href="/privacy" style={{ color: "var(--brand)" }}>
                    Политиката за поверителност
                  </Link>
                  .
                </label>
              )}
              {errors.terms && (
                <p className="error-text" role="alert">{errors.terms.message}</p>
              )}
              {formError && <p className="error-text" role="alert">{formError}</p>}
              <button className="btn" disabled={isSubmitting}>
                {isSubmitting
                  ? "Обработваме…"
                  : forgot
                    ? "Изпрати връзка"
                    : reset
                      ? "Обнови паролата"
                      : register
                        ? "Създай акаунт"
                        : "Вход"}
              </button>
              {kind === "login" && (
                <Link
                  href="/forgot-password"
                  className="btn ghost"
                  style={{ width: "100%", marginTop: 8 }}
                >
                  Забравена парола?
                </Link>
              )}
              <div className="auth-foot">
                {register ? (
                  <>
                    Вече имаш акаунт?{" "}
                    <Link
                      href="/login"
                      style={{ color: "var(--brand)", fontWeight: 700 }}
                    >
                      Вход
                    </Link>
                  </>
                ) : (
                  <>
                    Нов потребител?{" "}
                    <Link
                      href="/register"
                      style={{ color: "var(--brand)", fontWeight: 700 }}
                    >
                      Създай акаунт
                    </Link>
                  </>
                )}
              </div>
            </>
          )}
        </form>
      </main>
    </div>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {error && <span className="error-text">{error}</span>}
    </div>
  );
}

export function VerifyEmailPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [status, setStatus] = useState<{
    verified: boolean;
    email: string;
    lastDeliveryStatus: string | null;
    lastDeliveryFailureCode: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const value = await apiRequest<{
        verified: boolean;
        email: string;
        lastDeliveryStatus: string | null;
        lastDeliveryFailureCode: string | null;
      }>("/api/auth/email-verification");
      setStatus(value);
      setError(value.lastDeliveryStatus === "FAILED" ? emailDeliveryMessage(value.lastDeliveryFailureCode) : "");
      if (value.verified) router.replace("/onboarding");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не успяхме да проверим състоянието.");
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  const confirm = async () => {
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest("/api/auth/email-verification/confirm", { method: "POST", body: JSON.stringify({ token }) });
      setMessage("Имейл адресът е потвърден успешно.");
      window.setTimeout(() => router.replace("/onboarding"), 700);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Потвърждението не беше успешно.");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest<{ status: string; failureReason?: string }>("/api/auth/email-verification", { method: "POST", body: "{}" });
      if (["ACCEPTED", "SENT"].includes(result.status)) {
        setMessage("Заявката за изпращане е приета. Провери „Входящи“, „Спам“ и „Промоции“ след няколко минути.");
      }
      else setError(emailDeliveryMessage(result.failureReason ?? null));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Линкът не беше изпратен.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <aside className="auth-art">
        <Link href="/" className="brand" style={{ color: "white", padding: 0 }}><span className="brand-mark"><Leaf size={18} /></span>FormUp</Link>
        <blockquote>Потвърждението защитава профила и личните ти данни.</blockquote>
      </aside>
      <main className="auth-form-wrap">
        <section className="auth-form" aria-live="polite">
          <span className="brand-mark"><ShieldCheck size={19} /></span>
          <h1>Потвърди имейл адреса си</h1>
          <p>
            {["ACCEPTED", "SENT"].includes(status?.lastDeliveryStatus ?? "") ? (
              <>Заявката за изпращане на линк до <strong>{status?.email ?? "имейл адреса ти"}</strong> е приета.</>
            ) : (
              <>Ще изпратим линк за потвърждение до <strong>{status?.email ?? "имейл адреса ти"}</strong>.</>
            )}{" "}
            Провери и папките „Спам“ и „Промоции“.
          </p>
          {token ? (
            <button className="btn" disabled={busy} onClick={confirm}>{busy ? "Потвърждаваме…" : "Потвърди имейла"}</button>
          ) : (
            <p className="small muted">Отвори линка от полученото писмо на това устройство.</p>
          )}
          <button className="btn secondary" disabled={busy} onClick={resend}>Изпрати нов линк</button>
          {message && <p className="success-text">{message}</p>}
          {error && <p className="error-text" role="alert">{error}</p>}
          <Link href="/login" className="btn ghost">Назад към входа</Link>
        </section>
      </main>
    </div>
  );
}

function emailDeliveryMessage(failureCode: string | null) {
  if (failureCode === "CONFIGURATION_REQUIRED") return "Услугата за имейли още не е настроена. Свържи се с поддръжката.";
  if (failureCode === "PRIVATE_KEY_REQUIRED") return "Услугата за имейли не е удостоверена правилно. Свържи се с поддръжката.";
  if (failureCode === "PROVIDER_RATE_LIMITED") return "Изпратени са твърде много заявки. Изчакай малко и опитай отново.";
  if (failureCode === "RECIPIENT_REJECTED") return "Имейл адресът беше отхвърлен от услугата за изпращане. Провери адреса и опитай отново.";
  return "Не успяхме да изпратим писмото за потвърждение. Опитай отново след малко.";
}

export function SubscriptionPage() {
  const { toast } = useStore();
  const [annual, setAnnual] = useState(true);
  return (
    <div className="onboarding">
      <div className="onboarding-nav">
        <Link href="/" className="brand" style={{ padding: 0 }}>
          <span className="brand-mark">
            <Leaf size={18} />
          </span>
          FormUp
        </Link>
        <span className="badge neutral">
          <Lock size={13} />
          Защитено плащане
        </span>
      </div>
      <main style={{ width: "min(1040px,100%)", margin: "50px auto" }}>
        <div style={{ textAlign: "center", maxWidth: 680, margin: "auto" }}>
          <span className="eyebrow">Избери своя абонамент</span>
          <h1
            style={{
              fontSize: "clamp(36px,6vw,58px)",
              letterSpacing: -2,
              margin: "14px 0",
            }}
          >
            Всичко във FormUp с един абонамент.
          </h1>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            Плащането и пробният период се обработват сигурно чрез Stripe.
          </p>
          <div className="tabs" style={{ margin: "25px auto" }}>
            <button
              className={`tab ${!annual ? "active" : ""}`}
              onClick={() => setAnnual(false)}
            >
              Месечно
            </button>
            <button
              className={`tab ${annual ? "active" : ""}`}
              onClick={() => setAnnual(true)}
            >
              Годишно · спестяваш 59,89 €
            </button>
          </div>
        </div>
        <div
          className="grid grid-2"
          style={{ alignItems: "start", marginTop: 40 }}
        >
          <section className="price-card" style={{ maxWidth: "none" }}>
            <span className="badge">
              {annual ? "Най-изгодно" : "Гъвкав план"}
            </span>
            <div style={{ marginTop: 20 }}>
              <span className="price">{annual ? "59,99 €" : "9,99 €"}</span>
              <span> / {annual ? "година" : "месец"}</span>
            </div>
            <ul>
              {[
                "Сканиране на храна",
                "Хранителен анализ и микронутриенти",
                "Персонализирани тренировъчни планове",
                "Силова статистика и прогрес",
                "Дневни персонализирани препоръки",
                "Седмични и месечни доклади",
              ].map((item) => (
                <li key={item}>
                  <Check
                    size={16}
                    style={{
                      display: "inline",
                      verticalAlign: "middle",
                      marginRight: 8,
                    }}
                  />
                  {item}
                </li>
              ))}
            </ul>
            <button
              className="btn"
              style={{ width: "100%", background: "white", color: "#173c2b" }}
              onClick={() =>
                toast(
                  "Използвай актуалната страница за абонамент, за да продължиш към Stripe.",
                )
              }
            >
              Продължи към плащане
            </button>
            <Link
              href="/app"
              className="btn ghost"
              style={{ width: "100%", color: "white", marginTop: 8 }}
            >
              Към приложението
            </Link>
          </section>
          <section className="card">
            <h3>Ясно плащане и пълен контрол</h3>
            {[
              [
                ShieldCheck,
                "7-дневен пробен период",
                "Първото таксуване е след пробния период.",
              ],
              [
                Lock,
                "Отказ по всяко време",
                "Управлявай абонамента от Настройки.",
              ],
              [
                Check,
                "Един абонамент",
                "Всички функции на приложението са включени.",
              ],
            ].map(([Icon, title, body]) => (
              <div className="list-item" key={title as string}>
                <Icon size={20} color="var(--brand)" />
                <div style={{ flex: 1 }}>
                  <strong>{title as string}</strong>
                  <div className="small muted">{body as string}</div>
                </div>
              </div>
            ))}
            <hr
              style={{
                border: 0,
                borderTop: "1px solid var(--border)",
                margin: "18px 0",
              }}
            />
            <h3>Често задавани въпроси</h3>
            <details>
              <summary>Кога започва таксуването?</summary>
              <p className="small muted">
                Първото таксуване е след края на 7-дневния пробен период.
              </p>
            </details>
            <details>
              <summary>Мога ли да сменя плана?</summary>
              <p className="small muted">
                Финалният продукт ще позволява управление на плана от
                настройките за абонамент.
              </p>
            </details>
          </section>
        </div>
      </main>
    </div>
  );
}

export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const privacy = kind === "privacy";
  const sections = privacy
    ? [
        [
          "Какво съхранява демонстрацията",
          "FormUp съхранява данните за профила, храненето, тренировките и настройките в защитената база данни на услугата.",
        ],
        [
          "Снимки и достъп до камерата",
          "Достъпът до камерата се заявява само след твое действие. Качените изображения се показват като прегледи на това устройство.",
        ],
        [
          "Твоите избори",
          "Можеш да експортираш примерните данни, да премахваш записи и да използваш потвърждението за изтриване на акаунт.",
        ],
        [
          "Подходящо преживяване според възрастта",
          "Потребителите под 18 години получават насоки за балансирано хранене, подходяща физическа активност и възстановяване без ограничителни цели и сравнения на тялото.",
        ],
      ]
    : [
        [
          "Използване на FormUp",
          "FormUp предоставя обща информация за здравословен начин на живот и приблизителни хранителни стойности. Не предоставя медицински съвет, диагноза или спешна помощ.",
        ],
        [
          "Приблизителни стойности и несигурност",
          "Разпознаването на храна, порциите, хранителните стойности и тренировъчните предложения може да са непълни или неточни и трябва да бъдат преглеждани.",
        ],
        [
          "Абонамент",
          "Абонаментът, пробният период, подновяването и прекратяването се обработват чрез Stripe според показаните при checkout условия.",
        ],
        [
          "Твоята отговорност",
          "Спри дейност, която причинява болка, и потърси подходяща професионална помощ при необходимост.",
        ],
      ];
  return (
    <div className="marketing">
      <header className="marketing-nav">
        <Link href="/" className="brand" style={{ padding: 0 }}>
          <span className="brand-mark">
            <Leaf size={18} />
          </span>
          FormUp
        </Link>
        <Link className="btn secondary" href="/">
          Към началната страница
        </Link>
      </header>
      <main
        className="marketing-inner"
        style={{ maxWidth: 760, padding: "70px 18px 120px" }}
      >
        <span className="eyebrow">
          Последна актуализация: 27 ноември 2026 г.
        </span>
        <h1 className="marketing-title">
          {privacy ? "Политика за поверителност" : "Условия за ползване"}
        </h1>
        <p className="marketing-lead">
          Този документ описва основните правила на услугата и трябва да
          бъде прегледан от квалифициран юрист преди публикуване.
        </p>
        {sections.map((section) => (
          <section key={section[0]} style={{ marginTop: 40 }}>
            <h2>{section[0]}</h2>
            <p className="muted" style={{ lineHeight: 1.8 }}>
              {section[1]}
            </p>
          </section>
        ))}
      </main>
    </div>
  );
}
