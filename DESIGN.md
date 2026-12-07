# Wave — Product Design Direction

Wave is a multi-asset investing product for people who want to manage cryptocurrency and U.S. equities in one account. The interface should feel like a considered financial product, not a showcase of effects.

## Art direction: The Editorial Market Desk

A precise, contemporary financial workspace: calm white or charcoal surfaces, near-black or white ink, restrained monochrome controls, clear market data, strong typography, and intentional negative space. The marketing site should explain the product in plain language. The authenticated app should make balances, positions, orders, and account actions easy to scan.

The visual reference set is:
- [Kings Car Rentals](https://kingscarrental.com/) — direct booking hierarchy, useful catalogue information, and one obvious next action. Borrow the clarity, not the car-rental styling.
- [Vercel](https://vercel.com/) — restrained monochrome, precise alignment, useful borders, quiet controls, and consistent navigation.
- [Vercel Web Interface Guidelines](https://vercel.com/design/guidelines) — optical alignment, responsive verification, accessible states, and content clarity.
- [Figma](https://www.figma.com/) — confident typography, strong product previews, visual hierarchy, and composition that feels authored.
- [Behance: Fintech Web App Dashboard](https://www.behance.net/gallery/205934585/Fintech-Web-App-Dashboard-Design) — finance-specific data hierarchy, useful allocation views, and transaction presentation.
- [Behance: Dashboard for Fintech Web App](https://www.behance.net/gallery/208732813/Dashboard-for-Fintech-web-app) — compact financial information architecture.
- [Pinterest reference: Fintech Dashboard Exploration](https://www.artofit.org/image-gallery/273312271129295420/fintech-dashboard-exploration/) — dark finance UI with balance, spending, and transaction hierarchy. Treat it as a composition reference, not a palette to copy.

## Foundations

### Colour
- Light canvas: #FFFFFF
- Light recessed surface: #F4F4F4
- Light surface: #FFFFFF
- Light primary ink: #111111
- Light secondary ink: #4B4B4B
- Light hairline: rgba(17, 17, 17, 0.10)
- Dark canvas: #090909
- Dark recessed surface: #111111
- Dark surface: #151515
- Dark primary ink: #F5F5F5
- Dark secondary ink: #C5C5C5
- Dark hairline: rgba(255, 255, 255, 0.10)
- Brand accent: monochrome ink/surface inversion
- Positive and negative market movement: semantic status colours only

Wave uses a monochrome identity. Primary actions invert against the active theme (near-black on white; white on charcoal). No green, cyan, violet, or coloured ambient lighting as brand treatments; ambient movement stays neutral and low contrast. Market status colours are reserved for financial meaning and must never become decorative brand accents.

### Typography
- Poppins is the interface and display family already bundled with the product.
- IBM Plex Mono is reserved for prices, symbols, timestamps, and other precision data.
- Headlines use sentence case, deliberate line lengths, and restrained tracking.
- Financial figures use tabular numerals.

### Shape and depth
- 9–11px control radius, 14–16px standard surface radius, 18–24px feature-panel radius. Nested surfaces use concentric radii.
- Hairline borders define structure. Use restrained, layered elevation only where it clarifies hierarchy.
- Avoid identical cards for every piece of content. Use rows, dividers, open layouts, tables, and a small number of meaningful panels.

### Layout
- Public pages: editorial left alignment, one clear hero message, a real product preview, then ordered content sections. Use genuine photography only where it adds context; never as filler.
- Workspace: stable sidebar, compact utility header, Pinterest-inspired financial hierarchy (balance and KPIs first, primary chart next, transactions and watchlists close by), real data tables, and responsive chart modules.
- Mobile: preserve the information hierarchy; stack only when necessary; use full-width controls and safe-area-aware navigation.
- Admin: information-dense but legible, with consistent table, filter, form, and action patterns.

### Interaction
- Motion should remain restrained and purposeful. Use short transitions for state changes, dialogs, and navigation, plus very slow, low-contrast neutral ambient movement behind the global page canvas and selected shared surfaces.
- Ambient layers must sit behind content, never intercept input, and remain subtle in both light and dark themes. Respect `prefers-reduced-motion` and avoid continuous motion on every individual component.
- Hover states should be quiet, tactile, and consistent. No cursor tilt, automatic floating objects, or reveal animation on every card.
- Visible focus, keyboard access, reduced-motion support, meaningful loading/empty/error states, and touch targets of at least 44px.

## Anti-patterns
- Generic bento mosaics and repeated equal-sized cards.
- Random stock photos used as decoration or unrelated AI-looking illustration assets.
- Glassmorphism on ordinary content surfaces.
- Decorative WebGL shader backgrounds.
- Purple/cyan gradients, neon glows, and excessive spectral accents.
- Pills for every button, tab, label, and container.
- Fake proof metrics, invented testimonials, or unsupported platform claims.
- Tiny uppercase labels used only as decoration.
- Flat, sharp-edged surfaces where the product needs a softer, more approachable touch.
- Motion that does not communicate a user action or data change.

## Product integrity
Visual changes must not alter API contracts, authentication, authorization, account state, order execution, deposits, withdrawals, custody, database schemas, or business rules. Preserve real data and existing actions. Never invent balances, performance, security claims, testimonials, or operational metrics.
