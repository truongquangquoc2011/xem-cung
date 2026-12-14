const routes = new Map([
  ['change-password', 'POST'], ['link-email', 'POST'], ['verify-email', 'POST'],
  ['forgot-password', 'POST'], ['reset-password', 'POST'],
  ['session', 'GET'], ['rooms', 'GET'], ['register', 'POST'], ['login', 'POST'], ['logout', 'POST'], ['library', 'POST'],
]);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  const action = req.query.action;
  const method = routes.get(action);
  if (!method) return res.status(404).end();
  if (req.method !== method) {
    res.setHeader('Allow', method);
    return res.status(405).end();
  }

  const backend = process.env.ACCOUNT_API_ORIGIN || process.env.VITE_API_URL;
  if (!backend) return res.status(503).json({ message: 'Tài khoản chưa được bật.' });

  const headers = { Accept: 'application/json' };
  let body;
  if (method === 'POST') {
    const expectedOrigin = process.env.ACCOUNT_PUBLIC_ORIGIN || (req.headers.host && `https://${req.headers.host}`);
    if (!expectedOrigin || req.headers.origin !== expectedOrigin || req.headers['x-xemcung-account'] !== '1')
      return res.status(403).end();
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) return res.status(415).end();
    try {
      body = JSON.stringify(typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {});
    } catch {
      return res.status(400).end();
    }
    if (Buffer.byteLength(body, 'utf8') > 10_000) return res.status(413).end();
    headers['Content-Type'] = 'application/json';
    headers['X-XemCung-Account'] = '1';
  }

  const cookie = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => /^xemcung_session=[A-Za-z0-9_-]{43}$/.test(x));
  if (cookie) headers.Cookie = cookie;
  try {
    const origin = new URL(backend);
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash)
      return res.status(503).end();
    const upstream = await fetch(new URL('/api/account/' + action, origin), {
      method, headers, body, redirect: 'error', signal: AbortSignal.timeout(12_000),
    });
    const setCookies = upstream.headers.getSetCookie().filter(x => x.startsWith('xemcung_session='));
    if (setCookies.length) {
      if (setCookies.some(x => !/;\s*Secure(?:;|$)/i.test(x))) return res.status(502).end();
      res.setHeader('Set-Cookie', setCookies);
    }
    if (!(upstream.headers.get('Content-Type') || '').includes('application/json')) {
      return res.status(upstream.ok ? 502 : upstream.status).end();
    }
    return res.status(upstream.status).json(await upstream.json());
  } catch {
    return res.status(502).json({ message: 'Không kết nối được với máy chủ tài khoản.' });
  }
}
