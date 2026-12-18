import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ desktopInvoke: vi.fn() }));
vi.mock('./accountTransport', () => mocks);
vi.mock('./api', () => ({ resolveApiUrl: (path: string) => path }));

beforeEach(() => {
  vi.resetModules();
  mocks.desktopInvoke.mockReset();
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('web visit counter', () => {
  it('counts one visit for startup and footer, then only reads on reload', async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ total: 17 }));
    vi.stubGlobal('fetch', fetcher);
    const { webVisitTotal } = await import('./webVisits');
    expect(await Promise.all([webVisitTotal(), webVisitTotal()])).toEqual([17, 17]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'omit' });
    vi.resetModules();
    const reloaded = await import('./webVisits');
    expect(await reloaded.webVisitTotal()).toBe(17);
    expect(fetcher.mock.calls[1][1].method).toBeUndefined();
  });

  it('hides on failure and does not count a desktop launch', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', fetcher);
    const { webVisitTotal } = await import('./webVisits');
    expect(await webVisitTotal()).toBeNull();
    mocks.desktopInvoke.mockReturnValue(() => {});
    expect(await webVisitTotal()).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
