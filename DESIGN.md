---
name: Wave
description: Wave-Tank Hydrographic Observatory design system for Wave Invest, a dual-mode multi-asset cryptocurrency and U.S. equities platform.
colors:
  brass-rule: "#c88a2e"
  brass-ink-light: "#8d5b10"
  brass-ink-dark: "#e0a749"
  signal-teal-light: "#0f766e"
  signal-teal-dark: "#2dd4bf"
  wave-logo-mint: "#36D9B0"
  wave-logo-cyan: "#38C9ED"
  wave-logo-violet: "#9790F4"
  signal-vermilion-light: "#b93829"
  signal-vermilion-dark: "#f87171"
  signal-amber-light: "#b45309"
  signal-amber-dark: "#fbbf24"
  teal-soft-light: "rgba(15, 118, 110, 0.1)"
  teal-soft-dark: "rgba(45, 212, 191, 0.12)"
  vermilion-soft-light: "rgba(185, 56, 41, 0.1)"
  vermilion-soft-dark: "rgba(248, 113, 113, 0.14)"
  brass-soft-light: "rgba(200, 138, 46, 0.14)"
  brass-soft-dark: "rgba(224, 167, 73, 0.15)"
  vellum-canvas: "#f4f0e8"
  vellum-recessed: "#eae3d5"
  vellum-surface: "#fcfaf6"
  vellum-plate: "#ffffff"
  vellum-hover: "#efe9dc"
  pelagic-ink: "#0d161a"
  pelagic-ink-hover: "#17272e"
  slate-ink-secondary: "#314047"
  slate-ink-muted: "#516168"
  ledger-muted-light: "#b0bec3"
  border-light: "rgba(13, 22, 26, 0.16)"
  border-strong-light: "rgba(13, 22, 26, 0.36)"
  pelagic-canvas-dark: "#0a1115"
  pelagic-recessed-dark: "#0e181e"
  pelagic-surface-dark: "#122026"
  pelagic-raised-dark: "#172830"
  pelagic-hover-dark: "#1c3039"
  vellum-cta-hover-dark: "#e4ddd0"
  pelagic-ink-secondary-dark: "#c0cdd1"
  pelagic-ink-muted-dark: "#8fa0a7"
  ledger-muted-dark: "#9eb0b6"
  border-dark: "rgba(244, 240, 232, 0.16)"
  border-strong-dark: "rgba(244, 240, 232, 0.36)"
typography:
  display:
    fontFamily: '"Poppins", "Noto Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "clamp(2.35rem, 1.75rem + 2.65vw, 3.85rem)"
    fontWeight: 700
    lineHeight: 1.07
    letterSpacing: "-0.03em"
  headline:
    fontFamily: '"Poppins", "Noto Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "clamp(1.7rem, 1.3rem + 1.4vw, 2.4rem)"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  title:
    fontFamily: '"Poppins", "Noto Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.26rem"
    fontWeight: 700
    letterSpacing: "-0.015em"
  body:
    fontFamily: '"Poppins", "Noto Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "normal"
  label:
    fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    fontSize: "0.74rem"
    fontWeight: 600
    letterSpacing: "0.05em"
    fontFeature: '"tnum"'
  mono:
    fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    fontSize: "1.08rem"
    fontWeight: 600
    letterSpacing: "normal"
    fontFeature: '"tnum"'
rounded:
  xs: "8px"
  sm: "10px"
  md: "14px"
  lg: "20px"
  xl: "26px"
  pill: "9999px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "20px"
  xl: "28px"
  page-gutter: "clamp(16px, 2.8vw, 40px)"
  section-y: "clamp(44px, 5vw, 72px)"
components:
  button-primary:
    backgroundColor: "{colors.pelagic-ink}"
    textColor: "{colors.vellum-canvas}"
    rounded: "{rounded.sm}"
    padding: "8px 18px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.pelagic-ink-hover}"
    textColor: "{colors.vellum-canvas}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.pelagic-ink}"
    rounded: "{rounded.sm}"
    padding: "8px 18px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.vellum-hover}"
    textColor: "{colors.pelagic-ink}"
  button-teal:
    backgroundColor: "{colors.signal-teal-light}"
    textColor: "{colors.vellum-plate}"
    rounded: "{rounded.sm}"
    padding: "8px 18px"
    height: "40px"
  button-danger:
    backgroundColor: "{colors.signal-vermilion-light}"
    textColor: "{colors.vellum-plate}"
    rounded: "{rounded.sm}"
    padding: "8px 18px"
    height: "40px"
  button-sm:
    rounded: "{rounded.sm}"
    padding: "6px 12px"
    height: "34px"
  input-field:
    backgroundColor: "{colors.vellum-plate}"
    textColor: "{colors.pelagic-ink}"
    rounded: "{rounded.md}"
    padding: "9px 14px"
    height: "44px"
  card-plate:
    backgroundColor: "{colors.vellum-surface}"
    textColor: "{colors.pelagic-ink}"
    rounded: "{rounded.md}"
    padding: "20px"
  card-stage-calculator:
    backgroundColor: "{colors.vellum-surface}"
    textColor: "{colors.pelagic-ink}"
    rounded: "{rounded.lg}"
    padding: "26px 26px 22px"
  chip-filter:
    backgroundColor: "{colors.vellum-surface}"
    textColor: "{colors.slate-ink-secondary}"
    rounded: "{rounded.pill}"
    padding: "0 15px"
    height: "36px"
  chip-filter-active:
    backgroundColor: "{colors.pelagic-ink}"
    textColor: "{colors.vellum-canvas}"
    rounded: "{rounded.pill}"
  status-pill-ok:
    backgroundColor: "{colors.teal-soft-light}"
    textColor: "{colors.signal-teal-light}"
    rounded: "{rounded.pill}"
    padding: "4px 11px"
  status-pill-warn:
    backgroundColor: "{colors.brass-soft-light}"
    textColor: "{colors.brass-ink-light}"
    rounded: "{rounded.pill}"
    padding: "4px 11px"
  status-pill-err:
    backgroundColor: "{colors.vermilion-soft-light}"
    textColor: "{colors.signal-vermilion-light}"
    rounded: "{rounded.pill}"
    padding: "4px 11px"
  switch-toggle:
    backgroundColor: "{colors.vellum-recessed}"
    rounded: "{rounded.pill}"
    padding: "2px"
    width: "46px"
    height: "26px"
  switch-toggle-active:
    backgroundColor: "{colors.signal-teal-light}"
  dialog-modal:
    backgroundColor: "{colors.vellum-surface}"
    textColor: "{colors.pelagic-ink}"
    rounded: "{rounded.lg}"
    padding: "20px"
    width: "min(520px, calc(100vw - 28px))"
  nav-sidebar-item:
    backgroundColor: "transparent"
    textColor: "{colors.slate-ink-secondary}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "40px"
  nav-sidebar-item-active:
    backgroundColor: "{colors.vellum-surface}"
    textColor: "{colors.pelagic-ink}"
    rounded: "{rounded.sm}"
  brand-lockup:
    textColor: "{colors.pelagic-ink}"
    size: "30px"
---

# Design System: Wave

## Overview

**Creative North Star: "The Wave-Tank Hydrographic Observatory"**

Wave treats retail crypto trading, paper-traded U.S. equities, recurring Auto-Invest schedules, Signal Copier strategies, and account security controls as a calibrated scientific instrument rather than a speculative social feed. Its visual grammar pairs sun-bleached Drafting Vellum in Light mode with deep Pelagic Slate in Dark mode, separating structural planes through crisp 1px keyline borders, oxidized brass caliper accents, and concentric rounded geometry rather than frosted glass blurs or decorative gradients.

The system spans three distinct but unified routes governed by a single CSS layer cascade (`@layer reset, tokens, base, shells, persuader, auth, operate, responsive`): a standalone **Persuade** Landing surface anchored by an interactive SVG Hydrographic Interference Plot and 3D Instant Order Calculator; split-ledger **Auth & Legal** views pairing a deep pelagic context column with focused form plates; and an **Operate** multi-asset workspace and Admin Center built for calm scanability across 5 display currencies and 20 languages (including RTL Arabic).

**Key Characteristics:**
- Dual-mode architectural surfaces (`Drafting Vellum` in daylight, `Pelagic Slate` in low light, plus `System` preference sync and Windows `forced-colors` fallbacks).
- Self-hosted local typography (`Poppins`, `IBM Plex Mono`, and `Noto Sans Arabic`) enforcing `tabular-nums` on every financial readout.
- Concentric rounded border-radius system (`8px`, `10px`, `14px`, `20px`, `26px`, `9999px`) where nested tab pills subtract container padding (`14px - 4px = 10px`).
- Calibrated depth strategy combining layered ambient Light shadows, Dark hairline rings with top-edge specular insets, and GPU-composited `Tilt3DSurface` + GSAP ScrollTrigger choreography gated on `prefers-reduced-motion` and fine pointer support.
- Preserved multi-stop geometric `WaveLogo` (`#36D9B0` to `#38C9ED` to `#9790F4`) paired exclusively with unified Lucide `ObservatoryIcons`.

## Colors

Wave's dual-mode palette pairs warm archival drafting paper (`vellum-*`) and deep ocean slate (`pelagic-*`) neutrals with oxidized brass calibration markers and strict directional signal inks.

### Primary
- **Brass Rule** (`brass-rule` / `#c88a2e`): Active vernier scrubber hairlines, keyboard `:focus-visible` outlines (`2.5px` solid), active sidebar left/inline-start rules (`3px`), toast accent borders, and auth split-column dividers.
- **Brass Ink Light & Dark** (`brass-ink-light` / `#8d5b10`, `brass-ink-dark` / `#e0a749`): High-contrast text variants of oxidized brass for plate index stamps, warning status pills, and inline action links.
- **Tidal Sea-Teal** (`signal-teal-light` / `#0f766e`, `signal-teal-dark` / `#2dd4bf`): Primary harmonic curve (`HydrographicPlot`), positive 24h deltas and P&L readouts, active `wave-switch` toggles, progress fills, `.btn-teal` / `.btn-action`, and `ok` status pills/alerts (paired with `teal-soft-light` / `teal-soft-dark`).
- **Preserved Brand Spectrum** (`wave-logo-mint` / `#36D9B0`, `wave-logo-cyan` / `#38C9ED`, `wave-logo-violet` / `#9790F4`): Fixed 3-stop diagonal gradient (`#36D9B0 -> #38C9ED -> #9790F4`) preserved exclusively on `WaveLogo` and subtle cyan/mint radial glare on `Tilt3DSurface` (`rgba(56, 201, 237, 0.14)` to `rgba(54, 217, 176, 0.05)`).

### Secondary
- **Coral Vermilion** (`signal-vermilion-light` / `#b93829`, `signal-vermilion-dark` / `#f87171`): Secondary equity harmonic curve, negative market deltas, invalid input borders, unread notification dots, and destructive `.btn-danger` / error status states (paired with `vermilion-soft-light` / `vermilion-soft-dark`).
- **Calibrated Amber** (`signal-amber-light` / `#b45309`, `signal-amber-dark` / `#fbbf24`): Dedicated semantic amber signal token exposed on `:root` (`--signal-amber`) for cautionary state hooks alongside `brass-soft-*` warnings.

### Neutral
- **Light Mode — Drafting Vellum**: Warm paper canvas (`vellum-canvas` / `#f4f0e8`), recessed sidebars/table headers/tab wells (`vellum-recessed` / `#eae3d5`), primary card plates (`vellum-surface` / `#fcfaf6`), raised inputs and active tabs (`vellum-plate` / `#ffffff`), hover fills (`vellum-hover` / `#efe9dc`), primary ink and light-mode CTA/ledger background (`pelagic-ink` / `#0d161a`, hover `pelagic-ink-hover` / `#17272e`), secondary/muted copy (`slate-ink-secondary` / `#314047`, `slate-ink-muted` / `#516168`, `ledger-muted-light` / `#b0bec3`), and keyline borders (`border-light` / `rgba(13, 22, 26, 0.16)`, `border-strong-light` / `rgba(13, 22, 26, 0.36)`).
- **Dark Mode — Pelagic Slate**: Abyssal background canvas (`pelagic-canvas-dark` / `#0a1115`), recessed panels/sidebars (`pelagic-recessed-dark` / `#0e181e`), card and ledger surfaces (`pelagic-surface-dark` / `#122026`), raised interactive plates/inputs (`pelagic-raised-dark` / `#172830`), hover state (`pelagic-hover-dark` / `#1c3039`), inverted primary CTA surface (`vellum-canvas` / `#f4f0e8`, hover `vellum-cta-hover-dark` / `#e4ddd0`, text `pelagic-canvas-dark` / `#0a1115`), ink ramp (`vellum-canvas`, `pelagic-ink-secondary-dark` / `#c0cdd1`, `pelagic-ink-muted-dark` / `#8fa0a7`, `ledger-muted-dark` / `#9eb0b6`), and vellum hairlines (`border-dark` / `rgba(244, 240, 232, 0.16)`, `border-strong-dark` / `rgba(244, 240, 232, 0.36)`).

### Named Rules
**The Directional Signal Rule.** Sea-teal and coral vermilion are reserved strictly for market directionality, harmonic plots, verified/error states, and explicit action confirmations—never decorative page washes or multi-color card fills.
**The Brass Caliper Rule.** Oxidized brass marks active spatial calibration across keyboard focus rings (`2.5px` solid), active navigation borders (`3px`), interactive vernier scrubbers, and split-shell divider rules.
**The Dual-Mode Parity Rule.** Light (`Drafting Vellum`) and Dark (`Pelagic Slate`) maintain identical semantic contrast tokens via `data-theme="light"`, `data-theme="dark"`, automatic `prefers-color-scheme: dark` resolution when `data-theme="system"`, and `@media (forced-colors: active)` system-color overrides.

## Typography

**Display Font:** `Poppins` (self-hosted local `@font-face` weights 400, 500, 600, 700, 800, paired with `Noto Sans Arabic` 400/600 and system sans fallback)
**Body Font:** `Poppins` (with `Noto Sans Arabic` and `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`)
**Label/Mono Font:** `IBM Plex Mono` (self-hosted local `@font-face` weights 400, 500, 600, with `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`)

**Character:** Geometric clarity meets laboratory ledger discipline—tightly tracked `Poppins` headings convey calm editorial authority while `IBM Plex Mono` enforces unwavering vertical column alignment on every price, delta, OTP code, and table header.

### Hierarchy
- **Display** (`700`, `clamp(2.35rem, 1.75rem + 2.65vw, 3.85rem)`, `1.07`, `-0.03em`): Landing hero headline (`.hero-display-title`, capped at `16ch` max line width); auth context headline (`.auth-aside-title`) scales `clamp(2rem, 1.5rem + 1.8vw, 2.95rem)` at `1.1` line-height.
- **Headline** (`700`, `clamp(1.7rem, 1.3rem + 1.4vw, 2.4rem)`, `1.15`, `-0.025em`): Landing section headers (`.section-title-serif`) and auth card headings (`.auth-heading` at `1.78rem`, `-0.025em`).
- **Title** (`700`/`600`, `1.26rem`–`1.52rem`, `-0.015em`): Survey plate titles (`.survey-plate-title` `1.26rem`/700), dialog headers (`.wave-dialog-title` `1.22rem`/700), calculator titles (`.calc-heading` `1.15rem`/700), workspace topbar/page titles (`.app-topbar-title` `1.45rem`/600, `.page-title` `1.52rem`/600), and plate titles (`.plate-title` `0.96rem`/700).
- **Body** (`400`, `1rem`, `1.55`, `normal`): Primary UI prose (`body`), hero subcopy (`clamp(0.98rem, 0.92rem + 0.25vw, 1.1rem)`, max `56ch`), section leads (`0.96rem`, max `62ch`), and FAQ answers (`0.94rem`, max `72ch`, line-height `1.6`).
- **Label** (`600`, `0.72rem`–`0.78rem`, `+0.04em`–`+0.08em`, uppercase `IBM Plex Mono`): Sticky table headers (`0.74rem`, `+0.05em`), KPI labels (`0.74rem`, `+0.04em`), sidebar section headers (`0.68rem`, `+0.08em`), plate tags (`0.72rem`, `500`), and trade desk micro-labels (`0.72rem`, `+0.05em`).
- **Mono Numeric** (`600`, `1.08rem`–`1.25rem`, `tabular-nums`, `"tnum"`): Calculator conversion readout (`1.08rem`), amount inputs (`.calc-amount-input`, `.tinp` at `1.25rem`), live spot rates, and OTP verification fields.

### Named Rules
**The Tabular Ledger Rule.** Every currency amount, share quantity, percentage move, chart tooltip, and data table cell enforces `font-variant-numeric: tabular-nums` (`"tnum"`) so streaming price updates never cause horizontal layout jitter.
**The Self-Hosted Font Rule.** All `Poppins` (latin and latin-ext, weights 400–800), `IBM Plex Mono` (400–600), and `Noto Sans Arabic` (400, 600) `.woff2` assets load locally from `/fonts/` with `font-display: swap`.

## Layout

Wave structures spatial cadence around explicit viewport sizing (`min-block-size: 100dvh`), max-width reading/workspace containers, asymmetric split grids, and logical CSS flow properties that adapt automatically between LTR and RTL (`dir="rtl"` when Arabic is active).

- **Persuade Shell & Hero Framing:** `.landing-header-inner`, `.landing-section`, and `.landing-footer-inner` cap at `1440px` with `clamp(16px, 2.8vw, 40px)` inline padding. The first-screen `.landing-hero-stage` spans `min-block-size: calc(100dvh - 65px)`, pairing a `minmax(0, 1.48fr) minmax(320px, 0.92fr)` two-column grid (`.landing-hero-grid`) above a full-width 4-cell `.stats-ledger-band` (`min(1360px, calc(100% - clamp(32px, 5.6vw, 80px)))`).
- **Auth Split Architecture:** `.auth-shell` splits `minmax(300px, 0.95fr) minmax(340px, 1.15fr)` between the dark pelagic context panel (`.auth-aside`) and the centered form bay (`.auth-main` hosting `.auth-card` at `min(460px, 100%)`). Legal documents read inside `.legal-reader` (`max-inline-size: 760px`).
- **Operate Workspace Grid:** `.app-shell` / `.app` binds a sticky `248px` sidebar (`74px` collapsed) beside a fluid main column whose `.app-content` / `.content` caps at `1320px` (`clamp(16px, 2.4vw, 28px)` padding, `20px` stack gap). Internal grids include `.kpi-grid-4` (`repeat(4, minmax(0, 1fr))`), `.plate-grid-3` / `.grid-3-col` / `.coin-stat-grid` (`repeat(3, minmax(0, 1fr))`), `.grid-2-col` / `.settings-grid` / `.admin-grid`, `.grid-main-aside` (`minmax(0, 1.55fr) minmax(300px, 1fr)`), `.tgrid` (`minmax(0, 1.35fr) minmax(300px, 1fr)`), and auto-filling `.holding-grid` (`minmax(220px, 1fr)`) / `.stock-card-grid` (`minmax(230px, 1fr)`).
- **Responsive Breakpoints & Container Queries:**
  - `@container (inline-size < 620px)` collapses `.wave-table-responsive` columns into stacked key-value cards driven by `td[data-label]::before`.
  - `@media (max-width: 1024px)` collapses multi-column grids to `1fr`, converts the 4-cell stats ledger to `2x2`, hides the desktop sidebar in favor of a slide-in drawer / `.mtop` mobile topbar and fixed 5-column bottom navigation (`.mobile-bottom-nav` / `.bnav` with `env(safe-area-inset-bottom)`), and adds `78px`–`88px` bottom clearance.
  - `@media (max-width: 720px)` swaps `.landing-nav-links` for `.mobile-menu-trigger` + `.landing-mobile-drawer` and removes `.hydro-caption-bar` left indentation.

### Named Rules
**The Logical Flow Rule.** Spacing, borders, text alignment, drawer slides, and active sidebar indicators use CSS logical properties (`inline-size`, `block-size`, `padding-inline`, `border-block-end`, `inset-inline-start`) so switching to `dir="rtl"` mirrors navigation and charts without broken offsets.

## Elevation & Depth

Wave combines continuous `1px` keyline borders with a dual-mode elevation system: crisp ambient/layered paper depth in Light mode, hairline ring isolation with top specular edge highlights in Dark mode, and hardware-accelerated 3D cursor tilt on key interactive cards.

### Shadow Vocabulary
- **Card Rest — Light** (`box-shadow: 0 0 0 1px rgba(13, 22, 26, 0.06), 0 4px 12px -2px rgba(13, 22, 26, 0.05), 0 12px 28px -8px rgba(13, 22, 26, 0.07)`): Default surface lift for `.plate`, `.plate-raised`, `.kpi-plate`, `.holding-plate`, `.survey-plate-item`, `.hero-plot-card`, `.table-wrapper`, `.gcard`, `.tchip.balance-chip`, and active mode tabs.
- **Card Hover — Light** (`box-shadow: 0 0 0 1px rgba(13, 22, 26, 0.1), 0 10px 24px -6px rgba(13, 22, 26, 0.09), 0 22px 44px -12px rgba(13, 22, 26, 0.12)`): Hover elevation for `.hero-plot-card`, `.survey-plate-item`, `.kpi-plate`, and `.holding-plate`.
- **Stage Elevation — Light** (`box-shadow: 0 0 0 1px rgba(13, 22, 26, 0.08), 0 18px 42px -12px rgba(13, 22, 26, 0.11), inset 0 1px 0 rgba(255, 255, 255, 0.85)`): Hero focal plates and overlays including `.caliper-calc-box`, `.stats-ledger-band`, `.auth-card`, `.legal-article`, `dialog.wave-dialog`, `.wave-toast`, and `.wave-error-card`.
- **Card Rest — Dark** (`box-shadow: 0 0 0 1px rgba(244, 240, 232, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.06)`): Flat hairline ring with subtle top-edge illumination replacing muddy dark-on-dark drop shadows.
- **Card Hover — Dark** (`box-shadow: 0 0 0 1px rgba(45, 212, 191, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.09), 0 18px 40px -14px rgba(0, 0, 0, 0.55)`): Sea-teal hover bezel highlight paired with deep pelagic shadow projection.
- **Stage Elevation — Dark** (`box-shadow: 0 0 0 1px rgba(244, 240, 232, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 24px 52px -18px rgba(0, 0, 0, 0.65)`): Focal dark-mode containers, dialogs, and floating toasts.

### Motion & 3D Depth Choreography
- **Observatory Curve** (`--ease-observatory: cubic-bezier(0.22, 1, 0.36, 1)`): Standard deceleration curve across buttons (`140ms`–`180ms`), inputs (`150ms`–`160ms`), switches (`160ms`–`180ms`), and sidebar/plate transitions (`140ms`–`280ms`).
- **`Tilt3DSurface` GPU Perspective**: Applies `perspective(1150px) rotateX(var(--tilt-rx, 0deg)) rotateY(var(--tilt-ry, 0deg)) translateZ(0)` updated via `requestAnimationFrame` (`0.16` active / `0.12` settle) without React state re-renders, raising `.tilt-z-lift` children by `translateZ(12px)` and projecting `.wave-tilt-glare::before` (`420px` cyan/mint radial sheen). Default `intensity` is `5.5` (hero calculator `5.2`, survey/dispatch plates `4`, hero plot `3.2`, auth card `3`).
- **Brand & Hero Ambient 3D**: Hovering `.brand-lockup` rotates `.wave-logo-mark` via `perspective(360px) rotateY(16deg) scale(1.06)`; `.hero-3d-orbit-ring` renders a tilted dashed halo (`perspective(600px) rotateX(64deg)`) cycling `waveOrbitSpin` over `22s linear infinite`.
- **GSAP ScrollTrigger + Lenis (`LandingPage.tsx`)**: Smooth wheel scrolling (`Lenis` `duration: 1.05`) coupled with `gsap.from` reveals on `.gsap-hero-reveal` (`y: 22`, `rotationX: 6`, `transformPerspective: 1100`, `0.65s`, `0.08s` stagger) and `.gsap-scroll-plate` (`y: 24`, `rotationX: 7`, `transformPerspective: 1000`, `0.58s`, `start: "top 86%"`, `once: true`, `clearProps: "transform,opacity"`).
- **Reduced Motion & Touch Bypass**: Motion shuts down automatically when `(prefers-reduced-motion: reduce)` or `(hover: none)` applies—disabling `Tilt3DSurface` JS/CSS transforms, `.wave-tilt-glare::before`, logo hover rotation, orbit spin, skeleton pulse (`wavePulse`), Lenis, and GSAP animations.

### Named Rules
**The Dark-Mode Hairline Rule.** Resting dark cards never emit heavy black blur halos; they isolate planes with `1px` vellum hairline rings and top-edge `rgba(255, 255, 255, 0.06–0.08)` specular insets, reserving deep shadow drops for hover and stage overlays.
**The Motion Gate Rule.** Every 3D perspective transform and scroll reveal operates exclusively on GPU-composited `transform`/`opacity` properties and disables completely under `prefers-reduced-motion: reduce` or coarse touch pointers.

## Shapes

Wave establishes optical coherence across instruments using a strictly stepped, concentric rounded radius ladder paired with sharp tabular borders inside charts and split-metric grids.

- **Radius Ladder:**
  - `8px` (`--radius-xs`): Skeleton shimmer rows (`.panel-loading-row`).
  - `10px` (`--radius-sm`): Action buttons (`.btn`), sidebar navigation items (`.sidebar-item`, `.sitem`), header utility controls (`.util-pill-select`, `.theme-cycle-btn`), square icon buttons (`.wave-dialog-close`, `.sb-close`, `.sb-open`), and nested segmented tabs (`calc(var(--radius-md) - 4px)` = `10px`).
  - `14px` (`--radius-md`): Standard workspace plates (`.plate`, `.plate-raised`, `.kpi-plate`, `.holding-plate`), form controls (`.input`, `.select`, `.textarea`, `.inp`, `.sel`, `.calc-field-row`, `.tiwrap`, `.tsum`), segmented track wells (`.calc-mode-tabs`, `.auth-mode-switch`, `.ttabs`), alerts (`.wave-alert`), and toasts (`.wave-toast`).
  - `20px` (`--radius-lg`): Hero focal stages (`.hero-plot-card`, `.caliper-calc-box`, `.stats-ledger-band`), showcase plates (`.survey-plate-item`), auth/legal/error cards (`.auth-card`, `.legal-article`, `.wave-error-card`), workspace `.gcard` panels, `.table-wrapper`, `.empty-state`, and `dialog.wave-dialog`.
  - `26px` (`--radius-xl`): Defined macro-shell token (`--radius-xl`) reserved for outer stage frames.
  - `9999px` (`--radius-pill`): Filter chips, segmented pills, quick-amount pills, status pills, plate tags, balance chips, sidebar badges, progress tracks, and `.wave-switch` (`999px`).
- **Circular & Instrument Exceptions:** Circular tokens (`50%`) apply to `.stock-logo`, `.coin-icon-circle`, `.av`, `.wave-switch-thumb`, `.unread-dot`, `.hero-3d-orbit-ring`, and plot legend dots. Internal `HydrographicPlot` SVG callout plates use crisp `rx="2"` instrumentation boxes, and `.auth-aside-metrics` uses an unrounded hairline grid (`1px solid var(--ledger-rule)`).

### Named Rules
**The Concentric Nesting Rule.** Controls nested inside padded containers subtract container padding from outer radius (`calc(var(--radius-md) - 4px)` = `10px` inside `14px` tab wells) so inner corners run parallel to their parent frame.

## Components

Every primitive translates the observatory palette, concentric radii, and tabular discipline into accessible HTML controls.

### Buttons
Tactile, pill-radius-free (`10px`) rectangular actions with subtle `1px` vertical lift on hover and micro-press (`scale(0.985)`) on active.
- **Shape:** Concentric small rounded corners (`10px` / `--radius-sm`), `1px solid` border.
- **Primary (`.btn-primary`):** Solid `--cta-bg` (`#0d161a` Light / `#f4f0e8` Dark) with `--cta-ink` (`#f4f0e8` Light / `#0a1115` Dark), `40px` min-height, `8px 18px` padding, `0.9rem` weight `600`.
- **Hover / Focus:** Translates `translateY(-1px)` on hover (`--cta-bg-hover`), `translateY(1px) scale(0.985)` on `:active`, `2.5px solid #c88a2e` outline with `2px` offset on `:focus-visible`, and `0.48` opacity when disabled.
- **Secondary / Ghost / Signal Variants:** `.btn-secondary` and `.btn-ghost` render transparent with `--border-strong` stroke and `--surface-hover` fill on hover; `.btn-teal` / `.btn-action` use `--signal-teal` with `#ffffff` text; `.btn-danger` uses `--signal-vermilion` with `#ffffff` text; `.btn-danger-ghost` pairs `--signal-vermilion-soft` fill with `--signal-vermilion` stroke/text. Size modifiers `.btn-sm` (`34px` height, `6px 12px` padding, `0.82rem`) and `.btn-lg` (`46px` height, `0 22px` padding, `0.96rem`) scale hit targets cleanly.

### Chips
Compact capsule selectors and paired icon-plus-label telemetry indicators.
- **Style:** Full capsule (`9999px` / `--radius-pill`), `1px solid var(--border)`, `var(--surface)` fill (or `--bg-recessed` on `.plate-tag` / `.status-pill`), `34px`–`36px` min-height on interactive `.chip` / `.filter-chip` / `.seg-tab` / `.admin-tab`, and `4px 11px` padding on `.status-pill`.
- **State:** Active/selected chips (`.filter-chip[aria-pressed="true"]`, `.seg-tab[aria-selected="true"]`, `.chip.active`, `.admin-tab.active`) invert to `--cta-bg` / `--cta-ink`. Semantic status pills (`.status-pill-ok`, `.status-pill-warn`, `.status-pill-err`) always pair tinted fills (`--signal-teal-soft`, `--brass-soft`, `--signal-vermilion-soft`) and matching borders with an icon or explicit text label—never color alone.

### Cards / Containers
Calibrated paper or pelagic instrument plates separated by continuous `1px` keylines.
- **Corner Style:** `14px` (`--radius-md`) for `.plate`, `.plate-raised`, `.kpi-plate`, `.holding-plate`, `.tsum`, and `.wave-alert`; `20px` (`--radius-lg`) for `.hero-plot-card`, `.caliper-calc-box`, `.stats-ledger-band`, `.survey-plate-item`, `.auth-card`, `.legal-article`, `.gcard`, `.table-wrapper`, and `.empty-state`.
- **Background:** `--surface` (`#fcfaf6` / `#122026`), `--surface-raised` (`#ffffff` / `#172830`) on raised plates, `--bg-recessed` (`#eae3d5` / `#0e181e`) on dashed `.empty-state` and summary panels, and `--ledger-bg` (`#0d161a` / `#122026`) on `.stats-ledger-band` and `.auth-aside`.
- **Shadow Strategy:** Light mode applies `--shadow-card` or `--shadow-stage` (`--shadow-card-hover` on interactive hover); Dark mode renders hairline rings plus top specular insets at rest and deepens shadow on hover/stage cards.
- **Border:** `1px solid var(--border)` (elevated to `var(--border-strong)` on `.plate-raised`, `.caliper-calc-box:hover`, `.stats-ledger-band`, and dashed `.empty-state`).
- **Internal Padding:** `18px` (`.kpi-plate`), `20px` (`.plate`), `22px` (`.gcard`), `26px 26px 22px` (`.caliper-calc-box`), and `28px 24px` (`.survey-plate-item`).

### Inputs / Fields
High-legibility text, numeric, select, checkbox, and switch controls sized to prevent iOS auto-zoom (`max(1rem, 1em)`).
- **Style:** `14px` (`--radius-md`), `1px solid var(--border-strong)`, `--surface-raised` background, `44px` min-height (`.input`, `.select`, `.textarea`) or `42px` (`.inp`, `.sel`), `9px 14px` padding, `tabular-nums` alignment, with `.calc-field-row` and `.tiwrap` wrapping numeric inputs beside mono currency tags (`--font-mono`, `1.25rem`, `600`).
- **Focus:** Border shifts to `var(--ink)` on `:focus`, global `:focus-visible` renders a `2.5px solid #c88a2e` outline (`2px` offset), and `.calc-field-row:focus-within` wraps the entire compound input row in the same `2.5px` brass caliper outline.
- **Error / Disabled & Binary Controls:** `:user-invalid` and `[aria-invalid="true"]` shift border stroke to `--signal-vermilion` paired with `.field-error` text; `.checkbox-row input[type="checkbox"]` uses an accessible native `18x18px` checkbox (`accent-color: var(--signal-teal)`); `.wave-switch` uses a `46x26px` `role="switch"` button whose `20x20px` circular thumb translates `20px` (`-20px` in `[dir="rtl"]`) over `--signal-teal` when `[aria-checked="true"]`.

### Navigation
Clear route separation across Persuade header, Operate sidebar, and mobile drawers/tab bars.
- **Persuade Header (`.landing-header`):** Sticky top bar (`--bg` fill, `1px solid var(--border-strong)` bottom border) aligning `.brand-lockup`, centered `.landing-nav-links` (with `2px` transparent bottom border turning `#c88a2e` on hover), theme cycle button, language/currency `<select>` pills (`36px` height, `10px` radius), Sign In / Open Account CTAs, and `<= 720px` `.landing-mobile-drawer`.
- **Operate Sidebar (`.app-sidebar` / `.sb`):** Sticky/fixed `248px` (`74px` collapsed) vertical rail on `--bg-recessed` separated by `1px solid var(--border-strong)`. Nav rows (`.sidebar-item` / `.sitem`, `40px` min-height, `10px` radius) highlight active state (`[aria-current="page"]` or `.active`) with `--surface` background, `--border-strong` outline, and an inset `3px` `#c88a2e` brass rule (`inset -3px 0 0` in RTL).
- **Mobile Treatment (`<= 1024px`):** Sidebar becomes an off-canvas drawer alongside `.mtop` header and a fixed 5-column bottom bar (`.mobile-bottom-nav` / `.bnav`) with `48px`–`54px` touch targets and safe-area bottom inset.

### Dialogs, Alerts & Responsive Tables
Native top-layer dialogs (`dialog.wave-dialog`, `20px` radius, `--shadow-stage`, `rgba(10, 17, 21, 0.62)` backdrop, `overscroll-behavior: contain` body), semantic `.wave-alert` banners (`14px` radius, ok/warn/err modifiers), fixed `.wave-toast` (`--ledger-bg` surface with `1px solid #c88a2e` border), and `.table-wrapper` (`20px` radius, `max-block-size: min(560px, 76dvh)`, sticky uppercase `IBM Plex Mono` headers) adapting below `620px` inline container width into stacked `data-label` cards.

### Signature Observatory Components
- **`WaveLogo` (`ObservatoryIcons.tsx`):** Preserved geometric W-wave SVG (`32x32` viewBox, unique `useId()` linear gradient `#36D9B0 -> #38C9ED -> #9790F4`) paired with uppercase `Poppins` `600` wordmark (`0.14em` tracking); rotates `rotateY(16deg) scale(1.06)` on lockup hover when motion is permitted.
- **`HydrographicPlot` (`HydrographicPlot.tsx`):** Interactive `820x236` SVG harmonic comparison plot rendering sea-teal (`--signal-teal`) and vermilion (`--signal-vermilion`) momentum curves over `--caliper-grid` / `--caliper-zero` axes, scrubbed by pointer or Left/Right arrow keys along a dashed `#c88a2e` vernier line with clickable asset callout badges (`rx="2"`).
- **`Tilt3DSurface` (`Tilt3DSurface.tsx`):** `requestAnimationFrame`-driven 3D tilt wrapper (`perspective(1150px)`) with `.tilt-z-lift` and `.wave-tilt-glare` sheen used on hero plot, order calculator, survey/dispatch pillars, and auth card.
- **`CoinIcon` & `StockLogo`:** Circular `50%` asset badges (`--border-strong` or coin hex border, `IBM Plex Mono` fallback initials).

## Do's and Don'ts

### Do:
- **Do** enforce `tabular-nums` (`"tnum"` / `.mono`) on every price, asset quantity, percentage delta, countdown/OTP input, and ledger table cell.
- **Do** preserve the exact 3-stop `WaveLogo` gradient (`#36D9B0 -> #38C9ED -> #9790F4`) and pair it exclusively with Lucide `ObservatoryIcons`.
- **Do** keep nested interactive pill/tab radii concentric by subtracting container padding from outer radius (`14px - 4px = 10px`).
- **Do** pair every color-coded market or account status (`status-pill-*`, `wave-alert-*`, `txStatusBadge`) with an icon or explicit text label.
- **Do** gate all `Tilt3DSurface`, orbit spin, Lenis smooth scroll, and GSAP `rotationX` choreography on `(prefers-reduced-motion: no-preference)` and fine hover pointers.
- **Do** use native `<dialog>`, native `<input type="checkbox">`, and `<button role="switch">` controls with visible `2.5px` brass `:focus-visible` outlines and CSS logical properties (`inline`, `block`) for RTL Arabic parity.

### Don't:
- **Don't** replace self-hosted `Poppins`, `IBM Plex Mono`, or `Noto Sans Arabic` `.woff2` fonts with external CDN font stylesheets or legacy `Inter` / `Plus Jakarta Sans` stacks.
- **Don't** apply `backdrop-filter` glassmorphism, neon glow halos, or decorative multi-color washes behind cards or navigation bars.
- **Don't** copy Light-mode drop shadows into Dark mode; resting dark plates use `1px` vellum hairline rings and top-edge specular insets.
- **Don't** use directional sea-teal or coral vermilion for unbranded decoration, and don't encode status (`completed` vs `pending` vs `failed`) with color alone.
- **Don't** embed full account registration forms inside the Persuade landing hero or leak raw Unicode emojis as UI icons.
