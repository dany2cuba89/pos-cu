import { useState } from "react";
import BusinessSettings from "./BusinessSettings";
import EnZonaSettings from "./EnZonaSettings";
import BranchesSettings from "./BranchesSettings";
import UsersSettings from "./UsersSettings";
import TablesSettings from "./TablesSettings";
import SalesChannelsSettings from "./SalesChannelsSettings";
import ReceiptSettings from "./ReceiptSettings";
import AppearanceSettings from "./AppearanceSettings";
import PublicOfferStats from "./PublicOfferStats";
import ExchangeRatesSettings from "./ExchangeRatesSettings";
import { DataManagement } from "./DataManagement";
import { SystemMaintenance } from "./SystemMaintenance";
import UnitsSettings from "./UnitsSettings";
import Categories from "@/modules/products/Categories";
import { useTenantContext } from "@/hooks/useTenantContext";
import { cn } from "@/lib/utils";
import {
  Building2, GitBranch, UtensilsCrossed, Users, Globe,
  Receipt, Palette, Database, Wrench, WalletCards,
  ChevronRight, Ruler, Tags, Eye, TrendingUp,
} from "lucide-react";

const TABS = [
  { id: "business",   label: "Mi negocio",       icon: Building2 },
  { id: "branches",   label: "Sucursales",        icon: GitBranch },
  { id: "tables",     label: "Mesas",             icon: UtensilsCrossed },
  { id: "users",      label: "Usuarios y permisos", icon: Users },
  { id: "canales",    label: "Canales de venta",  icon: Globe },
  { id: "categories", label: "Categorías de productos", icon: Tags },
  { id: "receipt",    label: "Recibo",            icon: Receipt },
  { id: "apariencia", label: "Apariencia",        icon: Palette },
  { id: "datos",      label: "Datos",             icon: Database },
  { id: "units",      label: "Unidades de medida", icon: Ruler },
  { id: "ops",        label: "Operaciones",       icon: Wrench },
  { id: "enzona",     label: "EnZona",             icon: WalletCards },
  { id: "public-offers", label: "Ofertas públicas", icon: Eye },
  { id: "currencies", label: "Monedas y tasas", icon: TrendingUp },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function Settings() {
  const [active, setActive] = useState<TabId>("business");
  const { hasRole } = useTenantContext();
  const isSuperAdmin = hasRole("super_admin");
  const visibleTabs = TABS.filter((tab) => tab.id !== "public-offers" || isSuperAdmin);

  return (
    <div className="g-cfg-stage">
      <div className="glass g-cfg-nav-panel">
        <div className="h-display g-cfg-nav-title">Configuración</div>
        {visibleTabs.map((t) => {
          const Icon = t.icon;
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className={cn("g-cfg-nav-item", isActive && "is-active")}
              onClick={() => setActive(t.id)}
            >
              <Icon size={15} />
              <span className="flex-1 text-left">{t.label}</span>
              {isActive && <ChevronRight size={12} />}
            </button>
          );
        })}
        <div className="g-cfg-nav-hint glass-thin">
          Cambios aplicados en tiempo real a esta sucursal.
        </div>
      </div>

      <div className="g-cfg-content">
        {active === "business"       && <BusinessSettings />}
        {active === "branches"       && <BranchesSettings />}
        {active === "tables"         && <TablesSettings />}
        {active === "users"          && <UsersSettings />}
        {active === "canales"        && <SalesChannelsSettings />}
        {active === "categories"     && <Categories />}
        {active === "receipt"        && <ReceiptSettings />}
        {active === "apariencia"     && <AppearanceSettings />}
        {active === "datos"          && <DataManagement />}
        {active === "units"          && <UnitsSettings />}
        {active === "ops"            && <SystemMaintenance />}
        {active === "enzona"         && <EnZonaSettings />}
        {active === "public-offers" && isSuperAdmin && <PublicOfferStats />}
        {active === "currencies" && <ExchangeRatesSettings />}
      </div>
    </div>
  );
}
