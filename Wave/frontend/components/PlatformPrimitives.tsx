import { useEffect, useId, useRef, type ReactNode } from "react";
import { COINS } from "../data/market";
import { StockLogo } from "./StockLogo";
import { ObservatoryIcons, WaveLogo as GeometricWaveLogo } from "./ObservatoryIcons";

export const CRYPTO_COIN_SET = new Set([
  "BTC", "ETH", "SOL", "ADA", "LINK", "USDT", "USDC", "XRP", "BNB", "DOGE", "AVAX", "DOT", "MATIC", "LTC", "TRX",
]);
export const FIAT_COIN_SET = new Set(["USD", "EUR", "GBP", "NGN", "CASH"]);

export const CoinIcon = ({ symbol, size = 32 }: { symbol: string; size?: number }) => {
  const sym = (symbol || "?").toUpperCase();
  const uid = useId().replace(/:/g, "");
  const gradA = `coin-ga-${sym}-${uid}`;
  const gradB = `coin-gb-${sym}-${uid}`;

  if (sym === "BTC") {
    return (
      <span className="coin-icon-svg" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
          <defs>
            <linearGradient id={gradA} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFB03A" />
              <stop offset="100%" stopColor="#E46F0A" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="19" fill={`url(#${gradA})`} stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          <g transform="rotate(11 20 20)">
            <path
              d="M23.5 19.2c1.4-.6 2.2-1.7 2-3.4-.3-2.3-2.2-3.3-5-3.4V9.8h-1.8v2.5h-1.4V9.8h-1.8v2.5H12.5v2h1.3c.7 0 .9.3.9.8v9.4c0 .5-.2.8-.8.8h-1.3v2.1h2.9v2.5h1.8v-2.5h1.4v2.5h1.8v-2.6c3.3-.2 5.4-1.4 5.7-4.3.2-2.1-.8-3.4-2.7-4.1zM17.2 14.3h2.2c1.6 0 2.7.5 2.7 1.8s-1.1 1.9-2.7 1.9h-2.2v-3.7zm2.5 9.8h-2.5v-4.1h2.5c1.8 0 3 .6 3 2.1 0 1.4-1.1 2-3 2z"
              fill="#ffffff"
            />
          </g>
        </svg>
      </span>
    );
  }

  if (sym === "ETH") {
    return (
      <span className="coin-icon-svg" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
          <defs>
            <linearGradient id={gradA} x1="5" y1="3" x2="35" y2="37" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7C94FA" />
              <stop offset="100%" stopColor="#4258C9" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="19" fill={`url(#${gradA})`} stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          <polygon points="20,7.5 12.2,20.2 20,16.6" fill="rgba(255,255,255,0.95)" />
          <polygon points="20,7.5 27.8,20.2 20,16.6" fill="rgba(255,255,255,0.72)" />
          <polygon points="20,16.6 12.2,20.2 20,24.8" fill="rgba(255,255,255,0.82)" />
          <polygon points="20,16.6 27.8,20.2 20,24.8" fill="rgba(255,255,255,0.56)" />
          <polygon points="20,26.4 12.2,21.8 20,32.5" fill="rgba(255,255,255,0.95)" />
          <polygon points="20,26.4 27.8,21.8 20,32.5" fill="rgba(255,255,255,0.68)" />
        </svg>
      </span>
    );
  }

  if (sym === "SOL") {
    return (
      <span className="coin-icon-svg" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
          <defs>
            <linearGradient id={gradA} x1="10" y1="10" x2="30" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00FFA3" />
              <stop offset="52%" stopColor="#03E1FF" />
              <stop offset="100%" stopColor="#DC1FFF" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="19" fill="#10131C" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
          <path d="M12.2 25.4a.8.8 0 0 1 .56-.23h16.1a.4.4 0 0 1 .28.68l-3.02 3.02a.8.8 0 0 1-.56.23H9.46a.4.4 0 0 1-.28-.68l3.02-3.02z" fill={`url(#${gradA})`} />
          <path d="M12.2 10.9a.8.8 0 0 1 .56-.23h16.1a.4.4 0 0 1 .28.68l-3.02 3.02a.8.8 0 0 1-.56.23H9.46a.4.4 0 0 1-.28-.68l3.02-3.02z" fill={`url(#${gradA})`} />
          <path d="M26.8 18.1a.8.8 0 0 0-.56-.23H10.14a.4.4 0 0 0-.28.68l3.02 3.02a.8.8 0 0 0 .56.23h16.1a.4.4 0 0 0 .28-.68l-3.02-3.02z" fill={`url(#${gradA})`} />
        </svg>
      </span>
    );
  }

  if (sym === "ADA") {
    return (
      <span className="coin-icon-svg" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
          <defs>
            <linearGradient id={gradA} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1D5EFF" />
              <stop offset="100%" stopColor="#092A8F" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="19" fill={`url(#${gradA})`} stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
          {[0, 60, 120, 180, 240, 300].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const x1 = 20 + Math.cos(rad) * 5.2;
            const y1 = 20 + Math.sin(rad) * 5.2;
            const x2 = 20 + Math.cos(rad) * 10.6;
            const y2 = 20 + Math.sin(rad) * 10.6;
            return (
              <g key={deg}>
                <circle cx={x1} cy={y1} r="2.1" fill="#ffffff" />
                <circle cx={x2} cy={y2} r="1.35" fill="rgba(255,255,255,0.85)" />
              </g>
            );
          })}
          {[30, 90, 150, 210, 270, 330].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return (
              <circle
                key={deg}
                cx={20 + Math.cos(rad) * 13.5}
                cy={20 + Math.sin(rad) * 13.5}
                r="0.95"
                fill="rgba(255,255,255,0.72)"
              />
            );
          })}
        </svg>
      </span>
    );
  }

  if (sym === "LINK") {
    return (
      <span className="coin-icon-svg" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
          <defs>
            <linearGradient id={gradA} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4B7BFF" />
              <stop offset="100%" stopColor="#264FD2" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="19" fill={`url(#${gradA})`} stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          <polygon
            points="20,9.5 29.1,14.75 29.1,25.25 20,30.5 10.9,25.25 10.9,14.75"
            stroke="#ffffff"
            strokeWidth="3.3"
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
      </span>
    );
  }

  if (sym === "USDT") {
    return (
      <span className="coin-icon-svg" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
          <circle cx="20" cy="20" r="19" fill="#26A17B" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
          <path d="M12.5 13h15v3.2h-5.8v2.2c3.5.2 6.2.9 6.2 1.8s-2.7 1.6-6.2 1.8v6.5h-3.4V22c-3.5-.2-6.2-.9-6.2-1.8s2.7-1.6 6.2-1.8v-2.2h-5.8V13z" fill="#fff" />
        </svg>
      </span>
    );
  }

  if (sym === "USDC") {
    return (
      <span className="coin-icon-svg" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
          <circle cx="20" cy="20" r="19" fill="#2775CA" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          <path d="M16 10.8a10 10 0 0 0 0 18.4M24 10.8a10 10 0 0 1 0 18.4" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M20 12.2v15.6m-2.7-11.2c0-1.4 1.2-2.2 2.7-2.2s2.7.7 2.7 2.1c0 1.4-1.3 1.9-2.8 2.3-1.5.4-2.8.9-2.8 2.4 0 1.5 1.3 2.3 2.9 2.3s2.8-.8 2.8-2.3" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  if (FIAT_COIN_SET.has(sym)) {
    const fiatGlyph = sym === "EUR" ? "€" : sym === "GBP" ? "£" : sym === "NGN" ? "₦" : "$";
    const fillEnd = sym === "EUR" ? "#3B5BDB" : sym === "GBP" ? "#5B4CE6" : sym === "NGN" ? "#0D8A5A" : "#118B65";
    const fillStart = sym === "EUR" ? "#5C7CFA" : sym === "GBP" ? "#7B6DF6" : sym === "NGN" ? "#22C58B" : "#1FC88B";
    return (
      <span className="coin-icon-svg" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
          <defs>
            <linearGradient id={gradB} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={fillStart} />
              <stop offset="100%" stopColor={fillEnd} />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="19" fill={`url(#${gradB})`} stroke="rgba(255,255,255,0.26)" strokeWidth="1" />
          <circle cx="20" cy="20" r="14.5" stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" strokeDasharray="3 2" />
          <text
            x="20"
            y="25.5"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="16"
            fontWeight="700"
            fontFamily="var(--font-sans)"
          >
            {fiatGlyph}
          </text>
        </svg>
      </span>
    );
  }

  const meta = COINS[sym];
  const baseColor = meta?.color || "#6258E8";
  return (
    <span className="coin-icon-svg" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
        <defs>
          <linearGradient id={gradA} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={baseColor} />
            <stop offset="100%" stopColor="#1A1D2B" />
          </linearGradient>
        </defs>
        <circle cx="20" cy="20" r="19" fill={`url(#${gradA})`} stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
        <polygon points="20,9 29.5,14.5 29.5,25.5 20,31 10.5,25.5 10.5,14.5" stroke="rgba(255,255,255,0.35)" strokeWidth="1.4" fill="rgba(255,255,255,0.06)" />
        <text
          x="20"
          y="23.5"
          textAnchor="middle"
          fill="#ffffff"
          fontSize={sym.length > 3 ? "9.5" : "11"}
          fontWeight="700"
          fontFamily="var(--font-mono)"
        >
          {sym.slice(0, 4)}
        </text>
      </svg>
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
  | "stocks";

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
        <h1 id={titleId} className="wave-dialog-title">
          {title}
        </h1>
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
