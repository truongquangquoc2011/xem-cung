import { afterEach, beforeEach, describe, it } from 'vitest';
import assert from 'node:assert/strict';
import handler from '../api/account/[action].js';

const savedEnv = process.env.ACCOUNT_API_ORIGIN;
const savedPublic = process.env.ACCOUNT_PUBLIC_ORIGIN;
const originalFetch = globalThis.fetch;
const session = 'xemcung_session=' + 'a'.repeat(43);
function request(action, overrides = {}) {
  return { method: 'POST', query: { action }, body: { username: 'demo', password: 'demo-test-only' },
    headers: { host: 'example.test', origin: 'https://example.test', 'content-type': 'application/json',
      'x-xemcung-account': '1', cookie: 'other_cookie=private; ' + session }, ...overrides };
}
function response() {
  return {
    headers: {}, code: 0, body: undefined,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.code = code; return this; },
    end() { return this; },
    json(body) { this.body = body; return this; },
  };
}

describe('account proxy', () => {
  beforeEach(() => { process.env.ACCOUNT_API_ORIGIN = 'https://backend.example.test'; delete process.env.ACCOUNT_PUBLIC_ORIGIN; });
  afterEach(() => {
    if (savedEnv === undefined) delete process.env.ACCOUNT_API_ORIGIN; else process.env.ACCOUNT_API_ORIGIN = savedEnv;
    if (savedPublic === undefined) delete process.env.ACCOUNT_PUBLIC_ORIGIN; else process.env.ACCOUNT_PUBLIC_ORIGIN = savedPublic;
    globalThis.fetch = originalFetch;
  });
  it('forwards only the account cookie and returns a secure cookie without caching', async () => {
    const secure = session + '; Path=/api/account; HttpOnly; Secure; SameSite=Strict';
    globalThis.fetch = async (url, options) => {
      assert.equal(String(url), 'https://backend.example.test/api/account/login');
      assert.equal(options.headers.Cookie, session);
      assert.equal(options.redirect, 'error');
      return new Response(JSON.stringify({ username: 'demo' }), {
        status: 200, headers: { 'Content-Type': 'application/json', 'Set-Cookie': secure },
      });
    };
    const res = response();
    await handler(request('login'), res);
    assert.equal(res.code, 200);
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
    assert.deepEqual(res.headers['Set-Cookie'], [secure]);
  });
  it('rejects off-origin writes and unlisted routes', async () => {
    globalThis.fetch = () => assert.fail('blocked requests must not reach the backend');
    const req = request('login');
    req.headers.origin = 'https://elsewhere.test';
    const res = response();
    await handler(req, res);
    assert.equal(res.code, 403);
    const notFound = response();
    await handler(request('../unknown'), notFound);
    assert.equal(notFound.code, 404);
  });
  it('does not return insecure upstream cookies', async () => {
    globalThis.fetch = async () => new Response('{}', {
      headers: { 'Content-Type': 'application/json', 'Set-Cookie': session + '; HttpOnly' },
    });
    const res = response();
    await handler(request('login'), res);
    assert.equal(res.code, 502);
    assert.equal(res.headers['Set-Cookie'], undefined);
  });
});
