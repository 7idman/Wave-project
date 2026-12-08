# Wave — Design System & Architecture

Wave is a multi-asset investing web application for managing cryptocurrency and U.S. equities in one unified ledger. Its visual flagship is an obsidian frosted-glass interface (`data-theme="dark"`) paired with crystalline Light-glass parity across public, authentication, legal, workspace, and admin routes.

## Foundations

### Palette (`Wave/frontend/styles/tokens.css`)
- **Flagship Obsidian Glass (Dark)**: Canvas `#07080D` over a fixed WebGL2 fluid aurora shader (`WaveAmbientCanvas`), translucent surfaces `rgba(15, 18, 28, 0.68)`, raised `rgba(22, 26, 40, 0.82)`, overlay `rgba(13, 16, 26, 0.74)` with `backdrop-filter: blur(22px) saturate(160%)` and `inset 0 1px 0 rgba(255, 255, 255, 0.12)` highlights.
- **Dark ink hierarchy (WCAG AAA+ on glass)**: Primary `#F4F6FC`, secondary `#B9C2D6`, muted metadata `#8C96AD`.
- **Crystal Glass (Light)**: Background `#F4F6FB`, translucent panels `rgba(255, 255, 255, 0.78)`, raised `rgba(255, 255, 255, 0.92)`, ink `#13151E` / `#4B5060` / `#5F6473`.
- **Restrained primary accent**: `#746BF6` (Dark) / `#6258E8` (Light), with restrained gradient-halo active sidebar state.
- **Semantic status**: Success `#2DD496` / `#16865A`, Warning `#E5A83B` / `#B7791F`, Error `#F26B7A` / `#D14343`.

### Live Ambient Backdrop & Choreography (`WaveAmbientCanvas.tsx`, `MotionPrimitives.tsx`)
- Full-viewport WebGL2 GLSL fluid aurora shader scaled up to `min(devicePixelRatio, 2)` with pointer reactivity, aggregate 24h momentum chroma shift, tab-visibility auto-pause, `prefers-reduced-motion` static fallback, and a topbar Play/Pause motion control.
- GSAP route entrance choreography (`useWorkspaceMotion`, `useLandingMotion`) animates compositor-only `opacity` + `translateY` with `clearProps` cleanup, disabled automatically under reduced-motion or user pause.

### Floating Glass Chrome & Hoverable Scrollbars (`components.css`, `app.css`)
- Floating inset frosted-glass headers (`.landing-header`, `.product-topbar`, `.product-mobile-topbar`) and bottom dock (`.bnav`), with desktop navbar hamburger removed in favor of clicking the sidebar crest (`.shead-logo-btn`).
- Overlay-style `6px` WebKit scrollbars animated cleanly via CSS `@property --wave-sb-thumb` on hover and active scroll, with Firefox `scrollbar-width: thin` scoped inside `@supports not selector(::-webkit-scrollbar)`.

### Authentic Asset Imagery & Live Data Integrity (`PlatformPrimitives.tsx`, `StockLogo.tsx`, `LiveTickerStrip.tsx`, `data/market.ts`, `utils/charts.ts`)
- Custom per-instance SVG vectors (`CoinIcon`, `AssetIcon`) cover crypto assets (`BTC`, `ETH`, `SOL`, `ADA`, `LINK`, `USDT`, `USDC`, etc.) and fiat/cash ledgers (`USD`, `EUR`, `GBP`, `NGN`, `CASH`), paired with contrast-backed `StockLogo` badges across 46 U.S. equities.
- Native frosted-glass `LiveTickerStrip` replaces the third-party TradingView iframe widget, eliminating dark-mode white flashes and watermark overlap.
- Live market metrics, dynamic FX/BTC conversion rates (`fetchLiveFxRates`, live `1 / prices.BTC.price`), and real `/api/prices/:symbol/history` snapshots replace static frontend market caps, stale prices, and `Math.random()` simulated charts.

## Product Integrity
Backend APIs, database schemas, authentication flows (2FA, Risk OTP, MFA, Turnstile, phone verification, password reset), trading/transfer math, and admin workflows remain completely intact.
