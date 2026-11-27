"use client";
import Link from "next/link";
import { Check, ChevronLeft, Leaf, LoaderCircle, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";

type ChoiceStep = {
  kind: "choices";
  answerKey: number;
  title: string;
  description: string;
  choices: readonly string[];
  multiple?: boolean;
};
type FormStep = {
  kind: "personal" | "measurements";
  answerKey: number;
  title: string;
  description: string;
};
type OnboardingStep = ChoiceStep | FormStep;

// answerKey preserves the original numeric draft keys. The restored personal
// steps use 10 and 11, so existing unfinished drafts keep their earlier answers.
const steps: readonly OnboardingStep[] = [
  { kind: "choices", answerKey: 0, title: "План, съобразен с истинското ти ежедневие", description: "Свързваме храненето, движението и възстановяването ти.", choices: ["Започни персонализацията"] },
  { kind: "choices", answerKey: 1, title: "Мерни единици", description: "Избери системата, която използваш.", choices: ["Метрична система", "Имперска система"] },
  { kind: "personal", answerKey: 10, title: "Основни данни", description: "Използваме ги само за подходящи спрямо възрастта и индивидуалните особености насоки." },
  { kind: "measurements", answerKey: 11, title: "Ръст и тегло", description: "Ръстът е необходим за началните изчисления. Теглото е по желание и може да се промени по-късно." },
  { kind: "choices", answerKey: 2, title: "Към какво искаш да се стремиш?", description: "Избери основна цел.", choices: ["По-добро общо здраве", "Покачване на мускулна маса", "Подобряване на силата", "По-добра издръжливост", "Поддържане на форма", "По-балансирано хранене"] },
  { kind: "choices", answerKey: 3, title: "Колко активно е ежедневието ти?", description: "Помисли за обичаен месец.", choices: ["Предимно заседнал начин на живот", "Леко активен", "Умерено активен", "Много активен"] },
  { kind: "choices", answerKey: 4, title: "Нека храненето бъде по твой вкус", description: "Избери всичко приложимо.", choices: ["Без специален режим", "Средиземноморско", "Вегетарианско", "Веган", "С повече протеини", "Гъвкав хранителен режим"], multiple: true },
  { kind: "choices", answerKey: 5, title: "Тренировъчният ти опит", description: "Това определя началния обем.", choices: ["Начинаещ", "Средно напреднал", "Напреднал"] },
  { kind: "choices", answerKey: 6, title: "Къде ще тренираш?", description: "Ще използваме само наличното оборудване.", choices: ["Фитнес зала", "У дома", "На открито", "Дъмбели", "Ластици", "Само със собствено тегло"], multiple: true },
  { kind: "choices", answerKey: 7, title: "Създай реалистична седмица", description: "Избери удобни дни и продължителност.", choices: ["Понеделник", "Вторник", "Сряда", "Четвъртък", "Петък", "Събота", "Неделя", "30 минути", "45 минути", "60 минути"], multiple: true },
  { kind: "choices", answerKey: 8, title: "Мускулни групи с приоритет", description: "Планът остава балансиран.", choices: ["Гърди", "Гръб", "Рамене", "Ръце", "Коремна мускулатура", "Седалище", "Крака"], multiple: true },
  { kind: "choices", answerKey: 9, title: "Ограничения при движение", description: "Избери само информация, важна за безопасното движение.", choices: ["Нямам ограничения", "Предпочитам нискоинтензивни варианти"], multiple: true },
];

type Draft = { answers?: Record<string, string[]>; completedSteps?: number[]; preview?: Preview | null };
type Preview = { nutritionTargets: { energyKcal: number; proteinG: number; carbohydratesG: number; fatG: number; fiberG: number; waterMl: number }; training: { daysPerWeek: number; durationMinutes: number }; disclaimerBg: string };

function answerValue(values: string[] | undefined, name: string) {
  return values?.find((value) => value.startsWith(`${name}:`))?.slice(name.length + 1) ?? "";
}

function replaceAnswerValue(values: string[] | undefined, name: string, value: string) {
  const remaining = (values ?? []).filter((item) => !item.startsWith(`${name}:`));
  return value ? [...remaining, `${name}:${value}`] : remaining;
}

export function Onboarding({ results = false }: { results?: boolean }) {
  return results ? <Results /> : <OnboardingFlow />;
}

function OnboardingFlow() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState<Record<number, string[]>>({});
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const draft = await apiRequest<Draft | null>("/api/onboarding/draft");
        if (draft) {
          const answers = Object.fromEntries(Object.entries(draft.answers ?? {}).map(([key, value]) => [Number(key), value]));
          setSelected(answers);
          setStep(Math.min(steps.length - 1, draft.completedSteps?.length ?? 0));
        } else {
          await apiRequest("/api/onboarding/draft", { method: "POST", body: JSON.stringify({ completedSteps: [], answers: {} }) });
        }
        setReady(true);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Черновата не можа да бъде заредена.");
      }
    })();
  }, []);

  const persist = async (nextStep: number, nextSelected = selected) => {
    setError("");
    try {
      await apiRequest("/api/onboarding/draft", {
        method: "PATCH",
        body: JSON.stringify({ completedSteps: Array.from({ length: nextStep }, (_, index) => index), answers: nextSelected }),
      });
      if (nextStep >= steps.length) {
        await apiRequest("/api/onboarding/preview", { method: "POST", body: "{}" });
        router.push("/onboarding/results");
      } else setStep(nextStep);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Промените не бяха запазени.");
    }
  };

  if (!ready) return <div className="onboarding"><main className="onboard-card"><LoaderCircle className="spin" /> Зареждаме персонализацията…</main></div>;
  const current = steps[step];
  const currentValues = selected[current.answerKey] ?? [];
  const imperial = (selected[1] ?? []).includes("Имперска система");
  const toggle = (choice: string) => {
    if (current.kind !== "choices") return;
    const values = selected[current.answerKey] ?? [];
    const nextValues = current.multiple
      ? values.includes(choice) ? values.filter((item) => item !== choice) : [...values, choice]
      : [choice];
    const next = { ...selected, [current.answerKey]: nextValues };
    setSelected(next);
  };
  const updateField = (name: string, value: string) => {
    setSelected((answers) => ({
      ...answers,
      [current.answerKey]: replaceAnswerValue(answers[current.answerKey], name, value),
    }));
  };
  const metricHeight = Number(answerValue(currentValues, "heightCm"));
  const metricWeightText = answerValue(currentValues, "weightKg");
  const metricWeight = Number(metricWeightText);
  const heightFeet = Number(answerValue(currentValues, "heightFeet"));
  const heightInches = Number(answerValue(currentValues, "heightInches") || 0);
  const imperialWeightText = answerValue(currentValues, "weightLb");
  const imperialWeight = Number(imperialWeightText);
  const measurementsValid = imperial
    ? heightFeet >= 3 && heightFeet <= 8 && heightInches >= 0 && heightInches <= 11 && (!imperialWeightText || (imperialWeight >= 44 && imperialWeight <= 1100))
    : metricHeight >= 80 && metricHeight <= 260 && (!metricWeightText || (metricWeight >= 20 && metricWeight <= 500));
  const stepComplete = current.kind === "choices"
    ? currentValues.length > 0
    : current.kind === "personal"
      ? Boolean(answerValue(currentValues, "birthDate") && answerValue(currentValues, "sex"))
      : measurementsValid;
  return (
    <div className="onboarding">
      <header className="onboarding-nav"><Link href="/" className="brand" style={{ padding: 0 }}><span className="brand-mark"><Leaf size={18} /></span>FormUp</Link><span className="small muted">Стъпка {step + 1} от {steps.length}</span></header>
      <div className="onboard-progress"><i style={{ width: `${((step + 1) / steps.length) * 100}%` }} /></div>
      <main className="onboard-card">
        <span className="eyebrow">Персонализация</span><h1>{current.title}</h1><p>{current.description}</p>
        {current.kind === "choices" && (
          <div className="choice-grid">{current.choices.map((choice) => <button type="button" className={`choice ${currentValues.includes(choice) ? "selected" : ""}`} key={choice} onClick={() => toggle(choice)}>{currentValues.includes(choice) && <Check size={16} style={{ float: "right" }} />}{choice}</button>)}</div>
        )}
        {current.kind === "personal" && (
          <div className="onboard-fields grid grid-2">
            <label className="field">
              <span>Дата на раждане</span>
              <input className="input" type="date" aria-label="Дата на раждане" max={new Date().toISOString().slice(0, 10)} value={answerValue(currentValues, "birthDate")} onChange={(event) => updateField("birthDate", event.target.value)} />
            </label>
            <label className="field">
              <span>Пол за персонализиране на изчисленията</span>
              <select className="select" aria-label="Пол за персонализиране на изчисленията" value={answerValue(currentValues, "sex")} onChange={(event) => updateField("sex", event.target.value)}>
                <option value="">Избери</option>
                <option value="FEMALE">Жена</option>
                <option value="MALE">Мъж</option>
                <option value="OTHER">Друго</option>
                <option value="UNSPECIFIED">Предпочитам да не посочвам</option>
              </select>
            </label>
          </div>
        )}
        {current.kind === "measurements" && (
          <div className="onboard-fields">
            {imperial ? (
              <div className="grid grid-3">
                <label className="field"><span>Ръст (футове)</span><input className="input" type="number" inputMode="numeric" min="3" max="8" step="1" value={answerValue(currentValues, "heightFeet")} onChange={(event) => updateField("heightFeet", event.target.value)} /></label>
                <label className="field"><span>Инчове</span><input className="input" type="number" inputMode="numeric" min="0" max="11" step="1" value={answerValue(currentValues, "heightInches")} onChange={(event) => updateField("heightInches", event.target.value)} /></label>
                <label className="field"><span>Тегло (lb) — по желание</span><input className="input" type="number" inputMode="decimal" min="44" max="1100" step="0.1" value={answerValue(currentValues, "weightLb")} onChange={(event) => updateField("weightLb", event.target.value)} /></label>
              </div>
            ) : (
              <div className="grid grid-2">
                <label className="field"><span>Ръст (см)</span><input className="input" type="number" inputMode="decimal" min="80" max="260" step="0.1" value={answerValue(currentValues, "heightCm")} onChange={(event) => updateField("heightCm", event.target.value)} /></label>
                <label className="field"><span>Тегло (кг) — по желание</span><input className="input" type="number" inputMode="decimal" min="20" max="500" step="0.1" value={answerValue(currentValues, "weightKg")} onChange={(event) => updateField("weightKg", event.target.value)} /></label>
              </div>
            )}
            <p className="tiny muted">Можеш да актуализираш тези стойности по всяко време от профила си.</p>
          </div>
        )}
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="onboard-actions">
          <button className="btn secondary" disabled={step === 0} onClick={() => setStep((value) => value - 1)}><ChevronLeft size={16} />Назад</button>
          <button className="btn" disabled={!stepComplete} onClick={() => void persist(step + 1)}>{step === steps.length - 1 ? "Подготви преглед" : "Продължи"}</button>
        </div>
      </main>
    </div>
  );
}

function Results() {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void apiRequest<Draft | null>("/api/onboarding/draft").then(async (value) => {
      if (!value) throw new Error("Липсва активна чернова.");
      setDraft(value);
      setPreview(value.preview ?? await apiRequest<Preview>("/api/onboarding/preview", { method: "POST", body: "{}" }));
    }).catch((cause: Error) => setError(cause.message));
  }, []);

  const finish = async () => {
    const answers = draft?.answers ?? {};
    const days = (answers[7] ?? []).filter((value) => !value.includes("минути"));
    const duration = Number((answers[7] ?? []).find((value) => value.includes("минути"))?.match(/\d+/)?.[0] ?? 45);
    const personal = answers[10] ?? [];
    const measurements = answers[11] ?? [];
    const imperial = answers[1]?.includes("Имперска система") ?? false;
    const heightCm = imperial
      ? Math.round((Number(answerValue(measurements, "heightFeet")) * 12 + Number(answerValue(measurements, "heightInches") || 0)) * 2.54 * 10) / 10
      : Number(answerValue(measurements, "heightCm"));
    const rawWeight = imperial ? answerValue(measurements, "weightLb") : answerValue(measurements, "weightKg");
    const weightKg = rawWeight
      ? imperial ? Math.round(Number(rawWeight) * 0.45359237 * 10) / 10 : Number(rawWeight)
      : null;
    const activityLevels: Record<string, string> = {
      "Предимно заседнал начин на живот": "SEDENTARY",
      "Леко активен": "LIGHT",
      "Умерено активен": "MODERATE",
      "Много активен": "VERY_ACTIVE",
    };
    try {
      await apiRequest("/api/onboarding/complete", {
        method: "POST",
        body: JSON.stringify({
          profile: {
            birthDate: answerValue(personal, "birthDate"),
            sex: answerValue(personal, "sex") || "UNSPECIFIED",
            heightCm,
            weightKg,
            activityLevel: activityLevels[answers[3]?.[0] ?? ""] ?? "MODERATE",
            measurementSystem: imperial ? "IMPERIAL" : "METRIC",
            locale: "bg-BG",
            timeZone: "Europe/Sofia",
          },
          preferences: { primaryGoal: answers[2]?.[0] ?? null, dietaryPatterns: answers[4] ?? [], trainingExperience: answers[5]?.[0], trainingEnvironment: answers[6]?.[0], equipment: answers[6] ?? [], trainingDays: days.map((day) => ["Понеделник", "Вторник", "Сряда", "Четвъртък", "Петък", "Събота", "Неделя"].indexOf(day) + 1).filter(Boolean), preferredDurationMinutes: duration, targetMuscleGroups: answers[8] ?? [], physicalLimitations: answers[9] ?? [] },
        }),
      });
      router.push("/subscription");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Персонализацията не беше завършена.");
    }
  };

  return (
    <div className="onboarding">
      <header className="onboarding-nav"><Link href="/" className="brand" style={{ padding: 0 }}><span className="brand-mark"><Leaf size={18} /></span>FormUp</Link><span className="badge"><Check size={13} />Прегледът е готов</span></header>
      <main style={{ width: "min(900px,100%)", margin: "45px auto", paddingBottom: 80 }}>
        <div style={{ textAlign: "center", maxWidth: 680, margin: "auto" }}><span className="eyebrow">Твоята отправна точка</span><h1 style={{ fontSize: "clamp(38px,6vw,60px)", letterSpacing: -2.4 }}>Балансиран план, готов да се адаптира.</h1><p className="muted">{preview?.disclaimerBg ?? "Подготвяме прегледа…"}</p></div>
        {preview && <div className="grid grid-3" style={{ marginTop: 40 }}>
          <section className="card"><span className="small muted">Енергиен ориентир</span><h3>{preview.nutritionTargets.energyKcal} kcal</h3><p className="small muted">Ориентир, а не строга граница.</p></section>
          <section className="card"><span className="small muted">Белтъчини</span><h3>{preview.nutritionTargets.proteinG} г</h3><p className="small muted">Съобразени с началната информация.</p></section>
          <section className="card"><span className="small muted">Тренировъчен ритъм</span><h3>{preview.training.daysPerWeek} дни · {preview.training.durationMinutes} мин</h3></section>
          <section className="card span-2 insight"><Sparkles size={23} /><h3>Планът се променя с теб</h3><p>Записаните хранения, тренировки и възстановяване ще подобряват бъдещите предложения.</p></section>
        </div>}
        {error && <p className="error-text" role="alert">{error}</p>}
        <div style={{ textAlign: "center", marginTop: 30 }}><button className="btn" disabled={!preview} onClick={finish}>Запази и избери абонамент</button></div>
      </main>
    </div>
  );
}
