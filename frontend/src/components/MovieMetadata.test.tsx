import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MovieDetail } from '../types';
import { MovieMetadata } from './MovieMetadata';

describe('MovieMetadata', () => {
  it('renders supplied movie details and labels', () => {
    const detail: MovieDetail = {
      id: 'movie-1',
      title: 'The Final Residence',
      episodes: [],
      duration: '44 phút/tập',
      countries: ['Ma-lai-xi-a'],
      genres: ['Chính kịch', 'Bí ẩn'],
      tags: ['Nơi Cư Trú Cuối Cùng'],
      directors: ['Mark Lee'],
      actors: ['Từ Bân', 'Hoàng Trịnh Hy'],
    };

    const markup = renderToStaticMarkup(<MovieMetadata detail={detail} />);

    expect(markup).toContain('Thời lượng:');
    expect(markup).toContain('44 phút/tập');
    expect(markup).toContain('Quốc gia:');
    expect(markup).toContain('Chính kịch');
    expect(markup).toContain('Từ khóa:');
    expect(markup).toContain('Mark Lee');
    expect(markup).toContain('Hoàng Trịnh Hy');
  });

  it('renders nothing when the provider has no metadata', () => {
    const detail: MovieDetail = { id: 'movie-2', title: 'No metadata', episodes: [] };

    expect(renderToStaticMarkup(<MovieMetadata detail={detail} />)).toBe('');
  });

  it('hides placeholder metadata instead of making it searchable', () => {
    const detail: MovieDetail = {
      id: 'movie-3',
      title: 'Incomplete metadata',
      episodes: [],
      directors: ['Đang cập nhật'],
      actors: ['Pimchanok Luevisadpaibul'],
    };

    const markup = renderToStaticMarkup(<MovieMetadata detail={detail} onSelect={() => {}} />);

    expect(markup).not.toContain('Đang cập nhật');
    expect(markup).toContain('Pimchanok Luevisadpaibul');
    expect(markup).not.toContain('Đạo diễn:');
  });
});
