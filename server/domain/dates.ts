const localDatePattern = /^\d{4}-\d{2}-\d{2}$/;

export function assertLocalDate(value: string) {
  if (!localDatePattern.test(value)) throw new Error("Invalid local date");
  const [year, month, day] = value.split("-").map(Number);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    throw new Error("Invalid local date");
  }
  return value;
}

export function localDateForInstant(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function compareLocalDates(left: string, right: string) {
  assertLocalDate(left);
  assertLocalDate(right);
  return left.localeCompare(right);
}

export function addCalendarDays(localDate: string, days: number) {
  assertLocalDate(localDate);
  const [year, month, day] = localDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}
