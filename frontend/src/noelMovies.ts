import type { MovieDetail, MovieSummary } from './types';

// Catalog IDs and years verified against the Xem Cùng catalog. Evergreen favorites,
// rather than claiming a made-up real-time popularity ranking.
export const NOEL_FEATURED = [
  ['o-nha-mot-minh', '1990', 'Home Alone'],
  ['ke-cap-giang-sinh', '2018', 'The Grinch'],
  ['klaus-cau-chuyen-giang-sinh', '2019', 'Klaus'],
  ['chuyen-tau-bac-cuc', '2004', 'The Polar Express'],
  ['chang-tien-dang-yeu', '2003', 'Elf'],
  ['bien-nien-su-giang-sinh', '2018', 'The Christmas Chronicles'],
  ['o-nha-mot-minh-2-lac-o-new-york', '1992', 'Home Alone 2'],
  ['tinh-yeu-dich-thuc-2003', '2003', 'Love Actually'],
] as const;
export function verifiedNoelMovie(detail: MovieDetail | null, id: string, year: string, summary?: MovieSummary): MovieSummary | null {
  if (!detail || detail.id !== id || detail.year !== year || !detail.episodes?.length) return null;
  // Some production backends expose the landscape image only on search results.
  // Accept it only from an exact catalog ID and year, never a fuzzy title match.
  const exact = summary?.id === id && summary.year === year ? summary : undefined;
  const poster = detail.poster || exact?.poster;
  const backdrop = [detail.backdrop, exact?.backdrop].find(image => image && image !== poster && image !== exact?.poster);
  if (!backdrop) return null;
  return { ...exact, id: detail.id, title: detail.title, originalTitle: detail.originalTitle,
    year: detail.year, poster, backdrop, currentEpisode: exact?.currentEpisode || 'Full' };
}
