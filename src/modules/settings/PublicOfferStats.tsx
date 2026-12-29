import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Eye, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";

type VisitStats = { total_visits: number; visits_last_24h: number };

export default function PublicOfferStats() {
  const { tenantId, branches, hasRole } = useTenantContext();
  const isSuperAdmin = hasRole("super_admin");
  const retailBranches = useMemo(
    () => branches.filter((branch) => branch.branch_type === "retail"),
    [branches],
  );

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["public-offer-visit-stats", tenantId, retailBranches.map((b) => b.id)],
    enabled: isSuperAdmin && !!tenantId && retailBranches.length > 0,
    refetchInterval: 30_000,
    queryFn: async () => {
      const rows = await Promise.all(retailBranches.map(async (branch) => {
        const { data, error } = await supabase.rpc("get_public_offer_visit_stats", {
          _branch_id: branch.id,
        } as any);
        if (error) throw error;
        const stats = (data ?? { total_visits: 0, visits_last_24h: 0 }) as VisitStats;
        return {
          id: branch.id,
          name: branch.name,
          total: Number(stats.total_visits ?? 0),
          last24h: Number(stats.visits_last_24h ?? 0),
        };
      }));
      return rows;
    },
  });

  if (!isSuperAdmin) return null;

  const total = (data ?? []).reduce((sum, row) => sum + row.total, 0);
  const last24h = (data ?? []).reduce((sum, row) => sum + row.last24h, 0);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink-900">Ofertas públicas</h2>
          <p className="h-meta mt-1">Visitas registradas en las páginas públicas de los puntos de venta.</p>
        </div>
        <button type="button" onClick={() => void refetch()} disabled={isFetching} className="g-btn g-btn-secondary inline-flex items-center gap-2">
          <RefreshCw size={14} className={isFetching ? "animate-spin" : ""} />
          Actualizar
        </button>
      </div>

      {isLoading ? (
        <div className="glass p-5 text-sm text-muted-foreground">Cargando estadísticas…</div>
      ) : isError ? (
        <div className="glass space-y-2 p-5 text-sm text-destructive">
          <p>No se pudieron cargar las estadísticas: {(error as Error)?.message ?? "Error de consulta"}.</p>
          <button type="button" className="g-link" onClick={() => void refetch()}>Reintentar</button>
        </div>
      ) : retailBranches.length === 0 ? (
        <div className="glass p-5 text-sm text-muted-foreground">No hay puntos de venta activos con oferta pública.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="glass flex items-center gap-3 p-4">
              <span className="orb g-orb-38"><Eye size={17} /></span>
              <div><p className="h-label">Visitas totales</p><p className="h-num g-val-28 tabular-nums">{total.toLocaleString("es-CU")}</p></div>
            </div>
            <div className="glass flex items-center gap-3 p-4">
              <span className="orb g-orb-38"><RefreshCw size={17} /></span>
              <div><p className="h-label">Últimas 24 horas</p><p className="h-num g-val-28 tabular-nums">{last24h.toLocaleString("es-CU")}</p></div>
            </div>
          </div>

          <div className="glass overflow-hidden">
            <div className="border-b border-border/60 px-4 py-3">
              <h3 className="text-sm font-semibold text-ink-900">Detalle por punto de venta</h3>
            </div>
            <div className="divide-y divide-border/60">
              {(data ?? []).map((row) => (
                <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink-900">{row.name}</p>
                    <a href={`/oferta/${row.id}`} target="_blank" rel="noreferrer" className="g-link mt-1 inline-flex items-center gap-1">
                      Abrir oferta pública <ExternalLink size={12} />
                    </a>
                  </div>
                  <div className="flex items-center gap-5 text-right">
                    <div><p className="h-label">Total</p><p className="text-base font-bold tabular-nums text-ink-900">{row.total.toLocaleString("es-CU")}</p></div>
                    <div><p className="h-label">24 h</p><p className="text-base font-bold tabular-nums text-ink-900">{row.last24h.toLocaleString("es-CU")}</p></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Actualización automática cada 30 segundos. Se cuenta una visita por pestaña del navegador; las sesiones de superadmin no incrementan el contador.</p>
        </>
      )}
    </section>
  );
}
