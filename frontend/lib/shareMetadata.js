export const SITE = 'https://xem-cung.vercel.app';
export const SHARE_VERSION = '3';
const PRODUCTION_METADATA_ORIGIN = 'https://xem-cung-c7q0.onrender.com';

export function validMovieId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,299}$/.test(id);
}

export function plain(value, limit) {
  if (typeof value !== 'string') return '';
  return Array.from(value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, limit).join('');
}

function apiOrigin(value) {
  if (!value) return null;
  try {
    const origin = new URL(value);
    if (origin.protocol === 'https:' && !origin.username && !origin.password &&
        origin.pathname === '/' && !origin.search && !origin.hash) return origin;
  } catch {}
  return null;
}

export async function loadMovie(id) {
  if (!validMovieId(id)) return null;
  // Sharing is independent of temporary API tunnels used by the player. Prefer the
  // deployed catalog backend that has landscape photos; use the configured API if needed.
  const preferred = apiOrigin(process.env.SHARE_API_ORIGIN) || apiOrigin(PRODUCTION_METADATA_ORIGIN);
  const fallback = apiOrigin(process.env.VITE_API_URL);
  for (const origin of [preferred, fallback?.origin !== preferred?.origin ? fallback : null]) {
    if (!origin) continue;
    try {
      const response = await fetch(new URL('/api/movies/' + encodeURIComponent(id), origin), {
        headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) continue;
      const movie = await response.json();
      if (movie && movie.id === id && plain(movie.title, 180)) return movie;
    } catch {}
  }
  return null;
}

export function shareImageUrl(id) {
  return SITE + '/api/share-image?' + new URLSearchParams({ phim: id, v: SHARE_VERSION });
}
