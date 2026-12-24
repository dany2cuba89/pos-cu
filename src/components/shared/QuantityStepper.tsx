import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

interface QuantityStepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  accentColor?: string;
  className?: string;
  inputClassName?: string;
  size?: "sm" | "md";
  label?: string;
}

export function QuantityStepper({
  value,
  onChange,
  min = 0.01,
  max,
  step = 1,
  accentColor,
  className,
  inputClassName,
  size = "md",
  label = "Cantidad",
}: QuantityStepperProps) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = (raw: string) => {
    const parsed = Number(raw);
    if (!raw.trim() || !Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const next = Math.min(max ?? Number.POSITIVE_INFINITY, Math.max(min, parsed));
    setDraft(String(next));
    if (next !== value) onChange(next);
  };

  const changeBy = (delta: number) => {
    const next = Math.min(max ?? Number.POSITIVE_INFINITY, Math.max(0, Number((value + delta).toFixed(4))));
    if (next !== value) {
      setDraft(String(next));
      onChange(next);
    }
  };

  const buttonSize = size === "sm" ? "h-7 w-7" : "h-9 w-9";
  return (
    <div className={cn("inline-flex items-center gap-1 rounded-lg bg-muted p-0.5", className)}>
      <button
        type="button"
        className={cn(buttonSize, "shrink-0 rounded-md flex items-center justify-center hover:bg-background disabled:opacity-40")}
        onClick={() => changeBy(-step)}
        disabled={value <= 0}
        aria-label="Reducir cantidad"
      >
        <Minus className="h-4 w-4" />
      </button>
      <input
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step="any"
        value={draft}
        aria-label={label}
        className={cn("w-14 bg-transparent text-center font-semibold tabular-nums outline-none", size === "sm" ? "text-sm" : "text-base", inputClassName)}
        onChange={(event) => {
          const raw = event.target.value;
          setDraft(raw);
          if (raw !== "" && Number.isFinite(Number(raw))) {
            const parsed = Number(raw);
            if (parsed >= min && parsed <= (max ?? Number.POSITIVE_INFINITY)) onChange(parsed);
          }
        }}
        onBlur={() => commit(draft)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      <button
        type="button"
        className={cn(buttonSize, "shrink-0 rounded-md flex items-center justify-center text-white disabled:opacity-40", accentColor ? "" : "bg-primary hover:bg-primary/90")}
        style={accentColor ? { backgroundColor: accentColor } : undefined}
        onClick={() => changeBy(step)}
        disabled={max !== undefined && value >= max}
        aria-label="Aumentar cantidad"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
