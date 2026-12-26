import { createClient } from "https://esm.sh/@supabase/supabase-js@2.104.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-pos-session",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;
const ALLOWED_ROLES = ["owner", "admin", "manager", "cashier", "kitchen", "inventory", "staff", "waiter", "courier"];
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
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const rawSession = req.headers.get("x-pos-session") ?? "";
    let callerId: string | null = caller?.user?.id ?? null;

    // Custom POS accounts (including company owners) authenticate through app_sessions.
    if (rawSession.length >= 40) {
      const tokenHash = await sha256(rawSession);
      const { data: session, error: sessionError } = await admin.from("app_sessions")
        .select("app_user_id").eq("token_hash", tokenHash)
        .gt("expires_at", new Date().toISOString()).maybeSingle();
      if (sessionError) return json({ error: sessionError.message }, 500);
      callerId = session?.app_user_id ?? null;
    }
    if (!callerId) return json({ error: authError?.message ?? "Not authenticated" }, 401);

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
    if (username.length < 3 || username.length > 120 || Array.from(username).some((character) => character.trim().length === 0)) {
      return json({ error: "El usuario debe tener entre 3 y 120 caracteres y no contener espacios" }, 400);
    }
    if (password.length < 8 || password.length > 1024) {
      return json({ error: "La contraseña debe tener al menos 8 caracteres" }, 400);
    }
    if (!ALLOWED_ROLES.includes(role)) return json({ error: "Rol no permitido para usuarios operativos" }, 400);

    const { data: callerRoles, error: rolesError } = await admin.from("user_roles")
      .select("role, tenant_id").eq("user_id", callerId);
    if (rolesError) return json({ error: rolesError.message }, 500);
    const callerRoleNames = (callerRoles ?? [])
      .filter((item: { role: string; tenant_id: string }) => item.role === "super_admin" || item.tenant_id === tenantId)
      .map((item: { role: string }) => item.role);
    if (!callerRoleNames.some((r: string) => ["owner", "admin", "super_admin"].includes(r))) {
      return json({ error: "Solo owner/admin pueden crear usuarios" }, 403);
    }
    if (role === "owner" && !callerRoleNames.includes("super_admin")) {
      return json({ error: "Solo el superadministrador de POS-CU puede crear dueños de empresa" }, 403);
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

    const effectiveBranchId = role === "owner" ? null : branchId;
    const passwordHash = await hashPassword(password);
    const { data: created, error: createError } = await admin.from("app_users").insert({
      username, password_hash: passwordHash, full_name: fullName,
      tenant_id: tenantId, branch_id: effectiveBranchId, status: "active",
    }).select("id").single();
    if (createError || !created) {
      return json({ error: createError?.code === "23505" ? "Ese nombre de usuario ya existe" : createError?.message ?? "No se pudo crear el usuario" }, 400);
    }

    const userId = created.id;
    const { error: roleError } = await admin.from("user_roles").insert({
      tenant_id: tenantId, user_id: userId, role, branch_id: effectiveBranchId,
    });
    if (roleError) {
      await admin.from("app_users").delete().eq("id", userId);
      return json({ error: roleError.message }, 500);
    }

    // Owners are company principals, not operational employee records.
    if (role !== "owner") {
      const { data: employee, error: employeeError } = await admin.from("employees").insert({
        tenant_id: tenantId, branch_id: effectiveBranchId, user_id: userId,
        full_name: fullName, email: username, phone, role, status: "active", pin: null,
      }).select("id").single();
      if (employeeError || !employee) {
        await admin.from("user_roles").delete().eq("user_id", userId).eq("tenant_id", tenantId);
        await admin.from("app_users").delete().eq("id", userId);
        return json({ error: employeeError?.message ?? "No se pudo crear el registro del empleado" }, 500);
      }
      await admin.from("app_users").update({ employee_id: employee.id }).eq("id", userId);
    }
    return json({ user_id: userId, username, role, branch_id: effectiveBranchId });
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

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
