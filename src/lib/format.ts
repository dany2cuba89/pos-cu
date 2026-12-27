import { supabase } from "@/integrations/supabase/client";

export const DEFAULT_CURRENCY = "CUP";
export const CUBA_TIME_ZONE = "America/Havana";

// Cuba suspended the 2026 autumn clock rollback and stays at UTC-4 until
// 2027-11-07. Some browser/Node tzdata releases still apply the old UTC-5 rule.
const EXTENDED_DST_START_UTC = Date.UTC(2026, 10, 1, 4, 0, 0);
const EXTENDED_DST_END_UTC = Date.UTC(2027, 10, 7, 5, 0, 0);
const EXTENDED_DST_START_DATE = "2026-11-01";
const EXTENDED_DST_END_DATE = "2027-11-07";

export const formatCurrency = (value: number, currency = DEFAULT_CURRENCY) => {
  const amount = new Intl.NumberFormat("es-CU", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
  return `${amount}\\u00a0${currency}`;
};

/** Selects a fixed UTC-4 zone during Cuba's exceptional 2026-27 DST extension. */
export function getCubaTimeZone(date: Date = new Date()): string {
  const instant = date.getTime();
  return instant >= EXTENDED_DST_START_UTC && instant < EXTENDED_DST_END_UTC
    ? "Etc/GMT+4"
    : CUBA_TIME_ZONE;
}

function timeZoneForLocalDate(dateISO: string, time = "00:00"): string {
  if (dateISO >= EXTENDED_DST_START_DATE && dateISO < EXTENDED_DST_END_DATE) {
    return "Etc/GMT+4";
  }
  if (dateISO === EXTENDED_DST_END_DATE && time < "01:00") {
    return "Etc/GMT+4";
  }
  return CUBA_TIME_ZONE;
}

function dateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: getCubaTimeZone(date),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value])) as {
    year: string; month: string; day: string;
  };
}

/** Cuba calendar date, independent of the device's configured time zone. */
export const todayISO = (date = new Date()) => {
  const p = dateParts(date);
  return `${p.year}-${p.month}-${p.day}`;
};

export function addCalendarDays(dateISO: string, amount: number): string {
  const [year, month, day] = dateISO.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return date.toISOString().slice(0, 10);
}

/** Converts a Cuba wall-clock date/time into a UTC instant for Supabase. */
export function cubaLocalDateTimeToISO(dateISO: string, time = "00:00"): string {
  const [year, month, day] = dateISO.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const desired = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const zone = timeZoneForLocalDate(dateISO, time);
  let guess = desired;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(guess));
    const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)])) as Record<string, number>;
    const represented = Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute, values.second);
    guess += desired - represented;
  }
  return new Date(guess).toISOString();
}

export function cubaDayRange(date = new Date()) {
  const day = todayISO(date);
  return {
    start: cubaLocalDateTimeToISO(day),
    end: cubaLocalDateTimeToISO(addCalendarDays(day, 1)),
  };
}

export function cubaMonthRange(date = new Date()) {
  const p = dateParts(date);
  const first = `${p.year}-${p.month}-01`;
  return {
    start: cubaLocalDateTimeToISO(first),
    end: cubaDayRange(date).end,
  };
}

function parseCubaDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(cubaLocalDateTimeToISO(value));
  }
  return new Date(value);
}

export const formatDateTime = (value: string | Date, options: Intl.DateTimeFormatOptions = {}) => {
  const date = parseCubaDate(value);
  const usesComponents = ["weekday", "era", "year", "month", "day", "hour", "minute", "second"].some((key) => key in options);
  return new Intl.DateTimeFormat("es-CU", {
    ...(usesComponents ? {} : { dateStyle: "short", timeStyle: "short" }),
    timeZone: getCubaTimeZone(date),
    ...options,
  }).format(date);
};

export const formatDateOnly = (value: string | Date, options: Intl.DateTimeFormatOptions = {}) => {
  const date = parseCubaDate(value);
  const usesComponents = ["weekday", "era", "year", "month", "day"].some((key) => key in options);
  return new Intl.DateTimeFormat("es-CU", {
    ...(usesComponents ? {} : { dateStyle: "short" }),
    timeZone: getCubaTimeZone(date),
    ...options,
  }).format(date);
};

export const formatTime = (value: string | Date, options: Intl.DateTimeFormatOptions = {}) => {
  const date = parseCubaDate(value);
  return new Intl.DateTimeFormat("es-CU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: getCubaTimeZone(date),
    ...options,
  }).format(date);
};

/** Value for datetime-local inputs, always expressed as Cuba wall time. */
export const formatCubaDateTimeInput = (value: Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: getCubaTimeZone(value),
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(value);
  const p = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

export const formatDate = formatDateTime;

export async function getCurrentUserId(): Promise<string | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}
