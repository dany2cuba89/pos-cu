import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Save, X, Ruler } from "lucide-react";

type Unit = { id: string; code: string; name: string; category: string };

const DEFAULT_UNITS = [
  { code: "unit", name: "Unidad", category: "Conteo" },
  { code: "kg", name: "Kilogramo", category: "Masa" },
  { code: "g", name: "Gramo", category: "Masa" },
  { code: "lb", name: "Libra", category: "Masa" },
  { code: "oz", name: "Onza", category: "Masa" },
  { code: "l", name: "Litro", category: "Volumen" },
  { code: "ml", name: "Mililitro", category: "Volumen" },
  { code: "gal", name: "Galón", category: "Volumen" },
  { code: "m", name: "Metro", category: "Longitud" },
  { code: "cm", name: "Centímetro", category: "Longitud" },
  { code: "box", name: "Caja", category: "Empaque" },
  { code: "pack", name: "Paquete", category: "Empaque" },
];

export default function UnitsSettings() {
  const { tenantId } = useTenantContext();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [category, setCategory] = useState("Masa");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCode, setEditCode] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [renamingCategory, setRenamingCategory] = useState<string | null>(null);
  const [categoryDraft, setCategoryDraft] = useState("");

  const { data: units = [], isLoading } = useQuery({
    queryKey: ["units", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.from("units")
        .select("id, code, name, category").eq("tenant_id", tenantId!)
        .order("category").order("name");
      if (error) throw error;
      return (data ?? []) as Unit[];
    },
  });

  const categories = useMemo(() => [...new Set(units.map((u) => u.category || "Unidades"))].sort(), [units]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["units", tenantId] });

  const addUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || !name.trim() || !code.trim() || !category.trim()) return;
    const { error } = await supabase.from("units").insert({
      tenant_id: tenantId,
      name: name.trim(),
      code: code.trim().toLowerCase().replace(/\\s+/g, "_"),
      category: category.trim(),
    });
    if (error) return toast.error(error.message);
    setName(""); setCode(""); setCategory("Masa");
    toast.success("Unidad creada");
    refresh();
  };

  const seedDefaults = async () => {
    if (!tenantId) return;
    const existing = new Set(units.map((u) => u.code));
    const rows = DEFAULT_UNITS.filter((u) => !existing.has(u.code)).map((u) => ({ ...u, tenant_id: tenantId }));
    if (!rows.length) return toast.info("Ya están cargadas todas las unidades básicas");
    const { error } = await supabase.from("units").insert(rows);
    if (error) return toast.error(error.message);
    toast.success(`${rows.length} unidades básicas añadidas`);
    refresh();
  };

  const beginEdit = (unit: Unit) => {
    setEditingId(unit.id); setEditName(unit.name); setEditCode(unit.code); setEditCategory(unit.category);
  };

  const saveEdit = async () => {
    if (!editingId || !editName.trim() || !editCode.trim() || !editCategory.trim()) return;
    const { error } = await supabase.from("units").update({
      name: editName.trim(), code: editCode.trim().toLowerCase().replace(/\\s+/g, "_"), category: editCategory.trim(),
    }).eq("id", editingId).eq("tenant_id", tenantId!);
    if (error) return toast.error(error.message);
    toast.success("Unidad actualizada"); setEditingId(null); refresh();
  };

  const deleteUnit = async (unit: Unit) => {
    if (!confirm(`¿Eliminar la unidad "${unit.name}"? Si está asignada a productos, la base de datos impedirá eliminarla.`)) return;
    const { error } = await supabase.from("units").delete().eq("id", unit.id).eq("tenant_id", tenantId!);
    if (error) return toast.error(error.message);
    toast.success("Unidad eliminada"); refresh();
  };

  const renameCategory = async (oldCategory: string) => {
    if (!categoryDraft.trim() || categoryDraft.trim() === oldCategory) { setRenamingCategory(null); return; }
    const { error } = await supabase.from("units").update({ category: categoryDraft.trim() })
      .eq("tenant_id", tenantId!).eq("category", oldCategory);
    if (error) return toast.error(error.message);
    toast.success("Categoría actualizada en todas sus unidades");
    setRenamingCategory(null); refresh();
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="h-display text-xl flex items-center gap-2"><Ruler className="h-5 w-5" /> Unidades de medida</div>
        <p className="text-sm text-muted-foreground mt-1">
          Define las unidades que se utilizarán en productos, inventario y recetas. Las unidades y sus categorías pertenecen a este negocio.
        </p>
      </div>

      <form onSubmit={addUnit} className="glass rounded-xl p-4 space-y-3">
        <div className="font-semibold text-sm">Añadir unidad</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1"><Label>Nombre</Label><Input required placeholder="Kilogramo" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1"><Label>Código / abreviatura</Label><Input required placeholder="kg" value={code} onChange={(e) => setCode(e.target.value)} /></div>
          <div className="space-y-1"><Label>Categoría</Label><Input required list="unit-categories" placeholder="Masa, volumen..." value={category} onChange={(e) => setCategory(e.target.value)} /></div>
        </div>
        <datalist id="unit-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!name.trim() || !code.trim() || !category.trim()}><Plus className="h-4 w-4 mr-1" /> Añadir unidad</Button>
          <Button type="button" variant="outline" onClick={seedDefaults}>Cargar unidades básicas</Button>
        </div>
      </form>

      <section className="glass rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div><h3 className="font-semibold">Categorías de unidades</h3><p className="text-xs text-muted-foreground">Renombrar una categoría actualiza todas las unidades que pertenecen a ella.</p></div>
          <span className="text-xs text-muted-foreground">{categories.length} categorías</span>
        </div>
        {categories.length === 0 ? <p className="text-sm text-muted-foreground">Aún no hay categorías. Se crean al añadir unidades.</p> : (
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <div key={cat} className="border rounded-lg px-3 py-2 flex items-center gap-2">
                {renamingCategory === cat ? (
                  <>
                    <Input className="h-8 w-36" value={categoryDraft} onChange={(e) => setCategoryDraft(e.target.value)} />
                    <Button size="icon" className="h-8 w-8" onClick={() => renameCategory(cat)}><Save className="h-3.5 w-3.5" /></Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setRenamingCategory(null)}><X className="h-3.5 w-3.5" /></Button>
                  </>
                ) : (
                  <>
                    <span className="text-sm font-medium">{cat}</span>
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setRenamingCategory(cat); setCategoryDraft(cat); }}><Pencil className="h-3 w-3" /></Button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="glass rounded-xl p-4 space-y-3">
        <div className="font-semibold">Unidades disponibles</div>
        {isLoading ? <p className="text-sm text-muted-foreground">Cargando...</p> : units.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay unidades configuradas. Puedes cargar las unidades básicas o crear las tuyas.</p>
        ) : (
          <div className="divide-y">
            {units.map((unit) => (
              <div key={unit.id} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2">
                {editingId === unit.id ? (
                  <>
                    <Input className="flex-1" value={editName} onChange={(e) => setEditName(e.target.value)} aria-label="Nombre de unidad" />
                    <Input className="w-full sm:w-24" value={editCode} onChange={(e) => setEditCode(e.target.value)} aria-label="Código" />
                    <Input className="flex-1" value={editCategory} onChange={(e) => setEditCategory(e.target.value)} aria-label="Categoría" />
                    <Button size="icon" onClick={saveEdit}><Save className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => setEditingId(null)}><X className="h-4 w-4" /></Button>
                  </>
                ) : (
                  <>
                    <div className="flex-1 min-w-0"><div className="font-medium">{unit.name} <span className="text-muted-foreground font-mono text-xs">({unit.code})</span></div><div className="text-xs text-muted-foreground">{unit.category}</div></div>
                    <Button size="sm" variant="outline" onClick={() => beginEdit(unit)}><Pencil className="h-3.5 w-3.5 mr-1" /> Editar</Button>
                    <Button size="icon" variant="ghost" onClick={() => deleteUnit(unit)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
