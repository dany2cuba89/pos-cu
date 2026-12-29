import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, Search, Store, ImageOff, RefreshCw, MapPin, Package, X } from "lucide-react";
import { formatCurrency, formatTime } from "@/lib/format";

type OfferRelatedProduct = { id: string; name: string; description?: string | null; price: number; original_price?: number; price_currency?: string; rate_missing?: boolean; image_url?: string | null; stock: number; unit_code?: string | null; category: string };
type OfferProduct = { id: string; name: string; description?: string | null; price: number; original_price?: number; price_currency?: string; rate_missing?: boolean; image_url?: string | null; stock: number; unit_code?: string | null; related_products?: OfferRelatedProduct[] };
type OfferCategory = { id: string; name: string; color?: string | null; products: OfferProduct[] };
type OfferData = { branch: { id: string; name: string; address?: string | null; tenant_name: string; tenant_logo?: string | null; tenant_color?: string | null }; categories: OfferCategory[] };
type OfferVisitStats = { total_visits: number; visits_last_24h: number };

export default function PublicOffer() {
  const { branchId } = useParams<{ branchId: string }>();
  const [offer, setOffer] = useState<OfferData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [activeCategory, setActiveCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<(OfferProduct & { category: string }) | null>(null);
  const [visitStats, setVisitStats] = useState<OfferVisitStats | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    let timer: ReturnType<typeof setInterval>;
    const refresh = async () => {
      const { data, error } = await supabase.rpc("get_public_branch_catalog", { _branch_id: branchId } as any);
      if (!active) return;
      if (error || !data) { setFailed(true); setLoading(false); return; }
      setOffer(data as OfferData);
      setFailed(false);
      setUpdatedAt(new Date());
      setLoading(false);
    };
    void refresh();
    timer = setInterval(() => { void refresh(); }, 20000);
    const channel = supabase.channel("qr-stock:" + branchId, { config: { private: false } })
      .on("broadcast", { event: "stock_changed" }, () => { void refresh(); })
      .subscribe();
    return () => { active = false; clearInterval(timer); void supabase.removeChannel(channel); };
  }, [branchId]);

  useEffect(() => {
    if (!branchId) return;
    let active = true;

    // Count at most once per browser and branch per local calendar day.
    // Reuse the same UUID for retries so the database primary key makes the
    // operation idempotent, including React StrictMode remounts.
    const day = new Date().toLocaleDateString("en-CA");
    const storageKey = `public-offer-visit:${branchId}:${day}`;
    let visitId: string;
    let persistentStorage = true;
    try {
      visitId = window.localStorage.getItem(storageKey) || window.crypto.randomUUID();
    } catch {
      persistentStorage = false;
      visitId = window.crypto.randomUUID();
    }

    const registerVisit = async () => {
      let lastError: unknown;
      for (let attempt = 0; attempt < 3 && active; attempt += 1) {
        const { data, error } = await supabase.rpc("record_public_offer_visit", {
          _branch_id: branchId,
          _visit_id: visitId,
        } as any);
        if (!error && data === true) {
          if (persistentStorage) {
            try { window.localStorage.setItem(storageKey, visitId); } catch { /* Storage can be disabled. */ }
          }
          return;
        }
        if (!error) {
          // false means the server deliberately skipped this visit (invalid
          // branch or superadmin session), so retrying cannot help.
          return;
        }
        lastError = error;
        if (attempt < 2) {
          await new Promise(resolve => window.setTimeout(resolve, 500 * (attempt + 1)));
        }
      }
      if (active) console.warn("[PublicOffer] No se pudo registrar la visita después de 3 intentos:", lastError);
    };
    void registerVisit();

    const loadPrivateStats = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || !active) return;
      const { data, error } = await supabase.rpc("get_public_offer_visit_stats", {
        _branch_id: branchId,
      } as any);
      if (!active || error || !data) return;
      setVisitStats(data as OfferVisitStats);
    };
    void loadPrivateStats();

    return () => { active = false; };
  }, [branchId]);

  useEffect(() => {
    if (!selectedProduct) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedProduct(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedProduct]);

  const categories = offer?.categories ?? [];
  const visibleProducts = useMemo(() => categories
    .filter(c => activeCategory === "all" || c.id === activeCategory)
    .flatMap(c => c.products.map(p => ({ ...p, category: c.name })))
    .filter(p => !search.trim() || (p.name + " " + (p.description ?? "") + " " + p.category).toLowerCase().includes(search.toLowerCase())), [categories, activeCategory, search]);
  const totalProducts = categories.reduce((sum, category) => sum + category.products.length, 0);

  if (loading) return <main className="min-h-screen grid place-items-center bg-background"><Loader2 className="h-8 w-8 animate-spin text-primary" /></main>;
  if (failed || !offer) return <main className="min-h-screen grid place-items-center bg-background p-6 text-center"><div className="max-w-sm"><Store className="mx-auto h-12 w-12 text-muted-foreground mb-3" /><h1 className="text-xl font-bold">Oferta no disponible</h1><p className="text-sm text-muted-foreground mt-2">No se pudo cargar el catálogo de este punto de venta.</p><button className="mt-4 rounded-xl bg-primary px-4 py-2 text-primary-foreground" onClick={() => window.location.reload()}>Reintentar</button></div></main>;

  const brand = offer.branch.tenant_color || "#f97316";
  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="relative isolate overflow-hidden border-b bg-card">
        <div className="absolute inset-0 -z-10 opacity-70" style={{ background: `radial-gradient(ellipse at 8% 0%, ${brand}22, transparent 58%), linear-gradient(135deg, ${brand}0c, transparent 65%)` }} />
        <div className="mx-auto max-w-6xl px-4 pb-5 pt-6 sm:px-6 sm:pb-7 sm:pt-9">
          <div className="flex min-w-0 items-center gap-3.5">
            {offer.branch.tenant_logo
              ? <img src={offer.branch.tenant_logo} alt="" className="h-11 w-11 shrink-0 rounded-xl border bg-background object-cover shadow-sm sm:h-14 sm:w-14" />
              : <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white shadow-sm sm:h-14 sm:w-14" style={{ background: brand }}><Store className="h-5 w-5 sm:h-6 sm:w-6" /></div>}
            <div className="min-w-0 flex-1">
              <p className="mb-0.5 truncate text-[10px] font-bold uppercase tracking-[.2em] text-muted-foreground sm:text-xs">{offer.branch.tenant_name}</p>
              <h1 className="text-xl font-black leading-tight tracking-tight sm:text-3xl">{offer.branch.name}</h1>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">Ofertas y disponibilidad de productos</p>
              {offer.branch.address && (
                <p className="mt-1.5 flex min-w-0 items-start gap-1.5 text-[11px] leading-snug text-muted-foreground/90 sm:text-xs">
                  <MapPin className="mt-px h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0">{offer.branch.address}</span>
                </p>
              )}
            </div>
          </div>
          {visitStats && (
            <div
              className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border px-3.5 py-3 text-xs shadow-sm sm:rounded-2xl sm:px-4"
              style={{ borderColor: (offer.branch.tenant_color || "#f97316") + "55", backgroundColor: (offer.branch.tenant_color || "#f97316") + "0c" }}
              aria-label="Estadísticas privadas de visitas"
            >
              <span className="font-bold uppercase tracking-wide text-muted-foreground">Estadísticas · Superadmin</span>
              <span><strong className="text-base tabular-nums">{visitStats.total_visits.toLocaleString("es-CU")}</strong> <span className="text-muted-foreground">visitas totales</span></span>
              <span><strong className="text-base tabular-nums">{visitStats.visits_last_24h.toLocaleString("es-CU")}</strong> <span className="text-muted-foreground">últimas 24 h</span></span>
            </div>
          )}
          <div className="mt-5 flex items-center gap-2 rounded-xl border bg-background/90 px-3.5 py-3 shadow-sm sm:mt-6 sm:rounded-2xl sm:px-4">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground sm:h-5 sm:w-5" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar productos..." aria-label="Buscar productos" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/75" />
            <span className="hidden items-center gap-1.5 whitespace-nowrap text-[11px] text-muted-foreground sm:inline-flex"><RefreshCw className="h-3 w-3" />Actualización automática</span>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-7">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <Package className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span>Catálogo</span>
            <span className="text-xs font-normal text-muted-foreground">· {visibleProducts.length} de {totalProducts}</span>
          </div>
          <span className="shrink-0 text-[10px] text-muted-foreground sm:hidden"><RefreshCw className="mr-1 inline h-3 w-3" />En vivo</span>
        </div>
        <nav aria-label="Categorías" className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-2">
          <button onClick={() => setActiveCategory("all")} className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${activeCategory === "all" ? "bg-primary text-primary-foreground shadow-sm" : "border bg-card text-muted-foreground hover:bg-muted"}`}>Todos</button>
          {categories.map(c => <button key={c.id} onClick={() => setActiveCategory(c.id)} className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${activeCategory === c.id ? "bg-primary text-primary-foreground shadow-sm" : "border bg-card text-muted-foreground hover:bg-muted"}`}>{c.name}</button>)}
        </nav>
        {visibleProducts.length === 0
          ? <div className="rounded-2xl border border-dashed bg-card/60 px-5 py-12 text-center text-muted-foreground sm:rounded-3xl sm:py-16"><Store className="mx-auto mb-3 h-8 w-8 opacity-60" /><p className="font-semibold">{search ? "No hay coincidencias" : "No hay productos publicados"}</p><p className="mt-1 text-sm">{search ? "Prueba con otro término o categoría." : "La oferta aparecerá aquí cuando se publiquen productos con existencias."}</p></div>
          : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {visibleProducts.map(p => (
              <button key={p.id} type="button" onClick={() => setSelectedProduct(p)} aria-label={`Ver detalles de ${p.name}`} className="group min-w-0 overflow-hidden rounded-xl border bg-card text-left shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:rounded-2xl">
                <div className="relative aspect-[4/3] overflow-hidden" style={{ backgroundColor: "#ffffff" }}>
                  {p.image_url ? <img src={p.image_url} alt={p.name} loading="lazy" className="h-full w-full object-contain p-1.5 sm:p-2" /> : <div className="grid h-full place-items-center text-muted-foreground/60"><ImageOff className="h-7 w-7 sm:h-8 sm:w-8" /></div>}
                </div>
                <div className="bg-white p-2.5 text-gray-900 sm:p-3.5">
                  <p className="mb-1 truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:text-[11px]">{p.category}</p>
                  <h2 className="line-clamp-2 min-h-9 text-xs font-bold leading-snug sm:min-h-10 sm:text-sm">{p.name}</h2>
                  {p.description && <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground sm:text-xs">{p.description}</p>}
                  <div className="mt-3 flex flex-wrap items-end justify-between gap-1.5">
                    <div className="min-w-0">
                      <span className="text-base font-black leading-none sm:text-lg" style={{ color: brand }}>
                        {p.rate_missing ? "Precio no disponible" : formatCurrency(Number(p.price), "CUP")}
                      </span>
                      {p.price_currency && p.price_currency !== "CUP" && !p.rate_missing && (
                        <span className="mt-1 block text-[10px] text-muted-foreground">
                          {formatCurrency(Number(p.original_price), p.price_currency)} · elTOQUE
                        </span>
                      )}
                    </div>
                    <span className={`rounded-full px-2 py-1 text-[9px] font-bold sm:text-[10px] ${Number(p.stock) > 0 ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground"}`}>{Number(p.stock) > 0 ? "Disponible" : "Agotado"}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>}
        <footer className="mt-7 flex flex-col items-center gap-1 border-t pt-4 text-center text-[10px] text-muted-foreground sm:text-xs">
          {updatedAt && <span>Disponibilidad actualizada {formatTime(updatedAt)}</span>}
        </footer>
      </section>

      {selectedProduct && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-slate-950/75 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur-sm animate-in fade-in duration-200 sm:p-6"
          onMouseDown={event => { if (event.target === event.currentTarget) setSelectedProduct(null); }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="offer-product-title"
            aria-describedby="offer-product-description"
            className="relative grid h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] w-full max-w-4xl grid-rows-[minmax(0,1fr)_minmax(0,1fr)] overflow-hidden rounded-2xl border border-white/20 bg-white text-slate-900 shadow-2xl animate-in zoom-in-95 duration-200 sm:h-auto sm:max-h-[min(88dvh,800px)] sm:grid-rows-1 sm:rounded-3xl sm:grid-cols-[1.08fr_0.92fr]"
          >
            <button
              type="button"
              onClick={() => setSelectedProduct(null)}
              aria-label="Cerrar detalles del producto"
              className="absolute right-3 top-3 z-20 grid h-10 w-10 place-items-center rounded-full border border-black/5 bg-white/95 text-slate-700 shadow-lg transition hover:rotate-90 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="relative flex min-h-0 items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 via-white to-slate-100 p-3 sm:min-h-[420px] sm:p-8">
              <div className="pointer-events-none absolute inset-0 opacity-40" style={{ background: `radial-gradient(circle at 50% 45%, ${brand}24, transparent 65%)` }} />
              {selectedProduct.image_url ? (
                <img
                  src={selectedProduct.image_url}
                  alt={selectedProduct.name}
                  className="relative z-10 max-h-full max-w-full object-contain drop-shadow-xl transition-transform duration-500 sm:max-h-[68dvh] sm:hover:scale-105"
                />
              ) : (
                <div className="relative z-10 flex flex-col items-center gap-3 text-slate-400">
                  <ImageOff className="h-16 w-16" />
                  <span className="text-sm font-medium">Imagen no disponible</span>
                </div>
              )}
            </div>

            <div className="flex min-h-0 flex-col overflow-hidden p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:justify-center sm:p-8 lg:p-10">
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <span className="mb-3 w-fit rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[.16em]" style={{ backgroundColor: `${brand}16`, color: brand }}>
                {selectedProduct.category}
              </span>
              <h2 id="offer-product-title" className="pr-10 text-2xl font-black leading-tight tracking-tight sm:text-3xl">
                {selectedProduct.name}
              </h2>
              <p id="offer-product-description" className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600 sm:text-base">
                {selectedProduct.description || "Consulta la disponibilidad de este producto en nuestra sucursal."}
              </p>

              <div className="mt-5 shrink-0 rounded-2xl border border-slate-100 bg-slate-50 p-4 sm:mt-7 sm:p-5">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">Precio</p>
                <p className="mt-1 text-3xl font-black tracking-tight sm:text-4xl" style={{ color: brand }}>
                  {selectedProduct.rate_missing ? "Precio no disponible" : formatCurrency(Number(selectedProduct.price), "CUP")}
                  {selectedProduct.price_currency && selectedProduct.price_currency !== "CUP" && !selectedProduct.rate_missing && (
                    <span className="mt-1 block text-sm font-semibold text-slate-500">
                      {formatCurrency(Number(selectedProduct.original_price), selectedProduct.price_currency)} · tasa elTOQUE
                    </span>
                  )}
                </p>
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
                  <span className="text-xs font-medium text-slate-500">Disponibilidad</span>
                  <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold ${Number(selectedProduct.stock) > 0 ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
                    <span className={`h-2 w-2 rounded-full ${Number(selectedProduct.stock) > 0 ? "bg-emerald-500" : "bg-slate-400"}`} />
                    {Number(selectedProduct.stock) > 0 ? "Disponible" : "Agotado"}
                  </span>
                </div>
              </div>

              {selectedProduct.related_products && selectedProduct.related_products.length > 0 && (
                <section className="mt-5 border-t border-slate-200 pt-4" aria-label="Productos relacionados">
                  <h3 className="text-sm font-bold tracking-tight text-slate-900">También puede interesarte</h3>
                  <div className="mt-3 grid gap-2">
                    {selectedProduct.related_products.map(product => (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => { const nextProduct = offer?.categories.flatMap(category => category.products.map(item => ({ ...item, category: category.name }))).find(item => item.id === product.id); if (nextProduct) setSelectedProduct(nextProduct); }}
                        aria-label={"Ver detalles de " + product.name}
                        className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-50">
                          {product.image_url ? (
                            <img src={product.image_url} alt="" loading="lazy" className="h-full w-full object-contain p-1" />
                          ) : (
                            <div className="grid h-full place-items-center text-slate-400"><ImageOff className="h-5 w-5" /></div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-xs font-semibold leading-snug text-slate-900">{product.name}</p>
                          <p className="mt-1 text-sm font-black" style={{ color: brand }}>{product.rate_missing ? "Precio no disponible" : formatCurrency(Number(product.price), "CUP")}
                            {product.price_currency && product.price_currency !== "CUP" && !product.rate_missing && (
                              <span className="block text-[10px] font-medium text-slate-500">
                                {formatCurrency(Number(product.original_price), product.price_currency)}
                              </span>
                            )}</p>
                          <p className="mt-0.5 text-[10px] font-medium text-emerald-700">Disponible</p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-slate-500">Ver</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              </div>

              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="mt-4 min-h-11 w-full shrink-0 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-md transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 sm:mt-5"
                style={{ backgroundColor: brand }}
              >
                Volver al catálogo
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
