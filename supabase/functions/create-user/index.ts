import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;

// Operational roles only. Privileged roles (owner/admin/manager) cannot be
// granted through the employee-creation screen.
const ALLOWED_ROLES = ["cashier", "kitchen", "inventory", "staff", "waiter", "courier"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader) return json({ error: "Missing Authorization" }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) return json({ error: "Not authenticated" }, 401);

    const body = await req.json();
    const fullName = String(body?.full_name ?? "").trim();
    const email = String(body?.email ?? "").trim().toLowerCase();
    const password = String(body?.password ?? "");
    const phone = String(body?.phone ?? "").trim() || null;
    const role = String(body?.role ?? "");
    const tenantId = String(body?.tenant_id ?? "");
    const branchId = body?.branch_id ? String(body.branch_id) : null;

    if (!fullName || !email || !password || !role || !tenantId) {
      return json({ error: "Nombre, usuario, contraseña, rol y negocio son obligatorios" }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "El usuario debe tener formato de correo (se usa como identificador de acceso)" }, 400);
    }
    if (password.length < 8) return json({ error: "La contraseña debe tener al menos 8 caracteres" }, 400);
    if (!ALLOWED_ROLES.includes(role)) return json({ error: "Rol operativo inválido" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

    const { data: callerRoles, error: rolesError } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id)
      .eq("tenant_id", tenantId);
    if (rolesError) return json({ error: rolesError.message }, 500);
    const canManage = (callerRoles ?? []).some((item: { role: string }) =>
      ["owner", "admin", "super_admin"].includes(item.role)
    );
    if (!canManage) return json({ error: "Solo owner/admin pueden crear empleados" }, 403);

    if (branchId) {
      const { data: branch, error: branchError } = await admin
        .from("branches").select("id").eq("id", branchId).eq("tenant_id", tenantId).maybeSingle();
      if (branchError) return json({ error: branchError.message }, 500);
      if (!branch) return json({ error: "La sucursal no pertenece a este negocio" }, 400);
    }

    // createUser confirms the account directly and sends no invitation/confirmation email.
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, employee: true },
    });
    if (createError || !created?.user) {
      return json({ error: createError?.message ?? "No se pudo crear la cuenta" }, 400);
    }

    const userId = created.user.id;
    const { error: roleError } = await admin.from("user_roles").insert({
      tenant_id: tenantId,
      user_id: userId,
      role,
      branch_id: branchId,
    });
    if (roleError) {
      await admin.auth.admin.deleteUser(userId);
      return json({ error: roleError.message }, 500);
    }

    const { error: employeeError } = await admin.from("employees").insert({
      tenant_id: tenantId,
      branch_id: branchId,
      user_id: userId,
      full_name: fullName,
      email,
      phone,
      role,
      status: "active",
      pin: null,
    });
    if (employeeError) {
      await admin.from("user_roles").delete().eq("user_id", userId).eq("tenant_id", tenantId);
      await admin.auth.admin.deleteUser(userId);
      return json({ error: employeeError.message }, 500);
    }

    return json({ user_id: userId, email, role, branch_id: branchId });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected error" }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
