"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { apiRequest, localDate } from "@/lib/api-client";
import { mapMeal, mapNotification, mealToApi, type DbMeal, type DbNotification } from "@/lib/api-mappers";
import type { AppNotification, DailyDashboardData, Meal } from "@/lib/types";

type Store = {
  user: { firstName: string; lastName: string; email: string } | null;
  meals: Meal[];
  notifications: AppNotification[];
  water: number;
  addMeal: (meal: Meal) => void;
  updateMeal: (id: string, patch: Partial<Meal>) => void;
  deleteMeal: (id: string) => void;
  addWater: (amount: number) => void;
  readNotification: (id?: string) => void;
  deleteNotification: (id: string) => void;
  toast: (message: string) => void;
  theme: string;
  toggleTheme: () => void;
  refreshData: () => Promise<void>;
};

const StoreContext = createContext<Store | null>(null);

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000 } } }));
  const [meals, setMeals] = useState<Meal[]>([]);
  const [water, setWater] = useState(0);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [user, setUser] = useState<Store["user"]>(null);
  const [message, setMessage] = useState("");
  const [theme, setTheme] = useState("light");

  const toast = useCallback((value: string) => {
    setMessage(value);
    window.setTimeout(() => setMessage(""), 2600);
  }, []);

  const refreshUserData = useCallback(async () => {
    try {
      const session = await apiRequest<{ authenticated: boolean; user?: { firstName: string; lastName: string; email: string }; entitlement?: { active: boolean } }>("/api/auth/session");
      setUser(session.user ?? null);
      if (!session.authenticated || !session.entitlement?.active) return;
      const [mealRows, notificationRows, summary, favoriteRows] = await Promise.all([
        apiRequest<DbMeal[]>("/api/meals?limit=100"),
        apiRequest<DbNotification[]>("/api/notifications?limit=100"),
        apiRequest<{ waterMl: number }>(`/api/nutrition/summary?date=${localDate()}`),
        apiRequest<Array<{ referenceId: string }>>("/api/favorites?limit=100"),
      ]);
      const favoriteIds = new Set(favoriteRows.map((favorite) => favorite.referenceId));
      setMeals(mealRows.map((row) => ({ ...mapMeal(row), favorite: favoriteIds.has(row._id) })));
      setNotifications(notificationRows.map(mapNotification));
      setWater(summary.waterMl);
      await queryClient.invalidateQueries({ queryKey: ["daily-dashboard"] });
    } catch {
      // Public routes and accounts without an entitlement intentionally have no private data to hydrate.
    }
  }, [queryClient]);

  useEffect(() => {
    const savedTheme = localStorage.getItem("formup-theme") ?? "light";
    setTheme(savedTheme);
    document.documentElement.classList.toggle("dark", savedTheme === "dark");
    void refreshUserData();
  }, [refreshUserData]);

  const updateDashboard = useCallback((date: string, update: (current: DailyDashboardData) => DailyDashboardData) => {
    queryClient.setQueryData<DailyDashboardData>(["daily-dashboard", date], (current) => current ? update(current) : current);
  }, [queryClient]);

  const store = useMemo<Store>(() => ({
    user,
    meals,
    water,
    notifications,
    refreshData: refreshUserData,
    addMeal: (meal) => {
      void apiRequest<DbMeal>("/api/meals", { method: "POST", body: JSON.stringify(mealToApi(meal)) })
        .then((created) => {
          const savedMeal = mapMeal(created);
          setMeals((current) => [savedMeal, ...current]);
          updateDashboard(savedMeal.date, (current) => ({
            ...current,
            recordedMeals: [...current.recordedMeals, savedMeal],
          }));
          toast("Храненето е записано в дневника.");
        })
        .catch((error: Error) => toast(error.message));
    },
    updateMeal: (id, patch) => {
      const current = meals.find((meal) => meal.id === id);
      if (!current) return;
      if (patch.favorite !== undefined) {
        const request = patch.favorite ? apiRequest("/api/favorites", {
          method: "POST",
          body: JSON.stringify({ kind: "MEAL", referenceId: id, snapshot: { nameBg: current.name, category: current.category, ingredients: current.ingredients, illustrativeImageId: current.image.match(/^\/api\/food-images\/([a-f\d]{24})$/i)?.[1] ?? null, privateImageId: current.image.match(/^\/api\/files\/([a-f\d]{24})$/i)?.[1] ?? null } }),
        }) : apiRequest(`/api/favorites/by-reference/${id}`, { method: "DELETE" });
        void request.then(() => {
          setMeals((items) => items.map((meal) => meal.id === id ? { ...meal, favorite: patch.favorite } : meal));
          toast(patch.favorite ? "Храненето е добавено в любими." : "Храненето е премахнато от любими.");
        }).catch((error: Error) => toast(error.message));
        return;
      }
      const next = { ...current, ...patch };
      void apiRequest<DbMeal>(`/api/meals/${id}`, { method: "PATCH", body: JSON.stringify(mealToApi(next)) })
        .then((updated) => {
          const savedMeal = mapMeal(updated);
          setMeals((items) => items.map((meal) => meal.id === id ? savedMeal : meal));
          updateDashboard(savedMeal.date, (current) => ({
            ...current,
            recordedMeals: current.recordedMeals.map((meal) => meal.id === id ? savedMeal : meal),
          }));
          toast("Храненето е актуализирано.");
        })
        .catch((error: Error) => toast(error.message));
    },
    deleteMeal: (id) => {
      const deleted = meals.find((meal) => meal.id === id);
      void apiRequest<void>(`/api/meals/${id}`, { method: "DELETE" })
        .then(() => {
          setMeals((items) => items.filter((meal) => meal.id !== id));
          if (deleted) {
            updateDashboard(deleted.date, (current) => ({
              ...current,
              recordedMeals: current.recordedMeals.filter((meal) => meal.id !== id),
            }));
          }
          toast("Храненето е премахнато.");
        })
        .catch((error: Error) => toast(error.message));
    },
    addWater: (amount) => {
      if (amount <= 0) return;
      const date = localDate();
      setWater((value) => value + amount);
      updateDashboard(date, (current) => ({ ...current, water: current.water + amount }));
      void apiRequest("/api/nutrition/water", {
        method: "POST",
        body: JSON.stringify({ amountMl: amount, localDate: date, timeZone: "Europe/Sofia" }),
      }).then(() => {
        toast(`Добавени са ${amount} мл вода.`);
      }).catch((error: Error) => {
        setWater((value) => Math.max(0, value - amount));
        updateDashboard(date, (current) => ({ ...current, water: Math.max(0, current.water - amount) }));
        toast(error.message);
      });
    },
    readNotification: (id) => {
      const request = id
        ? apiRequest(`/api/notifications/${id}/read`, { method: "POST", body: "{}" })
        : apiRequest("/api/notifications/read-all", { method: "POST", body: "{}" });
      void request.then(() => setNotifications((items) => items.map((item) => !id || item.id === id ? { ...item, read: true } : item)))
        .catch((error: Error) => toast(error.message));
    },
    deleteNotification: (id) => {
      void apiRequest<void>(`/api/notifications/${id}`, { method: "DELETE" })
        .then(() => setNotifications((items) => items.filter((item) => item.id !== id)))
        .catch((error: Error) => toast(error.message));
    },
    toast,
    theme,
    toggleTheme: () => {
      const next = theme === "light" ? "dark" : "light";
      setTheme(next);
      localStorage.setItem("formup-theme", next);
      document.documentElement.classList.toggle("dark", next === "dark");
    },
  }), [meals, water, notifications, refreshUserData, toast, theme, updateDashboard, user]);

  return (
    <QueryClientProvider client={queryClient}>
      <StoreContext.Provider value={store}>
        {children}
        {message && <div className="toast" role="status"><CheckCircle2 size={18} />{message}</div>}
      </StoreContext.Provider>
    </QueryClientProvider>
  );
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("Хранилището не е достъпно");
  return store;
}
