import { createClient } from "https://esm.sh/@supabase/supabase-js@2.104.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-pos-session",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(URL, SERVICE_ROLE, { auth: { persistSession: false, autoRefreshToken: false } });
const ITERATIONS = 310_000;
const SESSION_HOURS = 12;
const encoder = new TextEncoder();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "login");

    if (action === "login") return await login(body);
    if (action === "session") return await currentSession(req);
    if (action === "logout") return await logout(req);
    return json({ error: "Acción no válida" }, 400);
  } catch (error) {
    console.error("employee-auth error", error);
    return json({ error: "No se pudo completar la autenticación" }, 500);
  }
});

async function login(body: Record<string, unknown>) {
  const username = String(body?.username ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  if (!username || !password || username.length > 254 || password.length > 1024) {
    return json({ error: "Usuario y contraseña son obligatorios" }, 400);
  }

  const { data: user, error } = await db.from("app_users")
    .select("id, username, password_hash, full_name, tenant_id, branch_id, status, failed_attempts, locked_until")
    .eq("username", username).maybeSingle();
  if (error) throw error;
  if (!user) {
    await verifyPassword(password, "pbkdf2-sha256$310000$MDEyMzQ1Njc4OWFiY2RlZg==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
    return json({ error: "Usuario o contraseña incorrectos" }, 401);
  }
  if (user.status !== "active") return json({ error: "Usuario o contraseña incorrectos" }, 401);
  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    return json({ error: "Cuenta temporalmente bloqueada. Intenta más tarde." }, 429);
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    const attempts = Number(user.failed_attempts ?? 0) + 1;
    await db.from("app_users").update({
      failed_attempts: attempts >= 8 ? 0 : attempts,
      locked_until: attempts >= 8 ? new Date(Date.now() + 15 * 60_000).toISOString() : null,
    }).eq("id", user.id);
    return json({ error: "Usuario o contraseña incorrectos" }, 401);
  }

  await db.from("app_users").update({ failed_attempts: 0, locked_until: null }).eq("id", user.id);
  const rawToken = randomToken();
  const tokenHash = await sha256(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60_000).toISOString();
  const { error: sessionError } = await db.from("app_sessions").insert({
    app_user_id: user.id, token_hash: tokenHash, expires_at: expiresAt,
  });
  if (sessionError) throw sessionError;

  const { data: roles, error: roleError } = await db.from("user_roles")
    .select("role, tenant_id, branch_id").eq("user_id", user.id);
  if (roleError) throw roleError;

  return json({
    token: rawToken,
    expires_at: expiresAt,
    user: {
      id: user.id, username: user.username, email: user.username,
      full_name: user.full_name, tenant_id: user.tenant_id,
      branch_id: user.branch_id, roles: (roles ?? []).map((r: { role: string }) => r.role),
    },
  });
}

async function currentSession(req: Request) {
  const token = req.headers.get("x-pos-session") ?? "";
  if (token.length < 32) return json({ error: "Sesión no válida" }, 401);
  const tokenHash = await sha256(token);
  const { data: session, error } = await db.from("app_sessions")
    .select("app_user_id, expires_at").eq("token_hash", tokenHash).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error) throw error;
  if (!session) return json({ error: "Sesión expirada" }, 401);

  const { data: user, error: userError } = await db.from("app_users")
    .select("id, username, full_name, tenant_id, branch_id, status")
    .eq("id", session.app_user_id).eq("status", "active").maybeSingle();
  if (userError) throw userError;
  if (!user) return json({ error: "Usuario inactivo" }, 401);

  const { data: roles, error: roleError } = await db.from("user_roles")
    .select("role, tenant_id, branch_id").eq("user_id", user.id);
  if (roleError) throw roleError;
  await db.from("app_sessions").update({ last_seen_at: new Date().toISOString() }).eq("token_hash", tokenHash);
  return json({
    user: {
      id: user.id, username: user.username, email: user.username,
      full_name: user.full_name, tenant_id: user.tenant_id,
      branch_id: user.branch_id, roles: (roles ?? []).map((r: { role: string }) => r.role),
    },
    expires_at: session.expires_at,
  });
}

async function logout(req: Request) {
  const token = req.headers.get("x-pos-session") ?? "";
  if (token.length >= 32) {
    await db.from("app_sessions").delete().eq("token_hash", await sha256(token));
  }
  return json({ success: true });
}

async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parts = encoded.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100_000 || iterations > 1_000_000) return false;
  const salt = Uint8Array.from(atob(parts[2]), (c) => c.charCodeAt(0));
  const expected = Uint8Array.from(atob(parts[3]), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  const actual = new Uint8Array(bits);
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < actual.length; index++) difference |= actual[index] ^ expected[index];
  return difference === 0;
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
