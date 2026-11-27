/** Централизиран речник за общите и повтарящи се текстове във FormUp. */
export const bg = {
  locale: "bg-BG",
  brand: "FormUp",
  nav: {
    home: "Начало",
    nutrition: "Хранене",
    scanner: "Сканиране на храна",
    workout: "Моите тренировки",
    progress: "Прогрес",
    reports: "Доклади",
    settings: "Настройки",
    profile: "Профил",
    scan: "Сканирай",
  },
  common: {
    save: "Запази",
    cancel: "Отказ",
    delete: "Изтрий",
    edit: "Редактирай",
    close: "Затвори",
    continue: "Продължи",
    back: "Назад",
    viewAll: "Виж всички",
    details: "Подробности",
    search: "Търси",
    today: "Днес",
    tomorrow: "Утре",
    planned: "Планирано",
    recorded: "Записано",
    estimated: "Приблизително",
    loading: "Зареждане…",
    retry: "Опитай отново",
    noData: "Все още няма данни",
  },
  nutrients: {
    calories: "Калории",
    protein: "Протеини",
    carbs: "Въглехидрати",
    fat: "Мазнини",
    fiber: "Фибри",
    water: "Вода",
    micronutrients: "Микронутриенти",
  },
  meals: {
    breakfast: "Закуска",
    lunch: "Обяд",
    dinner: "Вечеря",
    snacks: "Междинно хранене",
  },
  planning: {
    preliminary: "Предварителен план",
    updating: "Планът се актуализира",
    updated: "Планът е актуализиран",
    insufficient: "Необходима е още информация",
    adapting: "Планът се адаптира",
    adaptingBody:
      "Все още анализираме информацията от днешния ден. Планът за утре ще се актуализира според храненето, тренировката и възстановяването ти.",
    insufficientBody:
      "Продължи да записваш храненията и тренировките си, за да получаваш по-персонализирани препоръки.",
    distantBody:
      "Този план е предварителен и ще се адаптира с наближаването на датата.",
  },
} as const;

export const formatDate = (
  date: string | Date,
  options?: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat("bg-BG", options).format(
    typeof date === "string" ? new Date(`${date}T12:00:00`) : date,
  );

export const formatNumber = (
  value: number,
  options?: Intl.NumberFormatOptions,
) => new Intl.NumberFormat("bg-BG", options).format(value);

export const mealCategoryLabel = (category: string) =>
  bg.meals[category as keyof typeof bg.meals] ?? category;
