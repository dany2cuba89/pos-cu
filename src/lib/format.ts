import { supabase } from "@/integrations/supabase/client";

export const DEFAULT_CURRENCY = "CUP";

export const formatCurrency = (n: number, currency = DEFAULT_CURRENCY) =>
  new Intl.NumberFormat("es-CU", {
    style: "currency",
    currency,
    currencyDisplay: currency === "CUP" ? "code" : "symbol",
    maximumFractionDigits: 0,
  }).format(n || 0);

export const todayISO = () => new Date().toISOString().slice(0, 10);

export const formatDate = (d: string | Date) =>
  new Intl.DateTimeFormat("es-CU", { dateStyle: "short", timeStyle: "short" }).format(new Date(d));

export async function getCurrentUserId(): Promise<string | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}
