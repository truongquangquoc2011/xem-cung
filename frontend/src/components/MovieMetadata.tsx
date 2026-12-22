import type { MovieDetail } from '../types';

const PLACEHOLDER_VALUES = new Set([
  'dang cap nhat',
  'chua cap nhat',
  'n a',
  'not available',
  'tba',
  'unknown',
  'updating',
]);

function isPlaceholder(value: string): boolean {
  const normalized = value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase();
  return PLACEHOLDER_VALUES.has(normalized);
}

function availableValues(values?: string[]): string[] {
  return (values ?? []).filter((value) => value.trim() && !isPlaceholder(value));
}

interface Props {
  detail: MovieDetail;
  onSelect?: (kind: 'country' | 'genre' | 'tag' | 'director' | 'actor', value: string) => void;
}

export function MovieMetadata({ detail, onSelect }: Props) {
  const duration = detail.duration && !isPlaceholder(detail.duration) ? detail.duration : '';
  const textRows = [
    { label: 'Thời lượng', value: duration, kind: null, values: [] },
    { label: 'Quốc gia', value: null, kind: 'country' as const, values: availableValues(detail.countries) },
  ].filter((row) => row.value || row.values.length);
  const listRows = [
    { label: 'Thể loại', kind: 'genre' as const, values: availableValues(detail.genres) },
    { label: 'Từ khóa', kind: 'tag' as const, values: availableValues(detail.tags) },
    { label: 'Đạo diễn', kind: 'director' as const, values: availableValues(detail.directors) },
    { label: 'Diễn viên', kind: 'actor' as const, values: availableValues(detail.actors) },
  ].filter((row) => row.values?.length);

  if (textRows.length === 0 && listRows.length === 0) return null;

  return (
    <dl className="movie-metadata">
      {textRows.map((row) => (
        <div className="movie-metadata-row" data-field={row.kind ?? 'duration'} key={row.label}>
          <dt>{row.label}:</dt>
          {row.values.length > 0 ? (
            <dd className="movie-metadata-chips">
              {row.values.map((value) => onSelect ? (
                <button
                  type="button"
                  className="movie-metadata-chip movie-metadata-chip-button"
                  key={`${row.label}-${value}`}
                  onClick={() => onSelect(row.kind as 'country', value)}
                >
                  {value}
                </button>
              ) : (
                <span className="movie-metadata-chip" key={`${row.label}-${value}`}>{value}</span>
              ))}
            </dd>
          ) : (
            <dd>{row.value}</dd>
          )}
        </div>
      ))}
      {listRows.map((row) => (
        <div className="movie-metadata-row" data-field={row.kind ?? 'duration'} key={row.label}>
          <dt>{row.label}:</dt>
          <dd className="movie-metadata-chips">
            {row.values?.map((value) => onSelect ? (
              <button
                type="button"
                className="movie-metadata-chip movie-metadata-chip-button"
                key={`${row.label}-${value}`}
                onClick={() => onSelect(row.kind, value)}
              >
                {value}
              </button>
            ) : (
              <span className="movie-metadata-chip" key={`${row.label}-${value}`}>{value}</span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
