import type { MovieDetail, MovieSummary } from './types';

// Catalog IDs and years verified against the Xem Cùng catalog. Evergreen favorites,
// rather than claiming a made-up real-time popularity ranking.
export const NOEL_FEATURED = [
  ['o-nha-mot-minh', '1990'],
  ['ke-cap-giang-sinh', '2018'],
  ['klaus-cau-chuyen-giang-sinh', '2019'],
  ['chuyen-tau-bac-cuc', '2004'],
  ['chang-tien-dang-yeu', '2003'],
  ['bien-nien-su-giang-sinh', '2018'],
  ['o-nha-mot-minh-2-lac-o-new-york', '1992'],
  ['tinh-yeu-dich-thuc-2003', '2003'],
] as const;
export function verifiedNoelMovie(detail: MovieDetail | null, id: string, year: string): MovieSummary | null {
  if (!detail || detail.id !== id || detail.year !== year || !detail.backdrop ||
      detail.backdrop === detail.poster || !detail.episodes?.length) return null;
  return { id: detail.id, title: detail.title, originalTitle: detail.originalTitle,
    year: detail.year, poster: detail.poster, backdrop: detail.backdrop, currentEpisode: 'Full' };
}
