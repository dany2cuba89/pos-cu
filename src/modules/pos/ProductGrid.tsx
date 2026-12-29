import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Database } from "@/integrations/supabase/types";

type Product = Database["public"]["Tables"]["products"]["Row"] & { _originalPrice?: number; _priceCurrency?: string; _currencyRateMissing?: boolean };

const ROW_HEIGHT = 200;
const ROW_GAP = 12;


function colorToHue(color: string | null): string {
  if (!color) return "hue-default";
  const c = color.toLowerCase();
  if (/f59e|f97|fb9|amber|orange/.test(c)) return "hue-amber";
  if (/10b9|34d3|6ee7|059/.test(c)) return "hue-green";
  if (/7c3a|8b5c|a78b|violet|purple/.test(c)) return "hue-violet";
  if (/06b6|22d3|67e8|cyan|sky/.test(c)) return "hue-cyan";
  if (/f43f|fb71|fda4|rose/.test(c)) return "hue-rose";
  if (/84cc|a3e6|bef2|lime/.test(c)) return "hue-lime";
  if (/475|64748|94a3|slate|gray/.test(c)) return "hue-slate";
  return "hue-blue";
}

interface ProductGridProps {
  products:     Product[];
  stockMap?:    Record<string, number>;
  devMode?:     boolean;
  onSelect:     (p: Product) => void;
  thumbHeight?: number;
  columns?:     number;
}

export function ProductGrid({
  products,
  stockMap = {},
  devMode = false,
  onSelect,
  thumbHeight = 96,
  columns: columnsProp,
}: ProductGridProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const gridRef     = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0, scrollTop: 0 });

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const update = () =>
      setViewport({ width: node.clientWidth, height: node.clientHeight, scrollTop: node.scrollTop });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const compactViewport = viewport.width > 0 && viewport.width < 640;
  const cols = compactViewport ? 2 : (columnsProp ?? (
    viewport.width >= 1536 ? 6
    : viewport.width >= 1280 ? 5
    : viewport.width >= 960  ? 4
    : viewport.width >= 640  ? 3
    : 2
  ));
  // Mobile tile: 68px thumb + 12px vertical padding + 28px name + 6px gap + 13px price + 2px border.
  // Keep virtual offsets equal to the rendered row height to prevent cumulative drift.
  const rowSize = (compactViewport ? 129 : ROW_HEIGHT) + ROW_GAP;
  const effectiveThumbHeight = compactViewport ? Math.min(thumbHeight, 68) : thumbHeight;

  /* Keep the rendered thumbnail and virtual row measurements in sync. */
  useLayoutEffect(() => {
    viewportRef.current?.style.setProperty("--thumb-h", `${effectiveThumbHeight}px`);
  }, [effectiveThumbHeight]);

  // A changed search/category or viewport width invalidates the previous virtual offset.
  // Reset before calculating the visible window so a shorter result set cannot render blank.
  useLayoutEffect(() => {
    const node = viewportRef.current;
    if (node && node.scrollTop !== 0) node.scrollTop = 0;
    setViewport((current) => current.scrollTop === 0 ? current : { ...current, scrollTop: 0 });
  }, [products, cols]);

  const totalRows = Math.ceil(products.length / cols);

  const visibleWindow = useMemo(() => {
    const overscan = 3;
    const startRow = Math.max(0, Math.floor(viewport.scrollTop / rowSize) - overscan);
    const endRow   = Math.min(totalRows, Math.ceil((viewport.scrollTop + viewport.height) / rowSize) + overscan);
    return {
      startIndex: startRow * cols,
      endIndex:   endRow * cols,
      top:        startRow * rowSize,
      bottom:     Math.max(0, (totalRows - endRow) * rowSize),
    };
  }, [cols, rowSize, totalRows, viewport.height, viewport.scrollTop]);

  /* Apply dynamic grid layout + virtualization offsets directly on the DOM node */
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    el.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    el.style.paddingTop          = `${visibleWindow.top + 4}px`;
    el.style.paddingBottom       = `${visibleWindow.bottom + 4}px`;
  }, [cols, visibleWindow.top, visibleWindow.bottom]);

  const visible = products.slice(visibleWindow.startIndex, visibleWindow.endIndex);

  return (
    <div
      ref={viewportRef}
      className="flex-1 overflow-y-auto min-h-0"
      onScroll={(e) => {
        const node = e.currentTarget;
        setViewport((p) => ({ ...p, scrollTop: node.scrollTop }));
      }}
    >
      <div ref={gridRef} className="grid gap-3 px-0.5">
        {visible.map((p) => {
          const stock    = stockMap[p.id];
          const lowStock = typeof stock === "number" && p.min_stock != null && stock <= Number(p.min_stock);
          const hue      = colorToHue(p.color ?? null);

          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p)}
              className="product-tile hue-tile text-left"
            >
              {/* Thumb */}
              <div className={cn("tile-thumb hue-tile-thumb relative overflow-hidden", hue)} style={{ height: effectiveThumbHeight }}>
                <div className="tile-hatch" />
                <div className="tile-letter">{p.name.charAt(0).toUpperCase()}</div>
                {p.image_url && (
                  <img
                    src={p.image_url}
                    alt={p.name}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 z-[1] h-full w-full object-contain bg-white"
                    onError={(e) => { e.currentTarget.style.display = "none"; }}
                  />
                )}
                {lowStock && (
                  <div className={cn("tile-low-stock", devMode && "!bg-orange-500/90")}>
                    {devMode ? "DEV" : (typeof stock === "number" ? `${Math.round(stock)}` : "")} STOCK
                  </div>
                )}
              </div>

              {/* Info */}
              <div className="px-3 py-2.5">
                <div className="tile-name">{p.name}</div>
                <div className="flex items-baseline justify-between mt-1.5 gap-1">
                  <div className="min-w-0">
                    <span className="tile-price">{p._currencyRateMissing ? "Tasa no disponible" : formatCurrency(Number(p.price), "CUP")}</span>
                    {p._priceCurrency && p._priceCurrency !== "CUP" && (
                      <div className="text-[10px] text-muted-foreground leading-tight">
                        {p._currencyRateMissing ? "Tasa no disponible" : `${formatCurrency(Number(p._originalPrice), p._priceCurrency)} · elTOQUE`}
                      </div>
                    )}
                  </div>
                  {typeof stock === "number" && (
                    <span className="tile-stock">{Math.round(stock)} {p.unit_code ?? ""}</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {products.length === 0 && (
        <p className="text-center py-16 h-meta">No se encontraron productos</p>
      )}
    </div>
  );
}
