import { useSyncExternalStore } from 'react';

export const NOEL_THEME_ENABLED = true;
// Midnight 26 December in Vietnam (17:00 UTC on 25 December), for all visitors.
export const NOEL_END = Date.parse('2026-12-26T00:00:00+07:00');
const STORAGE_KEY = 'xemcung.noel.enabled';
const CHANGE_EVENT = 'xemcung:noel-change';
let memoryPreference = true;

export function isNoelSeason(now = Date.now()) {
  return NOEL_THEME_ENABLED && now < NOEL_END;
}
export function getNoelEnabled() {
  if (!isNoelSeason()) return false;
  try { return (localStorage.getItem(STORAGE_KEY) ?? (memoryPreference ? '1' : '0')) === '1'; }
  catch { return memoryPreference; }
}
export function setNoelEnabled(enabled: boolean) {
  if (!isNoelSeason()) return;
  memoryPreference = enabled;
  try { localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0'); } catch { /* private mode */ }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
export function subscribeNoelChange(onChange: () => void) {
  // Exact deadline for visible tabs, and re-check when a sleeping tab wakes.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    if (timer !== undefined) clearTimeout(timer);
    onChange();
    const left = NOEL_END - Date.now();
    if (left > 0) timer = setTimeout(refresh, Math.min(left, 2_147_483_647));
  };
  refresh();
  window.addEventListener(CHANGE_EVENT, refresh);
  window.addEventListener('storage', refresh);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  return () => {
    if (timer !== undefined) clearTimeout(timer);
    window.removeEventListener(CHANGE_EVENT, refresh);
    window.removeEventListener('storage', refresh);
    window.removeEventListener('focus', refresh);
    document.removeEventListener('visibilitychange', refresh);
  };
}
export function useNoelSeason() {
  return useSyncExternalStore(subscribeNoelChange, isNoelSeason, () => false);
}
export function useNoelEnabled() {
  return useSyncExternalStore(subscribeNoelChange, getNoelEnabled, () => false);
}
