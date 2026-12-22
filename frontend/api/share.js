import { SITE, SHARE_VERSION, loadMovie, validMovieId, plain, shareImageUrl } from '../lib/shareMetadata.js';
const FALLBACK_DESC = 'Xem phim cùng bạn bè trên Xem Cùng.';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }
  const id = req.query?.phim;
  if (!validMovieId(id)) {
    return res.status(404).end();
  }
  const movie = await loadMovie(id);
  const title = plain(movie?.title, 180);
  const year = plain(movie?.year, 20);
  const heading = title ? title + (year && /^\d{4}$/.test(year) ? ' (' + year + ')' : '') + ' | Xem Cùng' : 'Xem Cùng';
  const desc = plain(movie?.description, 240) || FALLBACK_DESC;
  const img = shareImageUrl(id);
  const canonical = SITE + '/phim/' + encodeURIComponent(id) + '?v=' + SHARE_VERSION;
  const target = '/?' + new URLSearchParams({ phim: id }).toString();
  const e = escapeHtml;
  const fields = {
    'og:type': 'website', 'og:site_name': 'Xem Cùng', 'og:locale': 'vi_VN',
    'og:title': heading, 'og:description': desc, 'og:image': img, 'og:image:secure_url': img,
    'og:image:type': 'image/jpeg', 'og:image:width': '1200', 'og:image:height': '630',
    'og:image:alt': title || 'Xem Cùng', 'og:url': canonical,
  };
  const og = Object.entries(fields).map(([key, val]) => '<meta property="' + key + '" content="' + e(val) + '">').join('\n');
  const html = '<!doctype html><html lang="vi"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex,follow"><title>' + e(heading) + '</title>' +
    '<link rel="canonical" href="' + e(canonical) + '">' +
    '<meta name="description" content="' + e(desc) + '">' + og +
    '<meta name="twitter:card" content="summary_large_image">' +
    '<meta name="twitter:title" content="' + e(heading) + '">' +
    '<meta name="twitter:description" content="' + e(desc) + '">' +
    '<meta name="twitter:image" content="' + e(img) + '">' +
    '</head><body><main><h1>' + e(heading) + '</h1><p>' + e(desc) + '</p>' +
    '<a id="open-movie" href="' + e(target) + '">Mở phim trên Xem Cùng</a></main>' +
    '<script>location.replace(document.getElementById("open-movie").href);</script></body></html>';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', movie ? 'public, max-age=60, s-maxage=600, stale-while-revalidate=300' : 'no-store');
  return req.method === 'HEAD' ? res.status(200).end() : res.status(200).send(html);
}
