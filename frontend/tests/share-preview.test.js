import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/share.js';

function response() {
  return { headers: {}, code: 0, body: '',
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.code = code; return this; },
    end() { return this; }, send(body) { this.body = body; return this; },
  };
}

const fixture = {
  id: 'shin-cau-be-but-chi', title: 'Shin & bạn "bè"', year: '2025',
  description: '<p>Gia đình đi chơi & gặp chuyện.</p>',
  backdrop: 'https://images.example.test/banner.jpg',
  poster: 'https://images.example.test/poster.jpg',
};
function request(phim = fixture.id) { return { method: 'GET', query: { phim }, headers: { cookie: 'private=secret' } }; }

describe('movie share preview', () => {
  beforeEach(() => { vi.stubEnv('SHARE_API_ORIGIN', 'https://backend.example.test'); vi.stubEnv('VITE_API_URL', 'https://backend.example.test'); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  it('returns movie-specific landscape metadata and opens the same movie', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(fixture)));
    vi.stubGlobal('fetch', fetch);
    const res = response();
    await handler(request(), res);
    expect(res.code).toBe(200);
    expect(res.body).toContain('property="og:image" content="https://xem-cung.vercel.app/api/share-image?phim=shin-cau-be-but-chi&amp;v=3"');
    expect(res.body).toContain('Shin &amp; bạn &quot;bè&quot; (2025)');
    expect(res.body).toContain('Gia đình đi chơi &amp; gặp chuyện.');
    expect(res.body).toContain('href="/?phim=shin-cau-be-but-chi"');
    expect(res.body).toContain('property="og:url" content="https://xem-cung.vercel.app/phim/shin-cau-be-but-chi?v=3"');
    expect(String(fetch.mock.calls[0][0])).toBe('https://backend.example.test/api/movies/shin-cau-be-but-chi');
    expect(fetch.mock.calls[0][1].headers).toEqual({ Accept: 'application/json' });
  });
  it('keeps all image addresses on the same-domain JPEG route', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ...fixture, backdrop: 'javascript:alert(1)' }))));
    const res = response();
    await handler(request(), res);
    expect(res.body).toContain('property="og:image:type" content="image/jpeg"');
    expect(res.body).not.toContain('javascript:alert');
  });
  it('rejects traversal and unexpected methods before fetch', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const res = response(); await handler(request('../account'), res);
    expect(res.code).toBe(404);
    const post = response(); await handler({ ...request(), method: 'POST' }, post);
    expect(post.code).toBe(405); expect(fetch).not.toHaveBeenCalled();
  });
  it('keeps the actual movie link usable when backend is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const res = response(); await handler(request(), res);
    expect(res.body).toContain('https://xem-cung.vercel.app/api/share-image?phim=shin-cau-be-but-chi&amp;v=3');
    expect(res.body).toContain('/?phim=shin-cau-be-but-chi');
    expect(res.headers['Cache-Control']).toBe('no-store');
  });
});
