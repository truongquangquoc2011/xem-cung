import { desktopInvoke } from './accountTransport';
import { resolveApiUrl } from './api';

const countedKey = 'xemcung:web-visit:v1';
let inFlight: Promise<number | null> | undefined;
let countedInMemory = false;

/** One visit per browser tab session, regardless of navigation or reload. */
export function webVisitTotal(): Promise<number | null> {
  if (desktopInvoke()) return Promise.resolve(null);
  if (inFlight) return inFlight;
  let counted = countedInMemory;
  try { counted ||= sessionStorage.getItem(countedKey) === '1'; } catch { /* Storage unavailable. */ }
  inFlight = fetch(resolveApiUrl('/api/account/web-visits'), {
    ...(counted ? {} : { method: 'POST', headers: { 'X-XemCung-Visit': '1' } }),
    credentials: 'omit',
    cache: 'no-store',
    signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(12000) : undefined,
  }).then(async (response) => {
    if (!response.ok) return null;
    const { total } = await response.json();
    if (!Number.isSafeInteger(total) || total < 0) return null;
    if (!counted) {
      countedInMemory = true;
      try { sessionStorage.setItem(countedKey, '1'); } catch { /* Storage unavailable. */ }
    }
    return total as number;
  }).catch(() => null).finally(() => { inFlight = undefined; });
  return inFlight;
}
