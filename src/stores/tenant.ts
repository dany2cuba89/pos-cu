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
    {\n      name: "foodpos-tenant",\n      version: 1,\n      // Reset old alphabetical/previous branch selections once so each device\n      // gets the new default branch; manual changes remain persisted afterward.\n      migrate: (persistedState: any) => ({ ...persistedState, branchId: null }),\n    }
  )
);
