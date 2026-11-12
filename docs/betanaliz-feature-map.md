# Betanaliz screenshot comparison

Reference: https://betanaliz.org/ — fifteen public application screenshots under
`assets/images/screenshot/en/01.jpeg` through `15.jpeg`, read individually.
These are visual evidence of the illustrated screens, not a specification of
Betanaliz's private algorithms or a promise of current feature parity.

## Feature mapping

| Visible reference feature | OnzScore implementation / current gap |
|---|---|
| Match result probabilities 1/N/2 | Existing prediction model and match list; retained |
| Total goals / BTTS and highlighted model choice | Existing model markets; added direct goal/BTTS selection grids to match overview when returned by the viewer's API response |
| Recent form and notable trends | Existing recent-form rows and WhyThisPick; retained |
| Match summary, statistics and lineups tabs | Existing live timeline / momentum / lineups plus new team-season statistics tab |
| Team crests, score, competition, favourite star | Existing; match header simplified to a neutral scoreboard, team names in top bar |
| Home/away records and goals per game | New season table for each team, using provider season statistics |
| Minutes when goals are scored | New count/percentage bars using the provider's season goal-minute buckets; explicitly all season matches combined, not home/away-specific |
| Most common formations | New provider formation-frequency list |
| League tables, fixtures, results | Existing competition/league pages; no new parity claim |
| Team streaks | Existing `/stats/streaks`; no new parity claim |
| BTTS and goal-range pie charts | Numerical goal statistics exist; equivalent league/team distribution charts not yet implemented |
| Top scorers, assists, venue distances, proprietary strength figure | Exact reference equivalents not implemented / not inferred from available screenshots |
| Historical outcomes at identical starting bookmaker odds | Not implemented: requires a timestamped, settled historical bookmaker-odds dataset and a declared matching method |

## Interface work completed

- Login, registration, forgot-password and reset-password now use a standalone
  branded split layout instead of the match application's sidebar and bottom bar.
- Main application uses Manrope for both interface and headings, consistent with
  the owner's preference for a restrained sans-serif.
- Match workspace and header widened to 760px on desktop; mobile remains fluid.
- Errors, missing statistics and retries remain explicit; no fabricated provider data.
- Public team-season requests shared through the existing five-minute client cache.

## Validation and limits

- ESLint and TypeScript passed for the changed components.
- Playwright exercised all four auth routes at 1440, 390 and 320px: no horizontal
  overflow or app sidebar; password reveal/hide works. No credentials submitted.
- Playwright exercised the season tab with browser-only mocked provider responses:
  both teams, timing bars, formation values and mobile layout rendered correctly.
- Test mocks are not part of application data or server responses.
- Real sign-in and production provider coverage were not verified without credentials.
- This is an incremental implementation, not full Betanaliz feature parity.
