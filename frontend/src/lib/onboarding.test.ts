import { describe, expect, it } from 'vitest';
import { destinationFor } from './onboarding';

describe('destinationFor', () => {
  it('sends each answer to the page that does it', () => {
    expect(destinationFor('analyse', [2])).toBe('/matches?league=2');
    expect(destinationFor('analyse', [2, 39])).toBe('/matches');
    expect(destinationFor('analyse', [])).toBe('/matches');
    expect(destinationFor('train', [39])).toBe('/my-picks');
    expect(destinationFor('coupon')).toBe('/picks#signal-set-builder');
    expect(destinationFor('free_pick')).toBe('/#free-pick');
  });
});
