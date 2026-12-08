# Wave — Design System & Architecture

Wave is a multi-asset investing web application for managing cryptocurrency and U.S. equities in one unified ledger. Its visual flagship is an obsidian frosted-glass interface (`data-theme="dark"`) paired with crystalline Light-glass parity across public, authentication, legal, workspace, and admin routes.

## Foundations

### Palette (`Wave/frontend/styles/tokens.css`)
- **Flagship Obsidian Palette (Dark)**: Canvas `#070A10` over an interactive oceanic wave-constellation canvas (`WaveAmbientCanvas`), isolated translucent obsidian panels `rgba(15, 19, 28, 0.90)` / raised `rgba(21, 26, 38, 0.94)` / overlay `rgba(11, 15, 23, 0.84)` with hairline borders `rgba(148, 163, 184, 0.13)`.
- **Dark ink hierarchy**: Primary `#F4F6FC`, secondary `#B9C2D6`, muted metadata `#8C96AD`.
- **Crystal Palette (Light)**: Background `#F3F6FB`, panels `rgba(255, 255, 255, 0.92)`, ink `#13151E` / `#4B5060` / `#5F6473`.
- **Accents**: Glacier cobalt `#3B82F6` / `#2563EB`, ocean cyan `#38BDF8` / `#7DD3FC`, emerald teal `#2DD496`, warning `#E5A83B`, error `#F26B7A`.

### Live Ambient Backdrop & Choreography (`WaveAmbientCanvas.tsx`, `MotionPrimitives.tsx`)
- Full-viewport high-DPI (`min(devicePixelRatio, 2)`) 2D Canvas rendering an obsidian oceanic wave horizon, precision micro-dot matrix, and interactive cursor-reactive cyan/teal/gold constellation filaments (`requestAnimationFrame` halts completely when paused or under `prefers-reduced-motion`).
- GSAP route entrance choreography (`useWorkspaceMotion`, `useLandingMotion`) uses safe `y` translate reveals without zero-opacity locks and clears inline styles on completion.

### Floating Glass Chrome, Stacking Isolation & Hoverable Scrollbars (`components.css`, `app.css`)
- Root UI layers (`#root`, `.app`, `.product-main`) sit in an explicit isolated stacking plane (`z-index: 2; isolation: isolate`) cleanly above `.wave-ambient-layer`. Content panels avoid nested `backdrop-filter` conflicts over animated canvases while sticky/fixed floating navbars (`.landing-header`, `.product-topbar`, `.product-mobile-topbar`, `.bnav`) retain frosted glass blur.
- Desktop navbar hamburger removed; clicking `.shead-logo-btn` toggles sidebar collapse/expand cleanly.
- Overlay-style `6px` WebKit scrollbars transition via `@property --wave-sb-thumb` on hover and active scroll, with Firefox fallback scoped via `@supports not selector(::-webkit-scrollbar)`.

### Authentic Asset Imagery & Live Data Integrity (`PlatformPrimitives.tsx`, `StockLogo.tsx`, `LiveTickerStrip.tsx`, `data/market.ts`, `utils/charts.ts`)
- Custom per-instance SVG vectors (`CoinIcon`, `AssetIcon`) cover crypto assets (`BTC`, `ETH`, `SOL`, `ADA`, `LINK`, `USDT`, `USDC`, etc.) and fiat/cash ledgers (`USD`, `EUR`, `GBP`, `NGN`, `CASH`), paired with contrast-backed `StockLogo` badges across 46 U.S. equities.
- Native frosted-glass `LiveTickerStrip` replaces the third-party TradingView iframe widget, eliminating dark-mode white flashes and watermark overlap.
- Live market metrics, dynamic FX/BTC conversion rates (`fetchLiveFxRates`, live `1 / prices.BTC.price`), and real `/api/prices/:symbol/history` snapshots replace static frontend market caps, stale prices, and `Math.random()` simulated charts.
