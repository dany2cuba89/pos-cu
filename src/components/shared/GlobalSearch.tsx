import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search, Package, Receipt, Users, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";

type Result = { id: string; title: string; detail: string; path: string; kind: "product" | "sale" | "customer" };
export function GlobalSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [term, setTerm] = useState("");
  const { tenantId, branchId } = useTenantContext();
  const navigate = useNavigate();
  useEffect(() => { if (!open) setTerm(""); }, [open]);
  const query = useQuery({
    queryKey: ["global-search", tenantId, branchId, term],
    enabled: open && !!tenantId && term.trim().length >= 2,
    staleTime: 15000,
    queryFn: async (): Promise<Result[]> => {
      const q = term.trim().replace(/[,%()]/g, " ").slice(0, 60);
      const pattern = `%${q}%`;
      const [products, customers, sales] = await Promise.all([
        supabase.from("products").select("id,name,sku,barcode").eq("tenant_id", tenantId!).or(`name.ilike.${pattern},sku.ilike.${pattern},barcode.ilike.${pattern}`).limit(6),
        supabase.from("customers").select("id,name,phone,email,document_number").eq("tenant_id", tenantId!).or(`name.ilike.${pattern},phone.ilike.${pattern},email.ilike.${pattern},document_number.ilike.${pattern}`).limit(6),
        Number.isSafeInteger(Number(q.replace(/^#/, ""))) && Number(q.replace(/^#/, "")) > 0\n          ? supabase.from("sales").select("id,ticket_number,total,status,created_at").eq("branch_id", branchId!).eq("ticket_number", Number(q.replace(/^#/, ""))).limit(6)\n          : Promise.resolve({ data: [], error: null }),
      ]);
      if (products.error) throw products.error;
      if (customers.error) throw customers.error;
      if (sales.error) throw sales.error;
      const productResults: Result[] = (products.data ?? []).map((p: any) => ({ id:p.id, title:p.name, detail:p.sku ? `Código: ${p.sku}` : p.barcode ? `Código de barras: ${p.barcode}` : "Producto", path:"/products", kind:"product" }));
      const customerResults: Result[] = (customers.data ?? []).map((c: any) => ({ id:c.id, title:c.name, detail:c.phone || c.email || c.document_number || "Cliente", path:"/customers", kind:"customer" }));
      const numeric = Number(q.replace(/^#/, ""));
      const saleResults: Result[] = (sales.data ?? []).filter((s: any) => Number.isFinite(numeric) && numeric > 0 ? Number(s.ticket_number) === numeric : String(s.id).toLowerCase().startsWith(q.toLowerCase())).slice(0,6).map((s: any) => ({ id:s.id, title:`Orden #${s.ticket_number}`, detail:`${s.status} · ${new Intl.NumberFormat("es-CU").format(Number(s.total))}`, path:"/sales", kind:"sale" }));
      return [...productResults, ...saleResults, ...customerResults].slice(0,15);
    },
  });
  const go = (result: Result) => { onOpenChange(false); navigate(result.path); };
  const Icon = ({ kind }: { kind: Result["kind"] }) => kind === "product" ? <Package size={17}/> : kind === "sale" ? <Receipt size={17}/> : <Users size={17}/>;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="w-[calc(100vw-24px)] max-w-xl p-0 gap-0 overflow-hidden">
      <DialogHeader className="px-4 pt-4 pb-3"><DialogTitle className="text-base">Buscar en BARYKA</DialogTitle></DialogHeader>
      <div className="px-4 pb-3 relative"><Search size={18} className="absolute left-7 top-3 text-muted-foreground"/><Input autoFocus value={term} onChange={e=>setTerm(e.target.value)} placeholder="Productos, órdenes o clientes…" className="pl-10 h-11"/></div>
      <div className="border-t max-h-[min(55vh,420px)] overflow-y-auto p-2">
        {term.trim().length < 2 ? <p className="px-3 py-5 text-sm text-muted-foreground">Escribe al menos 2 caracteres para buscar.</p> : query.isFetching ? <div className="flex items-center gap-2 px-3 py-5 text-sm text-muted-foreground"><Loader2 className="animate-spin" size={16}/>Buscando…</div> : query.isError ? <p className="px-3 py-5 text-sm text-destructive">No se pudo completar la búsqueda. Inténtalo de nuevo.</p> : query.data?.length ? query.data.map(item=><button key={item.kind+item.id} type="button" onClick={()=>go(item)} className="w-full flex items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="text-muted-foreground"><Icon kind={item.kind}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-medium truncate">{item.title}</span><span className="block text-xs text-muted-foreground truncate">{item.detail}</span></span><span className="text-xs text-muted-foreground">{item.kind==="product"?"Producto":item.kind==="sale"?"Orden":"Cliente"}</span></button>) : <p className="px-3 py-5 text-sm text-muted-foreground">No se encontraron resultados.</p>}
      </div>
      <div className="border-t px-4 py-2 text-xs text-muted-foreground">Atajo: Ctrl + K · Esc para cerrar</div>
    </DialogContent>
  </Dialog>;
}
