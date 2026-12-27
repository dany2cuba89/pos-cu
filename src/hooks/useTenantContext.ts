import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantStore } from "@/stores/tenant";
import { useAuth } from "./useAuth";
import { Branch } from "@/types/branch";
import { useEffect, useMemo } from "react";

type TenantSummary = {
  id: string;
  name: string;
  currency: string | null;
  tax_rate: number | null;
  active_channels: string[] | null;
};

function isTenantSummary(value: unknown): value is TenantSummary {
  return !!value && typeof value === "object" && "id" in value;
}

export function useTenantContext() {
  const { user } = useAuth();
  // tenantId is now injected by useTenantByDomain via TenantProvider (domain-resolved).
  const { tenantId, branchId, setTenant, setBranch } = useTenantStore();

  const { data: memberships, isLoading: loadingRoles, isError: rolesError, refetch: retryRoles } = useQuery({
    queryKey: ["my-roles", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_roles")
        .select("tenant_id, role, branch_id, tenants(id, name, currency, tax_rate, active_channels)")
        .eq("user_id", user!.id);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: branches } = useQuery({
    queryKey: ["branches", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("branches")
        .select("*")
        .eq("tenant_id", tenantId!)
        .eq("status", "active")
        .order("name");
      if (error) throw error;
      return (data ?? []) as Branch[];
    },
  });

  const tenantMemberships = useMemo(
    () => (memberships ?? []).filter((m) => m.tenant_id === tenantId),
    [memberships, tenantId],
  );
  const branchScopedIds = useMemo(
    () => tenantMemberships.map((m) => m.branch_id).filter(Boolean) as string[],
    [tenantMemberships],
  );

  // Select El Cerro by default for users with access. Wait for memberships
  // before deciding, so branch-restricted staff are never briefly assigned elsewhere.
  useEffect(() => {
    if (loadingRoles || !branches || branches.length === 0) return;
    const preferred = branches.find(
      (branch) => branch.name.trim().toLocaleLowerCase("es") === "punto de venta el cerro",
    );
    const preferredIsAllowed = preferred && (
      branchScopedIds.length === 0 || branchScopedIds.includes(preferred.id)
    );
    const fallback = branches.find((branch) => branchScopedIds.includes(branch.id)) ?? branches[0];
    const selectedBranchIsValid = !!branchId && branches.some((branch) => branch.id === branchId);
    if (!selectedBranchIsValid) {
      setBranch((preferredIsAllowed ? preferred : fallback).id);
    }
  }, [branches, branchId, branchScopedIds, loadingRoles, setBranch]);

  // Roles only for the current domain tenant and selected branch. Null branch_id means all branches.
  const roles = useMemo(() => {
    const scoped = tenantMemberships
      .filter((m) => !m.branch_id || !branchId || m.branch_id === branchId)
      .map((m) => m.role);
    // super_admin is a platform-wide role, not a tenant membership.
    if ((memberships ?? []).some((m) => m.role === "super_admin") && !scoped.includes("super_admin")) {
      scoped.push("super_admin");
    }
    return scoped;
  }, [branchId, memberships, tenantMemberships]);

  const hasRole = (...needed: string[]) =>
    roles.includes("super_admin") || roles.some((r) => needed.includes(r));

  // True when the logged-in user has at least one membership in the domain tenant
  const isAuthorizedForDomain =
    !loadingRoles &&
    (tenantMemberships.length > 0 || roles.includes("super_admin"));

  // Active channels from the domain tenant
  const activeChannels = useMemo(() => {
    const tenantObj = memberships?.find((m) => m.tenant_id === tenantId)?.tenants;
    if (isTenantSummary(tenantObj) && Array.isArray(tenantObj.active_channels)) {
      return tenantObj.active_channels;
    }
    return ["pos", "qr", "delivery", "tables"];
  }, [memberships, tenantId]);

  return {
    tenantId,
    branchId,
    setTenant,
    setBranch,
    memberships: memberships ?? [],
    branches: branches ?? [],
    roles,
    hasRole,
    isAuthorizedForDomain,
    isLoading: loadingRoles,
    needsOnboarding: !loadingRoles && !rolesError && (memberships?.length ?? 0) === 0,
    rolesError,
    retryRoles,
    activeChannels,
  };
}
