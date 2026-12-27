import { GearMark } from "@/components/shared/GearMark";
import { LiveDot } from "@/components/shared/LiveDot";
import { User } from "lucide-react";

interface BrandBarProps {
  branch?:   string;
  session?:  string;
  channel?:  string;
  showSync?: boolean;
}

export function BrandBar({
  branch   = "Sucursal",
  session  = "Caja #01",
  channel  = "Local",
  showSync = true,
}: BrandBarProps) {
  return (
    <div className="brand-bar shrink-0 !gap-2 !px-3 !py-1.5 max-sm:!px-2 max-sm:!py-1">
      {/* Lockup */}
      <div className="flex items-center gap-1.5 shrink-0">
        <GearMark size={22} />
        <div className="lockup-text text-[13px] leading-none">
          BARYKA
        </div>
      </div>

      <div className="h-5 w-px bg-border shrink-0" />

      {/* Branch */}
      <div>
        <div className="eyebrow text-[8px] leading-none">SUCURSAL</div>
        <div className="text-[11px] font-semibold leading-tight mt-0.5 max-w-[34vw] sm:max-w-none truncate">{branch}</div>
      </div>

      <div className="flex-1" />

      {/* Channel pill */}
      <span className="s-pill s-pill-blue max-sm:hidden">
        <LiveDot kind="blue" />
        {channel}
      </span>

      {/* Sync pill */}
      {showSync && (
        <span className="s-pill s-pill-green max-sm:hidden">
          <LiveDot kind="green" />
          SYNC OK
        </span>
      )}

      {/* Session */}
      <div className="hidden sm:flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <User size={14} />
        {session}
      </div>
    </div>
  );
}
