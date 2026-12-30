import { Suspense, useEffect, useState, type CSSProperties } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { FlaskConical, Menu, X, Search, Store } from "lucide-react";
import { useTenantContext } from "@/hooks/useTenantContext";
import { useDevMode } from "@/hooks/useDevMode";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NetworkStatusBadge } from "./NetworkStatusBadge";
import { GlobalSearch } from "@/components/shared/GlobalSearch";
import { QROrderAlerts } from "@/components/shared/QROrderAlerts";

function Shell() {
  const [searchOpen, setSearchOpen] = useState(false);
  const { pathname } = useLocation();
  const { branchId, setBranch, branches } = useTenantContext();
  const { devMode } = useDevMode();
  const { toggleSidebar, isMobile, openMobile } = useSidebar();

  useEffect(() => {
    const pageTitles: Record<string, string> = {
      "/dashboard": "Inicio", "/pos": "Punto de venta", "/tables": "Mesas", "/waiter": "Mesero",
      "/courier": "Mensajeros", "/delivery": "Domicilios", "/cash": "Caja", "/sales": "Ventas",
      "/customers": "Clientes", "/products": "Productos", "/categories": "Categorías", "/recipes": "Recetas",
      "/catalog": "Catálogo", "/channel-prices": "Precios por canal", "/inventory": "Inventario",
      "/production": "Producción", "/kds": "Cocina", "/digital-orders": "Pedidos digitales",
      "/branches": "Sucursales", "/employees": "Empleados", "/shifts": "Turnos", "/reports": "Reportes",
      "/suppliers": "Proveedores", "/expenses": "Gastos", "/settings": "Configuración",
    };
    const route = Object.keys(pageTitles).sort((a, b) => b.length - a.length).find((key) => pathname === key || pathname.startsWith(key + "/"));
    document.title = route ? `${pageTitles[route]} | BARYKA` : "BARYKA";
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const today = new Date().toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="g-shell-root">
      <AppSidebar />

      <div className="g-shell-main">
        <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
        <header className="g-topbar">
          <div className="g-topbar-row">
            {/* Sidebar toggle */}
            <button
              type="button"
              onClick={toggleSidebar}
              className="glass g-topbar-toggle"
              aria-label="Menú"
            >
              {isMobile && openMobile ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            {/* Search */}
            <button type="button" className="glass g-topbar-search" onClick={() => setSearchOpen(true)} aria-label="Buscar productos, órdenes y clientes">
              <Search size={18} />
              <span className="g-topbar-search-text">Buscar productos, órdenes, clientes…</span>
              <span className="g-topbar-kbd">Ctrl K</span>
            </button>

            {/* Branch / Date */}
            <div className="glass g-topbar-date" aria-label="Sucursal activa">
              <Store size={16} className="text-[--ink-700] shrink-0" />
              <Select value={branchId ?? undefined} onValueChange={setBranch}>
                <SelectTrigger className="h-auto border-0 bg-transparent p-0 focus:ring-0 shadow-none text-sm font-semibold min-w-[90px]">
                  <SelectValue placeholder="Sucursal" />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="g-topbar-date-text">· {today}</span>
            </div>

            {/* QR order notification center */}
            <QROrderAlerts />

            {/* Network */}
            <NetworkStatusBadge />


          </div>
        </header>

        {devMode && (
          <div className="g-dev-banner">
            <FlaskConical className="h-3.5 w-3.5 shrink-0" />
            MODO DESARROLLO — Las ventas no respetan el stock del inventario
          </div>
        )}

        <main className="g-content">
          <Suspense
            fallback={
              <div className="grid min-h-[40vh] place-items-center" aria-label="Cargando sección">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export function AppShell() {
  return (
    <SidebarProvider
      style={{ "--sidebar-width-icon": "5rem" } as CSSProperties}
    >
      <Shell />
    </SidebarProvider>
  );
}
