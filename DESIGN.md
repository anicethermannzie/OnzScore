# OnzScore — Design system

White field, deep-green ink, football drawn from above. Gold means VIP and nothing else.
This file replaces the previous dark "market terminal" direction. Step 1 (foundations) is in
place: tokens, fonts, and the `brand/` components. Screens are migrated in later steps.

Source of truth in code: `frontend/tailwind.config.ts` (utilities), `frontend/src/styles/globals.css`
(CSS variables), `frontend/src/components/brand/` (components). `src/styles/tokens.test.ts`
fails if Tailwind and the CSS variables disagree, or if a contrast promise below stops holding.

## Brand identity

- Name: **OnzScore** (the file names still say `matchwise`; do not rename them).
- Logos in `frontend/public/brand/`: `matchwise-wordmark-light.svg` (white and pale surfaces, the default
  now), `matchwise-wordmark-dark.svg` (only over dark or pitch surfaces), `matchwise-mark.svg` (compact),
  `favicon.svg`.
- The ball (`BallIcon`) is the recurring symbol: logo, navigation, and the form strip.
- Minimum sizes: horizontal logo 140 px wide, compact mark 24 px.

## Colours

| Token (Tailwind) | CSS variable | Hex | Use |
|---|---|---|---|
| `ink` | `--ink` | `#10231C` | Primary text |
| `ink-muted` | `--muted-text` | `#54645E` | Secondary text (6.25:1 on white, 5.6:1 on `#EEF4F1`) |
| `chalk` | `--chalk` | `#CFDCD4` | Separators, hairlines (Sauge; was `#E3ECE7`) |
| `pitch` | `--pitch` | `#0A4F3A` | Deep green: pitches, key figures, links, primary buttons |
| `pitch-2` | `--pitch-2` | `#0C5A43` | Mowing stripes |
| `mint` | `--mint` | `#12C892` | Accent: active tab, away win. **Fill only** (see below) |
| `gold` | `--gold` | `#C99A2E` | **VIP only.** Fills and borders |
| `gold-text` | `--gold-text` | `#85601C` | **VIP only.** Text (5.7:1 on white, 5.2:1 on `gold-bg`) |
| `gold-bg` | `--gold-bg` | `#FBF4E2` | **VIP only.** Tint |
| `loss` | `--loss` | `#E4A29C` | Defeat in the form strip (fill only) |
| (none) | `--draw` | `#EEF4F1` | Draw space, quiet fills (same as shadcn `muted`) |

App background is `#FFFFFF`. There is no dark mode (`color-scheme: light`; no `.dark` block).

### Contrast rules that follow from the numbers

- **Mint is never text on white** (2.2:1). Put ink on mint (7.6:1) or use `pitch` for green text.
- **Gold is never text** (2.6:1). Use `gold-text`. The gold button's label is `#271A04`.
- `loss` and `chalk` are fills and lines, never text.
- Body text is `ink`; secondary text is `ink-muted` or the shadcn `text-muted-foreground`, which is the same colour.

### How the existing semantic tokens were mapped

Every current screen reads shadcn variables (`--background`, `--foreground`, `--border`, `--primary` …),
so remapping them restyles the whole app at once. Choices worth knowing:

- **`muted` collision.** shadcn's `bg-muted` is a *fill*; the brand's "muted" is a *text* colour. Tailwind
  `muted` stays the fill (`#EEF4F1`) and `text-muted-foreground` stays the secondary text. The brand name for
  the same text colour is `ink-muted`.
- **`primary` is `pitch`, not `mint`.** Links and buttons need to be readable on white. `--ring` is pitch too
  (a focus ring needs 3:1; mint gives 2.2:1).
- **`up` = pitch** (home, positive), **`down` = `#B3261E`** (error, 6.5:1), **`hold` = secondary text colour**
  (draw, neutral). The old amber `hold` is gone: it read as gold, and gold is VIP.
- `vip` (the former `#f5b942`) now points at the brand gold.
- `--radius` is still 4px for existing data panels; the new radii below are separate tokens.

## Typography

- Text (`font-sans`): **Plus Jakarta Sans** (`next/font/google`, 400/500/600/700, latin + latin-ext), then the system UI font.
- Titles (`font-display`): **Fraunces**, a soft serif with an optical-size axis, then Georgia. It is for page titles (`h1`) and
  big headings only, at 24px and above. Small labels, list titles, buttons and every figure stay in Plus Jakarta Sans.
- Headings use `letter-spacing: -0.015em` and `text-wrap: balance`; the header bar title (16px) stays sans.
- **No monospace face in the interface.** Figures use Plus Jakarta Sans with `font-variant-numeric: tabular-nums`
  (scores and probabilities still align). `font-mono` and `.num` remain as class names but only add that behaviour.
- The earlier choice (system font, Inter as fallback) was replaced on 2026-11-11 at the owner's request: the system font read as too plain.
- **Weights stop at 700.** `font-extrabold` and `font-black` are pinned to 700. `-webkit-font-smoothing: antialiased`.
- Space Grotesk and JetBrains Mono are removed (font files deleted). The OG share image route ships its own
  fonts in `public/fonts/og`: that is an image, not the interface.

## Shape and depth

| Token | Value | Use |
|---|---|---|
| `rounded-hero` | 24px | Hero blocks, the pitch |
| `rounded-block` | 20px | Content blocks |
| `rounded-btn` | 14px | Buttons |
| `shadow-hero` | `0 22px 44px -28px rgba(10,79,58,.6)` | Elevated green blocks |
| `shadow-gold` | `0 20px 40px -26px rgba(133,96,28,.7)` | VIP blocks |
| `shadow-block` | `0 1px 2px rgba(16,35,28,.05), 0 12px 28px -18px rgba(16,35,28,.22)` | White blocks and cards: a hairline contact shadow plus a long soft one, tinted with the ink |
| `shadow-btn` | `0 1px 2px rgba(10,79,58,.28), 0 10px 20px -12px rgba(10,79,58,.6)` | Primary (pitch) buttons; removed while pressed |
| `shadow-phone` | `0 2px 4px rgba(16,35,28,.12), 0 34px 60px -30px rgba(10,79,58,.6)` | Phone frames on the public page |
| `shadow-top` | `0 10px 22px -16px rgba(5,40,29,.7)` | Under the 64px header |

Depth is always an offset plus a soft blur, tinted green-black, never a grey halo. Buttons step on hover (`pitch-2`) and press
down 1px; rows in a list lighten on hover. Blocks sit 16px apart. Caret and form controls take the pitch colour.

## Components (`frontend/src/components/brand/`)

| Component | What it is |
|---|---|
| `BallIcon` | The ball (viewBox 32). Props: `size`, `fill` (white), `patch`, `label`. Decorative unless `label` is set |
| `FormBall` | One match of a team's form: V (patch mint), N (`#D9E1DD`), D (`loss`), letter underneath, announced as Victoire / Nul / Défaite |
| `PitchBackground` | Top-down pitch: stripes, markings at 38% white, vignette and highlight. Takes children |
| `PitchProbability` | 88 x 30 mini pitch: home fills from the left (pitch), away from the right (mint), the draw is the middle. Three figures below, the highest in bold. `role="img"` with a spoken summary |
| `TeamCrest` | API-Football `team.logo`; falls back to a neutral shield when missing or broken. `onPitch` adds a soft drop shadow |
| `CountryFlag` | Round flag (`country.flag`), 20-22 px, ink rim at 25% |
| `GoldButton` | 52 px, radius 14, gold gradient, label `#271A04`. **VIP actions only.** A real `<button>`, or `<a>` with `href` |

## Shell (redesign v3)

Every screen, for members and visitors, sits in the same shell (`frontend/src/components/shell/`).
The public landing (`/decouvrir`) and the welcome flow keep their own chrome.

| Part | Spec |
|---|---|
| Field | Page background `field` `#F3F6F4`. Content is one column, 560px at most, centred |
| Block | White, `rounded-card` (16px), `chalk` border. One block per competition or per topic, never one per row |
| Header (`AppHeader`) | 64px, `pitch`, white text. Left: round 44px menu button (black 18 %, white rim 35 %), or a back arrow on sub-pages. Centre: page title, 17px / 600. Right: "?" (explains the screen) and the page's own button |
| Side menu (`SideMenu`) | 306px, `menu` `#F7F9F8`, dark veil behind. Closes with the cross, a veil click or Escape; focus is trapped (Radix Dialog). From 1280px it stays open as a left rail |
| Menu row | 36px tile (`tint` `#E7F0EC`, `pitch` icon), 16px label, `chalk` line under the label |
| Bottom bar (`FloatingBar`) | White, `rounded-bar` (32px), 14px from the edges, `shadow-bar`. Five 56px entries: Matchs, En direct, VIP, Favoris, Analyses. Active: `tint` tile, `pitch`, 700. VIP is the only gold entry |

Titles and "?" texts are declared per route in `shell/screens.ts`. A page can set its own title or
add a header button with `useShellHeader`.

### Match list (`components/home-screen/`)

- `ProbabilityBar`: full width, home `pitch` (white text), draw `#EEF4F1`, away `mint` (ink text), the
  figure written in each zone, halfway line and centre circle in the middle.
- Six figures under the bar: `1`, `N`, `2`, `−2,5`, `+2,5`, `BTTS`. **Always the model's probability in
  percent, never a price.** Highlighted (`tint-strong` `#E7F4EE`, `pitch`, 700): the most likely result,
  and a goal figure from 55 %.
- Free members: the goal figures are one gold padlock group linking to `/vip`.
- "Afficher les probabilités" hides the bar and the figures; the choice is kept per user
  (`stores/preferencesStore.ts`).

## Surfaces ("Sauge", whole product)

Nothing sits on pure white any more. The page canvas (`field` / `canvas`) is `#E4ECE7`; blocks, cards, the header of the
public page and the bottom bar are `surface` `#F6F9F7` (an off-white that does not glare); quiet panels and inactive pills
are `sage` `#D9E6DE`; hairlines are `chalk` / `edge` `#CFDCD4`. Ink on these is 12.8:1 or better, body text at 80 % ink 7.3:1
or better, `ink-muted` 4.9:1 at worst (on `sage`). Pitch green, mint and ink are unchanged and gold is still VIP only.
Use `bg-surface`, never `bg-white`, for a block; `--background` (shadcn, legacy pages) is still `#FFFFFF`.

## Rules for every screen

- Touch targets at least 44 px. Text contrast at least 4.5:1. Real `<button>` / `<a>`. `aria-label` on icon-only controls.
- No upper-case labels. No decorative gradients (the pitch and the VIP gold are the only ones). No emoji.
- No stack of identical cards: match lists are rows separated by a `chalk` line.
- Gold only for VIP.
- Never use betting vocabulary (no "pari", "cote", "mise", "place a bet"). A pick is a "combo" or a "pick".
- Respect `prefers-reduced-motion` (a global rule in `globals.css` shortens animations and transitions).
- Interface copy is French first, English second (`src/i18n`); component defaults are French and overridable.

## Status of the migration

Step 1 changed tokens and added components; **no screen was edited**. Some existing screens hard-code
dark-theme colours (`text-white`, `bg-white/5`, `border-white/10`, `bg-[#…]`) and need a visual pass in
later steps. Largest offenders: `PredictionWorkspace`, `ProfileWorkspace`, `WellbeingCard`, `MatchChat`,
`ReferralCard`, `MyPickPanel`, `MatchLineups`, `WhyThisPick`, `LockedMarkets`.


## Current visual direction — supersedes earlier light-surface guidance

The user-approved redesign uses neutral black and anthracite surfaces, white text,
Manrope typography, restrained OnzScore green actions and gold exclusively for VIP.
Large backgrounds must remain neutral rather than green-tinted. The actual logo
and inline wordmark share the same brand green.

The landing combines an editorial hero, real localized FR/EN app screenshots,
a right-moving gallery with pause controls, illustrated steps, clear plans and
structured installation, support and footer sections. Scroll reveals run once;
reduced-motion preferences keep content visible and disable movement.

The app workspace uses a wide desktop rail, horizontal competition navigation,
charcoal match panels, probability columns and compact mobile rows. Authentication
uses its own neutral layout with restrained green focus/hover outlines.

References: user-supplied BetMGM screenshot, Betanaliz, awesome-design-md,
taste-skill and Impeccable. These are visual references, not claims of feature parity.
Historical-odds integration research and remaining feature gaps are documented in docs/.
