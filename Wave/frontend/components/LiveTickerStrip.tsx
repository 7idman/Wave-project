import { useState } from "react";
import type { Price } from "../types";
import { COINS } from "../data/market";
import { AssetIcon } from "./PlatformPrimitives";
import { ObservatoryIcons } from "./ObservatoryIcons";

export interface TickerItemConfig {
  symbol: string;
  label: string;
  assetType: "crypto" | "stock";
}

export const WORKSPACE_TICKER_ASSETS: TickerItemConfig[] = [
  { symbol: "BTC", label: "Bitcoin", assetType: "crypto" },
  { symbol: "ETH", label: "Ethereum", assetType: "crypto" },
  { symbol: "SOL", label: "Solana", assetType: "crypto" },
  { symbol: "ADA", label: "Cardano", assetType: "crypto" },
  { symbol: "LINK", label: "Chainlink", assetType: "crypto" },
  { symbol: "NVDA", label: "NVIDIA", assetType: "stock" },
  { symbol: "AAPL", label: "Apple", assetType: "stock" },
  { symbol: "MSFT", label: "Microsoft", assetType: "stock" },
  { symbol: "TSLA", label: "Tesla", assetType: "stock" },
  { symbol: "AMZN", label: "Amazon", assetType: "stock" },
];

interface LiveTickerStripProps {
  prices: Record<string, Price>;
  assets?: TickerItemConfig[];
  formatPrice?: (usd: number) => string;
  onSelectAsset?: (symbol: string, assetType: "crypto" | "stock") => void;
}

export function LiveTickerStrip({
  prices,
  assets = WORKSPACE_TICKER_ASSETS,
  formatPrice,
  onSelectAsset,
}: LiveTickerStripProps) {
  const [paused, setPaused] = useState(false);

  const visibleAssets = assets.filter((item) => {
    const p = prices[item.symbol]?.price;
    return typeof p === "number" && p > 0;
  });
  const list = visibleAssets.length ? visibleAssets : assets;

  const fmt = (val?: number) => {
    if (typeof val !== "number" || val <= 0) return "Syncing";
    if (formatPrice) return formatPrice(val);
    return val >= 1000
      ? `$${val.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
      : `$${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  };

  return (
    <div className="workspace-ticker-shell" aria-label="Live market quotes">
      <button
        type="button"
        className="btn btn-secondary btn-sm ticker-pause-btn"
        onClick={() => setPaused((p) => !p)}
        aria-label={paused ? "Play live market ticker" : "Pause live market ticker"}
        title={paused ? "Resume ticker" : "Pause ticker"}
      >
        {paused ? (
          <ObservatoryIcons.Play size={12} aria-hidden="true" />
        ) : (
          <ObservatoryIcons.Pause size={12} aria-hidden="true" />
        )}
      </button>

      <div className={`ticker-track-viewport ${paused ? "is-paused" : ""}`}>
        <div className="ticker-track-inner">
          {(paused ? list : [...list, ...list]).map((item, idx) => {
            const quote = prices[item.symbol];
            const chg = quote?.change24h ?? 0;
            const up = chg >= 0;
            return (
              <button
                key={`${item.symbol}-${idx}`}
                type="button"
                className="ticker-pill-btn workspace-ticker-pill"
                onClick={() => onSelectAsset?.(item.symbol, item.assetType)}
              >
                <AssetIcon
                  symbol={item.symbol}
                  size={20}
                  assetType={COINS[item.symbol] ? "crypto" : item.assetType}
                />
                <span className="mono" style={{ fontWeight: 700, color: "var(--ink)" }}>
                  {item.symbol}
                </span>
                <span className="mono text-secondary">{fmt(quote?.price)}</span>
                {typeof quote?.price === "number" && quote.price > 0 && (
                  <span className={`mono ${up ? "positive" : "negative"}`} style={{ fontWeight: 600 }}>
                    {up ? "+" : ""}
                    {chg.toFixed(2)}%
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
