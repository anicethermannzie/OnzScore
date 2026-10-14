# MatchWise design governance

**Snapshot:** 2026-10-12; repository baseline `e88bb5c93b4a11911ba9beecb9067089e72eecc3`.

## OWNER DECISION: primary authority

The owner explicitly approved the following policy in the Documentation Phase 2A task:

- [frontend/design-system/MASTER.md](../../../frontend/design-system/MASTER.md) is the **PRIMARY design authority** for MatchWise.
- The authenticated application follows its dark terminal-style system: semantic tokens, typography, data visualization and consistent components.
- Marketing pages may use controlled cinematic effects: approved imagery, subtle gradients, image masking and restrained blur. These are marketing exceptions, not authorization for arbitrary effects in the authenticated application.
- [DESIGN.md](../../../DESIGN.md) and earlier design directions remain historical references. They must not be deleted, overwritten or treated as competing current authorities.

This is an **OWNER DECISION**, not a conclusion that all current screens comply or that historical decisions can be reconstructed. The approval record is the current task; no earlier approval or signed artifact is inferred.

## VERIFIED implementation foundations

[CSS](../../../frontend/src/styles/globals.css) and [Tailwind configuration](../../../frontend/tailwind.config.ts) implement cool near-black backgrounds, teal primary, red/down and amber/hold signals, hairlines, compact radii and numeric utilities. [Root layout](../../../frontend/src/app/layout.tsx) loads local Space Grotesk and JetBrains Mono. Git commits `d79ba27` and `b5e71d6` establish terminal redesign/master-system work, not this later owner approval.

[Home route](../../../frontend/src/app/page.tsx) selects [LandingPage](../../../frontend/src/components/landing/LandingPage.tsx) for anonymous visitors and [Dashboard](../../../frontend/src/components/home/Dashboard.tsx) for authenticated users. This provides a source-backed marketing/application distinction. Authentication pages use a separate [AuthForm](../../../frontend/src/components/auth/AuthForm.tsx); their use of imagery is VERIFIED, but the classification/approval of cinematic exceptions on those mixed-purpose surfaces requires review rather than automatic permission.

## Authenticated application principles

OWNER DECISION applies the master system. Its documented principles include semantic signal colors, compact data density, flat hairline panels, mono/tabular numbers, disciplined motion and accessible meaning beyond color. Source implements focus-visible and reduced-motion rules; actual full-screen accessibility compliance is UNKNOWN without browser verification.

Future application changes should use existing semantic components/tokens, identify loading/empty/error states, preserve truthful data labels and review mobile/desktop and keyboard interactions. A model probability or model-implied price must not be described as a measured market price without supporting data; commit `3466e05` records a prior labeling correction.

## Controlled marketing exceptions

OWNER DECISION permits restrained cinematic treatments on marketing surfaces, subject to the approved brief. Use imagery/masking/gradients/blur to support content hierarchy and brand identity, with legible text, operable controls and suitable responsive/reduced-motion behavior. Permission for these categories is not blanket approval of every existing asset/effect or a waiver of accessibility/performance requirements.

VERIFIED: the current landing page uses [hero imagery](brand-and-assets.md), gradient masks and blurred color fields. Compliance with the controlled exception needs design review; browser performance, contrast and final visual approval are UNKNOWN in this phase. Do not carry these effects into authenticated screens merely for visual parity.

## Semantic token governance

The master specification governs intent; CSS/Tailwind describe implemented values. When they differ, record the discrepancy and obtain a scoped correction approval rather than silently redefining the design system around incidental code. New semantic tokens require a purpose, reusable role, contrast/accessibility review and mapping to component states. Avoid arbitrary per-page colors/radii/type scales. Preserve intentional brand artwork colors without interpreting asset-specific fills as a license for arbitrary application styling.

Token changes require an impact inventory covering shared components and data visualization. Do not change MASTER.md, source styles or assets as part of a documentation-only task. Record approved implementation changes and their verification in a later scoped change.

## Design review and change approval

Proposed review procedure implements the owner policy; it does not claim these steps were historically followed:

1. Identify the surface as authenticated application, marketing, or mixed-purpose; confirm ambiguous classifications with the owner.
2. Cite the master rules, proposed exception and actual component/route affected.
3. Present a concrete design with responsive, keyboard/focus, contrast, reduced-motion and error/empty-state checks.
4. Obtain owner/design approval for new visual direction, exceptions, factual copy changes or asset replacement. Routine implementation should remain within approved scope.
5. Verify the implemented result, record evidence and commit references, and update documentation without erasing historical rationale or asserting deployment.

Accountable long-term design reviewer and evidence-storage location are UNKNOWN; owner confirmation is required for handoff.

## Known inconsistencies for later review

- VERIFIED: root DESIGN.md includes an aerospace-inspired direction; it is historical under this decision, not a current alternative authority.
- VERIFIED: MASTER.md's broad gradient/glow bans need interpretation through the explicit marketing exception; no edit to the master has been made here.
- VERIFIED: [CustomTicketBuilder](../../../frontend/src/components/tickets/CustomTicketBuilder.tsx) and [PredictionHistory](../../../frontend/src/components/profile/PredictionHistory.tsx) contain rounded treatments differing from the terminal vocabulary. Review context before changing them.
- VERIFIED: [Wordmark](../../../frontend/src/components/common/Wordmark.tsx) has an older color/text comment while delegating to the inline BrandLogo; exported SVG wordmarks and inline typography differ. See [asset inventory](brand-and-assets.md).
- VERIFIED: a standalone [landing HeroSection](../../../frontend/src/components/landing/HeroSection.tsx) exists but is not imported by the inspected active LandingPage/home route. Do not mistake it for current route composition.
- REPORTED: [September design audit](../../../MATCHWISE-DESIGN-AUDIT.md) contains browser/axe findings; those results were not rerun here and must be reconciled with later commits.

This document resolves authority, not all implementation discrepancies. Legacy materials remain intact. No design assets, styles or components were changed.
