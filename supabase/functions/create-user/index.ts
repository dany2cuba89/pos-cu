import { createClient } from "https://esm.sh/@supabase/supabase-js@2.104.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;
const ALLOWED_ROLES = ["admin", "manager", "cashier", "kitchen", "inventory", "staff", "waiter", "courier"];
const encoder = new TextEncoder();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader) return json({ error: "Missing Authorization" }, 401);
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: caller, error: authError } = await userClient.auth.getUser();
    if (authError || !caller?.user) return json({ error: "Not authenticated" }, 401);

    const body = await req.json();
    const fullName = String(body?.full_name ?? "").trim();
    const username = String(body?.username ?? body?.email ?? "").trim().toLowerCase();
    const password = String(body?.password ?? "");
    const phone = String(body?.phone ?? "").trim() || null;
    const role = String(body?.role ?? "");
    const tenantId = String(body?.tenant_id ?? "");
    const branchId = body?.branch_id ? String(body.branch_id) : null;

    if (!fullName || !username || !password || !role || !tenantId) {
      return json({ error: "Nombre, usuario, contraseña, rol y negocio son obligatorios" }, 400);
    }
    if (username.length > 120 || !/^[^\\s]{3,120}$/.test(username)) {
      return json({ error: "El usuario debe tener entre 3 y 120 caracteres y no contener espacios" }, 400);
    }
    if (password.length < 8 || password.length > 1024) {
      return json({ error: "La contraseña debe tener al menos 8 caracteres" }, 400);
    }
    if (!ALLOWED_ROLES.includes(role)) return json({ error: "Rol no permitido para usuarios operativos" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerRoles, error: rolesError } = await admin.from("user_roles")
      .select("role").eq("user_id", caller.user.id).eq("tenant_id", tenantId);
    if (rolesError) return json({ error: rolesError.message }, 500);
    const callerRoleNames = (callerRoles ?? []).map((item: { role: string }) => item.role);
    if (!callerRoleNames.some((r: string) => ["owner", "admin", "super_admin"].includes(r))) {
      return json({ error: "Solo owner/admin pueden crear usuarios" }, 403);
    }
    if (["admin", "manager"].includes(role) && !callerRoleNames.some((r: string) => ["owner", "super_admin"].includes(r))) {
      return json({ error: "Solo owner/super_admin pueden crear administradores o gerentes" }, 403);
    }

    if (branchId) {
      const { data: branch, error: branchError } = await admin.from("branches")
        .select("id").eq("id", branchId).eq("tenant_id", tenantId).maybeSingle();
      if (branchError) return json({ error: branchError.message }, 500);
      if (!branch) return json({ error: "La sucursal no pertenece a este negocio" }, 400);
    }

    const passwordHash = await hashPassword(password);
    const { data: created, error: createError } = await admin.from("app_users").insert({
      username, password_hash: passwordHash, full_name: fullName,
      tenant_id: tenantId, branch_id: branchId, status: "active",
    }).select("id").single();
    if (createError || !created) {
      return json({ error: createError?.code === "23505" ? "Ese nombre de usuario ya existe" : createError?.message ?? "No se pudo crear el usuario" }, 400);
    }

    const userId = created.id;
    const { error: roleError } = await admin.from("user_roles").insert({
      tenant_id: tenantId, user_id: userId, role, branch_id: branchId,
    });
    if (roleError) {
      await admin.from("app_users").delete().eq("id", userId);
      return json({ error: roleError.message }, 500);
    }

    const { data: employee, error: employeeError } = await admin.from("employees").insert({
      tenant_id: tenantId, branch_id: branchId, user_id: userId,
      full_name: fullName, email: username, phone, role, status: "active", pin: null,
    }).select("id").single();
    if (employeeError || !employee) {
      await admin.from("user_roles").delete().eq("user_id", userId).eq("tenant_id", tenantId);
      await admin.from("app_users").delete().eq("id", userId);
      return json({ error: employeeError?.message ?? "No se pudo crear el registro del empleado" }, 500);
    }

    await admin.from("app_users").update({ employee_id: employee.id }).eq("id", userId);
    return json({ user_id: userId, username, role, branch_id: branchId });
  } catch (error) {
    console.error("create-user error", error);
    return json({ error: error instanceof Error ? error.message : "Unexpected error" }, 500);
  }
});

async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2", hash: "SHA-256", salt, iterations: 310_000,
  }, key, 256);
  return `pbkdf2-sha256$310000$${btoa(String.fromCharCode(...salt))}$${btoa(String.fromCharCode(...new Uint8Array(bits)))}`;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
