import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { toast } from "sonner";
import { RefreshCw, TrendingUp } from "lucide-react";

export default function ExchangeRatesSettings() {
  const { tenantId, hasRole } = useTenantContext();
  const qc = useQueryClient();
  const canManage = hasRole("owner", "admin", "super_admin");
  const { data: rates = [], isLoading } = useQuery({
    queryKey: ["exchange-rates-settings", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.from("exchange_rates")
        .select("quote_currency, rate, source_date, source_time, fetched_at")
        .eq("base_currency", "CUP").eq("source", "elTOQUE")
        .order("fetched_at", { ascending: false }).limit(20);
      if (error) throw error;
      const seen = new Set<string>();
      return (data ?? []).filter((row) => {
        if (seen.has(row.quote_currency)) return false;
        seen.add(row.quote_currency);
        return true;
      });
    },
    refetchInterval: 60_000,
  });

  const refresh = async () => {
    const { data, error } = await supabase.functions.invoke("exchange-rates", { body: { refresh: true } });
    if (error || data?.error) {
      toast.error(data?.error ?? error?.message ?? "No se pudo actualizar la tasa.");
      return;
    }
    await qc.invalidateQueries({ queryKey: ["exchange-rates"] });
    await qc.invalidateQueries({ queryKey: ["exchange-rates-settings"] });
    toast.success("Tasas de elTOQUE actualizadas.");
  };

  const newest = rates[0];
  return (
    <div className="max-w-3xl space-y-5">
      <section className="glass rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold flex items-center gap-2"><TrendingUp className="h-4 w-4 text-primary" /> Monedas y tasas de cambio</h2>
            <p className="text-sm text-muted-foreground mt-1">Los precios pueden definirse en CUP, USD, EUR, CAD, MXN, Zelle o Clásica. El POS calcula el importe equivalente en CUP para registrar las ventas y la caja.</p>
          </div>
          <button type="button" className="g-btn g-btn-primary shrink-0" disabled={!canManage} onClick={refresh}>
            <RefreshCw className="h-4 w-4" /> Actualizar
          </button>
        </div>
        {isLoading ? <p className="text-sm text-muted-foreground">Cargando tasas…</p> : rates.length === 0 ? (
          <div className="rounded-xl border border-dashed p-4 text-sm space-y-2">
            <p className="font-medium">Todavía no hay tasas guardadas.</p>
            <p className="text-muted-foreground">Para activar la actualización automática, solicita una clave API de tu aplicación en elTOQUE y configúrala como secreto <code>ELTOQUE_API_KEY</code> en Supabase → Edge Functions → Secrets. La clave nunca se guarda en el navegador.</p>
            <a className="text-primary underline" href="https://tasas.eltoque.com/docs/" target="_blank" rel="noreferrer">Documentación oficial de la API de elTOQUE</a>
          </div>
        ) : (
          <>
            <div className="text-xs text-muted-foreground">Fuente: elTOQUE · Última consulta: {new Date(newest.fetched_at).toLocaleString("es-CU")}</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {rates.map((r) => <div key={r.quote_currency} className="rounded-xl border bg-background/50 p-3">
                <div className="text-xs text-muted-foreground">{r.quote_currency}</div>
                <div className="text-xl font-bold tabular-nums">{Number(r.rate).toLocaleString("es-CU", { maximumFractionDigits: 4 })} CUP</div>
                <div className="text-[10px] text-muted-foreground">{r.source_date} {r.source_time ?? ""}</div>
              </div>)}
            </div>
          </>
        )}
        <p className="text-xs text-muted-foreground">Las tasas de elTOQUE son referencias del mercado informal, no tasas oficiales ni precios de operaciones concretadas. BARYKA conserva la tasa usada en cada línea de venta para que el historial no cambie al actualizarse el cambio.</p>
      </section>
    </div>
  );
}
