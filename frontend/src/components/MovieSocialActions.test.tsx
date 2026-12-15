import { describe, expect, it } from 'vitest';
import { movieDetailPath, movieShareUrl } from './MovieSocialActions';

describe('sharing a movie', () => {
  it('opens the detail without including room data or playback state', () => {
    const url = new URL(movieShareUrl('phim & / thử?#', 'http://localhost:5175'));
    expect(url.pathname).toBe('/');
    expect([...url.searchParams]).toEqual([['phim', 'phim & / thử?#']]);
    expect(url.hash).toBe('');
  });

  it('shares a public browser address from the desktop app', () => {
    expect(movieShareUrl('demo', 'http://tauri.localhost', true)).toBe(
      'https://xem-cung.vercel.app' + movieDetailPath('demo'),
    );
  });
});
