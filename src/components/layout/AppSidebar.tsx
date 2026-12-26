import { useRef, useEffect } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, ShoppingCart, Package, Boxes, ChefHat, Factory,
  Wallet, Receipt, Users, Calendar, BarChart3, Settings, Store,
  Bike, UtensilsCrossed, UserRound, Truck,
  LogOut, ChevronRight, Bot,
} from "lucide-react";
import {
  Sidebar, SidebarContent, useSidebar,
} from "@/components/ui/sidebar";
import { useTenantContext } from "@/hooks/useTenantContext";
import { useAuth } from "@/hooks/useAuth";
import { canAccessRoles, ROLE_LABEL, type AppRole } from "@/lib/roles";
import { useWhatsAppNotifs } from "@/contexts/WhatsAppNotifsContext";
import { cn } from "@/lib/utils";
import { signOutFully } from "@/lib/signOut";
import type { LucideIcon } from "lucide-react";
import type { Database } from "@/integrations/supabase/types";

type Item = {
  title: string;
  url: string;
  icon: LucideIcon;
  roles?: AppRole[];
  channel?: Database["public"]["Enums"]["sales_channel"];
};
type Section = { label: string; items: Item[] };

/* ──────────────────────────────────────────────────────────
   PRIMARY navigation — items visible every day by operators.
   Secondary catalog / admin items are reachable from within
   each module or from Settings.
   ────────────────────────────────────────────────────────── */
const sections: Section[] = [
  {
    label: "Operación",
    items: [
      { title: "Inicio",       url: "/dashboard",      icon: LayoutDashboard, roles: ["owner","admin","manager","cashier","waiter","kitchen","inventory","courier","staff"] },
      { title: "POS",         url: "/pos",            icon: ShoppingCart,    roles: ["owner","admin","manager","cashier"], channel: "pos" },
      { title: "Mesas",       url: "/tables",         icon: UtensilsCrossed, roles: ["owner","admin","manager","cashier","waiter"], channel: "tables" },
      { title: "Mesero",      url: "/waiter",         icon: UtensilsCrossed, roles: ["waiter"], channel: "tables" },
      { title: "Domicilios",  url: "/delivery",       icon: Bike,            roles: ["owner","admin","manager","cashier","courier","staff"], channel: "delivery" },
      { title: "Courier",     url: "/courier",        icon: Bike,            roles: ["courier","staff"], channel: "delivery" },
      { title: "Caja",        url: "/cash",           icon: Wallet,          roles: ["owner","admin","manager","cashier"] },
      { title: "Ventas",      url: "/sales",          icon: Receipt,         roles: ["owner","admin","manager","cashier"] },
      { title: "Clientes",    url: "/customers",      icon: UserRound,       roles: ["owner","admin","manager","cashier"] },
      { title: "WhatsApp",     url: "/whatsapp",        icon: Bot,              roles: ["owner","admin","manager","cashier"] },
    ],
  },
  {
    label: "Catálogo",
    items: [
      { title: "Productos",   url: "/products",   icon: Package,   roles: ["owner","admin","manager"] },
      { title: "Recetas",     url: "/recipes",    icon: ChefHat,   roles: ["owner","admin","manager","kitchen"] },
    ],
  },
  {
    label: "Stock",
    items: [
      { title: "Inventario",  url: "/inventory",  icon: Boxes,     roles: ["owner","admin","manager","inventory","cashier"] },
      { title: "Producción",  url: "/production", icon: Factory,   roles: ["owner","admin","manager","kitchen"] },
      { title: "KDS Cocina",  url: "/kds",        icon: ChefHat,   roles: ["owner","admin","manager","kitchen"] },
      { title: "Proveedores", url: "/suppliers",  icon: Truck,     roles: ["owner","admin","manager"] },
    ],
  },
  {
    label: "Negocio",
    items: [
      { title: "Empleados",     url: "/employees", icon: Users,      roles: ["owner","admin","manager"] },
      { title: "Horarios",      url: "/shifts",    icon: Calendar,   roles: ["owner","admin","manager"] },
      { title: "Reportes",      url: "/reports",   icon: BarChart3,  roles: ["owner","admin","manager"] },
      { title: "Configuración", url: "/settings",  icon: Settings,   roles: ["owner","admin"] },
    ],
  },
];

function GLogoIcon({ size = 44 }: { size?: number }) {
  const s = size * 0.68;
  return (
    <div className={cn("g-sb-brand-orb", size <= 38 ? "g-sb-brand-orb-36" : "g-sb-brand-orb-44")}>
      <svg width={s} height={s} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path d="M8 4h10c6 0 9 3 9 7 0 3-2 5-5 6 4 1 6 3 6 6 0 5-4 8-10 8H8V4Z"
          stroke="white" strokeWidth="2.4" strokeLinejoin="round"/>
        <path d="m19 23 3 3 6-7" stroke="#28C58B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </div>
  );
}
export function AppSidebar() {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed";
  const { pathname } = useLocation();
  const { roles, activeChannels, branchId, branches } = useTenantContext();
  const { user } = useAuth();
  const currentBranch = branches.find((b) => b.id === branchId);
  const isRetailBranch = currentBranch?.branch_type === "retail";
  const { unreadCount } = useWhatsAppNotifs();
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);

  const branchName = branchId ? (branches.find((b) => b.id === branchId)?.name ?? "Sucursal") : "Todas las sucursales";
  const userRole = roles[0] ?? "";
  const displayName = String(user?.user_metadata?.full_name ?? "").trim() || user?.email || "Usuario";
  const initials = displayName.split(/\\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "U";

  const canSee = (item: Item) => {
    if (isRetailBranch && ["/tables", "/waiter", "/delivery", "/courier", "/kds", "/production", "/digital-orders", "/whatsapp", "/recipes"].includes(item.url)) return false;
    const isRetailCashierOnly = isRetailBranch && roles.includes("cashier") && !roles.some((role) => ["owner", "admin", "manager", "inventory"].includes(role));
    if (isRetailCashierOnly && ["/inventory", "/branches", "/employees", "/shifts", "/reports", "/settings", "/suppliers", "/expenses"].includes(item.url)) return false;
    if (item.channel && !activeChannels.includes(item.channel)) return false;
    return canAccessRoles(roles, item.roles);
  };

  /* Scroll the active nav item into the center of the nav container
     every time the route changes. */
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector(".is-active") as HTMLElement | null;
    if (!nav || !active) return;
    const target = active.offsetTop - nav.clientHeight / 2 + active.clientHeight / 2;
    nav.scrollTop = Math.max(0, target);
  }, [pathname]);

  return (
    <Sidebar collapsible="icon" className="border-r-0 bg-transparent">
      <SidebarContent className="bg-transparent p-0">
        <div className="g-sb-wrap">
          <div className="glass g-sb-card">

            {/* Brand */}
            <div className="g-sb-brand">
              <GLogoIcon size={collapsed ? 36 : 44} />
              {!collapsed && (
                <div>
                  <div className="g-sb-brand-name">
                    BARYKA
                  </div>
                  <div className="g-sb-brand-sub">Punto de venta</div>
                </div>
              )}
            </div>

            <div className="g-sb-divider" />

            {/* Nav */}
            <nav ref={navRef} className="g-sb-nav">
              {sections.map((section) => {
                const visible = section.items.filter(canSee);
                if (visible.length === 0) return null;
                return (
                  <div key={section.label}>
                    {!collapsed && (
                      <div className="g-sb-section-label">{section.label}</div>
                    )}
                    {visible.map((item) => {
                      const active =
                        pathname === item.url ||
                        (item.url !== "/" && pathname.startsWith(item.url));
                      return (
                        <NavLink
                          key={item.url}
                          to={item.url}
                          title={collapsed ? item.title : undefined}
                          onClick={() => {
                            // Close the mobile drawer before changing routes.
                            // POS is a full-screen route outside AppShell.
                            if (isMobile) setOpenMobile(false);
                          }}
                          className={cn(
                            "g-sb-nav-item",
                            active && "is-active",
                            collapsed && "g-sb-nav-item-collapsed"
                          )}
                        >
                          <item.icon size={18} style={{ flexShrink: 0 }} />
                          {!collapsed && (
                            <span className="truncate flex-1">{item.title}</span>
                          )}
                          {item.url === "/whatsapp" && unreadCount > 0 && (
                            <span className={cn("g-sb-badge", collapsed && "g-sb-badge-float")}>
                              {unreadCount > 99 ? "99+" : unreadCount}
                            </span>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                );
              })}
            </nav>

            {/* User / logout */}
            <div className={cn("glass-thin g-sb-nav-item g-sb-user-row", collapsed && "g-sb-nav-item-collapsed")}>
              <div className="g-sb-user-avatar">{initials}</div>
              {!collapsed && (
                <>
                  <div className="flex-1 min-w-0">
                    <div className="g-sb-user-name truncate" title={displayName}>{displayName}</div>
                    <div className="g-sb-user-sub">{ROLE_LABEL[userRole as AppRole] ?? userRole} · {branchName}</div>
                  </div>
                  <button
                    type="button"
                    className="g-sb-logout-btn"
                    title="Cerrar sesión"
                    onClick={async () => {
                      await signOutFully();
                      navigate("/auth");
                    }}
                  >
                    <LogOut size={14} />
                  </button>
                </>
              )}
            </div>

          </div>
        </div>
      </SidebarContent>
    </Sidebar>
  );
}
