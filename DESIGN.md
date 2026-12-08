# Wave — Design System & Architecture

Wave is a multi-asset investing web application for managing cryptocurrency and U.S. equities in one unified ledger. Its visual flagship is an institutional obsidian-slate dark theme (`data-theme="dark"`) paired with clean Light parity across public, authentication, legal, workspace, and admin routes.

## Foundations

### Palette (`Wave/frontend/styles/tokens.css`)
- **Dark Flagship (Obsidian Slate)**: Background `#0B0D12`, primary card/surface `#11141C`, secondary `#141720`, raised `#171B26`, overlay `rgba(15, 18, 26, 0.84)` with subtle hairline borders `rgba(255, 255, 255, 0.085)`.
- **Dark ink hierarchy**: Primary `#F5F7FA`, secondary `#A9B1C2`, muted metadata `#838C9E`.
- **Light Mode**: Background `#F7F8FA`, surface `#FFFFFF`, secondary `#F1F3F7`, ink `#111318` / `#505562` / `#666C7A`, hairline borders `#E4E6EC`.
- **Restrained institutional accent**: `#5E6AD2` (hover `#6E7AE2`, readable link text `#9EA8F5` dark / `#4653BD` light).
- **Semantic status**: Success `#22C58B`, Warning `#E5A83B`, Error `#EF5F6B`.

### Floating Glass Chrome, Transitions & Hoverable Scrollbars (`components.css`, `app.css`, `MotionPrimitives.tsx`)
- Floating inset frosted-glass headers (`.landing-header`, `.product-topbar`, `.product-mobile-topbar`) and bottom dock (`.bnav`) with desktop navbar hamburger removed — clicking `.shead-logo-btn` toggles sidebar collapse/expand cleanly.
- Compositor-safe micro-transitions via CSS and GSAP route entrance reveals (`opacity: 0.96 -> 1, y: 8 -> 0`) with zero canvas overlay stacking blockers and full `prefers-reduced-motion` compliance.
- Overlay-style `6px` WebKit scrollbars transition smoothly via CSS `@property --wave-sb-thumb` on hover and scroll, with Firefox fallback scoped via `@supports not selector(::-webkit-scrollbar)`.

### Authentic Asset Imagery & Live Data Integrity (`PlatformPrimitives.tsx`, `StockLogo.tsx`, `LiveTickerStrip.tsx`, `data/market.ts`, `utils/charts.ts`)
- Custom per-instance SVG vectors (`CoinIcon`, `AssetIcon`) cover crypto assets (`BTC`, `ETH`, `SOL`, `ADA`, `LINK`, `USDT`, `USDC`, etc.) and fiat/cash ledgers (`USD`, `EUR`, `GBP`, `NGN`, `CASH`), paired with contrast-backed `StockLogo` badges across 46 U.S. equities.
- Native frosted-glass `LiveTickerStrip` replaces the third-party TradingView iframe widget, eliminating dark-mode white flashes and watermark overlap.
- Live market metrics, dynamic FX/BTC conversion rates (`fetchLiveFxRates`, live `1 / prices.BTC.price`), and real `/api/prices/:symbol/history` snapshots replace static frontend market caps, stale prices, and `Math.random()` simulated charts.
