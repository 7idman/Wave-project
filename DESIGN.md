# Wave — Design System & Architecture

Wave is a multi-asset investing web application for managing cryptocurrency and U.S. equities in one unified ledger. Its visual system pairs strict monochrome Black & White (`data-theme="dark"`) with crisp White & Black (`data-theme="light"`) across public, authentication, legal, workspace, and admin routes, with zero background animations or ambient gradients.

## Foundations

### Strict Monochrome Palette (`Wave/frontend/styles/tokens.css`)
- **Dark Mode (Black & White variants)**: Canvas `#000000`, primary surface `#09090b`, subtle surface `#0e0e11`, raised surface `#111114`, muted `#18181b`, hover `#1c1c20`, overlay `rgba(9, 9, 11, 0.86)` with primary ink `#ffffff`, secondary `#a1a1aa`, and muted metadata `#83838d`. Primary UI chrome/CTAs/charts invert cleanly (`--accent: #ffffff`, `--accent-ink: #000000`).
- **Light Mode (White & Black variants)**: Canvas/surface `#ffffff`, subtle `#f5f5f7`, muted `#ececf0`, hover `#f4f4f6`, overlay `rgba(255, 255, 255, 0.88)` with primary ink `#000000`, secondary `#52525b`, and muted metadata `#71717a`. Primary UI chrome/CTAs/charts invert cleanly (`--accent: #000000`, `--accent-ink: #ffffff`).
- **Semantic Market & Status Tokens**: Reserved strictly for financial deltas and alerts — Dark (`--success: #16a34a`, `--warning: #d97706`, `--error: #dc2626`), Light (`--success: #15803d`, `--warning: #b45309`, `--error: #dc2626`).

### Floating Glass Chrome, Transitions & Hoverable Scrollbars (`components.css`, `app.css`, `MotionPrimitives.tsx`)
- Floating inset frosted-glass headers (`.landing-header`, `.product-topbar`, `.product-mobile-topbar`) and bottom dock (`.bnav`) with desktop navbar hamburger removed — clicking `.shead-logo-btn` toggles sidebar collapse/expand, and `.mmenu-brand` + compact balance/profile pills declutter mobile viewports.
- Flat solid `--bg` canvas with zero background animation scripts or body radial gradients; sleek compositor-safe CSS transitions (`150ms–240ms cubic-bezier(0.22, 1, 0.36, 1)`) across theme swaps, cards, buttons, switches, sidebar/bottom navigation items, and GSAP route entrance reveals (`opacity: 0.96 -> 1, y: 8 -> 0`) with full `prefers-reduced-motion` compliance.
- Overlay-style `6px` WebKit scrollbars transition smoothly via CSS `@property --wave-sb-thumb` on hover and scroll, with Firefox fallback scoped via `@supports not selector(::-webkit-scrollbar)`.

### Authentic Asset Imagery & Live Data Integrity (`PlatformPrimitives.tsx`, `StockLogo.tsx`, `LiveTickerStrip.tsx`, `data/market.ts`, `utils/charts.ts`)
- Custom per-instance SVG vectors (`CoinIcon`, `AssetIcon`) cover crypto assets (`BTC`, `ETH`, `SOL`, `ADA`, `LINK`, `USDT`, `USDC`, etc.) and fiat/cash ledgers (`USD`, `EUR`, `GBP`, `NGN`, `CASH`), paired with self-rendered zero-network SVG monogram `StockLogo` emblems across 46 U.S. equities.
- Native frosted-glass `LiveTickerStrip` renders real-time market pills directly from Wave's backend price feed with zero third-party embed scripts or iframes, eliminating dark-mode white flashes and watermark overlap.
- Live market metrics, dynamic FX/BTC conversion rates (`fetchLiveFxRates`, live `1 / prices.BTC.price`), and real `/api/prices/:symbol/history` snapshots replace static frontend market caps, stale prices, and `Math.random()` simulated charts.
