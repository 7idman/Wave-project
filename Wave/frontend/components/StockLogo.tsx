import { useState, type CSSProperties } from "react";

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

export const BUNDLED_STOCK_LOGOS = new Set([
  "AAPL", "MSFT", "GOOGL", "AMZN", "TSLA", "NVDA", "META", "NFLX", "ADBE", "CRM",
  "ORCL", "INTC", "AMD", "CSCO", "IBM", "JPM", "V", "MA", "BAC", "WFC", "GS", "MS",
  "AXP", "JNJ", "PFE", "UNH", "ABBV", "MRK", "LLY", "WMT", "PG", "KO", "PEP", "MCD",
  "NKE", "SBUX", "DIS", "HD", "COST", "XOM", "CVX", "BA", "CAT", "GE", "T", "VZ",
]);

function pickStockColor(symbol: string, customColor?: string): string {
  if (customColor) return customColor;
  const hash = [...symbol].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return STOCK_PALETTE[hash % STOCK_PALETTE.length][0];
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
  const [imgFailed, setImgFailed] = useState(false);
  const bg = pickStockColor(display, color);
  const hasAsset = BUNDLED_STOCK_LOGOS.has(ticker) && !imgFailed;

  if (hasAsset) {
    return (
      <span
        className="stock-logo stock-logo-img"
        style={{ width: size, height: size } as CSSProperties}
        aria-hidden="true"
      >
        <img
          src={`/assets/logos/${ticker}.png`}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            borderRadius: "9999px",
            display: "block",
            background: "#ffffff",
            padding: Math.max(2, Math.round(size * 0.08)),
          }}
        />
      </span>
    );
  }

  return (
    <span
      className="stock-logo"
      style={
        {
          width: size,
          height: size,
          backgroundColor: bg,
          color: "#ffffff",
          borderRadius: "9999px",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "var(--font-mono)",
          fontWeight: 700,
          fontSize: Math.max(9, Math.round(size * (display.length >= 4 ? 0.25 : 0.31))),
          letterSpacing: "-0.02em",
          border: "1px solid rgba(15,20,25,0.12)",
          flexShrink: 0,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      {display}
    </span>
  );
}
