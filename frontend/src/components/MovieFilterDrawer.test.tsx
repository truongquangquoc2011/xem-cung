import { describe, expect, it } from 'vitest';
import {
  EMPTY_MOVIE_FILTERS,
  filterMovies,
  sortMovies,
  type MovieFilters,
} from './MovieFilterDrawer';
import type { MovieSummary } from '../types';

const movies: MovieSummary[] = [
  { id: '2024-fhd', title: '2024 FHD', year: '2024', quality: 'FHD · Vietsub', currentEpisode: 'Tập 5' },
  { id: '2022-hd', title: '2022 HD', year: '2022', quality: 'HD · Thuyết minh', currentEpisode: 'Hoàn tất' },
  { id: '2019-4k', title: '2019 4K', year: '2019', quality: '4K · Lồng tiếng', currentEpisode: 'Full' },
  { id: '2025-no-status', title: '2025 HD', year: '2025', quality: 'HD', currentEpisode: '' },
];

describe('filterMovies', () => {
  it('keeps the original items when no filters are selected', () => {
    expect(filterMovies(movies, EMPTY_MOVIE_FILTERS)).toBe(movies);
  });

  it('matches release-year ranges', () => {
    expect(filterMovies(movies, { ...EMPTY_MOVIE_FILTERS, year: '2020-2023' }).map((movie) => movie.id)).toEqual([
      '2022-hd',
    ]);
    expect(filterMovies(movies, { ...EMPTY_MOVIE_FILTERS, year: 'before-2020' }).map((movie) => movie.id)).toEqual([
      '2019-4k',
    ]);
  });

  it('combines year, quality, language, and playback-status filters', () => {
    const filters: MovieFilters = {
      country: '',
      year: '2024',
      quality: 'FHD',
      language: 'vietsub',
      status: 'ongoing',
      sort: '',
    };

    expect(filterMovies(movies, filters).map((movie) => movie.id)).toEqual(['2024-fhd']);
  });

  it('does not confuse HD with FHD and excludes unknown status values', () => {
    expect(filterMovies(movies, { ...EMPTY_MOVIE_FILTERS, quality: 'HD' }).map((movie) => movie.id)).toEqual([
      '2022-hd',
      '2025-no-status',
    ]);
    expect(filterMovies(movies, { ...EMPTY_MOVIE_FILTERS, status: 'complete' }).map((movie) => movie.id)).toEqual([
      '2022-hd',
      '2019-4k',
    ]);
  });

  it('sorts the current page by year or Vietnamese title without mutating it', () => {
    const originalIds = movies.map((movie) => movie.id);
    expect(sortMovies(movies, 'year-desc').map((movie) => movie.id)).toEqual([
      '2025-no-status',
      '2024-fhd',
      '2022-hd',
      '2019-4k',
    ]);
    expect(sortMovies(movies, 'year-asc').map((movie) => movie.id)).toEqual([
      '2019-4k',
      '2022-hd',
      '2024-fhd',
      '2025-no-status',
    ]);
    expect(sortMovies(movies, 'title-asc')[0].title).toBe('2019 4K');
    expect(movies.map((movie) => movie.id)).toEqual(originalIds);
  });
});
