import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Users } from "lucide-react";
import { ROLE_LABEL } from "@/lib/roles";
import { toast } from "sonner";

const ROLES = ["admin", "manager", "waiter", "cashier", "kitchen", "courier", "inventory", "staff"] as const;

export default function Employees() {
  const { tenantId, branchId } = useTenantContext();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data: employees } = useQuery({
    queryKey: ["employees", tenantId],
    enabled: !!tenantId,
    queryFn: async () => (await supabase.from("employees").select("*")
      .eq("tenant_id", tenantId!).order("full_name")).data ?? [],
  });
  const list = employees ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="orb"><Users className="h-5 w-5" /></div>
          <div>
            <div className="h-meta g-page-subtitle text-ink-400">NEGOCIO · PERSONAL</div>
            <h1 className="h-display g-page-title">Empleados</h1>
            <div className="h-meta g-page-subtitle text-ink-500">{list.length} miembro{list.length !== 1 ? "s" : ""} del equipo</div>
          </div>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><button type="button" className="g-btn g-btn-primary"><Plus className="h-4 w-4" /> Nuevo empleado</button></DialogTrigger>
          <EmployeeForm tenantId={tenantId!} branchId={branchId} onClose={() => {
            setOpen(false);
            qc.invalidateQueries({ queryKey: ["employees"] });
          }} />
        </Dialog>
      </div>
      {list.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <div className="orb mx-auto mb-4"><Users className="h-7 w-7" /></div>
          <h2 className="h-display font-semibold text-lg">Sin empleados</h2>
          <p className="h-meta g-page-subtitle text-ink-500 mt-1">Agrega miembros del equipo y entrégales sus credenciales de acceso.</p>
        </div>
      ) : (
        <div className="glass rounded-2xl overflow-x-auto">
          <div className="grid min-w-[720px] grid-cols-[2fr_2fr_1fr_120px_90px] gap-3 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-400 border-b border-white/10">
            <span>Nombre</span><span>Acceso</span><span>Teléfono</span><span>Rol</span><span>Estado</span>
          </div>
          {list.map((employee: any, index: number) => (
            <div key={employee.id} className={`grid min-w-[720px] grid-cols-[2fr_2fr_1fr_120px_90px] gap-3 px-4 py-3 items-center hover:bg-white/5 transition-colors${index < list.length - 1 ? " border-b border-white/10" : ""}`}>
              <span className="font-medium text-sm text-ink-900">{employee.full_name}</span>
              <span className="text-sm text-ink-700">{employee.user_id ? employee.email ?? "Cuenta interna" : "Sin acceso"}</span>
              <span className="text-sm text-ink-700">{employee.phone ?? "—"}</span>
              <span className="g-pill g-pill-ghost capitalize">{ROLE_LABEL[employee.role as keyof typeof ROLE_LABEL] ?? employee.role}</span>
              <span>{employee.status === "active" ? <span className="g-pill g-pill-ok">Activo</span> : <span className="g-pill g-pill-ghost">{employee.status}</span>}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EmployeeForm({ tenantId, branchId, onClose }: { tenantId: string; branchId: string | null; onClose: () => void }) {
  const [form, setForm] = useState({ full_name: "", username: "", password: "", phone: "", email: "", role: "waiter" });
  const [createAccess, setCreateAccess] = useState(true);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!form.full_name.trim()) return toast.error("El nombre del empleado es obligatorio");
    if (createAccess && (!form.username.trim() || form.password.length < 8)) {
      return toast.error("Usuario y contraseña (mín. 8 caracteres) son requeridos");
    }
    setSaving(true);
    if (!createAccess) {
      const { error } = await supabase.from("employees").insert({
        tenant_id: tenantId, branch_id: branchId, user_id: null,
        full_name: form.full_name.trim(), email: form.email.trim().toLowerCase() || null, phone: form.phone.trim() || null,
        role: form.role as any, status: "active", pin: null,
      });
      setSaving(false);
      if (error) return toast.error(error.message);
      toast.success("Empleado creado sin cuenta de acceso.");
      onClose();
      return;
    }
    const { data, error } = await supabase.functions.invoke("create-user", {
      body: {
        full_name: form.full_name.trim(),
        username: form.username,
        password: form.password,
        phone: form.phone,
        role: form.role,
        tenant_id: tenantId,
        branch_id: branchId,
      },
    });
    setSaving(false);
    if (error) {
      let message = error.message;
      try {
        const details = await (error as any).context?.json?.();
        if (details?.error) message = details.error;
      } catch { /* keep original error */ }
      return toast.error(message);
    }
    if (data?.error) return toast.error(data.error);
    toast.success("Empleado y cuenta de acceso creados.");
    onClose();
  };

  return (
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Nuevo empleado</DialogTitle></DialogHeader>
      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1.5">
          <Label>Nombre completo</Label>
          <Input required autoComplete="off" value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} />
        </div>
        <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
          <input type="checkbox" checked={createAccess} onChange={(event) => setCreateAccess(event.target.checked)} className="mt-0.5" />
          <span><span className="font-medium">Crear también una cuenta de acceso</span><span className="block text-xs text-muted-foreground">Desmárcalo si este empleado no necesita iniciar sesión en BARYKA.</span></span>
        </label>
        {!createAccess && <div className="space-y-1.5">
          <Label>Correo de contacto (opcional)</Label>
          <Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          <p className="text-xs text-muted-foreground">Si luego le creas una cuenta usando este correo como usuario, BARYKA podrá vincularla a esta ficha.</p>
        </div>}
        {createAccess && <>
          <div className="space-y-1.5">
            <Label>Usuario de acceso</Label>
            <Input required type="text" autoComplete="off" placeholder="usuario" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} />
            <p className="text-xs text-muted-foreground">Usuario interno. No necesita correo electrónico.</p>
          </div>
          <div className="space-y-1.5">
            <Label>Contraseña inicial</Label>
            <Input required type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
            <p className="text-xs text-muted-foreground">Mínimo 8 caracteres.</p>
          </div>
        </>}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Rol</Label>
            <Select value={form.role} onValueChange={(value) => setForm({ ...form, role: value })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{ROLES.map((role) => <SelectItem key={role} value={role}>{ROLE_LABEL[role as keyof typeof ROLE_LABEL] ?? role}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Teléfono (opcional)</Label>
            <Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
          </div>
        </div>
        <button type="submit" disabled={saving} className="g-btn g-btn-primary w-full g-btn-touch disabled:opacity-60">
          {saving ? "Guardando…" : createAccess ? "Crear empleado y acceso" : "Crear empleado"}
        </button>
      </form>
    </DialogContent>
  );
}
