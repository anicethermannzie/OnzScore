import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, predictionApi } from './api';
import { clearApiCache } from './apiCache';

afterEach(() => { vi.restoreAllMocks(); clearApiCache(); });

describe('daily prediction batch', () => {
  it('allows cold generation beyond the normal request deadline', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: [] } });
    await predictionApi.today();
    expect(get).toHaveBeenCalledWith('/predictions/today', {
      params: { tz: expect.any(String) }, timeout: 45000,
    });
    expect(api.defaults.timeout).toBe(12000);
  });

  it('allows another attempt after a failed batch instead of caching the failure', async () => {
    const get = vi.spyOn(api, 'get')
      .mockRejectedValueOnce(new Error('temporary outage'))
      .mockResolvedValueOnce({ data: { data: [] } });
    await expect(predictionApi.today()).rejects.toThrow('temporary outage');
    await predictionApi.today();
    expect(get).toHaveBeenCalledTimes(2);
  });
});
