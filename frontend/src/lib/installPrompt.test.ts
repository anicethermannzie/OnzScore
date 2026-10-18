import { describe, expect, it } from 'vitest';
import { chromeIntentUrl, isInAppBrowser, isIos } from './installPrompt';

describe('isIos', () => {
  it('detects iPhone and iPad, including iPadOS posing as a Mac', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15')).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 0)).toBe(false);
    expect(isIos('Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 Chrome/129.0 Mobile')).toBe(false);
  });
});

describe('isInAppBrowser', () => {
  it('flags the browsers built into WhatsApp, TikTok, Facebook and Instagram', () => {
    expect(isInAppBrowser('Mozilla/5.0 (Linux; Android 13; SM-A145F; wv) AppleWebKit/537.36 Chrome/129.0 Mobile WhatsApp/2.24')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 musical_ly_35.1.0 BytedanceWebview')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 [FBAN/FBIOS;FBAV/470.0]')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Instagram 340.0')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (Linux; Android 14; SM-A145F; wv) AppleWebKit/537.36 Version/4.0 Chrome/129.0 Mobile')).toBe(true);
  });

  it('leaves Chrome and Safari alone', () => {
    expect(isInAppBrowser('Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 Chrome/129.0 Mobile Safari/537.36')).toBe(false);
    expect(isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1')).toBe(false);
  });
});

describe('chromeIntentUrl', () => {
  it('reopens the same page in Chrome, falling back to the plain link', () => {
    const url = chromeIntentUrl('https://matchwise.app/picks?ref=abc');
    expect(url).toBe('intent://matchwise.app/picks?ref=abc#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fmatchwise.app%2Fpicks%3Fref%3Dabc;end');
  });
});
