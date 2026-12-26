import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, Search, Store, ImageOff, RefreshCw, MapPin, Package } from "lucide-react";
import { formatCurrency } from "@/lib/format";

type OfferProduct = { id: string; name: string; description?: string | null; price: number; image_url?: string | null; stock: number; unit_code?: string | null };
type OfferCategory = { id: string; name: string; color?: string | null; products: OfferProduct[] };
type OfferData = { branch: { id: string; name: string; address?: string | null; tenant_name: string; tenant_logo?: string | null; tenant_color?: string | null }; categories: OfferCategory[] };

export default function PublicOffer() {
  const { branchId } = useParams<{ branchId: string }>();
  const [offer, setOffer] = useState<OfferData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [activeCategory, setActiveCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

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
              <article key={p.id} className="group min-w-0 overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-md sm:rounded-2xl">
                <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                  {p.image_url ? <img src={p.image_url} alt={p.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" /> : <div className="grid h-full place-items-center text-muted-foreground/60"><ImageOff className="h-7 w-7 sm:h-8 sm:w-8" /></div>}
                </div>
                <div className="p-2.5 sm:p-3.5">
                  <p className="mb-1 truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:text-[11px]">{p.category}</p>
                  <h2 className="line-clamp-2 min-h-9 text-xs font-bold leading-snug sm:min-h-10 sm:text-sm">{p.name}</h2>
                  {p.description && <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground sm:text-xs">{p.description}</p>}
                  <div className="mt-3 flex flex-wrap items-end justify-between gap-1.5">
                    <span className="text-base font-black leading-none sm:text-lg" style={{ color: brand }}>{formatCurrency(Number(p.price))}</span>
                    <span className={`rounded-full px-2 py-1 text-[9px] font-bold sm:text-[10px] ${Number(p.stock) > 0 ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground"}`}>{Number(p.stock) > 0 ? "Disponible" : "Agotado"}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>}
        <footer className="mt-7 flex flex-col items-center gap-1 border-t pt-4 text-center text-[10px] text-muted-foreground sm:text-xs">
          {updatedAt && <span>Disponibilidad actualizada {updatedAt.toLocaleTimeString()}</span>}
          {offer.branch.address && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{offer.branch.address}</span>}
        </footer>
      </section>
    </main>
  );
}
