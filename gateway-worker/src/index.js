// D:\xem-cung\gateway-worker\src\index.js
// Permanent Cloudflare Worker Gateway for Xem Cung TV Box Backend (HTTP + WebSocket + Deploy Webhook)

const TRYCLOUDFLARE_RE = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i;

function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      ...extraHeaders,
    },
  });
}

function safeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export default {
  async fetch(request, env) {
    const reqUrl = new URL(request.url);
    const path = reqUrl.pathname;

    // 1. Health / Gateway Status
    if (path === '/_internal/status' && request.method === 'GET') {
      const origin = await env.GATEWAY_KV.get('tunnel_origin');
      const updatedAt = await env.GATEWAY_KV.get('tunnel_updated_at');
      return json(200, {
        ok: true,
        service: 'xem-cung-gateway',
        configured: Boolean(origin),
        updatedAt: updatedAt || null,
      });
    }

    // 2. TV Box registers its latest Quick Tunnel URL on boot/reconnect
    if (path === '/_internal/register') {
      if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });
      const provided = request.headers.get('X-Gateway-Secret') || '';
      if (!env.GATEWAY_SECRET || !safeEqual(provided, env.GATEWAY_SECRET)) {
        return json(401, { error: 'Unauthorized' });
      }
      let payload;
      try {
        payload = await request.json();
      } catch {
        return json(400, { error: 'Invalid JSON' });
      }
      const origin = String(payload?.origin || '').trim().replace(/\/$/, '');
      if (!TRYCLOUDFLARE_RE.test(origin)) {
        return json(400, { error: 'Invalid trycloudflare origin' });
      }
      const now = new Date().toISOString();
      await env.GATEWAY_KV.put('tunnel_origin', origin);
      await env.GATEWAY_KV.put('tunnel_updated_at', now);
      return json(200, { ok: true, origin, updatedAt: now });
    }

    // 3. GitHub Actions Webhook -> forward to TV Box deploy agent
    if (path === '/_internal/deploy') {
      if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });
      const provided = request.headers.get('X-Deploy-Secret') || '';
      if (!env.DEPLOY_SECRET || !safeEqual(provided, env.DEPLOY_SECRET)) {
        return json(401, { error: 'Unauthorized' });
      }
      const origin = await env.GATEWAY_KV.get('tunnel_origin');
      if (!origin) {
        return json(503, { error: 'TV Box tunnel origin not registered yet' });
      }
      const bodyText = await request.text();
      try {
        const res = await fetch(`${origin}/_internal/deploy`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Deploy-Secret': env.DEPLOY_SECRET,
          },
          body: bodyText || '{}',
        });
        const text = await res.text();
        return new Response(text, {
          status: res.status,
          headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/json' },
        });
      } catch (err) {
        return json(502, {
          error: 'Failed to reach TV Box deploy agent',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // 4. Reverse proxy all API & WebSocket traffic to current TV Box tunnel
    const origin = await env.GATEWAY_KV.get('tunnel_origin');
    if (!origin) {
      return json(503, { error: 'Backend TV Box chưa sẵn sàng (chưa đăng ký tunnel).' });
    }

    const upstreamUrl = new URL(reqUrl.pathname + reqUrl.search, origin);
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.set('X-Forwarded-Host', reqUrl.host);
    headers.set('X-Forwarded-Proto', 'https');

    const init = {
      method: request.method,
      headers,
      redirect: 'manual',
    };
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body;
    }

    try {
      return await fetch(upstreamUrl.toString(), init);
    } catch (err) {
      return json(502, {
        error: 'Không kết nối được tới TV Box backend',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  },
};
