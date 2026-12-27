import { create } from "zustand";
import { persist } from "zustand/middleware";

interface TenantState {
  tenantId: string | null;
  branchId: string | null;
  setTenant: (id: string | null) => void;
  setBranch: (id: string | null) => void;
}

export const useTenantStore = create<TenantState>()(
  persist(
    (set) => ({
      tenantId: null,
      branchId: null,
      setTenant: (tenantId) => set({ tenantId }),
      setBranch: (branchId) => set({ branchId }),
    }),
    {
      name: "foodpos-tenant",
      version: 1,
      // Reset previous alphabetical/manual selections once on upgrade.
      // After initialization, a user's manual branch selection stays persisted.
      migrate: (persistedState: any) => ({ ...persistedState, branchId: null }),
    }
  )
);
