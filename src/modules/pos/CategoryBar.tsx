import { cn } from "@/lib/utils";

interface Category { id: string; name: string; color: string | null }

interface CategoryBarProps {
  categories: Category[];
  active: string | "all";
  onChange: (id: string | "all") => void;
  productCount?: number;
}

export function CategoryBar({ categories, active, onChange, productCount }: CategoryBarProps) {
  return (
    <div className="w-full max-h-[104px] overflow-y-auto overscroll-contain py-2 pr-1">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChange("all")}
          className={cn(
            "g-pill g-pill-h28 min-h-8 px-3 text-[12px] transition-all",
            active === "all" ? "g-pill-brand" : "g-pill-ghost"
          )}
        >
          Todos
          {productCount != null && (
            <span className="ml-1 text-[10px] opacity-70">{productCount}</span>
          )}
        </button>

        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onChange(c.id)}
            className={cn(
              "g-pill g-pill-h28 min-h-8 px-3 text-[12px] transition-all",
              active === c.id ? "g-pill-brand" : "g-pill-ghost"
            )}
          >
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}
