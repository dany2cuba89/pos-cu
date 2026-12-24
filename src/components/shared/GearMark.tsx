interface GearMarkProps {
  size?: number;
  mono?: boolean;
}

export function GearMark({ size = 28, mono = false }: GearMarkProps) {
  const blue = mono ? "currentColor" : "#0877D1";
  const green = mono ? "currentColor" : "#28C58B";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M17 10h19c13 0 20 6 20 16 0 6-3 10-8 13 7 2 11 7 11 14 0 10-8 16-22 16H17V10Z"
        stroke={blue} strokeWidth="5" strokeLinejoin="round" transform="translate(-5 -5) scale(.92)" />
      <path d="M25 19v26M26 20h11c5 0 8 2 8 6s-3 6-8 6H26m0 0h13c6 0 9 2 9 7s-3 7-9 7H26"
        stroke={blue} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="m43 49 5 5 10-12" stroke={green} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}
