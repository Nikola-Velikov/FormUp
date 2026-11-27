"use client";
import Image from "next/image";
import { Camera, Check, LoaderCircle, Plus, ScanLine, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest, ApiClientError, localDate } from "@/lib/api-client";
import { Card, CardHead, PageIntro } from "./ui";
import { useStore } from "./providers";

type Ingredient = { nameBg: string; quantity: number; unit: string; preparation?: string | null; nutrients?: Array<{ nutrientId: string; amount: number | null; unit: string }> };
type Scan = { _id: string; status: "READY" | "FAILED" | "NOT_FOOD" | "PROCESSING"; mealNameBg?: string | null; ingredients: Ingredient[]; uncertainty?: { confidence?: number; notesBg?: string[] } | null; errorCode?: string | null; errorMessageBg?: string | null };

export function ScannerPage({ results = false }: { results?: boolean }) {
  const router = useRouter();
  const { refreshData, toast } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<"BREAKFAST" | "LUNCH" | "DINNER" | "SNACK">("LUNCH");
  const [error, setError] = useState(results ? "Този анализ не се пази в браузъра. Качи снимката отново." : "");

  const choose = (next: File | null) => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : "");
    setScan(null);
    setError("");
  };

  const analyze = async () => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("image", file);
      const response = await fetch("/api/food-scans", { method: "POST", credentials: "same-origin", body: form });
      const payload = await response.json() as { data?: Scan; error?: { code?: string; message?: string } };
      if (!response.ok || !payload.data) throw new ApiClientError(response.status, payload.error?.code ?? "SCAN_FAILED", payload.error?.message ?? "Анализът не беше успешен.");
      setScan(payload.data);
      if (payload.data.status === "FAILED") setError(payload.data.errorMessageBg ?? "Снимката е качена, но анализът не беше успешен.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Анализът не беше успешен.");
    } finally {
      setBusy(false);
    }
  };

  const retry = async () => {
    if (!scan) return;
    setBusy(true);
    setError("");
    try {
      const updated = await apiRequest<Scan>(`/api/food-scans/${scan._id}/retry`, { method: "POST", body: "{}" });
      setScan(updated);
      if (updated.status === "FAILED") setError(updated.errorMessageBg ?? "Анализът отново не беше успешен.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Анализът отново не беше успешен.");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!scan) return;
    setBusy(true);
    try {
      await apiRequest(`/api/food-scans/${scan._id}/confirm`, {
        method: "POST",
        body: JSON.stringify({ nameBg: scan.mealNameBg ?? "Разпознато хранене", category, consumedAt: new Date().toISOString(), localDate: localDate(), timeZone: "Europe/Sofia", ingredients: scan.ingredients }),
      });
      await refreshData();
      toast("Храненето е добавено в дневника.");
      router.push("/app/nutrition/diary");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Храненето не беше записано.");
      setBusy(false);
    }
  };

  const updateIngredient = (index: number, patch: Partial<Ingredient>) => {
    setScan((current) => {
      if (!current) return current;
      const ingredients = current.ingredients.map((ingredient, ingredientIndex) => {
        if (ingredientIndex !== index) return ingredient;
        if (patch.quantity !== undefined && ingredient.quantity > 0 && ingredient.nutrients) {
          const ratio = patch.quantity / ingredient.quantity;
          return { ...ingredient, ...patch, nutrients: ingredient.nutrients.map((nutrient) => ({ ...nutrient, amount: nutrient.amount === null ? null : nutrient.amount * ratio })) };
        }
        return { ...ingredient, ...patch };
      });
      return { ...current, ingredients };
    });
  };

  const removeIngredient = (index: number) => setScan((current) => current ? { ...current, ingredients: current.ingredients.filter((_, ingredientIndex) => ingredientIndex !== index) } : current);
  const addIngredient = () => setScan((current) => current ? { ...current, ingredients: [...current.ingredients, { nameBg: "", quantity: 0, unit: "g", preparation: null, nutrients: [] }] } : current);

  return (
    <div className="page">
      <PageIntro eyebrow="Сканиране на храна" title="Добави хранене от снимка" description="Gemini анализира изображението, а ти преглеждаш и потвърждаваш резултата преди запис." />
      <div className="grid grid-2">
        <Card>
          <CardHead title="Изображение" />
          <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => choose(event.target.files?.[0] ?? null)} />
          {preview ? <Image src={preview} alt="Избрана снимка на храна" width={720} height={480} style={{ width: "100%", height: 300, objectFit: "cover", borderRadius: 16 }} unoptimized /> : <button className="upload-zone" onClick={() => input.current?.click()}><Camera size={36} /><strong>Избери или заснеми храна</strong><span className="small muted">JPEG, PNG или WebP</span></button>}
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button className="btn secondary" onClick={() => input.current?.click()}><Upload size={16} />Избери снимка</button>
            <button className="btn" disabled={!file || busy} onClick={analyze}>{busy ? <LoaderCircle className="spin" size={16} /> : <ScanLine size={16} />}Анализирай</button>
          </div>
          <p className="tiny muted">Резултатът е ориентировъчен. Провери съставките, количествата и хранителните стойности.</p>
        </Card>
        <Card>
          <CardHead title={scan ? scan.mealNameBg ?? "Резултат" : "Резултат от анализа"} />
          {!scan && <p className="muted">След анализа тук ще видиш разпознатите съставки и количества.</p>}
          {scan && <><div className="field"><label htmlFor="scan-meal-name">Име на храненето</label><input id="scan-meal-name" className="input" value={scan.mealNameBg ?? ""} onChange={(event) => setScan((current) => current ? { ...current, mealNameBg: event.target.value } : current)} /></div><div className="field"><label htmlFor="scan-meal-category">Категория</label><select id="scan-meal-category" className="select" value={category} onChange={(event) => setCategory(event.target.value as typeof category)}><option value="BREAKFAST">Закуска</option><option value="LUNCH">Обяд</option><option value="DINNER">Вечеря</option><option value="SNACK">Междинно хранене</option></select></div></>}
          {scan?.ingredients.map((ingredient, index) => <div className="card" style={{ padding: 14, marginBottom: 10 }} key={`ingredient-${index}`}><div className="field"><label htmlFor={`scan-ingredient-${index}-name`}>Съставка</label><input id={`scan-ingredient-${index}-name`} className="input" value={ingredient.nameBg} onChange={(event) => updateIngredient(index, { nameBg: event.target.value })} /></div><div className="grid grid-2"><div className="field"><label htmlFor={`scan-ingredient-${index}-quantity`}>Количество</label><input id={`scan-ingredient-${index}-quantity`} className="input" type="number" min="0" step="0.1" value={ingredient.quantity} onChange={(event) => updateIngredient(index, { quantity: Number(event.target.value) })} /></div><div className="field"><label htmlFor={`scan-ingredient-${index}-unit`}>Мерна единица</label><input id={`scan-ingredient-${index}-unit`} className="input" value={ingredient.unit} onChange={(event) => updateIngredient(index, { unit: event.target.value })} /></div></div><div className="field"><label htmlFor={`scan-ingredient-${index}-preparation`}>Начин на приготвяне</label><input id={`scan-ingredient-${index}-preparation`} className="input" value={ingredient.preparation ?? ""} onChange={(event) => updateIngredient(index, { preparation: event.target.value || null })} /></div><button className="btn ghost" onClick={() => removeIngredient(index)}><Trash2 size={15} />Премахни</button></div>)}
          {scan && <div className="quick-actions">{scan.status === "FAILED" ? <button className="btn secondary" disabled={busy} onClick={() => void retry()}>{busy ? <LoaderCircle className="spin" size={16} /> : <ScanLine size={16} />}Повтори анализа</button> : scan.status === "READY" ? <><button className="btn secondary" onClick={addIngredient}><Plus size={16} />Добави съставка</button><button className="btn" disabled={busy || !scan.mealNameBg?.trim() || !scan.ingredients.length || scan.ingredients.some((ingredient) => !ingredient.nameBg.trim() || ingredient.quantity <= 0 || !ingredient.unit.trim())} onClick={confirm}><Check size={16} />Потвърди и добави в дневника</button></> : null}</div>}
          {scan?.status === "NOT_FOOD" && <div className="non-food-notice" role="alert"><strong>Това не изглежда като храна</strong><p>{scan.errorMessageBg ?? "Избери ясна снимка на храна или напитка и опитай отново."}</p></div>}
          {error && scan?.status !== "NOT_FOOD" && <p className="error-text" role="alert">{error}</p>}
        </Card>
      </div>
    </div>
  );
}
