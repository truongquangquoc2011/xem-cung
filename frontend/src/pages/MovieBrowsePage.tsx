import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AccountButton, WatchLaterButton } from '../components/AccountControls';
import { api } from '../api';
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
import { MovieMetadata } from '../components/MovieMetadata';
import { EpisodePicker } from '../components/EpisodePicker';
import { MovieSearchInput } from '../components/MovieSearchInput';
import { MovieTrailerButton } from '../components/MovieTrailerButton';
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon, LockIcon, PlayIcon, SearchIcon } from '../components/UiIcons';
import type { MovieDetail, MoviePage, RoomSummary } from '../types';
import { loadName } from '../utils';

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [movieDetail, setMovieDetail] = useState<MovieDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [personImage, setPersonImage] = useState<{ imageUrl: string; sourceUrl: string } | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<MovieFilters>(filters);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [pinModalRoom, setPinModalRoom] = useState<RoomSummary | null>(null);
  const [joinPinInput, setJoinPinInput] = useState('');
  const [joinPinError, setJoinPinError] = useState<string | null>(null);
  const [checkingPin, setCheckingPin] = useState(false);

  useEffect(() => setQueryInput(query), [query]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!metadataProfileName) {
      setPersonImage(null);
      return;
    }
    const controller = new AbortController();
    setPersonImage(null);
    api.personImage(metadataProfileName, controller.signal)
      .then((image) => setPersonImage(image.imageUrl ? image : null))
      .catch((requestError: Error) => {
        if (requestError.name !== 'AbortError') {
          console.warn(`Không tải được ảnh đại diện của ${metadataProfileName}:`, requestError);
        }
      });
    return () => controller.abort();
  }, [metadataProfileName]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api
      .searchMovies(
        query,
        page,
        category,
        '',
        controller.signal,
        filters.country,
        actor,
        director,
        tag,
      )
      .then(setData)
      .catch((requestError: Error) => {
        if (requestError.name !== 'AbortError') setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query, page, category, filters.country, actor, director, tag]);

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

  const joinRoom = async (event: FormEvent) => {
    event.preventDefault();
    const name = loadName().trim();
    if (!name) {
      setJoinError('Vui lòng nhập tên ở trang chủ trước khi vào phòng.');
      return;
    }
    const roomId = joinCode.trim().split('/').pop()?.toUpperCase() ?? '';
    if (!roomId) return;
    setJoining(true);
    setJoinError(null);
    try {
      const room = await api.getRoom(roomId);
      if (room.hasPin) {
        setPinModalRoom(room);
        setJoinPinInput('');
        setJoinPinError(null);
      } else {
        navigate(`/room/${room.id}`, { state: { name } });
      }
    } catch {
      setJoinError(`Không tìm thấy phòng ${roomId}.`);
    } finally {
      setJoining(false);
    }
  };

  const openMovieDetail = async (id: string) => {
    setMovieDetail(null);
    setDetailLoading(true);
    try {
      setMovieDetail(await api.movieDetail(id));
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setDetailLoading(false);
    }
  };

  const filterByMetadata = (
    kind: 'country' | 'genre' | 'tag' | 'director' | 'actor',
    value: string,
  ) => {
    setMovieDetail(null);
    const normalize = (text: string) =>
      text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
    if (kind === 'country') {
      const country = MOVIE_COUNTRIES.find((option) => normalize(option.label) === normalize(value));
      navigate(`/movies?${country ? `country=${country.slug}` : `q=${encodeURIComponent(value)}`}`);
      return;
    }
    if (kind === 'genre') {
      const genre = MOVIE_CATEGORIES.find((option) => normalize(option.label) === normalize(value));
      navigate(`/movies?${genre ? `category=${genre.slug}` : `q=${encodeURIComponent(value)}`}`);
      return;
    }
    navigate(`/movies?${kind}=${encodeURIComponent(value)}`);
  };

  const submitPinJoin = async (event: FormEvent) => {
    event.preventDefault();
    if (!pinModalRoom) return;
    const name = loadName().trim();
    const pin = joinPinInput.trim();
    if (!pin) {
      setJoinPinError('Vui lòng nhập mã PIN / mật khẩu phòng.');
      return;
    }
    setCheckingPin(true);
    setJoinPinError(null);
    try {
      const result = await api.verifyRoomPin(pinModalRoom.id, pin);
      if (!result.ok) {
        setJoinPinError('Mã PIN / mật khẩu không đúng!');
        return;
      }
      navigate(`/room/${pinModalRoom.id}`, { state: { name, pin } });
    } catch (requestError) {
      setJoinPinError((requestError as Error).message);
    } finally {
      setCheckingPin(false);
    }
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
          <section className="nav-mobile-section">
            <p className="nav-mobile-section-title">Vào phòng</p>
            <form className="nav-join movie-browse-join" onSubmit={joinRoom}>
              <input
                value={joinCode}
                onChange={(event) => {
                  setJoinCode(event.target.value);
                  setJoinError(null);
                }}
                placeholder="Mã phòng / link"
                aria-label="Mã phòng hoặc link mời"
              />
              <button className="btn btn-outline" disabled={joining || !joinCode.trim()}>
                {joining ? 'Đang vào…' : 'Vào phòng'}
              </button>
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
            </form>
          </section>
        </div>
        <AccountButton />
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
        {joinError && <p className="error-text movie-browse-join-error" role="alert">{joinError}</p>}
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
                    onClick={() => void openMovieDetail(movie.id)}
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
      {(detailLoading || movieDetail) && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setMovieDetail(null)}>
          <div className="modal movie-detail-modal" role="dialog" aria-modal="true" aria-label={movieDetail?.title ?? 'Chi tiết phim'}>
            <header className="modal-head">
              <h2>Chi tiết phim</h2>
              <button className="btn btn-ghost icon" type="button" onClick={() => setMovieDetail(null)} aria-label="Đóng">
                <CloseIcon />
              </button>
            </header>
            <div className="modal-body">
              {detailLoading && <div className="spinner" aria-label="Đang tải" />}
              {movieDetail && (
                <div className={`movie-detail ${movieDetail.poster ? '' : 'no-poster'}`}>
                  {movieDetail.poster && (
                    <div className="detail-backdrop" style={{ backgroundImage: `url(${movieDetail.poster})` }} aria-hidden="true" />
                  )}
                  {movieDetail.poster && (
                    <img src={movieDetail.poster} alt={movieDetail.title} className="detail-poster" />
                  )}
                  <div className="detail-summary">
                    <h3>{movieDetail.title}</h3>
                    {movieDetail.originalTitle && movieDetail.originalTitle !== movieDetail.title && (
                      <p className="detail-original-title">{movieDetail.originalTitle}</p>
                    )}
                    {movieDetail.year && <p className="muted">{movieDetail.year}</p>}
                  </div>
                  <div className="detail-info">
                    <MovieMetadata detail={movieDetail} onSelect={filterByMetadata} />
                    {movieDetail.description && <p className="detail-desc">{movieDetail.description}</p>}
                    <div className="movie-detail-actions">
                      <div className="movie-detail-action-row">
                        {movieDetail.episodes.length > 0 && (
                        <button
                          className="btn btn-primary"
                          type="button"
                          onClick={() => navigate(`/xem/${encodeURIComponent(movieDetail.id)}?tap=0`)}
                        >
                          <PlayIcon /> Xem phim
                        </button>
                        )}
                        <WatchLaterButton movie={movieDetail} />
                        <MovieTrailerButton trailerUrl={movieDetail.trailerUrl} movieTitle={movieDetail.title} />
                      </div>
                      {movieDetail.episodes.length > 1 && (
                          <EpisodePicker
                            episodes={movieDetail.episodes}
                            onPick={(episode) => {
                              const episodeIndex = movieDetail.episodes.findIndex(
                                (candidate) => candidate.url === episode.url,
                              );
                              if (episodeIndex >= 0) {
                                navigate(`/xem/${encodeURIComponent(movieDetail.id)}?tap=${episodeIndex}`);
                              }
                            }}
                          />
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {pinModalRoom && (
        <div className="modal-backdrop" onClick={() => setPinModalRoom(null)}>
          <div className="modal-card pin-modal-card" onClick={(event) => event.stopPropagation()}>
            <header className="modal-head">
              <div>
                <p className="kicker"><LockIcon className="kicker-icon" /> Phòng Riêng Tư</p>
                <h3 className="pin-modal-title" title={pinModalRoom.title}>{pinModalRoom.title}</h3>
                <span className="room-code-pill">#{pinModalRoom.id}</span>
              </div>
              <button className="btn btn-ghost" type="button" onClick={() => setPinModalRoom(null)} aria-label="Đóng">
                <CloseIcon />
              </button>
            </header>
            <form className="pin-modal-form" onSubmit={submitPinJoin}>
              <p className="muted">Phòng này được bảo vệ bằng mã PIN / mật khẩu. Nhập mã PIN để vào phòng:</p>
              <input
                type="password"
                value={joinPinInput}
                onChange={(event) => {
                  setJoinPinInput(event.target.value);
                  setJoinPinError(null);
                }}
                placeholder="Nhập mã PIN / mật khẩu…"
                autoFocus
                maxLength={12}
                aria-label="Nhập mã PIN"
              />
              {joinPinError && <p className="error-text">{joinPinError}</p>}
              <div className="pin-modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setPinModalRoom(null)}>
                  Huỷ
                </button>
                <button type="submit" className="btn btn-primary" disabled={checkingPin}>
                  {checkingPin ? 'Đang kiểm tra…' : 'Mở khoá & Vào phòng'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
