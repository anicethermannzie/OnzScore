import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '[matchId]', 'page.tsx'), 'utf8');

describe('match page market loading', () => {
  it('waits for the restored session before requesting entitlement-shaped markets', () => {
    expect(page).toContain("import { useAuthStore } from '@/stores/authStore';");
    expect(page).toContain('useAuthStore.getState().initialize().then(() => predictionApi.markets(fixtureId))');
  });

  it('no longer sends the markets request without waiting for the session', () => {
    expect(page).not.toContain('settle(predictionApi.markets(fixtureId))');
  });
});

const workspace = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'components', 'predictions', 'PredictionWorkspace.tsx'), 'utf8');

describe('VIP upsell card', () => {
  it('is hidden when the server applied the VIP plan', () => {
    expect(page).toContain("setViewerIsVip((predRes.value.data as { plan?: string })?.plan === 'vip');");
    expect(page).toContain('viewerIsVip={viewerIsVip}');
    expect(workspace).toContain('{prediction && !predictionPending && !predictionFailed && marketsLocked && !viewerIsVip && (');
    expect(workspace).toContain('<GoldButton href="/vip"');
  });
});
