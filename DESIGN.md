---
name: Wave
description: Spatial Kinetic Bento + WebGL Liquid Wave Stage design system for Wave Invest, a dual-mode multi-asset cryptocurrency and U.S. equities platform.
colors:
  wave-mint: "#36d9b0"
  wave-cyan: "#38c9ed"
  wave-violet: "#9790f4"
  accent-mint-light: "#0d9488"
  accent-mint-dark: "#36d9b0"
  accent-cyan-light: "#0284c7"
  accent-cyan-dark: "#38c9ed"
  accent-violet-light: "#6366f1"
  accent-violet-dark: "#9790f4"
  vermilion-light: "#e11d48"
  vermilion-dark: "#fb7185"
  amber-light: "#b45309"
  amber-dark: "#fbbf24"
  signal-teal-soft-light: "rgba(13, 148, 136, 0.11)"
  signal-teal-soft-dark: "rgba(54, 217, 176, 0.12)"
  signal-vermilion-soft-light: "rgba(225, 29, 72, 0.1)"
  signal-vermilion-soft-dark: "rgba(251, 113, 133, 0.14)"
  brass-soft-light: "rgba(2, 132, 199, 0.11)"
  brass-soft-dark: "rgba(56, 201, 237, 0.12)"
  alabaster-canvas-light: "#f3f5fa"
  alabaster-recessed-light: "#e6ebf4"
  alabaster-surface-light: "#ffffff"
  alabaster-glass-light: "rgba(255, 255, 255, 0.78)"
  alabaster-hover-light: "#edf1f9"
  obsidian-ink-light: "#0b1120"
  slate-ink-secondary-light: "#334155"
  slate-ink-muted-light: "#526075"
  cta-hover-light: "#1e293b"
  border-light: "rgba(15, 23, 42, 0.09)"
  border-strong-light: "rgba(15, 23, 42, 0.2)"
  ledger-bg-light: "#0c1220"
  ledger-ink: "#f8fafc"
  ledger-muted: "#94a3b8"
  ledger-rule: "rgba(248, 250, 252, 0.12)"
  obsidian-canvas-dark: "#07090e"
  obsidian-recessed-dark: "#0d111a"
  obsidian-surface-dark: "#111726"
  obsidian-glass-dark: "rgba(17, 23, 38, 0.72)"
  obsidian-raised-dark: "#172035"
  obsidian-hover-dark: "#1d2842"
  frost-ink-dark: "#f8fafc"
  frost-ink-secondary-dark: "#cbd5e1"
  frost-ink-muted-dark: "#8a99b0"
  border-dark: "rgba(248, 250, 252, 0.09)"
  border-strong-dark: "rgba(248, 250, 252, 0.22)"
  cta-hover-dark: "#52e5c0"
  cta-ink-dark: "#041611"
typography:
  display:
    fontFamily: '"Poppins", "Noto Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "clamp(2.1rem, 1.35rem + 3.2vw, 4.35rem)"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "-0.03em"
  headline:
    fontFamily: '"Poppins", "Noto Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "clamp(1.6rem, 1.25rem + 1.4vw, 2.35rem)"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  title:
    fontFamily: '"Poppins", "Noto Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.2rem"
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
    fontSize: "0.72rem"
    fontWeight: 600
    letterSpacing: "0.05em"
    fontFeature: '"tnum"'
  mono:
    fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    fontSize: "1.2rem"
    fontWeight: 600
    letterSpacing: "normal"
    fontFeature: '"tnum"'
rounded:
  xs: "10px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  pill: "9999px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  page-gutter: "clamp(14px, 3vw, 36px)"
  section-y: "clamp(36px, 4.8vw, 68px)"
components:
  button-primary:
    backgroundColor: "{colors.obsidian-ink-light}"
    textColor: "{colors.ledger-ink}"
    rounded: "{rounded.pill}"
    padding: "8px 18px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.cta-hover-light}"
    textColor: "{colors.ledger-ink}"
  button-secondary:
    backgroundColor: "{colors.alabaster-surface-light}"
    textColor: "{colors.obsidian-ink-light}"
    rounded: "{rounded.pill}"
    padding: "8px 18px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.alabaster-hover-light}"
    textColor: "{colors.obsidian-ink-light}"
  button-teal:
    backgroundColor: "{colors.accent-mint-light}"
    textColor: "{colors.cta-ink-dark}"
    rounded: "{rounded.pill}"
    padding: "8px 18px"
    height: "40px"
  button-danger:
    backgroundColor: "{colors.vermilion-light}"
    textColor: "{colors.alabaster-surface-light}"
    rounded: "{rounded.pill}"
    padding: "8px 18px"
    height: "40px"
  button-sm:
    rounded: "{rounded.pill}"
    padding: "6px 14px"
    height: "36px"
  input-field:
    backgroundColor: "{colors.alabaster-surface-light}"
    textColor: "{colors.obsidian-ink-light}"
    rounded: "{rounded.md}"
    padding: "9px 14px"
    height: "44px"
  card-plate:
    backgroundColor: "{colors.alabaster-surface-light}"
    textColor: "{colors.obsidian-ink-light}"
    rounded: "{rounded.lg}"
    padding: "20px"
  card-bento-order:
    backgroundColor: "{colors.alabaster-glass-light}"
    textColor: "{colors.obsidian-ink-light}"
    rounded: "{rounded.lg}"
    padding: "24px"
  chip-filter:
    backgroundColor: "{colors.alabaster-surface-light}"
    textColor: "{colors.slate-ink-secondary-light}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
    height: "36px"
  chip-filter-active:
    backgroundColor: "{colors.obsidian-ink-light}"
    textColor: "{colors.ledger-ink}"
    rounded: "{rounded.pill}"
  status-pill-ok:
    backgroundColor: "{colors.signal-teal-soft-light}"
    textColor: "{colors.accent-mint-light}"
    rounded: "{rounded.pill}"
    padding: "4px 11px"
  status-pill-warn:
    backgroundColor: "{colors.brass-soft-light}"
    textColor: "{colors.accent-cyan-light}"
    rounded: "{rounded.pill}"
    padding: "4px 11px"
  status-pill-err:
    backgroundColor: "{colors.signal-vermilion-soft-light}"
    textColor: "{colors.vermilion-light}"
    rounded: "{rounded.pill}"
    padding: "4px 11px"
  switch-toggle:
    backgroundColor: "{colors.alabaster-recessed-light}"
    rounded: "{rounded.pill}"
    padding: "2px"
    width: "48px"
    height: "28px"
  switch-toggle-active:
    backgroundColor: "{colors.accent-mint-light}"
  dialog-modal:
    backgroundColor: "{colors.alabaster-surface-light}"
    textColor: "{colors.obsidian-ink-light}"
    rounded: "{rounded.lg}"
    padding: "20px"
    width: "min(520px, calc(100% - 24px))"
  nav-pill-dock:
    backgroundColor: "{colors.alabaster-glass-light}"
    textColor: "{colors.obsidian-ink-light}"
    rounded: "{rounded.pill}"
    padding: "8px 12px 8px 16px"
  nav-sidebar-item:
    backgroundColor: "transparent"
    textColor: "{colors.slate-ink-secondary-light}"
    rounded: "{rounded.sm}"
    padding: "9px 12px"
    height: "40px"
  nav-sidebar-item-active:
    backgroundColor: "{colors.alabaster-surface-light}"
    textColor: "{colors.obsidian-ink-light}"
    rounded: "{rounded.sm}"
  brand-lockup:
    textColor: "{colors.obsidian-ink-light}"
    size: "28px"
---

# Design System: Wave

## Overview

**Creative North Star: "The Spatial Kinetic Bento Stage"**

Wave treats retail cryptocurrency spot trading, paper-traded U.S. equities, weekly Auto-Invest accumulators, Signal Copier sub-ledgers, and multi-factor custody controls as a spatial financial instrument rather than a generic flat SaaS template. Its visual language pairs Cosmic Obsidian (`#07090e` / `#111726` / `#172035`) in Dark mode with Alabaster Architectural Frost (`#f3f5fa` / `#ffffff` / `#e6ebf4`) in Light mode, driven by a cursor-reactive WebGL liquid wave stage (`WaveShaderCanvas`), frosted glass pill chrome (`--surface-glass` with backdrop blur), crisp rim borders, and generous concentric squircle-and-pill geometry.

The system governs three unified application surfaces through a strict CSS cascade (`@layer reset, tokens, base, shells, persuader, auth, operate, responsive`): a **Persuade** landing canvas anchored by a sticky frosted pill dock, a 3-tile asymmetric hero Bento constellation (`HydrographicPlot`, Instant Order Calculator capsule, and deep monolith telemetry cards), a pause-controlled ticker marquee, and a 12-column asymmetric Bento showcase; split-shell **Auth & Legal** views pairing a WebGL-backed Cosmic Obsidian context pane with focused form cards; and an **Operate** multi-asset workspace and Admin Center spanning 5 display currencies and 20 languages (including RTL Arabic).

**Key Characteristics:**
- Dual-mode spatial surfaces (`Cosmic Obsidian` in Dark mode, `Alabaster Frost` in Light mode, automatic `System` color-scheme resolution, and Windows `forced-colors` overrides).
- Self-hosted local typography (`Poppins` 400–800, `IBM Plex Mono` 400–600, and `Noto Sans Arabic` 400/600) with strict `tabular-nums` (`"tnum"`) across every quote, balance, and ledger row.
- Concentric rounded and capsule geometry (`10px`, `12px`, `16px`, `24px`, `32px`, `9999px`) pairing pill-shaped buttons, mode tabs, chips, and dock chrome with squircle Bento tiles and field rows.
- Layered depth choreography combining a live WebGL2/WebGL GLSL wave shader (`WaveShaderCanvas`), frosted `--surface-glass` docks/tiles, `requestAnimationFrame`-driven `Tilt3DSurface` cards, and `GSAP ScrollTrigger` + `Lenis` reveals gated on `prefers-reduced-motion` and fine hover pointers.
- Preserved 3-stop spectral `WaveLogo` (`#36d9b0` to `#38c9ed` to `#9790f4`) echoed in shader ribbons, allocation bars, and telemetry spectrum strips alongside unified Lucide `ObservatoryIcons`.

## Colors

Wave pairs Cosmic Obsidian and Alabaster Architectural Frost neutrals with a three-stop spectral accent system (`#36d9b0` mint, `#38c9ed` cyan, `#9790f4` violet) and high-contrast rose-vermilion and amber semantic signals.

### Primary
- **Spectral Mint** (`wave-mint` / `#36d9b0`, `accent-mint-light` / `#0d9488`, `accent-mint-dark` / `#36d9b0`): `WaveLogo` stop 1, dark-mode primary CTA fill (`#36d9b0` with `#041611` ink), primary harmonic curve (`HydrographicPlot`), positive market deltas and P&L readouts, active `wave-switch` toggles, active sidebar indicator bars, `.btn-teal` / `.btn-action`, and `ok` status pills/alerts (paired with `signal-teal-soft-light` / `signal-teal-soft-dark`).
- **Arctic Cyan** (`wave-cyan` / `#38c9ed`, `accent-cyan-light` / `#0284c7`, `accent-cyan-dark` / `#38c9ed`): `WaveLogo` stop 2, global `:focus-visible` outline (`2.5px` solid `--accent-brass`), secondary equity harmonic curve, hover border highlights, `.hero-3d-orbit-ring`, `.wave-tilt-glare` radial sheen, and warning/info brass-alias pills (`brass-soft-light` / `brass-soft-dark`).
- **Spectral Violet** (`wave-violet` / `#9790f4`, `accent-violet-light` / `#6366f1`, `accent-violet-dark` / `#9790f4`): `WaveLogo` stop 3, WebGL liquid ribbon third harmonic, `HydrographicPlot` dashed vernier scrubber line (`--accent-violet-dark`), and third allocation split tone (`.sim-bar-fill.tone-violet`).

### Secondary
- **Rose Vermilion** (`vermilion-light` / `#e11d48`, `vermilion-dark` / `#fb7185`): Negative 24h market deltas and P&L readouts, `:user-invalid` / `[aria-invalid="true"]` field borders, unread notification dots, and destructive `.btn-danger` / `.status-pill-err` states (paired with `signal-vermilion-soft-light` / `signal-vermilion-soft-dark`).
- **Signal Amber** (`amber-light` / `#b45309`, `amber-dark` / `#fbbf24`): Dedicated semantic warning signal (`--signal-amber`) for cautionary workspace states alongside `--accent-brass` soft washes.

### Neutral
- **Light Mode — Alabaster Frost**: Cool architectural ground (`alabaster-canvas-light` / `#f3f5fa`), recessed bays and table headers (`alabaster-recessed-light` / `#e6ebf4`), solid card surfaces (`alabaster-surface-light` / `#ffffff`), translucent frosted chrome (`alabaster-glass-light` / `rgba(255, 255, 255, 0.78)`), hover fill (`alabaster-hover-light` / `#edf1f9`), primary ink and light CTA fill (`obsidian-ink-light` / `#0b1120`, hover `cta-hover-light` / `#1e293b`), secondary/muted copy (`slate-ink-secondary-light` / `#334155`, `slate-ink-muted-light` / `#526075`), subtle keylines (`border-light` / `rgba(15, 23, 42, 0.09)`, `border-strong-light` / `rgba(15, 23, 42, 0.2)`), and deep Bento monolith counter-surfaces (`ledger-bg-light` / `#0c1220`, `ledger-ink` / `#f8fafc`, `ledger-muted` / `#94a3b8`, `ledger-rule` / `rgba(248, 250, 252, 0.12)`).
- **Dark Mode — Cosmic Obsidian**: Deep obsidian canvas (`obsidian-canvas-dark` / `#07090e`), recessed sidebar and track wells (`obsidian-recessed-dark` / `#0d111a`), Bento and ledger panels (`obsidian-surface-dark` / `#111726`), frosted glass dock/tiles (`obsidian-glass-dark` / `rgba(17, 23, 38, 0.72)`), raised interactive plates (`obsidian-raised-dark` / `#172035`), hover surface (`obsidian-hover-dark` / `#1d2842`), primary/secondary/muted inks (`frost-ink-dark` / `#f8fafc`, `frost-ink-secondary-dark` / `#cbd5e1`, `frost-ink-muted-dark` / `#8a99b0`), rim borders (`border-dark` / `rgba(248, 250, 252, 0.09)`, `border-strong-dark` / `rgba(248, 250, 252, 0.22)`), and high-luminance mint primary CTA (`wave-mint` / `#36d9b0`, hover `cta-hover-dark` / `#52e5c0`, ink `cta-ink-dark` / `#041611`).

### Named Rules
**The Spectral Continuity Rule.** Every decorative ribbon, spectrum progress bar, allocation meter, and specular hover sheen derives directly from the three `WaveLogo` stops (`#36d9b0`, `#38c9ed`, `#9790f4`) rather than introducing off-brand rainbow accents.
**The Directional Signal Rule.** Mint/teal (`--signal-teal`) and rose-vermilion (`--signal-vermilion`) carry strict directional or verification meaning on market deltas, switches, alerts, and destructive actions, while `--accent-brass` (`#0284c7` Light / `#38c9ed` Dark) handles focus calibration and interactive selection borders.
**The Dual-Mode Parity Rule.** Both `Alabaster Frost` and `Cosmic Obsidian` expose identical semantic token hooks (`--bg`, `--surface`, `--surface-glass`, `--ink`, `--cta-bg`, `--signal-teal`, `--signal-vermilion`, `--accent-brass`) via `data-theme="light"`, `data-theme="dark"`, automatic `prefers-color-scheme: dark` resolution for `System`, and `@media (forced-colors: active)` system-color mappings.

## Typography

**Display Font:** `Poppins` (self-hosted local `@font-face` weights `400`, `500`, `600`, `700`, `800` across `latin` and `latin-ext`, paired with `Noto Sans Arabic` `400`/`600` and system sans fallback)
**Body Font:** `Poppins` (with `Noto Sans Arabic` and `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`)
**Label/Mono Font:** `IBM Plex Mono` (self-hosted local `@font-face` weights `400`, `500`, `600` with `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`)

**Character:** Tightly tracked geometric `Poppins` scales cleanly from oversized Bento hero statements to crisp multi-language product controls, while `IBM Plex Mono` locks every streaming quote, conversion readout, percentage delta, and table header onto rigid tabular columns.

### Hierarchy
- **Display** (`700`, `clamp(2.1rem, 1.35rem + 3.2vw, 4.35rem)`, `1.04`, `-0.03em`): Landing hero headline (`.hero-display-title`, capped at `14ch`); `.auth-aside-title` scales `clamp(1.75rem, 1.35rem + 1.6vw, 2.75rem)` at `1.1` line-height and `-0.025em` tracking.
- **Headline** (`700`, `clamp(1.6rem, 1.25rem + 1.4vw, 2.35rem)`, `1.15`, `-0.025em`): Persuade section headings (`.section-title-display`) and Auth card headings (`.auth-heading` at `1.7rem`, `-0.025em`).
- **Title** (`700`, `0.98rem`–`1.4rem`, `-0.01em`–`-0.02em`): Workspace topbar/page titles (`.app-topbar-title`, `.page-title` at `1.4rem`, `-0.02em`), Bento card titles (`.bento-card-title` `1.2rem`, `-0.015em`), dialog titles (`.wave-dialog-title` `1.15rem`), calculator heading (`.calc-heading` `1.08rem`, `-0.015em`), and plate headers (`.plate-title` `0.98rem`, `-0.01em`).
- **Body** (`400`, `1rem`, `1.55`, `normal`): Base document copy (`body` with `text-wrap: pretty`), hero lead copy (`.hero-lead-copy` `clamp(0.98rem, 0.92rem + 0.25vw, 1.12rem)`, `max-inline-size: 52ch`), section leads (`.section-sub-lead` `0.95rem`, `max-inline-size: 62ch`), and FAQ disclosure panels (`.faq-panel` `0.92rem`, `1.6`, `max-inline-size: 68ch`).
- **Label** (`600`, `0.68rem`–`0.78rem`, `+0.04em`–`+0.08em`, `IBM Plex Mono`): Sticky table headers (`.wave-table thead th`, `.admin-table th`, `.tlab` at `0.72rem`, `+0.05em`, uppercase), KPI labels (`.kpi-label` `0.72rem`, `+0.04em`, uppercase), sidebar section markers (`.ssec` `0.68rem`, `+0.08em`, uppercase), and telemetry tags (`.plate-tag` `0.72rem`, `+0.04em`).
- **Mono Numeric** (`600`–`700`, `1.04rem`–`1.72rem`, `tabular-nums`): Order ticket inputs (`.calc-amount-input`, `.tinp` at `1.2rem`), live conversion estimates (`.calc-conversion-readout` `1.04rem`), stock card prices (`1.15rem`), and workspace KPI values (`.kpi-value` `clamp(1.25rem, 1.05rem + 0.7vw, 1.72rem)`).

### Named Rules
**The Tabular Ledger Rule.** Every asset price, share quantity, conversion estimate, percentage move, KPI figure, and data table cell enforces `font-variant-numeric: tabular-nums` (`"tnum"`) so live market updates never shift column widths.
**The Self-Hosted Font Rule.** All `Poppins` (400–800), `IBM Plex Mono` (400–600), and `Noto Sans Arabic` (400, 600) `.woff2` font files serve locally from `/fonts/` with `font-display: swap`—never external CDN font links or legacy `Inter` stacks.

## Layout

Wave follows a strict mobile-first progressive layout architecture starting at `320px`, expanding through explicit breakpoints (`480px`, `520px`, `640px`, `768px`, `900px`, `1024px+`) and container queries (`@container market-table`), while using CSS logical properties so Arabic (`dir="rtl"`) mirrors seamlessly.

- **Mobile-First Base (`320px+`):** Single-column grids (`minmax(0, 1fr)`), compact `.spatial-pill-nav` showing Logo + Open Account + Menu button, full-height `.landing-mobile-drawer` below `1024px`, off-canvas `.sb` drawer (`264px`), sticky `.mtop` header, and fixed 5-column `.bnav` bottom navigation (`54px` buttons + `42px` `.bnav-fab`) with `calc(74px + env(safe-area-inset-bottom, 0px))` bottom clearance.
- **Progressive Breakpoints (`observatory.css`):**
  - `480px+`: Reveals icon `.theme-cycle-btn` in `.spatial-pill-nav` and expands `.brand-wordmark` to `1.15rem` (`0.14em` tracking).
  - `520px+`: `.kpi-grid-4`, `.stats`, and `.admin-perms` shift to 2 columns; `.coin-stat-grid` shifts to 3 columns.
  - `640px+`: Reveals `.desktop-signin-btn` and `.theme-btn-text` in `.spatial-pill-nav`, expands `.header-cta-pill` padding (`16px` inline), and frees `.markets-toolbar` width (`auto`).
  - `768px+`: `.hero-bento-trio` shifts to 2 columns with `.bento-waveform` spanning `1 / -1`; `.figma-bento-grid`, `.grid-2-col`, `.settings-grid`, and `.admin-grid` become 2 columns (`.bento-span-12` spans `1 / -1`); `.closing-split-grid` splits `0.9fr / 1.15fr`.
  - `900px+`: `.auth-shell` opens side-by-side (`0.92fr / 1.15fr`) with `border-inline-end` divider; `.spotlight-rail` aligns horizontally so `.spotlight-card` (`flex: 0.92`) expands to `1.75` on `.is-active`.
  - `1024px+`: Persuade reveals full `.landing-nav-links` & `.desktop-util-controls` (`max-inline-size: 1360px` stage containers), `.hero-statement-bar` splits `1.35fr / 0.9fr`, `.hero-bento-trio` locks into 3 asymmetric columns (`1.38fr / 1fr / 0.85fr`), `.figma-bento-grid` activates 12 columns (`.bento-span-7` simulator + `.bento-span-5` custody stack + `.bento-span-12` panoramic copier banner), and `.bento-panoramic` lays out horizontally. Operate fixes `.sb` (`256px` / `76px` collapsed) with `.main` `margin-inline-start`, shows sticky `.topbar.product-topbar`, hides `.mtop`/`.bnav`, and unlocks 4-column `.kpi-grid-4`/`.stats`, 3-column `.grid-3-col`, `.grid-main-aside` (`1.55fr / 1fr`), `.tgrid` (`1.35fr / 1fr`), and `.coin-detail-grid` (`1.55fr / 1fr`), capping `.content` at `1320px`.
- **Container Query (`@container market-table`):** `.table-wrapper` establishes `container: market-table / inline-size` with `max-block-size: min(580px, 76dvh)`. Below `640px` inline container width, `.wave-table-responsive` hides `thead` and reflows each `tr` into stacked key-value cards rendered via `td[data-label]::before` / `th[data-label]::before`.

### Named Rules
**The Logical Flow Rule.** Widths, heights, paddings, borders, drawers, active sidebar stripes, and toggle travel use CSS logical properties (`inline-size`, `block-size`, `padding-inline`, `border-block-end`, `inset-inline-start`) so `[dir="rtl"]` mirrors the entire interface cleanly without positional regressions.
**The Touch-Target Parity Rule.** Root `--target-size` defaults to `24px` (meeting WCAG 2.5.8 minimum spacing) and upgrades to `44px` under `@media (pointer: coarse)` across all interactive buttons, selects, inputs, chips, and bottom navigation items.

## Elevation & Depth

Wave layers depth through a full-bleed WebGL shader stage, translucent frosted glass (`--surface-glass` + `backdrop-filter`), calibrated dual-mode elevation shadows, and hardware-accelerated 3D cursor tilt (`Tilt3DSurface`).

### Shadow Vocabulary
- **Card Rest — Light** (`box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.06), 0 4px 14px -2px rgba(15, 23, 42, 0.05), 0 14px 30px -10px rgba(15, 23, 42, 0.07)`): Default elevation for `.spatial-pill-nav`, `.plate`, `.kpi-plate`, `.holding-plate`, `.table-wrapper`, `.spotlight-card`, `.faq-list`, `.tchip.balance-chip`, and active mode tabs.
- **Card Hover — Light** (`box-shadow: 0 0 0 1px rgba(2, 132, 199, 0.22), 0 12px 26px -6px rgba(15, 23, 42, 0.1), 0 26px 50px -14px rgba(15, 23, 42, 0.14)`): Arctic cyan ring lift on active `.spotlight-card.is-active` and selected `.stock-card.selected`.
- **Stage Elevation — Light** (`box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.07), 0 20px 50px -14px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.9)`): Hero `.bento-tile` modules, `.auth-card`, `.legal-article`, `.landing-mobile-drawer`, `dialog.wave-dialog`, `.wave-toast`, `.wave-error-card`, and `.loading-shell`.
- **Card Rest — Dark** (`box-shadow: 0 0 0 1px rgba(248, 250, 252, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.06)`): Crisp rim ring with top-edge specular highlight replacing dark-on-dark mud.
- **Card Hover — Dark** (`box-shadow: 0 0 0 1px rgba(56, 201, 237, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 22px 48px -16px rgba(0, 0, 0, 0.7)`): Cyan bezel illumination paired with deep Cosmic Obsidian depth drop.
- **Stage Elevation — Dark** (`box-shadow: 0 0 0 1px rgba(248, 250, 252, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 28px 64px -18px rgba(0, 0, 0, 0.78)`): High-emphasis focal stage cards, dialogs, and floating toasts in Dark mode.

### Motion & 3D Depth Choreography
- **Observatory Easing (`--ease-observatory: cubic-bezier(0.22, 1, 0.36, 1)`):** Standard deceleration curve across buttons (`140ms`–`180ms`), inputs (`150ms`), switches (`160ms`–`180ms`), sidebar/drawer reveals (`180ms`–`220ms`), and spotlight card flex expansion (`260ms`).
- **WebGL Liquid Wave Stage (`WaveShaderCanvas.tsx`):** Full-bleed WebGL2 (fallback WebGL) GLSL fragment shader rendering dual interfering wave trains (`u_time`, `u_res`, lerped `u_mouse`, `u_dark`) across `#36d9b0`, `#38c9ed`, and `#9790f4` over `#07090e` (Dark) or `#f3f5fa` (Light), framed by `.hero-shader-scrim`. Caps DPR at `1.75`, pauses when off-screen (`IntersectionObserver`) or hidden, handles `webglcontextlost`, and falls back to `.wave-shader-fallback` CSS radial gradients when WebGL is absent or `prefers-reduced-motion: reduce` is set.
- **`Tilt3DSurface` GPU Perspective (`Tilt3DSurface.tsx`):** Drives `--tilt-rx`, `--tilt-ry`, `--tilt-mx`, and `--tilt-my` CSS variables via `requestAnimationFrame` (`0.16` active / `0.12` settle) on `perspective(1150px) rotateX(...) rotateY(...) translateZ(0)`, lifting `.tilt-z-lift` children (`translateZ(12px)`) and illuminating `.wave-tilt-glare::before` (`420px` cyan/mint radial sheen). Configured at `3.2` (waveform, weekly simulator), `4.5` (order ticket, KPI plates), `4.2` (custody stack), `4` (telemetry vault/pulse), `3.8` (closing CTA), `3` (auth card), and `2.4` (panoramic copier).
- **Orbital & Scroll Reveals:** `.brand-lockup:hover .wave-logo-mark` rotates `perspective(360px) rotateY(16deg) scale(1.06)`; `.hero-3d-orbit-ring` spins a tilted dashed cyan halo (`perspective(600px) rotateX(64deg)`) over `22s linear infinite`; `.ticker-track-inner` scrolls via `waveTickerMarquee` (`32s linear infinite`, pausing on hover/focus or manual Pause toggle); and `LandingPage.tsx` pairs `Lenis` (`duration: 1.0`) with `GSAP ScrollTrigger` on `.gsap-hero-reveal` (`y: 22`, `rotationX: 5`, `0.62s`) and `.gsap-scroll-plate` (`y: 24`, `rotationX: 5`, `start: "top 88%"`, `once: true`).
- **Motion & Pointer Gate:** `(prefers-reduced-motion: reduce)` and `(hover: none)` disable `Tilt3DSurface` JS/CSS transforms, `.wave-tilt-glare::before`, logo hover spin, orbit animation, skeleton pulse (`wavePulse`), `AnimatedStat` rAF ramp, marquee scroll (wraps pills statically), `WaveShaderCanvas` WebGL loop, Lenis, and GSAP animations.

### Named Rules
**The Specular Rim Rule.** Dark-mode surfaces rely on `1px` crisp frost hairlines and top-edge `rgba(255, 255, 255, 0.06–0.1)` specular insets rather than muddy ambient blur halos, while frosted glass (`--surface-glass` + `backdrop-filter`) is reserved for floating docks, top/bottom bars, Bento stage tiles, and modal overlays.
**The Motion Gate Rule.** All WebGL, 3D tilt, marquee, and scroll animations operate on GPU-composited paths and yield cleanly to `(prefers-reduced-motion: reduce)` and coarse/non-hover pointers.

## Shapes

Wave combines continuous capsule pill chrome (`9999px`) on interactive triggers and floating docks with stepped squircle geometry (`10px`–`32px`) across inputs, sub-cards, and Bento monoliths.

- **Radius Ladder:**
  - `10px` (`--radius-xs`): Skeleton shimmer rows (`.panel-loading-row`) and `.loading-preview-chart i` bars.
  - `12px` (`--radius-sm`): Sidebar nav rows (`.sitem`) and `.mobile-drawer-links a`.
  - `16px` (`--radius-md`): Form inputs (`.input`, `.select`, `.textarea`, `.inp`, `.sel`), `.calc-field-row`, `.tiwrap`, `.tsum`, `.sim-slider-panel`, `.custody-layer-card`, `.auth-aside-metrics`, `.kpi-plate`, `.stat`, `.holding-plate`, `.wave-alert`, `.product-profile-popover`, and `.admin-banner`.
  - `24px` (`--radius-lg`): Bento tiles (`.bento-tile`), workspace `.plate`, `.plate-raised`, `.gcard`, `.landing-mobile-drawer`, `dialog.wave-dialog`, `.table-wrapper`, `.empty-state`, `.wave-error-card`, `.spotlight-card`, `.faq-list`, `.auth-card`, `.legal-article`, and `.loading-shell`.
  - `32px` (`--radius-xl`): Macro outer-shell radius token defined on `:root` (`--radius-xl`).
  - `9999px` (`--radius-pill`): Floating `.spatial-pill-nav`, all `.btn` actions, `.theme-cycle-btn`, `.util-pill-select`, `.calc-mode-tabs`, `.calc-mode-tab`, `.auth-mode-switch`, `.auth-mode-btn`, `.ttabs`, `.ttab`, `.filter-chip`, `.chip`, `.seg-tab`, `.admin-tab`, `.status-pill`, `.plate-tag`, `.badge`, `.qpill`, `.ticker-pill-btn`, `.wave-toast`, `.wave-switch`, `.wave-dialog-close`, `.sb-close`/`.sb-open`/`.mmenu`, `.stock-search-wrap`, `.skip-link`, `.sim-bar-track`/`.sim-bar-fill`, `.admin-progress-track`, and `.telemetry-spectrum-bar`.
- **Circular & Instrument Exceptions:** Circular tokens (`50%`) apply to `.stock-logo`, `.coin-icon-circle`, `.av`, `.wave-switch-thumb`, `.unread-dot`, `.bnav-fab`, `.closing-logo-halo`, `.hero-3d-orbit-ring`, and plot legend dots. Internal `HydrographicPlot` SVG callout badges use pill rects (`rx="12"`), and `.auth-aside-metrics` divides its `16px`-radius frame with internal `1px` `--ledger-rule` hairlines.

### Named Rules
**The Pill-Control / Squircle-Container Rule.** Action buttons, segmented mode switches, filter chips, status pills, and floating navigation docks use full `9999px` capsule geometry inside `16px` (`--radius-md`) inputs/sub-cards and `24px` (`--radius-lg`) Bento containers so controls read distinctly from the containers holding them.

## Components

Every component binds `tokens.css` variables, `observatory.css` logical layout primitives, and WCAG-verified keyboard and touch behavior.

### Buttons
Full-pill interactive triggers (`9999px` / `--radius-pill`) with `40px` base height (`36px` `.btn-sm`, `46px` `.btn-lg`), `1px` vertical lift on hover, and micro-press (`scale(0.985)`) on active.
- **Shape:** Full capsule (`9999px` / `--radius-pill`), `1px solid` border, `touch-action: manipulation`.
- **Primary (`.btn-primary`):** `--cta-bg` (`#0b1120` Light / `#36d9b0` Dark) with `--cta-ink` (`#f8fafc` Light / `#041611` Dark), `40px` min-height, `8px 18px` padding, `0.89rem` weight `600`.
- **Hover / Focus:** Shifts to `--cta-bg-hover` (`#1e293b` Light / `#52e5c0` Dark) and translates `translateY(-1px)` on hover, `translateY(1px) scale(0.985)` on `:active`, `2.5px solid var(--accent-brass)` outline (`2px` offset) on `:focus-visible`, and `0.48` opacity when disabled.
- **Secondary / Ghost / Signal Variants:** `.btn-secondary` and `.btn-ghost` render on `var(--surface)` with `var(--border-strong)` stroke shifting to `var(--surface-hover)` and `var(--ink)` border on hover; `.btn-teal` / `.btn-action` pair `var(--signal-teal)` fill with `#041611` ink; `.btn-danger` uses `var(--signal-vermilion)` with `#ffffff` ink; `.btn-danger-ghost` pairs `--signal-vermilion-soft` fill with `--signal-vermilion` border and text.

### Chips
Capsule filters, segmented tabs, and icon-paired telemetry pills (`9999px` / `--radius-pill`).
- **Style:** `34px`–`36px` min-height (`0 14px` padding) on `.filter-chip`, `.seg-tab`, `.chip`, and `.admin-tab` with `var(--surface)` fill and `var(--border)` / `var(--border-strong)` border; `4px 11px` padding on `.status-pill` and `.plate-tag` (`IBM Plex Mono`, `0.72rem`).
- **State:** Active filters and tabs (`.filter-chip[aria-pressed="true"]`, `.seg-tab[aria-selected="true"]`, `.seg-tab.active`, `.chip.active`, `.admin-tab.active`) invert to `var(--cta-bg)` / `var(--cta-ink)`. Status pills (`.status-pill-ok`, `.status-pill-warn`, `.status-pill-err`) always pair tinted washes (`--signal-teal-soft`, `--brass-soft`, `--signal-vermilion-soft`) and matching borders with an icon or explicit text label.

### Cards / Containers
Frosted Bento tiles, solid workspace plates, and deep monolith counter-cards framed by `1px` rim borders.
- **Corner Style:** `24px` (`--radius-lg`) for `.bento-tile`, `.plate`, `.plate-raised`, `.gcard`, `.spotlight-card`, `.faq-list`, `.auth-card`, `.legal-article`, `.table-wrapper`, and `.empty-state`; `16px` (`--radius-md`) for `.kpi-plate`, `.stat`, `.holding-plate`, `.sim-slider-panel`, `.custody-layer-card`, and `.tsum`.
- **Background:** `var(--surface-glass)` with `backdrop-filter: blur(18px)` on `.bento-tile`; `var(--surface)` (`#ffffff` / `#111726`) on `.plate` and `.gcard`; `var(--surface-raised)` (`#ffffff` / `#172035`) on `.plate-raised` and `.custody-layer-card`; `var(--bg-recessed)` (`#e6ebf4` / `#0d111a`) on `.empty-state`, `.sim-slider-panel`, and `.tsum`; and `var(--ledger-bg)` (`#0c1220` Light / `#111726` Dark) on `.bento-vault-monolith` and `.auth-aside`.
- **Shadow Strategy:** `--shadow-stage` on `.bento-tile`, `.auth-card`, `.legal-article`, and `dialog.wave-dialog`; `--shadow-card` on `.plate`, `.gcard`, `.kpi-plate`, `.holding-plate`, and `.spotlight-card` (`--shadow-card-hover` on `.spotlight-card.is-active` and `.stock-card.selected`).
- **Border:** `1px solid var(--border)` (upgraded to `var(--border-strong)` on `.bento-tile`, `.plate-raised`, `.bento-vault-monolith`, `.auth-card`, `.legal-article`, and dashed `.empty-state`).
- **Internal Padding:** `18px` (`.kpi-plate`), `20px` (`.plate`, `.gcard`), `14px 16px` (`.holding-plate`), `24px` (`.spotlight-card`), `clamp(16px, 2vw, 24px)` (`.bento-tile`), and `clamp(24px, 3vw, 34px)` (`.closing-cta-monolith`).

### Inputs / Fields
Anti-zoom form controls (`max(1rem, 1em)`) sized to `44px` min-height (`44px` coarse pointer target floor) with `16px` (`--radius-md`) corners.
- **Style:** `16px` (`--radius-md`), `1px solid var(--border-strong)`, `var(--surface-raised)` background, `9px 14px` padding, `tabular-nums`, plus `.calc-field-row` and `.tiwrap` wrapping numeric inputs beside mono currency tags (`--font-mono`, `1.2rem`, `600`).
- **Focus:** Border shifts to `var(--accent-brass)` on `:focus`; global `:focus-visible` draws a `2.5px solid var(--accent-brass)` outline (`2px` offset); `.calc-field-row:focus-within` highlights the full compound row with `2.5px solid var(--accent-brass)`.
- **Error / Binary Controls:** `:user-invalid` and `[aria-invalid="true"]` turn the stroke to `var(--signal-vermilion)` beside `.field-error`; `.checkbox-row input[type="checkbox"]` uses an accessible native `20×20px` checkbox (`accent-color: var(--signal-teal)`); `.wave-switch` renders a `48×28px` `role="switch"` capsule whose `22×22px` thumb translates `20px` (`-20px` in `[dir="rtl"]`) across `var(--signal-teal)` when `[aria-checked="true"]`.

### Navigation
Floating pill dock on Persuade, split header + collapsible rail on Operate, and safe-area mobile drawers/tabs.
- **Persuade Floating Pill Dock (`.spatial-pill-nav`):** Sticky frosted pill (`9999px` radius, `var(--surface-glass)`, `backdrop-filter: blur(20px)`, `var(--border-strong)`) housing `.brand-lockup`, mobile-progressive `.theme-cycle-btn` (`480px+`), `.desktop-signin-btn` (`640px+`), `.header-cta-pill`, and `1024px+` `.landing-nav-links` (with `2px` bottom border shifting to `var(--accent-brass)` on hover) + `.desktop-util-controls` (`<select>` pills). Below `1024px`, `.mobile-menu-trigger` expands `.landing-mobile-drawer` (`24px` radius, `overscroll-behavior: contain`).
- **Operate Sidebar & Topbar (`.sb`, `.topbar.product-topbar`):** Below `1024px`, `.sb` slides in from inline-start (`264px`) alongside sticky frosted `.mtop` and fixed 5-column frosted `.bnav` (`54px` buttons + `42px` `.bnav-fab`). At `1024px+`, `.sb` locks at `256px` (`76px` `.collapsed`) on `var(--bg-recessed)` where active `.sitem` rows highlight with `var(--surface)` fill, `var(--border-strong)` stroke, and `inset 3px 0 0 var(--signal-teal)` (`inset -3px 0 0` in RTL).

### Dialogs, Alerts & Responsive Tables
Native `<dialog className="wave-dialog">` (`24px` radius, `--shadow-stage`, `rgba(7, 9, 14, 0.72)` + `blur(8px)` backdrop, `overscroll-behavior: contain`), `.wave-alert` (`16px` radius, ok/warn/err variants), pill `.wave-toast` (`9999px` radius, `--ledger-bg` surface), and container-queried `.table-wrapper` (`24px` radius, `max-block-size: min(580px, 76dvh)`, sticky uppercase mono `thead`) stacking into `data-label` cards below `640px` container width.

### Signature Observatory & WebGL Components
- **`WaveShaderCanvas` (`WaveShaderCanvas.tsx`):** Cursor-reactive WebGL2/WebGL GLSL liquid wave stage (`#36d9b0`, `#38c9ed`, `#9790f4`) backing `.spatial-hero-stage` and `.auth-aside`, with automatic `IntersectionObserver` pause, `webglcontextlost` recovery, and `.wave-shader-fallback` CSS gradient fallback under `prefers-reduced-motion: reduce`.
- **`WaveLogo` (`ObservatoryIcons.tsx`):** Preserved geometric W-wave SVG (`32×32` viewBox, unique `useId()` linear gradient `#36D9B0 -> #38C9ED -> #9790F4`) paired with `Poppins` uppercase `WAVE` wordmark (`0.12em`–`0.14em` tracking) and `360px` perspective hover tilt.
- **`HydrographicPlot` (`HydrographicPlot.tsx`):** Interactive `820×236` SVG harmonic sweep (`--signal-teal` crypto vs `--accent-brass` equities over `--caliper-grid` / `--caliper-zero` axes and `--accent-violet-dark` dashed vernier line) scrubbed by pointer or Left/Right arrow keys (`±15°`) with clickable `rx="12"` asset callout pills.
- **`Tilt3DSurface` (`Tilt3DSurface.tsx`):** GPU-composited rAF 3D tilt container (`perspective(1150px)`) with `.tilt-z-lift` and `.wave-tilt-glare` sheen gated on fine hover pointers and reduced-motion preferences.
- **Ticker Marquee Pause Control (`LandingPage.tsx`):** Accessible WCAG 2.2.2 Pause/Play toggle (`.ticker-pause-btn`) intentionally omitting `aria-pressed` while toggling `aria-label` between `"Pause live ticker stream"` and `"Play live ticker stream"` so screen readers never announce conflicting pressed states.

## Do's and Don'ts

### Do:
- **Do** enforce `tabular-nums` (`"tnum"` / `.mono`) on every price, asset quantity, conversion estimate, KPI readout, and table cell.
- **Do** preserve the 3-stop `WaveLogo` spectrum (`#36d9b0 -> #38c9ed -> #9790f4`) across the logo, `WaveShaderCanvas`, allocation meters, and `ObservatoryIcons` pairings.
- **Do** pair `9999px` pill triggers and segmented controls cleanly inside `16px` (`--radius-md`) input wells and `24px` (`--radius-lg`) Bento tiles.
- **Do** keep ticker Pause/Play controls free of `aria-pressed` when both label and icon toggle, and pause marquee motion on hover, focus-within, and `prefers-reduced-motion: reduce`.
- **Do** gate `WaveShaderCanvas` WebGL frames, `Tilt3DSurface`, `.hero-3d-orbit-ring`, Lenis smooth scroll, and GSAP `rotationX` choreography on `(prefers-reduced-motion: no-preference)` and fine hover pointers (`(hover: hover) and (pointer: fine)`).
- **Do** build mobile-first from `320px` upward using CSS logical properties (`inline`, `block`), `@container market-table (inline-size < 640px)`, coarse-pointer `44px` targets (`--target-size`), and `@media (forced-colors: active)` fallbacks.

### Don't:
- **Don't** introduce off-palette warm-paper, sepia, or hardcoded hex surface overrides outside `tokens.css`; resolve all colors through Cosmic Obsidian and Alabaster Frost semantic variables.
- **Don't** replace self-hosted `Poppins`, `IBM Plex Mono`, or `Noto Sans Arabic` `.woff2` assets with external CDN font stylesheets or legacy `Inter` / `Plus Jakarta Sans` stacks.
- **Don't** apply Light-mode drop shadows to resting Dark-mode cards; resting Cosmic Obsidian surfaces use `1px` rim borders (`--border`) and top-edge `rgba(255, 255, 255, 0.06–0.08)` specular insets.
- **Don't** encode status (`completed`, `pending`, `failed`, or 24h price moves) with color alone—always pair `.status-pill-*` and `.wave-alert-*` with an icon or explicit label.
- **Don't** embed full account registration forms inside the Persuade hero Bento stage or ship raw Unicode emojis as UI icons.
