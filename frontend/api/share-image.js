import sharp from 'sharp';
import { loadMovie, validMovieId } from '../lib/shareMetadata.js';
import { shareBrandOverlay } from '../lib/shareBrand.js';

const WIDTH = 1200, HEIGHT = 630;
const MAX_BYTES = 8 * 1024 * 1024;
const TRUSTED_IMAGE_DOMAINS = [
  'phimimg.com', 'phimapi.com', 'nguonc.com', 'vsmov.com', 'image.tmdb.org',
  'i.ytimg.com', 'img.youtube.com', 'archive.org',
];

function allowedImage(value) {
  if (typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    if (!TRUSTED_IMAGE_DOMAINS.some(host => u.hostname === host || u.hostname.endsWith('.' + host))) return null;
    return u;
  } catch { return null; }
}

async function downloadImage(value) {
  const url = allowedImage(value);
  if (!url) return null;
  const response = await fetch(url, {
    redirect: 'error', signal: AbortSignal.timeout(6500), headers: { Accept: 'image/jpeg,image/png,image/webp' },
  });
  if (!response.ok || !/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(response.headers.get('content-type') ?? '') ||
      Number(response.headers.get('content-length') || 0) > MAX_BYTES || !response.body) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BYTES) { await reader.cancel(); return null; }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return length ? Buffer.concat(chunks) : null;
}

function fallbackJpeg() {
  const graphic = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#101014"/><rect x="522" y="135" width="156" height="120" rx="22" fill="#e5232f"/><path d="M575 160l60 35-60 35z" fill="white"/><text x="600" y="350" font-family="sans-serif" font-size="70" font-weight="bold" text-anchor="middle" fill="white">XEM CÙNG</text><text x="600" y="425" font-family="sans-serif" font-size="32" text-anchor="middle" fill="#ccc">Xem phim cùng bạn bè</text></svg>';
  return sharp(Buffer.from(graphic)).jpeg({ quality: 85 }).toBuffer();
}

export default async function handler(req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end();
  }
  const id = req.query?.phim;
  if (!validMovieId(id)) return res.status(404).end();
  const movie = await loadMovie(id);
  let output;
  for (const candidate of [...new Set([movie?.backdrop, movie?.poster].filter(Boolean))]) {
    try {
      const input = await downloadImage(candidate);
      if (!input) continue;
      output = await sharp(input, { limitInputPixels: 40_000_000 })
        .rotate().resize(WIDTH, HEIGHT, { fit: 'cover', position: 'centre' })
        .flatten({ background: '#101014' })
        // Keep branding inside the centered 16:10 and 16:9 preview crop.
        .composite([{ input: shareBrandOverlay, left: 120, top: 40 }])
        .jpeg({ quality: 86, mozjpeg: true }).toBuffer();
      break;
    } catch {}
  }
  const isActualMovie = Boolean(output);
  if (!output) output = await fallbackJpeg();
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Content-Length', String(output.length));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', isActualMovie ? 'public, max-age=300, s-maxage=3600, stale-while-revalidate=600' : 'no-store');
  return req.method === 'HEAD' ? res.status(200).end() : res.status(200).send(output);
}
