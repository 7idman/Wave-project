# Wave — Design System & Architecture

Wave is a multi-asset investing web application for managing cryptocurrency and U.S. equities in one unified ledger. The product uses a predominantly light visual system across public, authentication, legal, authenticated workspace, and admin routes, with optional cohesive Dark and System themes.

## Foundations

### Palette (`Wave/frontend/styles/tokens.css`)
- **Light canvas & surfaces**: Main `#FFFFFF`, secondary `#F7F7F8`, muted/tertiary `#F0F1F3`
- **Light ink hierarchy (WCAG AA+ on light surfaces)**: Primary `#151515`, secondary `#55565C`, muted metadata `#64666F`
- **Light borders**: Subtle hairline `#E7E8EB`, strong `#D6D8DE`, form control `#C7CAD3`
- **Dark theme parity**: Canvas `#0E0F12`, secondary `#15171C`, muted `#1E2028`, primary ink `#F4F5F7`, secondary `#C1C5CF`, muted `#9297A5`
- **Restrained primary accent**: `#6258E8` (hover `#5248D8`, active `#463CC6`, soft tint `#F1F0FD`, readable text `#5046D6`)
- **Neutral primary CTA**: `#151515` on white (`#F4F5F7` in dark mode)
- **Semantic financial status**: Success `#16865A` (ink `#116A47`), Warning `#B7791F` (ink `#8A5810`), Error `#D14343` (ink `#B03030`)

### Brand Identity (`WaveLogo` in `ObservatoryIcons.tsx`)
- Precision dual-crest monochrome geometric wave mark rendered with `stroke="currentColor"`, paired with a clean `Wave` wordmark (never gradient boxes or rounded squares). Scales cleanly from `16px` favicons to desktop sidebars, mobile topbars, and auth screens.

### Typography (`Wave/frontend/styles/fonts.css`)
- Self-hosted local `Poppins` (weights 400–800, paired with `Noto Sans Arabic` for RTL layouts) for UI and headings.
- Self-hosted `IBM Plex Mono` (`font-variant-numeric: tabular-nums`) for prices, quantities, ledger amounts, timestamps, and metadata.
- All secondary descriptions and metadata use explicit high-contrast tokens (`--ink-2` / `--ink-3`) rather than opacity reduction.

### Layout, Components & CSS Layers (`components.css` + `app.css`)
- Cascade order: `@layer reset, tokens, base, components, layout, responsive`.
- Structural panels (`.surface-panel`, `.surface-panel-flush`, `.panel-header`), ruled KPI strips (`.kpi-strip` / `.kpi-cell`), `.service-intro-band` headers, native `<dialog className="wave-dialog">` modals, and `@container data-table` responsive tables (`< 620px` row cards with `data-label`) replace generic bento grids and page-specific styles.
- Mobile-first breakpoints (`420px`, `480px`, `560px`, `640px`, `768px`, `900px`, `1024px+`) with safe-area bottom navigation and accessible focus states (`prefers-reduced-motion` and `forced-colors` supported).

## Product Integrity
Backend APIs, authentication flows (2FA, Risk OTP, MFA, Turnstile, phone verification, password reset), trading/transfer math, and real platform telemetry are preserved untouched.
