# Landing review — 11 November 2026

Target: redesign-v3, http://localhost:3100/ (public landing).

References explicitly requested: anicethermannzie/taste-skill,
anicethermannzie/impeccable, anicethermannzie/playwright-cli on GitHub.
Read their skill instructions and design references. Implementation stays in the
existing Next.js/Tailwind stack and preserves the Sauge brand tokens.

## Changes

- Short bilingual hero, Fraunces display hierarchy, open editorial composition.
- Existing real product captures at larger readable sizes; removed repetitive phone cards.
- Alternating feature compositions and a full-width probability explanation.
- Clear steps, pricing, installation/support, and closing action.
- Native language buttons with aria-pressed, skip link, focus and reduced-motion states.
- Isolated preview cache using ONZSCORE_DEV_DIST_DIR=.next-premium, port 3100.

## Evidence

- Playwright CLI rendered French at 1440x900, 1024x768, 820x1180, 768x1024,
  390x844, and 320x780: no document overflow, broken images, or missing anchors.
- French/English switching and steps/plans anchor navigation exercised successfully.
- Desktop, 390px and 320px screenshots visually inspected.
- Independent review found two issues: the home probability segment blended into
  the dark ground; language controls declared radio semantics without radio keyboard handling.
  Both fixed, recaptured, and scored resolved by the reviewer.
- ESLint, TypeScript, and diff whitespace checks pass.
- Final local route responds HTTP 200.

## Limits

- Impeccable's context engine could not initialize its user cache; read project
  context and skill references directly instead.
- Taste Skill's separate browser gate did not complete. Its report lists the
  browser checks as not checked; the hung run was stopped. No Taste gate pass is claimed.
  The successful browser evidence above comes from Playwright CLI.
- An anonymous auth-refresh request returns HTTP 403. The landing still renders;
  authenticated flows and backend behavior were outside this design pass.
- No invented statistics, testimonials, customer logos, or generated photographs.
  Product screenshots are pre-existing project assets, not live match information.

Screenshots are in the workspace root: premium-fr-hero.png, premium-fr-1440.png,
premium-fr-390.png, premium-fr-320.png. The capture script is .design-check-premium.js.
