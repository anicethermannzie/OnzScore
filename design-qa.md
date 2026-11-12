# OnzScore workspace visual review

Reference: user attachment `Screenshot 2026-11-12 011053.png` (1888 × 831), BetMGM sports workspace.

Implemented adaptation: black canvas, charcoal panels, muted gold navigation, wide desktop sidebar, horizontal competition navigation, stacked teams with three result columns, fixed selection strip and bottom navigation. Retains OnzScore branding and probability data rather than presenting bookmaker odds or deposit controls.

## Verification

- Visually inspected `workspace-desktop.png` at the reference viewport and `workspace-mobile.png` at 390 px.
- Playwright workspace checks passed at widths 1888, 1440, 1024, 768, 390 and 320: no horizontal document overflow; team search and probability toggle work.
- Browser-only fixture responses were used for reproducible populated workspace screenshots. No mock data was added to application providers.
- Four authentication routes passed layout checks at 1440, 390 and 320; password visibility toggle passed. No login was submitted.
- Team season panels and formations passed with browser-mocked provider responses; mobile had no horizontal overflow.
- ESLint for changed workspace components and TypeScript check passed.
- Returned preview browser to the real `/matches` route after removing test routes.

## Limits

This is an adaptation of the reference to the existing football analysis product, not a pixel-identical BetMGM clone. Mobile retains compact OnzScore probability bars. Provider availability and authenticated account flows are not certified by these layout checks. The fixture-specific model request for test fixture 1001 returned 503; the season statistics assertions used mocked responses. Anonymous auth refresh returned 403.
