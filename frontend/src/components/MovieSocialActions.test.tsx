import { describe, expect, it } from 'vitest';
import { movieShareUrl } from './MovieSocialActions';

describe('sharing a movie', () => {
  it('opens the detail without including room data or playback state', () => {
    const url = new URL(movieShareUrl('phim & / thử?#', 'http://localhost:5175'));
    expect(decodeURIComponent(url.pathname.slice('/phim/'.length))).toBe('phim & / thử?#');
    expect([...url.searchParams]).toEqual([]);
    expect(url.hash).toBe('');
  });

  it('shares a previewable URL on the public website', () => {
    expect(movieShareUrl('shin-cau-be-but-chi', 'https://xem-cung.vercel.app'))
      .toBe('https://xem-cung.vercel.app/phim/shin-cau-be-but-chi?v=3');
  });

  it('shares a public browser address from the desktop app', () => {
    expect(movieShareUrl('demo', 'http://tauri.localhost', true)).toBe(
      'https://xem-cung.vercel.app/phim/demo?v=3',
    );
  });
});
