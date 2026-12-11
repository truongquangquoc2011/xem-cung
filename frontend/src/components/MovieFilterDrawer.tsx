import { useEffect } from 'react';
import type { MovieSummary } from '../types';
import { CloseIcon } from './UiIcons';

export interface MovieFilters {
  country: string;
  year: string;
  quality: string;
  language: string;
  status: string;
  sort: string;
}

export const EMPTY_MOVIE_FILTERS: MovieFilters = {
  country: '',
  year: '',
  quality: '',
  language: '',
  status: '',
  sort: '',
};

interface Props {
  filters: MovieFilters;
  matchingCount: number;
  onChange(filters: MovieFilters): void;
  onClose(): void;
  onApply(): void;
  onClear(): void;
}

const currentYear = new Date().getFullYear();
const yearOptions = [
  { value: '', label: 'Tất cả' },
  { value: String(currentYear), label: String(currentYear) },
  { value: String(currentYear - 1), label: String(currentYear - 1) },
  { value: String(currentYear - 2), label: String(currentYear - 2) },
  { value: '2020-2023', label: '2020–2023' },
  { value: 'before-2020', label: 'Trước 2020' },
];
function ChoiceGroup({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onSelect(value: string): void;
}) {
  return (
    <fieldset className="movie-filter-group">
      <legend>{label}</legend>
      <div className="movie-filter-options">
        {options.map((option) => (
          <button
            key={option.value || 'all'}
            type="button"
            className={`movie-filter-option ${value === option.value ? 'active' : ''}`}
            aria-pressed={value === option.value}
            onClick={() => onSelect(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function hasMovieFilters(filters: MovieFilters): boolean {
  return Object.values(filters).some(Boolean);
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

function matchesYear(yearValue: string | undefined, filter: string): boolean {
  if (!filter) return true;
  const year = Number(yearValue?.match(/\b(?:19|20)\d{2}\b/)?.[0]);
  if (!Number.isFinite(year)) return false;
  if (filter === '2020-2023') return year >= 2020 && year <= 2023;
  if (filter === 'before-2020') return year < 2020;
  return year === Number(filter);
}

function matchesQuality(value: string, filter: string): boolean {
  if (!filter) return true;
  const quality = value.toUpperCase();
  return new RegExp(`(?:^|[^A-Z0-9])${filter}(?:$|[^A-Z0-9])`).test(quality);
}

function matchesLanguage(value: string, filter: string): boolean {
  if (!filter) return true;
  const language = normalize(value);
  return language.includes(normalize(filter));
}

function matchesStatus(currentEpisode: string | undefined, filter: string): boolean {
  if (!filter) return true;
  const episode = normalize(currentEpisode ?? '');
  if (!episode) return false;

  const complete = /\b(full|hoan tat|hoan thanh|completed|complete)\b/.test(episode);
  return filter === 'complete' ? complete : !complete;
}

export function filterMovies(items: MovieSummary[], filters: MovieFilters): MovieSummary[] {
  if (!hasMovieFilters(filters)) return items;

  return items.filter(
    (movie) =>
      matchesYear(movie.year, filters.year) &&
      matchesQuality(movie.quality ?? '', filters.quality) &&
      matchesLanguage(movie.quality ?? '', filters.language) &&
      matchesStatus(movie.currentEpisode, filters.status),
  );
}

export function sortMovies(items: MovieSummary[], sort: string): MovieSummary[] {
  if (!sort) return items;

  return [...items].sort((a, b) => {
    if (sort === 'title-asc') {
      return (a.title ?? '').localeCompare(b.title ?? '', 'vi');
    }

    const yearA = Number(a.year?.match(/\b(?:19|20)\d{2}\b/)?.[0]) || 0;
    const yearB = Number(b.year?.match(/\b(?:19|20)\d{2}\b/)?.[0]) || 0;
    return sort === 'year-asc' ? yearA - yearB : yearB - yearA;
  });
}

export function MovieFilterDrawer({ filters, matchingCount, onChange, onClose, onApply, onClear }: Props) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const update = (key: keyof MovieFilters, value: string) => {
    onChange({ ...filters, [key]: value });
  };

  return (
    <div
      className="movie-filter-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        className="movie-filter-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="movie-filter-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="movie-filter-header">
          <div>
            <h2 id="movie-filter-title">Bộ lọc phim</h2>
            <p>Chọn tiêu chí để thu hẹp danh sách.</p>
          </div>
          <button className="btn btn-ghost icon" type="button" onClick={onClose} aria-label="Đóng bộ lọc">
            <CloseIcon />
          </button>
        </header>

        <div className="movie-filter-content">
          <ChoiceGroup
            label="Năm phát hành"
            value={filters.year}
            options={yearOptions}
            onSelect={(value) => update('year', value)}
          />
          <ChoiceGroup
            label="Chất lượng"
            value={filters.quality}
            options={[
              { value: '', label: 'Tất cả' },
              { value: 'HD', label: 'HD' },
              { value: 'FHD', label: 'FHD' },
              { value: '4K', label: '4K' },
            ]}
            onSelect={(value) => update('quality', value)}
          />
          <ChoiceGroup
            label="Ngôn ngữ / phụ đề"
            value={filters.language}
            options={[
              { value: '', label: 'Tất cả' },
              { value: 'vietsub', label: 'Vietsub' },
              { value: 'thuyết minh', label: 'Thuyết minh' },
              { value: 'lồng tiếng', label: 'Lồng tiếng' },
            ]}
            onSelect={(value) => update('language', value)}
          />
          <ChoiceGroup
            label="Trạng thái"
            value={filters.status}
            options={[
              { value: '', label: 'Tất cả' },
              { value: 'ongoing', label: 'Đang chiếu' },
              { value: 'complete', label: 'Hoàn tất' },
            ]}
            onSelect={(value) => update('status', value)}
          />
          <ChoiceGroup
            label="Sắp xếp"
            value={filters.sort}
            options={[
              { value: '', label: 'Mặc định' },
              { value: 'year-desc', label: 'Năm mới nhất' },
              { value: 'year-asc', label: 'Năm cũ nhất' },
              { value: 'title-asc', label: 'Tên A–Z' },
            ]}
            onSelect={(value) => update('sort', value)}
          />
          <p className="movie-filter-note">
            Quốc gia được lọc từ nguồn phim trước khi phân trang. Các tiêu chí còn lại và sắp xếp áp dụng trên
            trang kết quả hiện tại.
          </p>
        </div>

        <footer className="movie-filter-footer">
          <button className="btn btn-ghost" type="button" onClick={onClear}>
            Xóa tất cả
          </button>
          <button className="btn btn-primary" type="button" onClick={onApply}>
            {matchingCount > 0 ? `Xem ${matchingCount} phim` : 'Áp dụng bộ lọc'}
          </button>
        </footer>
      </section>
    </div>
  );
}
