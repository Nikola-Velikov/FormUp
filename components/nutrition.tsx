"use client";
import Image from "next/image";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Heart, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { apiRequest, localDate } from "@/lib/api-client";
import { mapMeal, type DbMeal } from "@/lib/api-mappers";
import { mealCategoryLabel } from "@/lib/i18n/bg";
import type { FoodIngredient, Meal, MealCategory } from "@/lib/types";
import { NutritionChart } from "./charts";
import { useStore } from "./providers";
import { Card, CardHead, EmptyState, Modal, PageIntro, Progress } from "./ui";

type NutrientValue = { nutrientId: string; amount: number | null; unit: string };
type FoodResult = { _id: string; foodId: string; nameBg: string; preparation?: string | null; standardQuantity: { value: number; unit: string }; nutrients: NutrientValue[]; dataSource: string; estimated: boolean; favoriteMeal?: { category?: MealCategory; ingredients?: FoodIngredient[]; illustrativeImageId?: string | null; privateImageId?: string | null } };
type NutritionPlanData = { version: number; targets: { energyKcal: number | null; proteinG: number | null; carbohydratesG: number | null; fatG: number | null; fiberG: number | null; waterMl: number | null }; priorities: string[]; generationSource: string; effectiveDate: string };
type Recommendation = { _id: string; nameBg: string; explanationBg: string; suggestedPortion?: string | null; relevantNutrients: string[]; status: string; localDate?: string | null };
type ProgressData = { nutrition: { nutrients: NutrientValue[] } };
type NutrientDefinition = { nutrientId: string; nameBg: string; category: string; unit: string; descriptionBg: string; foodSourcesBg: string[] };

const categories: MealCategory[] = ["breakfast", "lunch", "dinner", "snacks"];
const total = (meal: Meal, key: "calories" | "protein" | "carbs" | "fat" | "fiber") => meal.ingredients.reduce((sum, ingredient) => sum + ingredient[key] * ingredient.quantity, 0);
const nutrient = (items: NutrientValue[], id: string) => items.find((item) => item.nutrientId === id)?.amount ?? 0;
const foodSourceLabel = (source: string) => source === "FAVORITE_RECIPE" ? "Любима рецепта" : source === "USER_ENTRY" ? "Личен запис" : "Проверени хранителни данни";

const tabs = (diary = false) => <div className="tabs" style={{ marginBottom: 18 }}><Link className={`tab ${!diary ? "active" : ""}`} href="/app/nutrition">Преглед</Link><Link className={`tab ${diary ? "active" : ""}`} href="/app/nutrition/diary">Дневник</Link><Link className="tab" href="/app/nutrition/plan">План</Link><Link className="tab" href="/app/nutrition/micronutrients">Микронутриенти</Link><Link className="tab" href="/app/nutrition/recommendations">Препоръки</Link><Link className="tab" href="/app/nutrition/foods">Храни</Link></div>;

export function NutritionPage({ section, id }: { section?: string; id?: string }) {
  if (section === "micronutrients") return <Micronutrients id={id} />;
  if (section === "recommendations") return <Recommendations />;
  if (section === "foods") return <FoodSearch />;
  if (section === "plan") return <NutritionPlan />;
  if (section === "meal") return <MealDetails id={id} />;
  return <NutritionOverview diary={section === "diary"} />;
}

function usePlan() {
  return useQuery({ queryKey: ["nutrition-plan"], queryFn: () => apiRequest<NutritionPlanData>("/api/nutrition/plan"), staleTime: 5 * 60_000 });
}

function NutritionOverview({ diary }: { diary: boolean }) {
  const { meals, water, deleteMeal, updateMeal, addMeal, toast } = useStore();
  const plan = usePlan();
  const [modal, setModal] = useState<MealCategory | null>(null);
  const todayMeals = meals.filter((meal) => meal.date === localDate());
  const totals = { calories: todayMeals.reduce((sum, meal) => sum + total(meal, "calories"), 0), protein: todayMeals.reduce((sum, meal) => sum + total(meal, "protein"), 0), carbs: todayMeals.reduce((sum, meal) => sum + total(meal, "carbs"), 0), fat: todayMeals.reduce((sum, meal) => sum + total(meal, "fat"), 0), fiber: todayMeals.reduce((sum, meal) => sum + total(meal, "fiber"), 0) };
  const targets = plan.data?.targets;
  const duplicate = (meal: Meal) => addMeal({ ...meal, id: `new-${Date.now()}`, name: `${meal.name} · копие`, date: localDate(), time: new Date().toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" }), image: "/images/meal-placeholder.svg" });
  return <div className="page"><PageIntro eyebrow={diary ? "Хранителен дневник" : "Хранене"} title={diary ? "Записаното днес" : "Хранене според реалните ти записи"} description="Стойностите се изчисляват от потвърдените съставки и количества." action={<button className="btn" onClick={() => setModal("lunch")}><Plus size={17} />Добави хранене</button>} />{tabs(diary)}{diary && <Card style={{ marginBottom: 18 }}><CardHead title="Завърши дневника за днес" /><p className="small muted">Отбележи дневника като завършен, когато си записал всички хранения.</p><button className="btn secondary" onClick={() => void apiRequest(`/api/adherence/${localDate()}/complete`, { method: "POST", body: "{}" }).then(() => toast("Дневникът за днес е завършен.")).catch((error: Error) => toast(error.message))}><Check size={16} />Завърши дневника</button></Card>}<div className="grid grid-3"><Card className="span-2"><CardHead title="Тенденция за последните 30 дни" /><NutritionChart /></Card><Card><CardHead title="Днес" /><strong style={{ fontSize: 30 }}>{Math.round(totals.calories)} kcal</strong><p className="small muted">{targets?.energyKcal ? `от ${targets.energyKcal} kcal` : "Няма изчислена цел"}</p>{targets?.energyKcal ? <Progress value={(totals.calories / targets.energyKcal) * 100} /> : null}{[["Белтъчини", totals.protein, targets?.proteinG], ["Въглехидрати", totals.carbs, targets?.carbohydratesG], ["Мазнини", totals.fat, targets?.fatG], ["Фибри", totals.fiber, targets?.fiberG]].map(([label, value, target]) => <div className="list-item" key={String(label)}><span>{label}</span><strong>{Math.round(Number(value))}{target ? ` / ${target}` : ""} g</strong></div>)}<div className="list-item"><span>Вода</span><strong>{water}{targets?.waterMl ? ` / ${targets.waterMl}` : ""} мл</strong></div></Card><Card className="span-2"><CardHead title="Хранителен дневник" />{categories.map((category) => <div key={category} style={{ marginTop: 16 }}><div className="card-head"><h3>{mealCategoryLabel(category)}</h3><button className="btn ghost" onClick={() => setModal(category)}><Plus size={15} />Добави</button></div>{todayMeals.filter((meal) => meal.category === category).length ? todayMeals.filter((meal) => meal.category === category).map((meal) => <div className="meal-row" key={meal.id}><Image src={meal.image} alt="" width={120} height={90} className="meal-img" /><Link href={`/app/nutrition/meal/${meal.id}`}><h4>{meal.name}</h4><div className="macro-line"><span>{meal.time}</span><span>{Math.round(total(meal, "calories"))} kcal</span><span>{Math.round(total(meal, "protein"))} g белтъчини</span></div></Link><div style={{ display: "flex", gap: 5 }}><button className="icon-btn" aria-label="Любимо" onClick={() => updateMeal(meal.id, { favorite: !meal.favorite })}><Heart size={16} fill={meal.favorite ? "var(--brand)" : "none"} /></button><button className="icon-btn" aria-label="Дублирай" onClick={() => duplicate(meal)}><Copy size={16} /></button><button className="icon-btn" aria-label="Изтрий" onClick={() => deleteMeal(meal.id)}><Trash2 size={16} /></button></div></div>) : <p className="muted small">Няма записани хранения.</p>}</div>)}</Card></div>{modal && <AddMeal category={modal} close={() => setModal(null)} />}</div>;
}

function AddMeal({ category, close }: { category: MealCategory; close: () => void }) {
  const { addMeal } = useStore();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<FoodResult | null>(null);
  const [name, setName] = useState("");
  const [servings, setServings] = useState("1");
  const search = useQuery({ queryKey: ["food-search", query], queryFn: () => apiRequest<FoodResult[]>(`/api/foods/search?q=${encodeURIComponent(query)}`), enabled: query.trim().length >= 2 });
  const save = () => {
    if (!selected) return;
    const ingredient: FoodIngredient = { id: selected.foodId, name: selected.nameBg, serving: `${selected.standardQuantity.value} ${selected.standardQuantity.unit}`, quantity: Number(servings), preparation: selected.preparation ?? "", calories: nutrient(selected.nutrients, "energy"), protein: nutrient(selected.nutrients, "protein"), carbs: nutrient(selected.nutrients, "carbohydrates"), fat: nutrient(selected.nutrients, "fat"), fiber: nutrient(selected.nutrients, "fiber") };
    const ingredients = selected.favoriteMeal?.ingredients?.length
      ? selected.favoriteMeal.ingredients.map((item, index) => ({ ...item, id: `${selected.foodId}:${index}`, quantity: item.quantity * Number(servings) }))
      : [ingredient];
    const image = selected.favoriteMeal?.illustrativeImageId
      ? `/api/food-images/${selected.favoriteMeal.illustrativeImageId}`
      : selected.favoriteMeal?.privateImageId
        ? `/api/files/${selected.favoriteMeal.privateImageId}`
        : "/images/meal-placeholder.svg";
    addMeal({ id: `new-${Date.now()}`, name: name.trim() || selected.nameBg, category, time: new Date().toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" }), date: localDate(), image, ingredients });
    close();
  };
  return <Modal title={`Добави към ${mealCategoryLabel(category).toLocaleLowerCase("bg-BG")}`} onClose={close}><div className="field"><label htmlFor="meal-catalog-search">Търси в каталога и любимите рецепти</label><input id="meal-catalog-search" className="input" value={query} onChange={(event) => { setQuery(event.target.value); setSelected(null); }} placeholder="Например сьомга или киноа" /></div>{search.data?.map((food) => <button className="list-item catalog-result" key={food.foodId} onClick={() => { setSelected(food); setQuery(food.nameBg); }}><div><strong>{food.nameBg}</strong><div className="tiny muted">{food.standardQuantity.value} {food.standardQuantity.unit} · {foodSourceLabel(food.dataSource)}</div></div></button>)}{selected && <><div className="field"><label htmlFor="meal-name">Име на храненето</label><input id="meal-name" className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder={selected.nameBg} /></div><div className="field"><label htmlFor="meal-servings">Брой порции</label><input id="meal-servings" className="input" type="number" min="0.1" step="0.1" value={servings} onChange={(event) => setServings(event.target.value)} /></div></>}<button className="btn" style={{ width: "100%" }} disabled={!selected || Number(servings) <= 0} onClick={save}>Добави в дневника</button></Modal>;
}

function MealDetails({ id }: { id?: string }) {
  const meal = useQuery({ queryKey: ["meal", id], queryFn: async () => mapMeal(await apiRequest<DbMeal>(`/api/meals/${id}`)), enabled: Boolean(id) });
  if (!meal.data) return <div className="page"><EmptyState title="Храненето не е намерено" body="Избери запис от хранителния дневник." /></div>;
  return <div className="page"><PageIntro eyebrow="Хранене" title={meal.data.name} description={`${meal.data.date} · ${meal.data.time}`} /><div className="grid grid-3"><Card className="span-2"><CardHead title="Съставки" />{meal.data.ingredients.map((ingredient) => <div className="list-item" key={ingredient.id}><div><strong>{ingredient.name}</strong><div className="tiny muted">{ingredient.serving} · {ingredient.preparation}</div></div><span>{Math.round(ingredient.calories)} kcal</span></div>)}</Card><Card><CardHead title="Общо" />{[["Калории", total(meal.data, "calories"), "kcal"], ["Белтъчини", total(meal.data, "protein"), "g"], ["Въглехидрати", total(meal.data, "carbs"), "g"], ["Мазнини", total(meal.data, "fat"), "g"]].map(([label, value, unit]) => <div className="list-item" key={String(label)}><span>{label}</span><strong>{Math.round(Number(value))} {unit}</strong></div>)}</Card></div></div>;
}

function NutritionPlan() {
  const plan = usePlan();
  const targets = plan.data?.targets;
  return <div className="page"><PageIntro eyebrow="Хранителен план" title="Твоите изчислени дневни ориентири" description="Ориентирите се пазят в профила и не се генерират отново при всяко отваряне." />{tabs()}{targets ? <div className="grid grid-3">{[["Енергия", targets.energyKcal, "kcal"], ["Белтъчини", targets.proteinG, "g"], ["Въглехидрати", targets.carbohydratesG, "g"], ["Мазнини", targets.fatG, "g"], ["Фибри", targets.fiberG, "g"], ["Вода", targets.waterMl, "мл"]].map(([label, value, unit]) => <Card key={String(label)}><span className="small muted">{label}</span><strong style={{ fontSize: 28, display: "block" }}>{value ?? "Няма данни"} {value !== null ? unit : ""}</strong></Card>)}<Card className="span-2"><CardHead title="Приоритети" />{plan.data?.priorities.length ? plan.data.priorities.map((priority) => <div className="list-item" key={priority}>{priority}</div>) : <p className="muted">Няма допълнителни приоритети.</p>}</Card></div> : <Card><p className={plan.error ? "error-text" : "muted"}>{plan.error instanceof Error ? plan.error.message : "Зареждаме плана…"}</p></Card>}</div>;
}

function Recommendations() {
  const queryClient = useQueryClient();
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const recommendations = useQuery({ queryKey: ["recommendations"], queryFn: () => apiRequest<Recommendation[]>("/api/recommendations?limit=100") });
  const generate = async () => { setBusy(true); try { await apiRequest("/api/recommendations/generate", { method: "POST", body: JSON.stringify({ type: "DAILY", localDate: localDate() }) }); await queryClient.invalidateQueries({ queryKey: ["recommendations"] }); } catch (cause) { toast(cause instanceof Error ? cause.message : "Препоръката не беше създадена."); } finally { setBusy(false); } };
  const change = async (id: string, action: "save" | "dismiss") => { await apiRequest(`/api/recommendations/${id}/${action}`, { method: "POST", body: "{}" }); await queryClient.invalidateQueries({ queryKey: ["recommendations"] }); };
  return <div className="page"><PageIntro eyebrow="Препоръки" title="Идеи според реалния ти контекст" description="Нова AI препоръка се създава само когато я поискаш; записаните резултати се използват повторно." action={<button className="btn" disabled={busy} onClick={() => void generate()}>{busy ? "Подготвяме…" : "Нова препоръка"}</button>} />{tabs()}{recommendations.data?.length ? <div className="grid grid-2">{recommendations.data.map((item) => <Card key={item._id}><CardHead title={item.nameBg} /><p>{item.explanationBg}</p>{item.suggestedPortion && <p className="small muted">Порция: {item.suggestedPortion}</p>}<div className="quick-actions">{item.relevantNutrients.map((value) => <span className="badge" key={value}>{value}</span>)}</div><div className="quick-actions"><button className="btn secondary" onClick={() => void change(item._id, "save")}>Запази</button><button className="btn ghost" onClick={() => void change(item._id, "dismiss")}>Скрий</button></div></Card>)}</div> : <EmptyState title="Все още няма препоръки" body="Създай препоръка, когато искаш конкретна идея." />}</div>;
}

function FoodSearch() {
  const [query, setQuery] = useState("");
  const foods = useQuery({ queryKey: ["food-search-page", query], queryFn: () => apiRequest<FoodResult[]>(`/api/foods/search?q=${encodeURIComponent(query)}`), enabled: query.trim().length >= 2 });
  return <div className="page"><PageIntro eyebrow="Каталог с храни" title="Търси храни и любими рецепти" description="Показваме четими източници, а техническите имена на базите остават скрити." />{tabs()}<Card style={{ marginBottom: 18 }}><div className="field" style={{ margin: 0 }}><label>Търсене</label><div className="catalog-search"><Search size={18} /><input className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Въведи поне две букви" /></div></div></Card>{foods.data?.length ? <div className="grid grid-3">{foods.data.map((food) => <Card key={food.foodId}><CardHead title={food.nameBg} /><p className="small muted">{food.standardQuantity.value} {food.standardQuantity.unit} · {foodSourceLabel(food.dataSource)}</p><strong>{food.dataSource === "FAVORITE_RECIPE" ? `${food.favoriteMeal?.ingredients?.length ?? 0} съставки` : `${Math.round(nutrient(food.nutrients, "energy"))} kcal`}</strong></Card>)}</div> : <EmptyState title="Няма резултати" body={query.length < 2 ? "Въведи поне две букви." : "Каталогът няма съвпадение."} />}</div>;
}

function Micronutrients({ id }: { id?: string }) {
  const definitions = useQuery({ queryKey: ["nutrient-definitions"], queryFn: () => apiRequest<NutrientDefinition[]>("/api/nutrients?limit=100") });
  const start = new Date(`${localDate()}T12:00:00Z`); start.setUTCDate(start.getUTCDate() - 29);
  const progress = useQuery({ queryKey: ["progress-overview", start.toISOString().slice(0, 10), localDate()], queryFn: () => apiRequest<ProgressData>(`/api/progress?startDate=${start.toISOString().slice(0, 10)}&endDate=${localDate()}`) });
  const list = (definitions.data ?? []).filter((item) => ["VITAMIN", "MINERAL", "OTHER"].includes(item.category));
  const selected = id ? list.find((item) => item.nutrientId === id) : undefined;
  const recorded = progress.data?.nutrition.nutrients ?? [];
  if (selected) { const value = recorded.find((item) => item.nutrientId === selected.nutrientId); return <div className="page"><PageIntro eyebrow="Хранително вещество" title={selected.nameBg} description={selected.descriptionBg} /><Card><strong style={{ fontSize: 30 }}>{value?.amount === null || value?.amount === undefined ? "Няма данни" : `${Math.round(value.amount * 100) / 100} ${value.unit}`}</strong><p className="small muted">Общо от хранителните записи за последните 30 дни.</p>{selected.foodSourcesBg.length ? <p>Хранителни източници: {selected.foodSourcesBg.join(", ")}</p> : null}</Card></div>; }
  return <div className="page"><PageIntro eyebrow="Микронутриенти" title="Витамини и минерали" description="Липсващите стойности остават отбелязани като липсващи, вместо да се измислят." />{tabs()}<div className="grid grid-3">{list.map((definition) => { const value = recorded.find((item) => item.nutrientId === definition.nutrientId); return <Link href={`/app/nutrition/micronutrients/${definition.nutrientId}`} key={definition.nutrientId}><Card><CardHead title={definition.nameBg} /><strong>{value?.amount === null || value?.amount === undefined ? "Няма данни" : `${Math.round(value.amount * 100) / 100} ${value.unit}`}</strong></Card></Link>; })}</div></div>;
}
