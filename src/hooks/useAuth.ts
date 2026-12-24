import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { EMPLOYEE_SESSION_EVENT, getEmployeeSessionToken } from "@/lib/employeeSession";

const PRIVILEGED_ROLES = ["owner", "super_admin"];

type EmployeeSessionUser = {
  id: string;
  email: string;
  user_metadata: { full_name: string; employee: true };
  app_metadata: { roles: string[] };
};

async function getPrivilegedAuthUser() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data, error } = await supabase.from("user_roles")
    .select("role").eq("user_id", session.user.id);
  if (error) throw error;
  const roles = (data ?? []).map((row) => row.role);
  if (!roles.some((role) => PRIVILEGED_ROLES.includes(role))) {
    await supabase.auth.signOut();
    return null;
  }
  return session.user;
}

async function getEmployeeUser(): Promise<User | null> {
  if (!getEmployeeSessionToken()) return null;
  const { data, error } = await supabase.functions.invoke("employee-auth", {
    body: { action: "session" },
  });
  if (error || !data?.user?.id) return null;
  const user: EmployeeSessionUser = {
    id: data.user.id,
    email: data.user.username,
    user_metadata: { full_name: data.user.full_name, employee: true },
    app_metadata: { roles: data.user.roles ?? [] },
  };
  return user as unknown as User;
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const resolve = async () => {
      try {
        const authUser = await getPrivilegedAuthUser();
        const current = authUser ?? await getEmployeeUser();
        if (mounted) setUser(current);
      } catch {
        if (mounted) setUser(null);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    const onEmployeeSessionChange = () => {
      if (mounted) setLoading(true);
      void resolve();
    };
    window.addEventListener(EMPLOYEE_SESSION_EVENT, onEmployeeSessionChange);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "INITIAL_SESSION") return;
      void resolve();
    });
    void resolve();

    return () => {
      mounted = false;
      subscription.unsubscribe();
      window.removeEventListener(EMPLOYEE_SESSION_EVENT, onEmployeeSessionChange);
    };
  }, []);

  return { user, loading };
}
