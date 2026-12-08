import { LiveTickerStrip, WORKSPACE_TICKER_ASSETS } from "./LiveTickerStrip";
import type { Price } from "../types";

export interface TickerSymbol {
  proName: string;
  title: string;
}

export function TradingViewTicker({
  symbols,
  prices = {},
  onSelectAsset,
}: {
  symbols?: TickerSymbol[];
  colorTheme?: "light" | "dark";
  prices?: Record<string, Price>;
  onSelectAsset?: (symbol: string, assetType: "crypto" | "stock") => void;
}) {
  const mappedAssets = symbols?.length
    ? symbols.map((s) => {
        const raw = s.proName.split(":").pop() || s.proName;
        const sym = raw.endsWith("USD") && raw.length > 3 ? raw.slice(0, -3) : raw;
        const isCrypto = s.proName.includes("BITSTAMP") || s.proName.includes("COINBASE");
        return { symbol: sym, label: s.title, assetType: (isCrypto ? "crypto" : "stock") as "crypto" | "stock" };
      })
    : WORKSPACE_TICKER_ASSETS;

  return <LiveTickerStrip prices={prices} assets={mappedAssets} onSelectAsset={onSelectAsset} />;
}
