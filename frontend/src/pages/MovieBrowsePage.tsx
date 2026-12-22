import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { RoomHub } from '../components/RoomHub';
import { AccountButton } from '../components/AccountControls';
import { api } from '../api';
import { useAccount } from '../account';
import { preloadImages, withDeadline } from '../pageLoading';
import { PageLoading } from '../components/PageLoading';
import {
  COUNTRY_CATEGORY_SLUGS,
  MOVIE_CATEGORIES,
  MOVIE_COUNTRIES,
  MOVIE_GENRES,
} from '../constants/movies';
import {
  EMPTY_MOVIE_FILTERS,
  filterMovies,
  MovieFilterDrawer,
  sortMovies,
  type MovieFilters,
} from '../components/MovieFilterDrawer';
import { Logo } from '../components/Logo';
import { QuickFilter } from '../components/QuickFilter';
import { MovieSearchInput } from '../components/MovieSearchInput';
import { movieDetailPath } from '../components/MovieSocialActions';
import { ArrowLeftIcon, ArrowRightIcon, PlayIcon, SearchIcon } from '../components/UiIcons';
import type { MoviePage } from '../types';

function readFilters(params: URLSearchParams): MovieFilters {
  return {
    country: params.get('country') ?? '',
    year: params.get('year') ?? '',
    quality: params.get('quality') ?? '',
    language: params.get('language') ?? '',
    status: params.get('status') ?? '',
    sort: params.get('sort') ?? '',
  };
}

export function MovieBrowsePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const query = searchParams.get('q') ?? '';
  const category = searchParams.get('category') ?? '';
  const actor = searchParams.get('actor') ?? '';
  const director = searchParams.get('director') ?? '';
  const tag = searchParams.get('tag') ?? '';
  const metadataProfileName = actor || director || '';
  const metadataProfileInitials = metadataProfileName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const [queryInput, setQueryInput] = useState(query);
  const [data, setData] = useState<MoviePage | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const { ready: accountReady } = useAccount();
  const [error, setError] = useState<string | null>(null);
  const [personImage, setPersonImage] = useState<{ imageUrl: string; sourceUrl: string } | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<MovieFilters>(filters);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => setQueryInput(query), [query]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const requestKey = JSON.stringify([query, page, category, filters.country, actor, director, tag]);
  const loading = loadedKey !== requestKey;
  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    const films = withDeadline(api.searchMovies(query, page, category, '', controller.signal, filters.country, actor, director, tag));
    const profile = metadataProfileName
      ? withDeadline(api.personImage(metadataProfileName, controller.signal), 5000)
        .then(image => image.imageUrl ? image : null).catch(() => null)
      : Promise.resolve(null);
    Promise.allSettled([films, profile]).then(async ([movies, person]) => {
      if (controller.signal.aborted) return;
      const nextData = movies.status === 'fulfilled' ? movies.value : null;
      const nextPerson = person.status === 'fulfilled' ? person.value : null;
      await preloadImages([nextPerson?.imageUrl, ...(nextData?.items ?? []).map(movie => movie.poster)]);
      if (controller.signal.aborted) return;
      setData(nextData); setPersonImage(nextPerson);
      setError(movies.status === 'rejected' ? (movies.reason as Error).message : null);
      setLoadedKey(requestKey);
    });
    return () => controller.abort();
  }, [requestKey, query, page, category, filters.country, actor, director, tag, metadataProfileName]);

  const updateParams = (values: Record<string, string>) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      Object.entries(values).forEach(([key, value]) => {
        if (value) next.set(key, value);
        else next.delete(key);
      });
      next.delete('page');
      return next;
    });
  };

  const setPage = (nextPage: number) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set('page', String(nextPage));
      return next;
    });
  };

  const selectCategory = (slug: string) => {
    setMobileMenuOpen(false);
    updateParams({
      category: slug,
      country: slug && COUNTRY_CATEGORY_SLUGS.includes(slug) ? '' : filters.country,
      q: '',
    });
  };

  const selectCountry = (country: string) => {
    setMobileMenuOpen(false);
    updateParams({
      country,
      category: country && COUNTRY_CATEGORY_SLUGS.includes(category) ? '' : category,
    });
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    updateParams({ q: queryInput.trim(), category: '' });
  };

  const openFilters = () => {
    setDraftFilters(filters);
    setFilterOpen(true);
  };

  const closeFilters = () => {
    setDraftFilters(filters);
    setFilterOpen(false);
  };

  const applyFilters = () => {
    updateParams({ ...draftFilters });
    setFilterOpen(false);
  };

  const matchingMovies = sortMovies(
    filterMovies(data?.items ?? [], filters),
    filters.sort,
  );
  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const categoryLabel = MOVIE_CATEGORIES.find((option) => option.slug === category)?.label;
  const countryLabel = MOVIE_COUNTRIES.find((option) => option.slug === filters.country)?.label;
  const title = actor
    ? `Diễn viên: ${actor}`
    : director
      ? `Đạo diễn: ${director}`
      : tag
        ? `Từ khóa: ${tag}`
        : query
          ? 'Kết quả tìm kiếm'
          : categoryLabel ?? countryLabel ?? 'Khám phá phim';
  const genreValue = MOVIE_GENRES.some((option) => option.slug === category) ? category : '';
  const matchingCount =
    draftFilters.country === filters.country
      ? filterMovies(data?.items ?? [], draftFilters).length
      : 0;
  if (loading || !accountReady) return <PageLoading label="Đang tải kho phim…"/>;
  return (
    <div className="movie-browse-page">
      <nav className={`topnav solid movie-browse-nav ${mobileMenuOpen ? 'mobile-menu-open' : ''}`}>
        <Logo size="lg" />
        <div className="topnav-menu-panel" id="browse-mobile-menu">
          <div className="nav-mobile-header">
            <Logo />
            <button
              className="icon-btn"
              type="button"
              aria-label="Đóng menu"
              onClick={() => setMobileMenuOpen(false)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <section className="nav-mobile-section">
            <p className="nav-mobile-section-title">Khám phá phim</p>
            <div className="topnav-quick-filters movie-browse-quick-nav">
              <QuickFilter
                filterId="genre"
                label="Thể loại"
                allLabel="Tất cả thể loại"
                value={genreValue}
                options={MOVIE_GENRES}
                onSelect={selectCategory}
              />
              <button
                className={`quick-filter-trigger quick-category-link ${category === 'phim-bo' ? 'active' : ''}`}
                type="button"
                aria-pressed={category === 'phim-bo'}
                onClick={() => selectCategory('phim-bo')}
              >
                Phim bộ
              </button>
              <button
                className={`quick-filter-trigger quick-category-link ${category === 'phim-le' ? 'active' : ''}`}
                type="button"
                aria-pressed={category === 'phim-le'}
                onClick={() => selectCategory('phim-le')}
              >
                Phim lẻ
              </button>
              <button
                className={`quick-filter-trigger quick-category-link ${category === 'phim-chieu-rap' ? 'active' : ''}`}
                type="button"
                aria-pressed={category === 'phim-chieu-rap'}
                onClick={() => selectCategory('phim-chieu-rap')}
              >
                Phim chiếu rạp
              </button>
              <QuickFilter
                filterId="country"
                label="Quốc gia"
                allLabel="Tất cả quốc gia"
                value={filters.country}
                options={MOVIE_COUNTRIES}
                onSelect={selectCountry}
              />
            </div>
          </section>
          <div className="nav-download-wrap">
              {!(
                window.location.hostname === 'tauri.localhost' ||
                window.location.protocol === 'tauri:' ||
                '__TAURI_INTERNALS__' in window ||
                '__TAURI__' in window
              ) && (
                <a className="btn btn-primary" href="/download.html" title="Tải Xem Cùng Desktop (Windows / macOS)">
                  Tải App
                </a>
              )}
          </div>
        </div>
        <AccountButton />
        <RoomHub />
        <button
          className="icon-btn nav-menu-toggle"
          type="button"
          aria-label={mobileMenuOpen ? 'Đóng menu' : 'Mở menu'}
          aria-expanded={mobileMenuOpen}
          aria-controls="browse-mobile-menu"
          onClick={() => setMobileMenuOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {mobileMenuOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
          </svg>
        </button>
        {mobileMenuOpen && (
          <button
            className="nav-menu-backdrop"
            type="button"
            aria-label="Đóng menu"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
      </nav>

      <main className="movie-browse-main">
        <header className="movie-browse-heading">
          {metadataProfileName ? (
            <div className="movie-person-profile">
              <div className="movie-person-avatar" aria-label={`Ảnh đại diện ${metadataProfileName}`}>
                {personImage?.imageUrl ? (
                  <img
                    src={personImage.imageUrl}
                    alt={`Ảnh ${metadataProfileName}`}
                    onError={() => setPersonImage(null)}
                  />
                ) : (
                  <span>{metadataProfileInitials}</span>
                )}
              </div>
              <div>
                <p className="movie-browse-eyebrow">
                  {actor ? 'DIỄN VIÊN' : 'ĐẠO DIỄN'}
                </p>
                <h1>{metadataProfileName}</h1>
                <p className="movie-browse-description">
                  {actor ? `Danh sách phim có ${actor}` : `Danh sách phim do ${director} đạo diễn`}
                </p>
                {personImage?.sourceUrl && (
                  <a
                    className="movie-person-image-credit"
                    href={personImage.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    title="Nguồn ảnh: Wikipedia"
                  >
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div>
              <p className="movie-browse-eyebrow">XEM CÙNG · THƯ VIỆN PHIM</p>
              <h1>{title}</h1>
              <p className="movie-browse-description">
                {query
                  ? `Đang tìm “${query}”`
                  : tag
                    ? `Phim có từ khóa ${tag}`
                    : 'Chọn thể loại hoặc bộ lọc để tìm bộ phim phù hợp với bạn.'}
              </p>
            </div>
          )}
          {data && !loading && (
            <div className="movie-browse-count">
              <strong>{matchingMovies.length}</strong>
              <span>phim trên trang này</span>
            </div>
          )}
        </header>

        <section className="movie-browse-controls" aria-label="Tìm kiếm và lọc phim">
          <div className="movie-browse-search-row">
            <form className="movie-browse-search" onSubmit={submitSearch}>
              <MovieSearchInput
                value={queryInput}
                onChange={setQueryInput}
                onClear={() => {
                  setQueryInput('');
                  if (query) updateParams({ q: '' });
                }}
              />
              <button className="btn btn-primary" type="submit" aria-label="Tìm kiếm">
                Tìm kiếm
              </button>
            </form>
            <div className="movie-browse-filterbar">
              <button
                className={`discover-filter-button movie-browse-filter-button ${activeFilterCount ? 'active' : ''}`}
                type="button"
                onClick={openFilters}
                aria-haspopup="dialog"
                aria-expanded={filterOpen}
              >
                <span>Bộ lọc</span>
                {activeFilterCount > 0 && (
                  <span className="discover-filter-count">{activeFilterCount}</span>
                )}
              </button>
            </div>
          </div>

        </section>

        <section className="movie-browse-results" aria-live="polite">
          {loading && <div className="spinner" aria-label="Đang tải phim" />}
          {!loading && error && <p className="error-text">{error}</p>}
          {!loading && !error && data && matchingMovies.length === 0 && (
            <div className="movie-browse-empty">
              <span aria-hidden="true"><SearchIcon /></span>
              <h2>Chưa tìm thấy phim phù hợp</h2>
              <p>Thử đổi từ khóa hoặc bỏ bớt tiêu chí lọc nhé.</p>
            </div>
          )}
          {!loading && !error && matchingMovies.length > 0 && (
            <>
              <div className="movie-browse-results-heading">
                <h2>Danh sách phim</h2>
                {data && (
                  <span>
                    Trang {data.page} / {data.totalPages}
                  </span>
                )}
              </div>
              <div className="movie-grid">
                {matchingMovies.map((movie) => (
                  <button
                    key={movie.id}
                    className="movie-card"
                    type="button"
                    onClick={() => navigate(movieDetailPath(movie.id), { state: { preview: movie, from: "/movies?" + searchParams.toString() } })}
                  >
                    <div className="poster-wrap">
                      {movie.poster && <img src={movie.poster} alt="" loading="lazy" />}
                      {movie.currentEpisode && <span className="ep-badge">{movie.currentEpisode}</span>}
                      <span className="poster-play" aria-hidden="true"><PlayIcon /></span>
                    </div>
                    <span className="movie-title">{movie.title}</span>
                    {query && movie.originalTitle?.trim() &&
                      movie.originalTitle.trim().localeCompare(movie.title.trim(), 'vi', { sensitivity: 'base' }) !== 0 && (
                        <span className="movie-search-alias muted small" title={movie.originalTitle}>{movie.originalTitle}</span>
                      )}
                    <span className="muted small">
                      {[movie.year, movie.quality].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                ))}
              </div>
              {data && data.totalPages > 1 && (
                <div className="pager">
                  <button
                    className="btn btn-ghost"
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    <ArrowLeftIcon /> Trước
                  </button>
                  <span className="muted">Trang {page} / {data.totalPages}</span>
                  <button
                    className="btn btn-ghost"
                    type="button"
                    disabled={page >= data.totalPages}
                    onClick={() => setPage(page + 1)}
                  >
                    Sau <ArrowRightIcon />
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </main>

      {filterOpen && (
        <MovieFilterDrawer
          filters={draftFilters}
          matchingCount={matchingCount}
          onChange={setDraftFilters}
          onClose={closeFilters}
          onApply={applyFilters}
          onClear={() => setDraftFilters({ ...EMPTY_MOVIE_FILTERS })}
        />
      )}
    </div>
  );
}
