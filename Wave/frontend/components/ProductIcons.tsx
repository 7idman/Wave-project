import { ObservatoryIcons } from "./ObservatoryIcons";

export type ProductIconName =
  | "sparkle"
  | "deposit"
  | "withdraw"
  | "logout"
  | "arrowRight"
  | "trendUp"
  | "trendDown"
  | "activity"
  | "wallet"
  | "watch";

export function ProductIcon({ name, size = 18 }: { name: ProductIconName; size?: number }) {
  const props = { size, strokeWidth: 1.7, "aria-hidden": true as const };
  switch (name) {
    case "sparkle":
      return <ObservatoryIcons.Sparkles {...props} />;
    case "deposit":
      return <ObservatoryIcons.ArrowDownRight {...props} />;
    case "withdraw":
      return <ObservatoryIcons.ArrowUpRight {...props} />;
    case "logout":
      return <ObservatoryIcons.LogOut {...props} />;
    case "arrowRight":
      return <ObservatoryIcons.ArrowRight {...props} />;
    case "trendUp":
      return <ObservatoryIcons.TrendingUp {...props} />;
    case "trendDown":
      return <ObservatoryIcons.TrendingDown {...props} />;
    case "activity":
      return <ObservatoryIcons.Activity {...props} />;
    case "wallet":
      return <ObservatoryIcons.Wallet {...props} />;
    case "watch":
      return <ObservatoryIcons.Compass {...props} />;
  }
}

export function ActivityGlyph({ type, size = 16 }: { type: string; size?: number }) {
  const t = String(type || "").toLowerCase();
  if (t.includes("buy") || t.includes("deposit") || t.includes("credit")) {
    return <ObservatoryIcons.ArrowDownRight size={size} strokeWidth={1.8} className="positive" aria-hidden="true" />;
  }
  if (t.includes("sell") || t.includes("withdraw") || t.includes("debit")) {
    return <ObservatoryIcons.ArrowUpRight size={size} strokeWidth={1.8} className="negative" aria-hidden="true" />;
  }
  if (t.includes("alert") || t.includes("security") || t.includes("login")) {
    return <ObservatoryIcons.ShieldCheck size={size} strokeWidth={1.8} aria-hidden="true" />;
  }
  return <ObservatoryIcons.Activity size={size} strokeWidth={1.8} aria-hidden="true" />;
}
