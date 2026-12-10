import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MovieTrailerButton } from './MovieTrailerButton';

describe('MovieTrailerButton', () => {
  it('shows a trailer action for a supported YouTube URL', () => {
    const markup = renderToStaticMarkup(
      <MovieTrailerButton trailerUrl="https://www.youtube.com/watch?v=dQw4w9WgXcQ" movieTitle="Test movie" />,
    );

    expect(markup).toContain('Xem trailer');
  });

  it('hides the action when no valid YouTube trailer is available', () => {
    const markup = renderToStaticMarkup(
      <MovieTrailerButton trailerUrl="https://example.com/trailer" movieTitle="Test movie" />,
    );

    expect(markup).toBe('');
  });
});
