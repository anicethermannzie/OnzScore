import { describe, expect, it } from 'vitest';
import { toBookmakerPrices } from './bookOdds';

const response = [{
  bookmakers: [
    { name: 'NoMatchWinner', bets: [{ name: 'Both Teams Score', values: [{ value: 'Yes', odd: '1.50' }] }] },
    {
      name: 'Bet365',
      bets: [
        { name: 'Match Winner', values: [{ value: 'Home', odd: '1.65' }, { value: 'Draw', odd: '3.80' }, { value: 'Away', odd: '5.25' }] },
        { name: 'Goals Over/Under', values: [{ value: 'Over 2.5', odd: '1.90' }, { value: 'Under 2.5', odd: '1.90' }, { value: 'Over 4.5', odd: '6.00' }] },
        { name: 'Double Chance', values: [{ value: 'Home/Draw', odd: '1.15' }] },
        { name: 'Both Teams Score', values: [{ value: 'Yes', odd: '1.80' }, { value: 'No', odd: 'bad' }] },
        { name: 'HT/FT Double', values: [{ value: 'Home/Draw', odd: '15.00' }] },
        { name: 'Results/Both Teams Score', values: [{ value: 'Home/Yes', odd: '3.40' }] },
        { name: 'Home/Away', values: [{ value: 'Home', odd: '1.22' }] },
        { name: 'Corners 1x2', values: [{ value: 'Home', odd: '1.70' }] },
      ],
    },
  ],
}];

describe('toBookmakerPrices', () => {
  it('maps the bookmaker prices onto the model option keys', () => {
    const book = toBookmakerPrices(response);
    expect(book?.bookmaker).toBe('Bet365');
    expect(book?.prices).toEqual({
      home_win: 1.65, draw: 3.8, away_win: 5.25,
      over_2_5: 1.9, under_2_5: 1.9,
      dc_1x: 1.15, btts_yes: 1.8, htft_home_draw: 15, btts_yes_home: 3.4, home_dnb: 1.22,
    });
  });

  it('never invents a price', () => {
    expect(toBookmakerPrices(undefined)).toBeNull();
    expect(toBookmakerPrices([{ bookmakers: [] }])).toBeNull();
    expect(toBookmakerPrices(response)?.prices.btts_no).toBeUndefined();
  });
});
