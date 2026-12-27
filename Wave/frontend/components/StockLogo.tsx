import { useId, type CSSProperties } from "react";

const STOCK_PALETTE = [
  ["#0F766E", "#115E59"],
  ["#1D4ED8", "#1E3A8A"],
  ["#6D28D9", "#4C1D95"],
  ["#B93829", "#7F1D1D"],
  ["#0369A1", "#0C4A6E"],
  ["#047857", "#064E3B"],
  ["#B45309", "#78350F"],
  ["#334155", "#0F172A"],
] as const;

function pickStockGradient(symbol: string, customColor?: string): [string, string] {
  if (customColor) return [customColor, "#111318"];
  const hash = [...symbol].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const pair = STOCK_PALETTE[hash % STOCK_PALETTE.length];
  return [pair[0], pair[1]];
}

export function StockLogo({
  symbol,
  size = 40,
  color,
}: {
  symbol: string;
  size?: number;
  color?: string;
}) {
  const ticker = (symbol || "?").trim().toUpperCase();
  const display = ticker.slice(0, 5);
  const uid = useId().replace(/:/g, "");
  const gradId = `stock-emblem-${display}-${uid}`;
  const [startColor, endColor] = pickStockGradient(display, color);
  const fontSize =
    display.length >= 5 ? 8.5 : display.length === 4 ? 10 : display.length === 3 ? 11.5 : 13.5;

  return (
    <span
      className="stock-logo"
      style={{ width: size, height: size, "--stock-fallback": startColor } as CSSProperties}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
        <defs>
          <linearGradient id={gradId} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={startColor} />
            <stop offset="100%" stopColor={endColor} />
          </linearGradient>
        </defs>
        <circle cx="20" cy="20" r="19" fill={`url(#${gradId})`} stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
        <rect
          x="5.5"
          y="5.5"
          width="29"
          height="29"
          rx="14.5"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="0.9"
        />
        <text
          x="20"
          y="20.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill="#ffffff"
          fontSize={fontSize}
          fontWeight="700"
          letterSpacing="-0.03em"
          fontFamily="var(--font-mono)"
        >
          {display}
        </text>
      </svg>
    </span>
  );
}
