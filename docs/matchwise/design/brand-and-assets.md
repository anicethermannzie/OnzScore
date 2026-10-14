# MatchWise brand and asset inventory

**Snapshot:** 2026-10-12; repository baseline `e88bb5c93b4a11911ba9beecb9067089e72eecc3`.

The inventory is **VERIFIED from asset/source files**. Use policy follows the [OWNER DECISION in design governance](design-governance.md#owner-decision-primary-authority). Asset provenance, licensing, original creators, generation tools/prompts and historical approvals are **UNKNOWN** unless separately evidenced. No assets were generated, altered or runtime-rendered in this phase.

## Existing assets and current references

| Asset / source path | VERIFIED current source usage | Evidence / limitations |
|---|---|---|
| [matchwise-wordmark-dark.svg](../../../frontend/public/brand/matchwise-wordmark-dark.svg) | No direct runtime reference found in inspected frontend source; existing DESIGN.md describes it as the dark-surface horizontal export | SVG uses teal/white text and Arial fallback typography. Documented intended use is not proof of rendering. |
| [matchwise-wordmark-light.svg](../../../frontend/public/brand/matchwise-wordmark-light.svg) | No direct runtime reference found in inspected frontend source; documented light-surface export | SVG uses deep ink/darker green with Arial fallback typography. Do not assume this matches inline component variants. |
| [matchwise-mark.svg](../../../frontend/public/brand/matchwise-mark.svg) | Root layout references it for the Apple icon | Asset exists; browser/platform rendering was not tested. |
| [favicon.svg](../../../frontend/public/brand/favicon.svg) | Root layout references icon and shortcut metadata | Source reference establishes configuration, not browser cache/installation behavior. |
| [matchwise-human-hero.png](../../../frontend/public/images/matchwise-human-hero.png) | LandingPage uses it in desktop/mobile compositions; AuthForm uses it as background imagery | Landing uses decorative empty alt/aria-hidden wrappers; AuthForm provides descriptive alt text. Responsive crops/masks are implemented, not independently visually tested here. |
| [soccer_player_hero.png](../../../frontend/public/images/soccer_player_hero.png) | No direct reference found in inspected frontend source | Preserve as an existing asset; current route use and original purpose are not established. |
| [Inline BrandLogo](../../../frontend/src/components/common/BrandLogo.tsx) | Used directly by AuthForm and through WordmarkText in Navbar/Footer and other source references | This is source-rendered SVG plus text, not the exported horizontal SVG file. |
| [Space Grotesk font](../../../frontend/src/assets/fonts/SpaceGrotesk-Variable.woff2), [JetBrains Mono font](../../../frontend/src/assets/fonts/JetBrainsMono-Variable.woff2) | Root layout loads these locally for display/UI and numeric typography | Bundled font files exist; license/provenance verification remains required. |

Usage evidence: [root layout](../../../frontend/src/app/layout.tsx), [LandingPage](../../../frontend/src/components/landing/LandingPage.tsx), [AuthForm](../../../frontend/src/components/auth/AuthForm.tsx), [Navbar](../../../frontend/src/components/layout/Navbar.tsx), [Footer](../../../frontend/src/components/layout/Footer.tsx) and [Wordmark](../../../frontend/src/components/common/Wordmark.tsx). "No direct reference found" is limited to inspected frontend source, not proof the asset was never used historically or externally.

## VERIFIED branding conventions

- The product name/metadata is MatchWise; [root layout](../../../frontend/src/app/layout.tsx) identifies ZahTech LLC in the description. Git commits `e8c0f96` and `288e108` record rebrand/hero changes.
- The inline logo combines an upward M-like path with a football motif and renders Match/Wise text. Its text uses the configured display font, while exported wordmark SVGs declare Arial. Shapes also differ; do not treat these representations as pixel-identical.
- [MASTER.md](../../../frontend/design-system/MASTER.md), [CSS tokens](../../../frontend/src/styles/globals.css) and [Tailwind configuration](../../../frontend/tailwind.config.ts) define the primary teal `#12C892`, cool near-black background `#0A0C0F` and signal vocabulary. Literal asset colors and semantic UI tokens have different maintenance roles.
- [Historical DESIGN.md](../../../DESIGN.md) records logo variants, minimum sizes and prohibited treatments. These are historical documented conventions requiring reconciliation with the current primary authority and rendered components, not independently proven design approval.
- Technical identifiers such as `betaction` persist in repository/configuration names; product branding does not authorize renaming cookie, storage, database or infrastructure identifiers. See [project context](../../../CLAUDE.md) and the [Git timeline](../history/git-timeline.md).

## Unknown provenance and review requirements

Do not describe the imagery as AI-generated, client-supplied or licensed for commercial use without supporting records. Commit presence proves that a file entered history, not ownership or permitted reuse. Before client handoff or external redistribution, obtain asset/font creator/license records, permitted modifications, attribution requirements and approved canonical exports.

OWNER DECISION permits controlled marketing imagery/effects; it does not select a new logo or approve regeneration. Auth screens are mixed-purpose surfaces whose imagery policy should be confirmed. Review contrast, crop, small-size legibility, accessible alternatives and performance in a later authorized verification task. Resolve duplicate/legacy assets by documented approval, not deletion during discovery.

## Maintenance

For approved asset changes, record the source, license, approver, replacement paths, component consumers and verification evidence. Keep export/component differences explicit and update metadata references deliberately. Avoid embedding credentials, personal data or unlicensed third-party material in assets or evidence. Preserve existing files until a scoped replacement is approved.
