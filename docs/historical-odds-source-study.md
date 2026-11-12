# Historical odds source study

Checked 12 November 2026. Scope: connect a source for OnzScore's proposed
historical results at matching pre-match odds. No subscription purchased,
paid API called, or production integration enabled.

## Recommendation

Use **The Odds API for timestamped bookmaker prices**, and keep **API-Football
for fixture identities and historical final/half-time results**. Start with one
league and one completed season before importing a broad archive.

This is a recommendation based on documentation and a public sample. Football
coverage, available bookmakers and usable cohort size still need a paid pilot.
The source does not provide Betanaliz's private matching algorithm.

## Compared sources

| Source | Evidence | Decision |
|---|---|---|
| API-Football, already used by the app | Pre-match endpoint retains seven days of odds history, with coverage varying by competition/bookmaker | Keep for results and forward collection; insufficient alone for a multi-year odds backfill |
| Football-Data.co.uk CSV | Results, half-time results, bookmaker prices and closing-price columns; current site restricts intended use to private individuals, excluding commercial/automated AI products | Do not connect to commercial OnzScore without separate permission |
| The Odds API | Historical snapshots from 2020 for some competitions, later for others; 5-minute archive intervals since September 2022; paid history | Recommended initial historical odds provider |

Football-Data additionally warns that Pinnacle prices since 23 July 2025 can be
out of date. Its early pre-match columns must not be labelled true opening odds.

## Price and scope

Official pricing currently lists USD 30/month for 20,000 credits with historical
access. Free access excludes historical odds. Historical requests generally cost
10 credits per region per market; event-specific requests charge per event too.

Proposed pilot: Premier League 2025/26, Match Winner (three-way `h2h`), one
consistent bookmaker, one observation target per match, e.g. 60 minutes before
kick-off. For 380 events at 10 credits each, the odds-query component would be
3,800 credits, excluding discovery, retries, validation samples and any extra
markets. This is a planning estimate, not a complete import quote.

Use the actual returned observation timestamp. A quote 60 minutes before
kick-off is neither an opening nor a closing quote. Exact opening/closing-price
requirements would require further sampling and potentially another provider.

Do not assume every current OnzScore league has the same historical coverage.
Set an import credit ceiling and store checkpoint cursors before a paid backfill.

## Public sample inspected

Official `historical-epl.json`: snapshot `2021-10-29T23:55:00Z`, 20 events;
first event Burnley–Brentford. The first bookmaker market is `h2h_lay`, with
three outcomes; scores are absent. This confirms two integration requirements:

- Filter explicitly for three-way **`h2h` back prices**; never combine lay quotes
  and ordinary bookmaker prices.
- Join prices to independently verified results. The Odds API's ordinary scores
  endpoint exposes recently completed matches, up to three days, rather than
  supplying final scores for the full historical archive.

## Integration contract

1. Keep provider event IDs, sport/league key, home/away orientation, original team
   names, scheduled kick-off, bookmaker, market, decimal prices, requested time,
   returned snapshot time and market update time.
2. Join to API-Football fixture IDs by mapped league, validated team aliases,
   orientation and kick-off. Exclude ambiguous and unmatched events; do not
   silently choose the nearest name.
3. Retain only pre-kick-off observations. Reject live/late, incomplete, nonfinite,
   nonpositive, two-way and lay quotes. Do not substitute model-implied prices.
4. Settle against regulation-time scores, with half-time scores only when supplied.
   Never combine extra-time/shootout scores with regulation-time outcomes.
5. One observation per match/bookmaker/defined observation rule. Multiple archive
   snapshots must not turn one match into several historical observations.
6. Start with exact 1/N/2 triplets rounded to two decimal places and the same
   bookmaker, market and observation rule. Similar-price cohorts are a separately
   named mode with disclosed tolerance; never widen a cohort silently.
7. Show cohort size, period, competition, source/bookmaker and rule with the
   observed 1/N/2, over/under 2.5, BTTS and most frequent final scores. Show no
   estimate when there are no matches; make small samples explicit.
8. Future fixtures may only use earlier settled matches in their cohort. Store
   raw historical quotes separately from model predictions and the prediction ledger.

## Usage conditions

The Odds API's published terms allow retention and derived analytics in commercial
apps, while prohibiting redistribution as a standalone raw-data product. OnzScore
should expose its analysis UI, not a downloadable mirror or resale data API.

## Sources

- API-Football odds documentation: https://www.api-football.com/documentation-v3
- Football-Data intended use and reliability notices: https://football-data.co.uk/data.php
- Football-Data field definitions: https://football-data.co.uk/notes.txt
- The Odds API prices: https://the-odds-api.com/#pricing
- Historical documentation and league coverage: https://the-odds-api.com/historical-odds-data/
- API endpoints, cost and scores retention: https://the-odds-api.com/liveapi/guides/v4/
- Published terms: https://the-odds-api.com/terms-and-conditions.html
- Official sample inspected: https://public-odds-api-sample-data.s3.amazonaws.com/historical-epl.json
