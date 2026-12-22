import { describe, expect, it, vi } from 'vitest';
import { isNoelSeason, NOEL_END, getNoelEnabled, subscribeNoelChange } from './noelSeason';
import { verifiedNoelMovie } from './noelMovies';
import type { MovieDetail } from './types';

describe('Noel 2026 deadline', () => {
  it('uses Vietnam midnight, equivalent to 17 UTC', () => {
    expect(new Date(NOEL_END).toISOString()).toBe('2026-12-25T17:00:00.000Z');
    expect(isNoelSeason(Date.parse('2026-12-25T23:59:59+07:00'))).toBe(true);
    expect(isNoelSeason(Date.parse('2026-12-26T00:00:00+07:00'))).toBe(false);
    expect(isNoelSeason(Date.parse('2026-12-26T08:00:00+07:00'))).toBe(false);
  });
  it('notifies an already-open page at midnight without reload', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', new EventTarget());
    vi.setSystemTime(NOEL_END - 1000);
    const snapshots: boolean[] = [];
    const unsubscribe = subscribeNoelChange(() => snapshots.push(getNoelEnabled()));
    try {
      vi.advanceTimersByTime(999);
      expect(snapshots).toEqual([true]);
      vi.advanceTimersByTime(1);
      expect(snapshots).toEqual([true, false]);
    } finally { unsubscribe(); vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
  it('ignores the stored enabled preference after expiration', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(NOEL_END - 1);
      expect(getNoelEnabled()).toBe(true);
      vi.setSystemTime(NOEL_END);
      expect(getNoelEnabled()).toBe(false);
    } finally { vi.useRealTimers(); }
  });
});
describe('verified Christmas carousel', () => {
  const movie: MovieDetail = { id: 'o-nha-mot-minh', year: '1990', title: 'Ở Nhà Một Mình', poster: 'poster', backdrop: 'wide', episodes: [{ name: 'Full', url: 'video' }] };
  it('accepts only a verified movie with a distinct landscape image and playable episode', () => {
    expect(verifiedNoelMovie(movie, movie.id, '1990')?.backdrop).toBe('wide');
    expect(verifiedNoelMovie(movie, movie.id, '1992')).toBeNull();
    expect(verifiedNoelMovie({ ...movie, backdrop: 'poster' }, movie.id, '1990')).toBeNull();
    const olderBackend = { ...movie, backdrop: undefined };
    const search = { id: movie.id, year: '1990', title: movie.title, poster: 'poster', backdrop: 'wide', currentEpisode: 'Full', quality: 'FHD' };
    expect(verifiedNoelMovie(olderBackend, movie.id, '1990', search)).toMatchObject({ backdrop: 'wide', quality: 'FHD' });
    expect(verifiedNoelMovie(olderBackend, movie.id, '1990', { ...search, id: 'wrong' })).toBeNull();
    expect(verifiedNoelMovie({ ...movie, episodes: [] }, movie.id, '1990')).toBeNull();
  });
});
