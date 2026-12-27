# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Self-directed retail investors, multi-asset portfolio builders, and platform operators/administrators using Wave on desktop browsers and mobile viewports (including touch devices and PWA/web-push enabled browsers).
- **Investors (Primary):** Track cash and crypto/equity holdings, analyze live market pricing, buy/sell crypto and paper-trade US equities, configure weekly Auto-Invest plans and price alerts, subscribe to Signal Copier strategies, deposit/withdraw funds, and review transaction history and tier rewards.
- **Operators / Admins:** Review pending deposit, withdrawal, KYC, and account deletion requests; manage member roles, bans, announcements, strategy mirroring and recovery queues, managed accounts, promotions, security events, frontend error logs, and stock refresh jobs.

## Product Purpose

Wave ("Wave Invest") brings cash balances, cryptocurrency trading, paper-traded US equities, automated weekly investing, strategy mirroring (Signal Copier), and private managed accounts into one unified investing workspace with transparent pre-trade fee previews and multi-factor security controls.

## Positioning

A calm, disciplined multi-asset investing platform where investors see exact balances, pre-confirmation fees (0.1% trade fee, 0.5% withdrawal fee; 0% fees and 12% deposit bonus at Platinum VIP), and auditable ledger history without noisy social feeds or fragmented tabs.

## Operating Context

- **Public entry & conversion:** Visitors arrive at the standalone editorial Landing page with live Wave-proxied market quotes, interactive portfolio growth chart (`1W`/`1M`/`1Y`), product overview, security highlights, platform stats, steps, member quotes, FAQ, and clear calls to action into dedicated Sign In / Create Account / Password Recovery flows.
- **Authenticated workspace:** Investors move continuously between market monitoring (native `LiveTickerStrip` ticker tape, candlestick terminal chart, 47 US stocks, 5 core crypto assets BTC/ETH/SOL/ADA/LINK), order execution, funding/withdrawals (CardVault & multi-chain Crypto deposits across 40+ coins & rotating addresses, plus 24h-locked withdrawals), portfolio allocation, and account/KYC/2FA/device-session management.
- **Theme & locale environment:** Investors use Wave across bright daylight and low-light environments (`Dark`, `Light`, and `System` modes), across 5 display currencies (`USD`, `EUR`, `GBP`, `NGN`, `BTC`) and 20 interface languages.

## Capabilities and Constraints

- **Frontend:** React 18, TypeScript, Vite, Recharts, native `LiveTickerStrip`, Cloudflare Turnstile widget, Web Push service worker (`public/sw.js`).
- **Backend API & persistence:** Express + libSQL/Turso (`Wave/backend/server.js`, `db.js`), integer-cents ledger (`cash_balance_cents`), JWT + rotating refresh tokens, TOTP 2FA + backup codes, Twilio SMS/voice OTP, Resend email verification/MFA/password reset, Cloudinary avatar uploads, Finnhub stock quotes, CoinGecko live prices.
- **Stocks scope:** Stock trading uses live Finnhub/price-cache quotes for paper trading only (explicitly noted as no brokerage execution).
- **Public vs. Auth separation (Confirmed):** Standalone Landing page paired with dedicated Sign In / Create Account / Password Recovery views (instead of embedding full registration inside the landing hero).
- **Visual scope (Confirmed):** Complete redesign of every page, layout, color palette, typography, and navigation chrome across Landing, Auth, Dashboard, Trade, Coin Detail, Stocks, Transactions, Portfolio, History, Investment Plans, Signal Copier, Account Management, Referrals, Notifications, Settings, Privacy Policy, and Admin Center while keeping all backend/API workflows, Dark/Light/System theme support, and currency/language switching intact.

## Brand Commitments

- **Product Name:** Wave (`Wave Invest`), contact domains `support@waveinvest.io` and `privacy@waveinvest.io`.
- **Existing Copy & Claims (Confirmed):** Keep all existing landing page claims (`$2.4B+` Assets represented, `99.99%` Platform uptime, `150+` Markets available, `4.9/5` Member experience) and member quotes (`Avery M.`, `Jordan L.`, `Samira K.`) unchanged.
- **Unconstrained Visual Direction (Confirmed):** Existing colors, fonts (`Plus Jakarta Sans` / `Inter`), layouts, and navigation chrome may be completely replaced.

## Evidence on Hand

- **Live API & Price Feeds:** `GET /api/prices`, `GET /api/portfolio`, `GET /api/transactions`, `GET /api/account/tier`, `GET /api/account/balance-history`, `GET /api/account/wallet-analytics`, `GET /api/strategies`, `GET /api/managed/my`, `GET /api/referrals/me`, `GET /api/auto-invest/plans`, `GET /api/price-alerts`, `GET /api/trades/deposit-methods`, `GET /api/admin/*`.
- **Frontend Source & Static Data:** `Wave/frontend/data/market.ts` (`COINS`, `fetchLiveCoinMetrics`, `fetchLiveFxRates`), `Wave/frontend/data/languages.ts` (20 languages), `Wave/frontend/components/StockLogo.tsx`, `Wave/frontend/components/LiveTickerStrip.tsx`, `Wave/frontend/components/Turnstile.tsx`.
- **Legal & Compliance Text:** Inline Terms of Service and Privacy Policy copy inside `Wave/frontend/PlatformApp.tsx`.

## Product Principles

1. **Clarity before commitment:** Every order, deposit, withdrawal, and plan activation shows exact fees, net totals, and status before execution.
2. **Continuous spatial orientation:** Navigating between markets, asset details, trading, and wallets preserves context and readable hierarchy across desktop, tablet, and mobile viewports.
3. **Calm precision over speculative noise:** Data-dense workspaces optimize for scanability, tabular numerals, and explicit state feedback rather than hype.
4. **Defense-in-depth user control:** Security controls (2FA, device session revocation, withdrawal verification, cooldowns) stay visible, understandable, and actionable.

## Accessibility & Inclusion

- WCAG AA contrast (>= 4.5:1 body text, >= 3:1 large text and UI controls) in both Dark and Light themes.
- Full keyboard navigation, visible focus indicators, semantic landmarks/controls, and reduced-motion (`prefers-reduced-motion`) support.
- Responsive layouts down to 360px mobile viewports and support for 20 languages (including RTL Arabic) and 5 display currencies.
