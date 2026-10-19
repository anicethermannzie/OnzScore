import { describe, expect, it } from 'vitest';
import { destinationFor } from './onboarding';

describe('destinationFor', () => {
  it('sends each answer to the page that does it', () => {
    expect(destinationFor('analyse', 2)).toBe('/matches?league=2');
    expect(destinationFor('analyse', null)).toBe('/matches');
    expect(destinationFor('train', 39)).toBe('/my-picks');
    expect(destinationFor('coupon', null)).toBe('/picks#signal-set-builder');
    expect(destinationFor('free_pick', null)).toBe('/#free-pick');
  });
});
