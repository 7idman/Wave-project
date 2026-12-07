# Wave — Design System & Architecture

Wave is a multi-asset investing web application for managing cryptocurrency and U.S. equities in one unified ledger. The product uses a predominantly light visual system grounded in Figma UI3, Linear, and Stripe light-mode craft across public, authentication, legal, workspace, and admin routes, with optional Dark and System themes.

## Foundations

### Palette (`Wave/frontend/styles/tokens.css`)
- **Light canvas & surfaces**: Canvas `#F8F9FB`, primary card/surface `#FFFFFF`, secondary `#F7F7F8`, muted/tertiary `#F0F1F3`
- **Light ink hierarchy (WCAG AA+ on light surfaces)**: Primary `#151515`, secondary `#52545B`, muted metadata `#60636D`
- **Light borders**: Subtle hairline `#E5E7EC`, strong `#D4D7DF`, form control `#C5C9D3`
- **Dark theme parity**: Canvas `#0B0C0F`, primary `#0E0F12`, secondary `#15171C`, muted `#1E2028`, primary ink `#F4F5F7`, secondary `#C1C5CF`, muted `#9297A5`
- **Restrained primary accent**: `#6258E8` (hover `#5248D8`, active `#463CC6`, soft tint `#F1F0FD`, readable text `#5046D6`)
- **Neutral primary CTA**: `#151515` on white (`#F4F5F7` in dark mode)
- **Semantic financial status**: Success `#16865A` (ink `#116A47`), Warning `#B7791F` (ink `#8A5810`), Error `#D14343` (ink `#B03030`)

### Brand Identity (`WaveLogo` in `ObservatoryIcons.tsx`)
- Precision dual-crest monochrome geometric wave mark rendered with `stroke="currentColor"`, paired with a clean `Wave` wordmark (never gradient boxes or rounded squares). Scales cleanly from `16px` favicons to desktop sidebars, mobile topbars, and auth screens.

### Typography (`Wave/frontend/styles/fonts.css`)
- Self-hosted local `Poppins` (weights 400–800, paired with `Noto Sans Arabic` for RTL layouts) for UI, headings, and tabular currency KPIs (`font-variant-numeric: tabular-nums`).
- Self-hosted `IBM Plex Mono` (`font-variant-numeric: tabular-nums`) reserved for ticker symbols, transaction IDs/references, referral codes, timestamps, and unit quantities.
- Consistent `font-weight: 500` across nav states prevents text width jitter (`type-hover-weight-shift`).

### Layout, Components & Chrome (`components.css` + `app.css`)
- Cascade order: `@layer reset, tokens, base, components, layout, responsive`.
- Global `@layer reset` sets `padding: 0` on bare `<button>` elements; circular avatars enforce `.avatar-frame` (`aspect-ratio: 1 / 1; flex-shrink: 0; border-radius: 50%; overflow: hidden`) and `.avatar-img` (`object-fit: cover`, inset outline).
- Desktop sidebar separates header (`.shead`), compact scrollable nav list (`.sidebar-nav-scroll`), and pinned user footer (`.sbot`), fitting navigation items cleanly without triggering a scrollbar gutter on collapsed (`72px`) rails.
- Structural panels (`.surface-panel`, `.surface-panel-flush`, `.panel-header`), ruled KPI strips (`.kpi-strip` / `.kpi-cell`), `.service-intro-band` headers, native `<dialog className="wave-dialog">` modals, and `@container data-table` responsive tables (`< 620px` row cards with `data-label`).

## Product Integrity
Backend APIs, authentication flows (2FA, Risk OTP, MFA, Turnstile, phone verification, password reset), trading/transfer math, and real platform telemetry are preserved untouched.
