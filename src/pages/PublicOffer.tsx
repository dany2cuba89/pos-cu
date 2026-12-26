import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, Search, Store, ImageOff, RefreshCw, MapPin } from "lucide-react";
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

  if (loading) return <main className="min-h-screen grid place-items-center bg-background"><Loader2 className="h-8 w-8 animate-spin text-primary" /></main>;
  if (failed || !offer) return <main className="min-h-screen grid place-items-center bg-background p-6 text-center"><div className="max-w-sm"><Store className="mx-auto h-12 w-12 text-muted-foreground mb-3" /><h1 className="text-xl font-bold">Oferta no disponible</h1><p className="text-sm text-muted-foreground mt-2">No se pudo cargar el catálogo de este punto de venta.</p><button className="mt-4 rounded-xl bg-primary px-4 py-2 text-primary-foreground" onClick={() => window.location.reload()}>Reintentar</button></div></main>;

  const brand = offer.branch.tenant_color || "#f97316";
  return <main className="min-h-screen bg-background text-foreground">
    <header className="relative overflow-hidden border-b" style={{ background: `linear-gradient(135deg, ${brand}18, transparent 70%)` }}>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="flex items-center gap-3">
          {offer.branch.tenant_logo ? <img src={offer.branch.tenant_logo} alt="" className="h-12 w-12 rounded-2xl object-cover" /> : <div className="grid h-12 w-12 place-items-center rounded-2xl text-white" style={{ background: brand }}><Store /></div>}
          <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[.18em] text-muted-foreground">{offer.branch.tenant_name}</p><h1 className="text-2xl font-black tracking-tight sm:text-3xl">{offer.branch.name}</h1><p className="text-sm text-muted-foreground">Oferta y disponibilidad de productos</p>
            {offer.branch.address && <p className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0" /><span>{offer.branch.address}</span></p>}
          </div>
        </div>
        <div className="mt-6 flex items-center gap-2 rounded-2xl border bg-background/80 px-4 py-3 shadow-sm">
          <Search className="h-5 w-5 text-muted-foreground" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar productos..." className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          <span className="hidden text-xs text-muted-foreground sm:inline-flex items-center gap-1"><RefreshCw className="h-3 w-3" />Actualización automática</span>
        </div>
      </div>
    </header>
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <nav className="mb-6 flex gap-2 overflow-x-auto pb-2">
        <button onClick={() => setActiveCategory("all")} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${activeCategory === "all" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>Todos</button>
        {categories.map(c => <button key={c.id} onClick={() => setActiveCategory(c.id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${activeCategory === c.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{c.name}</button>)}
      </nav>
      {visibleProducts.length === 0 ? <div className="rounded-3xl border border-dashed p-12 text-center text-muted-foreground"><Store className="mx-auto mb-3 h-8 w-8" /><p className="font-semibold">{search ? "No hay coincidencias" : "No hay productos publicados"}</p><p className="mt-1 text-sm">{search ? "Prueba con otro término." : "La oferta se mostrará aquí cuando haya productos con existencias."}</p></div> :
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {visibleProducts.map(p => <article key={p.id} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="aspect-[4/3] bg-muted">{p.image_url ? <img src={p.image_url} alt={p.name} loading="lazy" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-muted-foreground"><ImageOff className="h-8 w-8" /></div>}</div>
          <div className="p-3"><p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{p.category}</p><h2 className="line-clamp-2 min-h-10 text-sm font-bold">{p.name}</h2>{p.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{p.description}</p>}
            <div className="mt-3 flex items-end justify-between gap-2"><span className="text-lg font-black" style={{ color: brand }}>{formatCurrency(Number(p.price))}</span><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${Number(p.stock) > 0 ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground"}`}>{Number(p.stock) > 0 ? "Disponible" : "Agotado"}</span></div>
          </div>
        </article>)}
      </div>}
      <footer className="mt-8 border-t pt-4 text-center text-xs text-muted-foreground">{updatedAt ? ` · Actualizado ${updatedAt.toLocaleTimeString()}` : ""}</footer>
    </section>
  </main>;
}
