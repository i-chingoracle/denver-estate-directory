# Design Brief

## Direction

Mile High Ledger — a warm, editorial directory of Denver metro estate sale services and sales, laid out like a well-set local newspaper listings page.

## Tone

Refined editorial with a grounded, local-services warmth — authoritative enough to trust with an estate, plain-spoken enough to browse on a phone in a parking lot.

## Differentiation

A printed-ledger feel: Fraunces headline serif, hairline rules, and monospaced meta lines make each listing read like a carefully typeset classified ad rather than a generic SaaS card grid.

## Color Palette

| Token      | OKLCH           | Role                                             |
| ---------- | --------------- | ------------------------------------------------ |
| background | 0.975 0.008 95  | Warm paper canvas                                |
| foreground | 0.205 0.018 155 | Near-black spruce ink for all body text          |
| card       | 0.998 0.004 95  | White listing sheets lifted off the paper        |
| primary    | 0.36 0.062 158  | Deep Colorado spruce — links, CTAs, admin chrome |
| accent     | 0.545 0.135 42  | Burnt clay — sale dates, active filter, "past"   |
| muted      | 0.945 0.012 110 | Section fills, filter bar, footer band           |

## Typography

- Display: Fraunces — page titles, listing names, section headings
- Body: General Sans — descriptions, labels, forms, buttons
- Mono: JetBrains Mono — principal ID, sale dates, location meta
- Scale: hero `text-4xl md:text-6xl font-semibold tracking-tight`, h2 `text-2xl md:text-3xl font-semibold`, label `text-xs font-semibold uppercase tracking-[0.18em]`, body `text-base`

## Elevation & Depth

Flat paper base with three deliberate shadow tiers — `shadow-subtle` for resting cards, `shadow-elevated` for hover, `shadow-lifted` for the admin form panel — plus hairline borders so listings read as stacked sheets, never as floating glass.

## Structural Zones

| Zone    | Background            | Border          | Notes                                                      |
| ------- | --------------------- | --------------- | ---------------------------------------------------------- |
| Header  | `bg-card`             | `border-b`      | Sticky, thin spruce rule, wordmark left, Admin link right  |
| Content | `bg-background`       | —               | Hero band, then alternating `bg-muted/40` listing sections |
| Footer  | `bg-muted/50`         | `border-t`      | Denver metro note, muted text, generous vertical padding   |

## Spacing & Rhythm

Sections separated by `py-16 md:py-24`; card grids `gap-6`; internal card padding `p-6`; micro-spacing in steps of 4px with `gap-2` for meta clusters and `gap-4` for form fields.

## Component Patterns

- Buttons: `rounded-md`, solid spruce primary for the main action, outline for secondary, no gradient on text
- Cards: `rounded-lg`, `bg-card`, hairline `border-border`, `shadow-subtle` → `shadow-elevated` on hover with `-translate-y-0.5`
- Badges: pill `rounded-full`, spruce for category, burnt clay for sale dates, muted outline for "Past"

## Motion

- Entrance: listing cards `animate-fade-up` staggered 40ms via inline `animationDelay`
- Hover: card lift `-translate-y-0.5` + shadow step, `transition-smooth` 300ms
- Decorative: none beyond entrance — the ledger stays calm; respect `prefers-reduced-motion`

## Constraints

- Tokens only — no raw hex, `rgb()`, or arbitrary color classes in components
- Two font families plus one mono; no third accent hue beyond spruce and clay
- Mobile-first: single column under `md`, two-up `md`, three-up `lg`
- Admin tools and the principal ID live only behind Internet Identity sign-in
- Do not design zones for visitor submissions or map views

## Signature Detail

Every listing carries a monospaced meta rail — category, neighborhood, and date typeset like a catalog line — turning browsing into reading.
