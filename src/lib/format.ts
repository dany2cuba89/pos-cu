import { supabase } from "@/integrations/supabase/client";

export const DEFAULT_CURRENCY = "CUP";
export const CUBA_TIME_ZONE = "America/Havana";

/** Los importes se presentan primero y el código ISO después: 1,250.00 CUP. */
export const formatCurrency = (value: number, currency = DEFAULT_CURRENCY) => {
  const amount = new Intl.NumberFormat("es-CU", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
  return `${amount}\u00a0${currency}`;
};

function dateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CUBA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

/** Fecha de calendario de Cuba, independiente de la zona horaria del dispositivo. */
export const todayISO = (date = new Date()) => {
  const p = dateParts(date);
  return `${p.year}-${p.month}-${p.day}`;
};

export function addCalendarDays(dateISO: string, amount: number): string {
  const [year, month, day] = dateISO.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return date.toISOString().slice(0, 10);
}

/** Convierte una fecha/hora de pared de Cuba a un instante UTC ISO. */
export function cubaLocalDateTimeToISO(dateISO: string, time = "00:00"): string {
  const [year, month, day] = dateISO.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const desired = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = desired;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const p = new Intl.DateTimeFormat("en-GB", {
      timeZone: CUBA_TIME_ZONE,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(guess));
    const values = Object.fromEntries(p.map((part) => [part.type, Number(part.value)]));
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
  const usesComponents = ["weekday", "era", "year", "month", "day", "hour", "minute", "second"].some((key) => key in options);
  return new Intl.DateTimeFormat("es-CU", {
    ...(usesComponents ? {} : { dateStyle: "short", timeStyle: "short" }),
    timeZone: CUBA_TIME_ZONE,
    ...options,
  }).format(parseCubaDate(value));
};

export const formatDateOnly = (value: string | Date, options: Intl.DateTimeFormatOptions = {}) => {
  const usesComponents = ["weekday", "era", "year", "month", "day"].some((key) => key in options);
  return new Intl.DateTimeFormat("es-CU", {
    ...(usesComponents ? {} : { dateStyle: "short" }),
    timeZone: CUBA_TIME_ZONE,
    ...options,
  }).format(parseCubaDate(value));
};

export const formatTime = (value: string | Date, options: Intl.DateTimeFormatOptions = {}) =>
  new Intl.DateTimeFormat("es-CU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: CUBA_TIME_ZONE,
    ...options,
  }).format(parseCubaDate(value));

export const formatDate = formatDateTime;

export async function getCurrentUserId(): Promise<string | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}
