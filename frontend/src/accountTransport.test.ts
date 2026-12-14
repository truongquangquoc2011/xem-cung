import { afterEach, describe, expect, it, vi } from 'vitest';
import { accountFetch } from './accountTransport';

afterEach(() => vi.unstubAllGlobals());
describe('account transport', () => {
  it('keeps same-origin cookie and CSRF policy on web', async () => {
    const fetch = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    await accountFetch('login', { username: 'sample', password: 'sample-only' });
    expect(fetch).toHaveBeenCalledWith('/api/account/login', expect.objectContaining({
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-XemCung-Account': '1' },
      credentials: 'same-origin',
    }));
  });

  it('uses the desktop bridge for account rooms and preserves HTTP status', async () => {
    const invoke = vi.fn(async () => ({ status: 401, body: '' }));
    const fetch = vi.fn();
    vi.stubGlobal('window', { __TAURI__: { core: { invoke } } });
    vi.stubGlobal('fetch', fetch);
    expect((await accountFetch('rooms')).status).toBe(401);
    expect(invoke).toHaveBeenCalledWith('desktop_account_request', { action: 'rooms', payload: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not pass an arbitrary URL or expose cookies for desktop sign-in', async () => {
    const invoke = vi.fn(async () => ({ status: 200, body: '{"username":"test-user"}' }));
    vi.stubGlobal('window', { __TAURI__: { core: { invoke } } });
    expect(await (await accountFetch('login', { username: 'test-user' })).json()).toEqual({ username: 'test-user' });
    expect(invoke).toHaveBeenCalledWith('desktop_account_request', {
      action: 'login', payload: '{"username":"test-user"}',
    });
  });
});
