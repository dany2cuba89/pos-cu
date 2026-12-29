import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const apiKey = Deno.env.get("ELTOQUE_API_KEY");
    if (!url || !serviceKey) return json({ error: "Configuración interna incompleta." }, 500);
    if (!apiKey) return json({ error: "Falta configurar ELTOQUE_API_KEY en los secretos de Supabase." }, 503);
    if (!req.headers.get("Authorization")) return json({ error: "No autorizado." }, 401);

    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: cached } = await admin.from("exchange_rates")
      .select("quote_currency, rate, source_date, source_time, fetched_at")
      .eq("base_currency", "CUP").eq("source", "elTOQUE")
      .order("fetched_at", { ascending: false }).limit(20);

    const newest = cached?.[0]?.fetched_at ? new Date(cached[0].fetched_at).getTime() : 0;
    const force = body?.refresh === true || new URL(req.url).searchParams.get("refresh") === "1";
    if (!force && newest && Date.now() - newest < 60_000) {
      return json({ source: "elTOQUE", cached: true, rates: cached });
    }

    const response = await fetch("https://tasas.eltoque.com/v2/tasas", {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      const detail = await response.text();
      return json({ error: `elTOQUE respondió HTTP ${response.status}`, detail: detail.slice(0, 300) }, 502);
    }

    const payload = await response.json();
    const list = Array.isArray(payload?.tasas) ? payload.tasas : [];
    const date = payload?.fecha ?? payload?.date ?? new Date().toISOString().slice(0, 10);
    const time = payload?.hora ?? payload?.time ?? null;
    const accepted = new Set(["USD", "EUR", "CAD", "MXN", "ZELLE", "CLA"]);
    const rows = list
      .filter((item: any) => accepted.has(String(item.moneda ?? "").toUpperCase()))
      .map((item: any) => ({
        base_currency: "CUP",
        quote_currency: String(item.moneda).toUpperCase(),
        rate: Number(item.valor),
        source: "elTOQUE",
        source_date: date,
        source_time: time,
        fetched_at: new Date().toISOString(),
        raw_payload: item,
      }))
      .filter((item: any) => Number.isFinite(item.rate) && item.rate > 0);

    if (!rows.some((row: any) => row.quote_currency === "USD")) {
      return json({ error: "La respuesta de elTOQUE no contiene una tasa USD válida." }, 502);
    }
    const { error } = await admin.from("exchange_rates").upsert(rows, {
      onConflict: "base_currency,quote_currency,source,source_date,source_time",
    });
    if (error) return json({ error: "No se pudieron guardar las tasas.", detail: error.message }, 500);

    return json({
      source: "elTOQUE",
      attribution: "Tasas de referencia publicadas por elTOQUE; no son tasas oficiales.",
      cached: false,
      rates: rows.map(({ quote_currency, rate, source_date, source_time }) =>
        ({ quote_currency, rate, source_date, source_time })),
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Error consultando elTOQUE." }, 500);
  }
});
