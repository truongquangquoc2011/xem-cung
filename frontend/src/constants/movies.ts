export interface MovieCategoryOption {
  slug: string;
  label: string;
  featured?: boolean;
  aiFeatured?: boolean;
  badge?: string;
}

export const MOVIE_CATEGORIES: MovieCategoryOption[] = [
  { slug: 'viet-nam', label: 'Việt Nam', featured: true },
  { slug: 'phim-ai', label: 'Phim AI', aiFeatured: true, badge: 'Mới' },
  { slug: '', label: 'Tất cả' },
  { slug: 'phim-le', label: 'Phim lẻ' },
  { slug: 'phim-bo', label: 'Phim bộ' },
  { slug: 'phim-chieu-rap', label: 'Phim chiếu rạp' },
  { slug: 'hoat-hinh', label: 'Hoạt hình' },
  { slug: 'chinh-kich', label: 'Chính kịch' },
  { slug: 'khoa-hoc', label: 'Khoa học' },
  { slug: 'tam-ly', label: 'Tâm lý' },
  { slug: 'han-quoc', label: 'Hàn Quốc' },
  { slug: 'trung-quoc', label: 'Trung Quốc' },
  { slug: 'nhat-ban', label: 'Nhật Bản' },
  { slug: 'au-my', label: 'Âu Mỹ' },
  { slug: 'hanh-dong', label: 'Hành động' },
  { slug: 'tinh-cam', label: 'Tình cảm' },
  { slug: 'hai-huoc', label: 'Hài hước' },
  { slug: 'kinh-di', label: 'Kinh dị' },
  { slug: 'vien-tuong', label: 'Viễn tưởng' },
];

export const COUNTRY_CATEGORY_SLUGS = [
  'viet-nam',
  'han-quoc',
  'trung-quoc',
  'nhat-ban',
  'au-my',
  'thai-lan',
  'dai-loan',
  'hong-kong',
];

export const MOVIE_GENRES = MOVIE_CATEGORIES.filter(
  (category) =>
    category.slug &&
    !COUNTRY_CATEGORY_SLUGS.includes(category.slug) &&
    !['phim-bo', 'phim-le', 'phim-chieu-rap'].includes(category.slug),
);

export const MOVIE_COUNTRIES = [
  { slug: 'viet-nam', label: 'Việt Nam' },
  { slug: 'han-quoc', label: 'Hàn Quốc' },
  { slug: 'trung-quoc', label: 'Trung Quốc' },
  { slug: 'nhat-ban', label: 'Nhật Bản' },
  { slug: 'au-my', label: 'Âu Mỹ' },
  { slug: 'thai-lan', label: 'Thái Lan' },
  { slug: 'dai-loan', label: 'Đài Loan' },
  { slug: 'hong-kong', label: 'Hồng Kông' },
];

export type HotPeriod = 'today' | 'week' | 'month';

export const HOT_PERIODS: { key: HotPeriod; label: string }[] = [
  { key: 'today', label: 'Hot hôm nay' },
  { key: 'week', label: 'Hot tuần này' },
  { key: 'month', label: 'Hot tháng này' },
];
