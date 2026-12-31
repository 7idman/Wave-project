import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { COINS } from "../data/market";
import { StockLogo } from "./StockLogo";
import { ObservatoryIcons, WaveLogo as GeometricWaveLogo } from "./ObservatoryIcons";

export const CRYPTO_COIN_SET = new Set([
  "BTC", "ETH", "SOL", "ADA", "LINK", "USDT", "USDC", "XRP", "BNB", "DOGE",
  "AVAX", "DOT", "MATIC", "POL", "LTC", "TRX", "TON", "SUI", "APT", "NEAR",
  "ATOM", "XLM", "ALGO", "BCH", "ETC", "UNI", "AAVE", "SHIB", "PEPE", "DAI",
  "FIL", "ICP",
]);
export const FIAT_COIN_SET = new Set(["USD", "EUR", "GBP", "CASH"]);

export const CoinIcon = ({ symbol, size = 32 }: { symbol: string; size?: number }) => {
  const sym = (symbol || "?").toUpperCase();
  const [imgFailed, setImgFailed] = useState(false);

  if (FIAT_COIN_SET.has(sym) && !imgFailed) {
    const fileSym = sym === "CASH" ? "USD" : sym;
    return (
      <span className="coin-icon-svg coin-icon-png" style={{ width: size, height: size }} aria-hidden="true">
        <img
          src={`/assets/logos/${fileSym}.png`}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            borderRadius: "9999px",
            display: "block",
          }}
        />
      </span>
    );
  }

  if (FIAT_COIN_SET.has(sym)) {
    const fiatGlyph = sym === "EUR" ? "€" : sym === "GBP" ? "£" : "$";
    const bg = sym === "EUR" ? "#3B5BDB" : sym === "GBP" ? "#5B4CE6" : "#15803D";
    return (
      <span
        className="coin-icon-svg"
        style={{
          width: size,
          height: size,
          backgroundColor: bg,
          color: "#ffffff",
          borderRadius: "9999px",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 700,
          fontSize: Math.max(11, Math.round(size * 0.45)),
          flexShrink: 0,
        }}
        aria-hidden="true"
      >
        {fiatGlyph}
      </span>
    );
  }

  if (CRYPTO_COIN_SET.has(sym) && !imgFailed) {
    return (
      <span className="coin-icon-svg coin-icon-png" style={{ width: size, height: size }} aria-hidden="true">
        <img
          src={`/assets/logos/${sym}.png`}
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
          }}
        />
      </span>
    );
  }

  const meta = COINS[sym];
  const baseColor = meta?.color || "#334155";
  return (
    <span
      className="coin-icon-svg"
      style={{
        width: size,
        height: size,
        backgroundColor: baseColor,
        color: "#ffffff",
        borderRadius: "9999px",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "var(--font-mono)",
        fontWeight: 700,
        fontSize: Math.max(9, Math.round(size * (sym.length > 3 ? 0.25 : 0.3))),
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      {sym.slice(0, 4)}
    </span>
  );
};

export const AssetIcon = ({
  symbol,
  size = 32,
  assetType,
}: {
  symbol: string;
  size?: number;
  assetType?: string;
}) => {
  const sym = (symbol || "USD").toUpperCase();
  const norm = sym === "CASH" ? "USD" : sym;
  const isCryptoOrFiat =
    assetType === "crypto" ||
    Boolean(COINS[norm]) ||
    CRYPTO_COIN_SET.has(norm) ||
    FIAT_COIN_SET.has(norm);
  if (isCryptoOrFiat) return <CoinIcon symbol={norm} size={size} />;
  return <StockLogo symbol={norm} size={size} />;
};

export const WaveLogo = ({ size = 28 }: { size?: number }) => <GeometricWaveLogo size={size} />;

export type AppIconName =
  | "dashboard"
  | "trade"
  | "portfolio"
  | "history"
  | "invest"
  | "signal"
  | "managed"
  | "gift"
  | "settings"
  | "notifications"
  | "plus"
  | "transactions"
  | "stocks"
  | "vip"
  | "shield";

export const AppIcon = ({ name, size = 18 }: { name: AppIconName; size?: number }) => {
  const p = { size, strokeWidth: 1.75, "aria-hidden": true as const };
  switch (name) {
    case "dashboard":
      return <ObservatoryIcons.Compass {...p} />;
    case "trade":
      return <ObservatoryIcons.Repeat {...p} />;
    case "portfolio":
      return <ObservatoryIcons.PieChart {...p} />;
    case "history":
      return <ObservatoryIcons.Clock {...p} />;
    case "invest":
      return <ObservatoryIcons.Layers {...p} />;
    case "signal":
      return <ObservatoryIcons.Activity {...p} />;
    case "managed":
      return <ObservatoryIcons.Briefcase {...p} />;
    case "gift":
      return <ObservatoryIcons.UserPlus {...p} />;
    case "settings":
      return <ObservatoryIcons.Settings {...p} />;
    case "notifications":
      return <ObservatoryIcons.Bell {...p} />;
    case "plus":
      return <ObservatoryIcons.Plus {...p} />;
    case "transactions":
      return <ObservatoryIcons.CreditCard {...p} />;
    case "stocks":
      return <ObservatoryIcons.BarChart3 {...p} />;
    case "vip":
      return <ObservatoryIcons.Sparkles {...p} />;
    case "shield":
      return <ObservatoryIcons.Shield {...p} />;
  }
};

export const CT = ({ active, payload }: any) =>
  active && payload?.length ? (
    <div
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border-strong)",
        borderRadius: "var(--radius-sm)",
        boxShadow: "var(--shadow-sm)",
        padding: "7px 11px",
        fontSize: 12,
        color: "var(--ink)",
        fontWeight: 600,
        fontFamily: "var(--font-mono)",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      ${Number(payload[0].value ?? 0).toLocaleString()}
    </div>
  ) : null;

export const Toggle = ({
  on,
  onToggle,
  label = "Toggle setting",
}: {
  on: boolean;
  onToggle: () => void;
  label?: string;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    className="wave-switch"
    onClick={onToggle}
  >
    <span className="wave-switch-thumb" aria-hidden="true" />
  </button>
);

export const Modal = ({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onClose();
    };

    const handleCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        onClose();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [onClose]);

  if (!open) return null;

  return (
    <dialog ref={ref} className="wave-dialog" aria-labelledby={titleId}>
      <div className="wave-dialog-head">
        <h2 id={titleId} className="wave-dialog-title">
          {title}
        </h2>
        <button
          type="button"
          className="wave-dialog-close"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <ObservatoryIcons.X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="wave-dialog-body">{children}</div>
    </dialog>
  );
};
