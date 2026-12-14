import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAccount } from '../account';
import { AccountButton, WatchLaterButton, WatchLaterRow } from '../components/AccountControls';
import { ContinueRow } from '../components/ContinueRow';
import { EpisodePicker } from '../components/EpisodePicker';
import { formatEpisodeLabel } from '../episodes';
import { Logo } from '../components/Logo';
import { CloseIcon, FlameIcon, LockIcon, PlayIcon, SparklesIcon, StarIcon } from '../components/UiIcons';
import { MovieMetadata } from '../components/MovieMetadata';
import { MovieSearchInput } from '../components/MovieSearchInput';
import { MovieTrailerButton } from '../components/MovieTrailerButton';
import { EMPTY_MOVIE_FILTERS, type MovieFilters } from '../components/MovieFilterDrawer';
import { PosterRow } from '../components/PosterRow';
import { QuickFilter } from '../components/QuickFilter';
import { listProgress, removeProgress } from '../progress';
import {
  COUNTRY_CATEGORY_SLUGS,
  HOT_PERIODS,
  MOVIE_CATEGORIES,
  MOVIE_COUNTRIES,
  MOVIE_GENRES,
  type HotPeriod,
} from '../constants/movies';
import type { MovieDetail, MovieSummary, RoomSummary, VideoSource } from '../types';
import { loadName, saveName, toVideoSource } from '../utils';

function pickRandomMovies(movies: MovieSummary[], count: number): MovieSummary[] {
  const shuffled = [...movies];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled.slice(0, count);
}

function pickNewestMovie(movies: MovieSummary[]): MovieSummary | undefined {
  const moviesWithYear = movies
    .map((movie) => ({ movie, year: Number(movie.year?.match(/\d{4}/)?.[0]) }))
    .filter(({ year }) => Number.isFinite(year));
  if (moviesWithYear.length === 0) return pickRandomMovies(movies, 1)[0];

  const newestYear = Math.max(...moviesWithYear.map(({ year }) => year));
  const newestMovies = moviesWithYear
    .filter(({ year }) => year === newestYear)
    .map(({ movie }) => movie);
  return pickRandomMovies(newestMovies, 1)[0];
}

function takeUniqueMovies(
  movies: MovieSummary[],
  seenIds: Set<string>,
  count = 12,
): MovieSummary[] {
  const unique: MovieSummary[] = [];
  for (const movie of movies) {
    if (seenIds.has(movie.id)) continue;
    seenIds.add(movie.id);
    unique.push(movie);
    if (unique.length === count) break;
  }
  return unique;
}

function hasAudioLabel(movie: MovieSummary, label: string): boolean {
  return (movie.quality ?? '').toLocaleLowerCase('vi').includes(label.toLocaleLowerCase('vi'));
}

interface HomeCategoryFeeds {
  newMovies: MovieSummary[];
  moreMovies: MovieSummary[];
  newSeries: MovieSummary[];
  moreSeries: MovieSummary[];
}

export function HomePage() {
  const navigate = useNavigate();
  const nameRef = useRef<HTMLInputElement>(null);
  const navSearchInputRef = useRef<HTMLInputElement>(null);
  const navSearchControlRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(loadName());
  const [code, setCode] = useState('');
  const [navSearchOpen, setNavSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [roomTitleInput, setRoomTitleInput] = useState('');
  const [roomPinInput, setRoomPinInput] = useState('');
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [pinModalRoom, setPinModalRoom] = useState<RoomSummary | null>(null);
  const [joinPinInput, setJoinPinInput] = useState('');
  const [joinPinError, setJoinPinError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [popular, setPopular] = useState<MovieSummary[]>([]);
  const [more, setMore] = useState<MovieSummary[]>([]);
  const [categoryFeeds, setCategoryFeeds] = useState<HomeCategoryFeeds>({
    newMovies: [],
    moreMovies: [],
    newSeries: [],
    moreSeries: [],
  });
  const [categoryFeedsLoaded, setCategoryFeedsLoaded] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useAccount();
  const [, setGuestProgressRevision] = useState(0);
  const continueItems = listProgress();

  // Tìm kiếm & lọc thể loại ngay trên trang chủ (giữ nguyên từ khoá khi quay lại)
  const [searchInput, setSearchInput] = useState(() => {
    try {
      return sessionStorage.getItem('xemcung.home.query') ?? '';
    } catch {
      return '';
    }
  });
  // Phim hot theo thời gian (today / week / month)
  const [hotPeriod, setHotPeriod] = useState<HotPeriod>('today');
  const [hotItems, setHotItems] = useState<MovieSummary[]>([]);
  const [hotLoading, setHotLoading] = useState(false);
  const [posterDetail, setPosterDetail] = useState<MovieDetail | null>(null);
  const [posterDetailLoading, setPosterDetailLoading] = useState(false);

  // Chọn tập cho phim nhiều tập trước khi tạo phòng
  const [pickedDetail, setPickedDetail] = useState<MovieDetail | null>(null);

  // Hero carousel lấy phim mới từ nhiều quốc gia
  interface HeroSlide {
    movie: MovieSummary;
    country: string;
    tagLabel: string;
  }
  const [heroSlides, setHeroSlides] = useState<HeroSlide[]>([]);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [heroDetails, setHeroDetails] = useState<Record<string, MovieDetail>>({});

  useEffect(() => {
    if (!createRoomOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        setCreateRoomOpen(false);
        setError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [createRoomOpen, busy]);

  useEffect(() => {
    if (!navSearchOpen) return;

    navSearchInputRef.current?.focus();
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !navSearchControlRef.current?.contains(event.target)) {
        setNavSearchOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavSearchOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [navSearchOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    let cancelled = false;
    api.searchMovies('', 1).then((p) => setPopular(p.items)).catch(() => {});
    api.searchMovies('', 2).then((p) => setMore(p.items)).catch(() => {});
    Promise.allSettled([
      api.searchMovies('', 1, 'phim-le'),
      api.searchMovies('', 2, 'phim-le'),
      api.searchMovies('', 1, 'phim-bo'),
      api.searchMovies('', 2, 'phim-bo'),
    ]).then((results) => {
      const getItems = (result: (typeof results)[number], label: string) => {
        if (result.status === 'rejected') {
          console.error(`Không tải được danh sách ${label}:`, result.reason);
          return [];
        }
        return result.value.items;
      };
      if (cancelled) return;
      setCategoryFeeds({
        newMovies: getItems(results[0], 'phim lẻ mới'),
        moreMovies: getItems(results[1], 'phim lẻ'),
        newSeries: getItems(results[2], 'phim bộ mới'),
        moreSeries: getItems(results[3], 'phim bộ'),
      });
      setCategoryFeedsLoaded(true);
    });
    Promise.allSettled(
      MOVIE_COUNTRIES.map(({ slug }) => api.searchMovies('', 1, slug, '')),
    ).then((countryResults) => {
      const combined = countryResults.flatMap((result, index): HeroSlide[] => {
        if (result.status !== 'fulfilled') return [];
        const country = MOVIE_COUNTRIES[index];
        const movie = pickNewestMovie(result.value.items.slice(0, 12));
        return movie
          ? [{ movie, country: country.slug, tagLabel: `Phim ${country.label}` }]
          : [];
      });
      if (combined.length > 0) {
        setHeroIndex(Math.floor(Math.random() * combined.length));
      }
      setHeroSlides(combined);
    });
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelled = true;
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  // Chỉ tải chi tiết phim đang hiện trên banner (trước đây tải cùng lúc cả 6 phim)
  const activeHeroId = heroSlides[heroIndex]?.movie.id;
  useEffect(() => {
    if (!activeHeroId || heroDetails[activeHeroId]) return;
    let cancelled = false;
    api
      .movieDetail(activeHeroId)
      .then((d) => !cancelled && setHeroDetails((prev) => ({ ...prev, [activeHeroId]: d })))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeHeroId, heroDetails]);

  useEffect(() => {
    if (heroSlides.length <= 1 || heroPaused) return;
    const timer = window.setInterval(() => {
      setHeroIndex((i) => (i + 1) % heroSlides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [heroSlides.length, heroPaused]);

  useEffect(() => {
    let cancelled = false;
    setHotLoading(true);
    api
      .searchMovies('', 1, '', hotPeriod)
      .then((p) => {
        if (!cancelled) setHotItems(p.items);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHotLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hotPeriod]);

  const navigateToMovies = (
    query = '',
    category = '',
    filters: MovieFilters = EMPTY_MOVIE_FILTERS,
  ) => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (category) params.set('category', category);
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    const search = params.toString();
    navigate(`/movies${search ? `?${search}` : ''}`);
  };

  const selectQuickCountry = (country: string) => {
    navigateToMovies('', '', { ...EMPTY_MOVIE_FILTERS, country });
  };

  const activeSlide = heroSlides[heroIndex] ?? (
    popular[0] ? { movie: popular[0], country: '', tagLabel: 'Mới cập nhật' } : null
  );
  const activeDetail = activeSlide ? heroDetails[activeSlide.movie.id] : undefined;
  const heroBg = activeSlide?.movie.backdrop || activeSlide?.movie.poster;
  const seenHomepageMovieIds = new Set(heroSlides.map((slide) => slide.movie.id));
  const visibleHotItems = takeUniqueMovies(hotLoading ? [] : hotItems, seenHomepageMovieIds, 12);
  const newMovieItems = takeUniqueMovies(categoryFeeds.newMovies, seenHomepageMovieIds);
  const newSeriesItems = takeUniqueMovies(categoryFeeds.newSeries, seenHomepageMovieIds);
  const movieFeedIds = new Set(
    [...categoryFeeds.newMovies, ...categoryFeeds.moreMovies].map((movie) => movie.id),
  );
  const seriesFeedIds = new Set(
    [...categoryFeeds.newSeries, ...categoryFeeds.moreSeries].map((movie) => movie.id),
  );
  const topMovieItems = takeUniqueMovies(
    [
      ...(!hotLoading ? hotItems.filter((movie) => movieFeedIds.has(movie.id)) : []),
      ...categoryFeeds.moreMovies,
    ],
    seenHomepageMovieIds,
  );
  const topSeriesItems = takeUniqueMovies(
    [
      ...(!hotLoading ? hotItems.filter((movie) => seriesFeedIds.has(movie.id)) : []),
      ...categoryFeeds.moreSeries,
    ],
    seenHomepageMovieIds,
  );
  const audioFeed = [
    ...categoryFeeds.newMovies,
    ...categoryFeeds.moreMovies,
    ...categoryFeeds.newSeries,
    ...categoryFeeds.moreSeries,
    ...popular,
    ...more,
  ];
  const dubbedItems = takeUniqueMovies(
    audioFeed.filter((movie) => hasAudioLabel(movie, 'thuyết minh')),
    seenHomepageMovieIds,
  );
  const voicedItems = takeUniqueMovies(
    audioFeed.filter((movie) => hasAudioLabel(movie, 'lồng tiếng')),
    seenHomepageMovieIds,
  );
  const visibleMoreItems = takeUniqueMovies(more, seenHomepageMovieIds, 24);

  const requireName = () => {
    const n = name.trim();
    if (!n) {
      setError('Nhập tên của bạn trước nhé.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setCreateRoomOpen(true);
      window.setTimeout(() => nameRef.current?.focus(), 0);
      return null;
    }
    saveName(n);
    return n;
  };

  const createRoom = async (
    busyKey: string,
    initialSource?: VideoSource,
    initialMovieDetail?: MovieDetail,
  ) => {
    const n = requireName();
    if (!n) return;
    setBusy(busyKey);
    setError(null);
    try {
      const customTitle = roomTitleInput.trim() || (initialMovieDetail ? `Phòng xem ${initialMovieDetail.title}` : `Phòng của ${n}`);
      const customPin = roomPinInput.trim();
      const created = await api.createRoom(customTitle, customPin);
      if (created.hostToken) {
        try {
          localStorage.setItem(`xemcung.host.${created.id}`, created.hostToken);
        } catch {
          /* ignore */
        }
      }
      navigate(`/room/${created.id}`, {
        state: { name: n, pin: customPin, initialSource, initialMovieDetail },
      });
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const enterExistingRoom = (room: RoomSummary) => {
    const n = requireName();
    if (!n) return;
    if (room.hasPin) {
      setJoinPinInput('');
      setJoinPinError(null);
      setPinModalRoom(room);
      return;
    }
    navigate(`/room/${room.id}`, { state: { name: n } });
  };

  const submitPinJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!pinModalRoom) return;
    const n = requireName();
    if (!n) return;
    const candidate = joinPinInput.trim();
    if (!candidate) {
      setJoinPinError('Vui lòng nhập mã PIN / mật khẩu phòng.');
      return;
    }
    setBusy('pin-verify');
    setJoinPinError(null);
    try {
      const res = await api.verifyRoomPin(pinModalRoom.id, candidate);
      setBusy(null);
      if (!res.ok) {
        setJoinPinError('Mã PIN / mật khẩu không đúng!');
        return;
      }
      const targetId = pinModalRoom.id;
      setPinModalRoom(null);
      navigate(`/room/${targetId}`, { state: { name: n, pin: candidate } });
    } catch (err) {
      setBusy(null);
      setJoinPinError((err as Error).message);
    }
  };

  const openPosterDetail = async (m: MovieSummary) => {
    setPosterDetail(null);
    setPosterDetailLoading(true);
    try {
      setPosterDetail(await api.movieDetail(m.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPosterDetailLoading(false);
    }
  };

  const filterByMetadata = (
    kind: 'country' | 'genre' | 'tag' | 'director' | 'actor',
    value: string,
  ) => {
    setPosterDetail(null);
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

  /** Xem một mình: mở trang xem riêng, không tạo phòng, không cần nhập tên. */
  const watchSolo = (m: MovieSummary) => {
    navigate(`/xem/${encodeURIComponent(m.id)}`);
  };

  /** Xem cùng bạn bè: 1 tập thì tạo phòng chiếu luôn, nhiều tập thì chọn tập trước khi vào phòng. */
  const watchTogether = async (m: MovieSummary) => {
    if (!requireName()) return;
    setBusy(m.id);
    setError(null);
    try {
      const d = await api.movieDetail(m.id);
      if (d.episodes.length === 0) throw new Error('Phim này chưa có bản phát được.');
      if (d.episodes.length === 1) {
        const ep = d.episodes[0];
        await createRoom(m.id, toVideoSource(ep.url, d.title), d);
        return;
      }
            setPickedDetail(d);
      setBusy(null);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const join = async (e: FormEvent) => {
    e.preventDefault();
    const n = requireName();
    if (!n) return;
    const id = code.trim().split('/').pop()?.toUpperCase() ?? '';
    if (!id) return;
    setBusy('join');
    setError(null);
    try {
      const room = await api.getRoom(id);
      setBusy(null);
      enterExistingRoom(room);
    } catch {
      setError(`Không tìm thấy phòng ${id}.`);
      setBusy(null);
    }
  };

  const submitHomeSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    try {
      sessionStorage.setItem('xemcung.home.query', searchInput);
    } catch {
      /* ignore */
    }
    setNavSearchOpen(false);
    navigateToMovies(q);
  };

  const selectHomeCategory = (slug: string) => {
    const filters = COUNTRY_CATEGORY_SLUGS.includes(slug)
      ? { ...EMPTY_MOVIE_FILTERS, country: '' }
      : EMPTY_MOVIE_FILTERS;
    navigateToMovies('', slug, filters);
  };

  return (
    <div className="home">
      <nav className={`topnav ${scrolled ? 'solid' : ''} ${mobileMenuOpen ? 'mobile-menu-open' : ''}`}>
        <Logo size="lg" />
        <div className="topnav-menu-panel" id="home-mobile-menu">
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
            <div className="topnav-quick-filters">
              <QuickFilter
                filterId="genre"
                label="Thể loại"
                allLabel="Tất cả thể loại"
                value=""
                options={MOVIE_GENRES}
                onSelect={selectHomeCategory}
              />
              <button
                className="quick-filter-trigger quick-category-link"
                type="button"
                aria-pressed={false}
                onClick={() => selectHomeCategory('phim-bo')}
              >
                Phim bộ
              </button>
              <button
                className="quick-filter-trigger quick-category-link"
                type="button"
                aria-pressed={false}
                onClick={() => selectHomeCategory('phim-le')}
              >
                Phim lẻ
              </button>
              <button
                className="quick-filter-trigger quick-category-link"
                type="button"
                aria-pressed={false}
                onClick={() => selectHomeCategory('phim-chieu-rap')}
              >
                Phim chiếu rạp
              </button>
              <QuickFilter
                filterId="country"
                label="Quốc gia"
                allLabel="Tất cả quốc gia"
                value=""
                options={MOVIE_COUNTRIES}
                onSelect={selectQuickCountry}
              />
            </div>
          </section>
          <section className="nav-mobile-section">
            <p className="nav-mobile-section-title">Vào phòng</p>
            <form className="nav-join" onSubmit={join}>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Mã phòng / link"
                aria-label="Mã phòng hoặc link mời"
              />
              <button className="btn btn-outline" disabled={!!busy || !code.trim()}>
                Vào phòng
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
        <div className="nav-search-control" ref={navSearchControlRef}>
          <AccountButton onOpen={() => setNavSearchOpen(false)} />
          <button
            className={`icon-btn nav-search-toggle ${navSearchOpen ? 'active' : ''}`}
            type="button"
            aria-label="Tìm kiếm phim"
            aria-expanded={navSearchOpen}
            aria-controls="home-nav-search"
            onClick={() => setNavSearchOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 4.5 4.5" />
            </svg>
          </button>
          {navSearchOpen && (
            <div className="nav-search-panel" id="home-nav-search">
              <form className="nav-search-form" onSubmit={submitHomeSearch}>
                <MovieSearchInput
                  inputRef={navSearchInputRef}
                  value={searchInput}
                  onChange={setSearchInput}
                  onClear={() => {
                    setSearchInput('');
                    try { sessionStorage.removeItem('xemcung.home.query'); } catch { /* browser storage disabled */ }
                  }}
                />
                <button className="btn btn-primary" type="submit">
                  Tìm
                </button>
              </form>
            </div>
          )}
        </div>
        <button
          className="icon-btn nav-menu-toggle"
          type="button"
          aria-label={mobileMenuOpen ? 'Đóng menu' : 'Mở menu'}
          aria-expanded={mobileMenuOpen}
          aria-controls="home-mobile-menu"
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

      <header
        className="hero hero-cinema"
        onMouseEnter={() => setHeroPaused(true)}
        onMouseLeave={() => setHeroPaused(false)}
      >
        <div
          key={activeSlide?.movie.id ?? 'default'}
          className="hero-backdrop"
          style={heroBg ? { backgroundImage: `url(${heroBg})` } : undefined}
          aria-hidden="true"
        />
        <div className="hero-shade" aria-hidden="true" />

        <div className="hero-content hero-cinema-content">
          <div className="hero-badges">
            <span className={`hero-badge ${activeSlide?.country === 'viet-nam' ? 'vn' : 'international'}`}>
              {activeSlide?.country === 'viet-nam' ? (
                <StarIcon className="hero-badge-icon" />
              ) : (
                <SparklesIcon className="hero-badge-icon" />
              )}
              {activeSlide?.tagLabel ?? 'Phòng chiếu online'}
            </span>
          </div>

          <h1 className="hero-movie-title">
            {activeSlide?.movie.title ?? (
              <>
                Xem phim cùng nhau, <em>dù ở xa.</em>
              </>
            )}
          </h1>

          {activeSlide && (
            <p className="hero-meta">
              {[
                activeSlide.movie.year,
                activeSlide.movie.currentEpisode || (activeDetail?.episodes.length ? `${activeDetail.episodes.length} tập` : ''),
                activeSlide.movie.quality,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}

          <p className="hero-desc">
            {activeDetail?.description ||
              'Tạo phòng, gửi link cho bạn bè. Ai bấm dừng hay tua, cả phòng cùng theo. Vừa xem vừa trò chuyện như ngồi chung một rạp.'}
          </p>

          <div className="hero-actions">
            {activeSlide && (
              <>
                <button
                  type="button"
                  className="btn btn-play-hero"
                  disabled={!!busy}
                  onClick={() => watchSolo(activeSlide.movie)}
                  title="Xem một mình, không cần tạo phòng"
                >
                  <PlayIcon className="button-icon" /> Xem ngay
                </button>
                <button
                  type="button"
                  className="btn btn-info-hero"
                  disabled={!!busy}
                  onClick={() => void watchTogether(activeSlide.movie)}
                  title="Tạo phòng để xem đồng bộ cùng bạn bè"
                >
                  {busy === activeSlide.movie.id ? 'Đang mở phòng…' : 'Xem cùng bạn bè'}
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-info-hero create-room-trigger"
              disabled={!!busy}
              aria-haspopup="dialog"
              aria-expanded={createRoomOpen}
              onClick={() => {
                setError(null);
                setCreateRoomOpen(true);
              }}
            >
              + Tạo phòng
            </button>
          </div>
          {error && !createRoomOpen && <p className="error-text">{error}</p>}
        </div>

        {heroSlides.length > 1 && (
          <div className="hero-switcher" aria-label="Chọn phim nổi bật trên banner">
            <div className="hero-thumbs">
              {heroSlides.map((slide, idx) => (
                <button
                  key={slide.movie.id}
                  type="button"
                  className={`hero-thumb ${idx === heroIndex ? 'active' : ''}`}
                  onClick={() => setHeroIndex(idx)}
                  title={slide.movie.title}
                >
                  { (slide.movie.backdrop || slide.movie.poster) && (
                    <img src={slide.movie.backdrop || slide.movie.poster} alt={slide.movie.title} />
                  )}
                  <span className={`hero-thumb-dot ${slide.country === 'viet-nam' ? 'vn' : ''}`} />
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="home-rows">
        <ContinueRow
          items={continueItems}
          onPick={(p) => navigate(`/xem/${encodeURIComponent(p.movieId)}?tap=${p.epIndex}`)}
          onRemove={(p) => {
            removeProgress(p.movieId);
            setGuestProgressRevision((value) => value + 1);
          }}
        />

        <WatchLaterRow />

        <section className="home-discover" aria-label="Khám phá kho phim">
          <div className="discover-head">
            <h2 className="row-title">Khám phá kho phim</h2>
          </div>

          <div className="discover-pills" role="tablist" aria-label="Lọc theo thể loại">
            {MOVIE_CATEGORIES.map((cat) => {
              const isSelected = cat.slug === '';
              return (
                <button
                  key={cat.slug || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`filter-pill ${cat.featured ? 'vn-featured' : ''} ${cat.aiFeatured ? 'ai-featured' : ''} ${isSelected ? 'active' : ''}`}
                  onClick={() => selectHomeCategory(cat.slug)}
                >
                  {cat.featured && (
                    <span className="vn-emblem" aria-hidden="true">
                      <svg viewBox="0 0 24 24" className="vn-star">
                        <path
                          fill="currentColor"
                          d="M12 2.2l2.92 6.08 6.68.92-4.86 4.68 1.18 6.64L12 17.34l-5.92 3.18 1.18-6.64L2.4 9.2l6.68-.92L12 2.2z"
                        />
                      </svg>
                    </span>
                  )}
                  {cat.aiFeatured && (
                    <SparklesIcon className="ai-sparkle" />
                  )}
                  <span>{cat.label}</span>
                  {cat.badge && <span className="pill-badge-new">{cat.badge}</span>}
                </button>
              );
            })}
          </div>
        </section>

        {(!categoryFeedsLoaded || newMovieItems.length > 0) && (
          <PosterRow title="Phim lẻ mới" items={newMovieItems} busyId={busy} onPick={openPosterDetail} />
        )}
        {(!categoryFeedsLoaded || newSeriesItems.length > 0) && (
          <PosterRow title="Phim bộ mới" items={newSeriesItems} busyId={busy} onPick={openPosterDetail} />
        )}
        {(!categoryFeedsLoaded || topMovieItems.length > 0) && (
          <PosterRow
            title="Top phim lẻ"
            items={topMovieItems}
            busyId={busy}
            ranked
            onPick={openPosterDetail}
          />
        )}
        {(!categoryFeedsLoaded || topSeriesItems.length > 0) && (
          <PosterRow
            title="Top phim bộ"
            items={topSeriesItems}
            busyId={busy}
            ranked
            onPick={openPosterDetail}
          />
        )}
        {(!categoryFeedsLoaded || dubbedItems.length > 0) && (
          <PosterRow title="Phim thuyết minh" items={dubbedItems} busyId={busy} onPick={openPosterDetail} />
        )}
        {(!categoryFeedsLoaded || voicedItems.length > 0) && (
          <PosterRow title="Phim lồng tiếng" items={voicedItems} busyId={busy} onPick={openPosterDetail} />
        )}

        <section className="hot-section">
          <div className="hot-header">
            <h2 className="row-title row-title-with-icon">
              <FlameIcon /> Phim đang Hot theo thời gian
            </h2>
            <div className="hot-tabs" role="tablist" aria-label="Bảng xếp hạng theo thời gian">
              {HOT_PERIODS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  role="tab"
                  aria-selected={hotPeriod === p.key}
                  className={`filter-pill hot ${hotPeriod === p.key ? 'active' : ''}`}
                  onClick={() => setHotPeriod(p.key)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <PosterRow
            title=""
            items={visibleHotItems}
            busyId={busy}
            ranked
            onPick={openPosterDetail}
          />
        </section>

        {visibleMoreItems.length > 0 && (
          <PosterRow title="Đề xuất xem chung" items={visibleMoreItems} busyId={busy} onPick={openPosterDetail} />
        )}

        <section className="how">
          <h2 className="row-title">Cách hoạt động</h2>
          <ol className="how-grid">
            <li>
              <span className="how-num">01</span>
              <h3>Tạo phòng</h3>
              <p>Nhập tên, bấm tạo phòng hoặc chọn một bộ phim ở trên.</p>
            </li>
            <li>
              <span className="how-num">02</span>
              <h3>Gửi link mời</h3>
              <p>Chép link phòng gửi cho bạn bè. Không cần đăng ký.</p>
            </li>
            <li>
              <span className="how-num">03</span>
              <h3>Xem &amp; trò chuyện</h3>
              <p>Phim chạy đồng bộ cho cả phòng. Chat, thả emoji ngay trên màn hình.</p>
            </li>
          </ol>
        </section>
      </main>

      {createRoomOpen && (
        <div
          className="modal-backdrop create-room-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) {
              setCreateRoomOpen(false);
              setError(null);
            }
          }}
        >
          <section
            className="modal-card create-room-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-room-title"
          >
            <header className="create-room-modal-header">
              <div>
                <p className="kicker">MỞ PHÒNG CHIẾU CỦA BẠN</p>
                <h2 id="create-room-title">Tạo phòng mới</h2>
                <p className="muted small">Mời bạn bè cùng xem phim trong vài bước.</p>
              </div>
              <button
                className="btn btn-ghost icon"
                type="button"
                disabled={!!busy}
                onClick={() => {
                  setCreateRoomOpen(false);
                  setError(null);
                }}
                aria-label="Đóng"
              >
                <CloseIcon />
              </button>
            </header>
            <form
              className="create-room-form"
              onSubmit={(event) => {
                event.preventDefault();
                void createRoom('create');
              }}
            >
              <label className="create-room-field" htmlFor="create-room-name">
                Tên của bạn
                <input
                  ref={nameRef}
                  id="create-room-name"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setError(null);
                  }}
                  placeholder="Ví dụ: Minh Anh"
                  maxLength={30}
                  autoFocus
                />
              </label>
              <label className="create-room-field" htmlFor="create-room-title-input">
                <span>Tên phòng <small>(tuỳ chọn)</small></span>
                <input
                  id="create-room-title-input"
                  value={roomTitleInput}
                  onChange={(event) => setRoomTitleInput(event.target.value)}
                  placeholder="Ví dụ: Tối xem phim cùng nhau"
                  maxLength={50}
                />
              </label>
              <label className="create-room-field" htmlFor="create-room-pin">
                <span>Mã PIN <small>(tuỳ chọn)</small></span>
                <input
                  id="create-room-pin"
                  type="password"
                  value={roomPinInput}
                  onChange={(event) => setRoomPinInput(event.target.value)}
                  placeholder="Đặt PIN để khoá phòng"
                  maxLength={12}
                />
              </label>
              {error && <p className="error-text">{error}</p>}
              <footer className="create-room-modal-actions">
                <button
                  className="btn btn-ghost"
                  type="button"
                  disabled={!!busy}
                  onClick={() => {
                    setCreateRoomOpen(false);
                    setError(null);
                  }}
                >
                  Huỷ
                </button>
                <button className="btn btn-primary" type="submit" disabled={!!busy}>
                  {busy === 'create'
                    ? 'Đang tạo…'
                    : roomPinInput.trim()
                      ? 'Tạo phòng khoá PIN'
                      : 'Tạo phòng mới'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}

      {pickedDetail && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => e.target === e.currentTarget && setPickedDetail(null)}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-label={pickedDetail.title}>
            <header className="modal-head">
              <h2>Chọn tập để mở phòng</h2>
              <button className="btn btn-ghost icon" onClick={() => setPickedDetail(null)} aria-label="Đóng">
                <CloseIcon />
              </button>
            </header>
            <div className="modal-body">
              <div className={`movie-detail ${pickedDetail.poster ? '' : 'no-poster'}`}>
                {pickedDetail.poster && (
                  <div
                    className="detail-backdrop"
                    style={{ backgroundImage: `url(${pickedDetail.poster})` }}
                    aria-hidden="true"
                  />
                )}
                {pickedDetail.poster && (
                  <img src={pickedDetail.poster} alt="" className="detail-poster" />
                )}
                <div className="detail-summary">
                  <h3>{pickedDetail.title}</h3>
                  {pickedDetail.originalTitle && pickedDetail.originalTitle !== pickedDetail.title && (
                    <p className="detail-original-title">{pickedDetail.originalTitle}</p>
                  )}
                  {pickedDetail.year && <p className="muted">{pickedDetail.year}</p>}
                </div>
                <div className="detail-info">
                  <MovieMetadata detail={pickedDetail} />
                  {pickedDetail.description && <p className="detail-desc">{pickedDetail.description}</p>}
                  <EpisodePicker
                    key={pickedDetail.id}
                    episodes={pickedDetail.episodes}
                    disabled={!!busy}
                    onPick={(ep) =>
                      void createRoom(
                        pickedDetail.id,
                        toVideoSource(
                          ep.url,
                          pickedDetail.episodes.length > 1
                            ? `${pickedDetail.title} · ${formatEpisodeLabel(ep.name)}`
                            : pickedDetail.title,
                        ),
                        pickedDetail,
                      )
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {(posterDetailLoading || posterDetail) && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setPosterDetail(null)}>
          <div className="modal movie-detail-modal" role="dialog" aria-modal="true" aria-label={posterDetail?.title ?? 'Chi tiết phim'}>
            <header className="modal-head">
              <h2>Chi tiết phim</h2>
              <button className="btn btn-ghost icon" type="button" onClick={() => setPosterDetail(null)} aria-label="Đóng">
                <CloseIcon />
              </button>
            </header>
            <div className="modal-body">
              {posterDetailLoading && <div className="spinner" aria-label="Đang tải" />}
              {posterDetail && (
                <div className={`movie-detail ${posterDetail.poster ? '' : 'no-poster'}`}>
                  {posterDetail.poster && (
                    <div className="detail-backdrop" style={{ backgroundImage: `url(${posterDetail.poster})` }} aria-hidden="true" />
                  )}
                  {posterDetail.poster && (
                    <img src={posterDetail.poster} alt={posterDetail.title} className="detail-poster" />
                  )}
                  <div className="detail-summary">
                    <h3>{posterDetail.title}</h3>
                    {posterDetail.originalTitle && posterDetail.originalTitle !== posterDetail.title && (
                      <p className="detail-original-title">{posterDetail.originalTitle}</p>
                    )}
                    {posterDetail.year && <p className="muted">{posterDetail.year}</p>}
                  </div>
                  <div className="detail-info">
                    <MovieMetadata detail={posterDetail} onSelect={filterByMetadata} />
                    {posterDetail.description && <p className="detail-desc">{posterDetail.description}</p>}
                    <div className="movie-detail-actions">
                      <div className="movie-detail-action-row">
                        {posterDetail.episodes.length > 0 && (
                        <button
                          className="btn btn-primary"
                          type="button"
                          onClick={() => navigate(`/xem/${encodeURIComponent(posterDetail.id)}?tap=0`)}
                        >
                          <PlayIcon /> Xem phim
                        </button>
                        )}
                        <WatchLaterButton movie={posterDetail} />
                        <MovieTrailerButton trailerUrl={posterDetail.trailerUrl} movieTitle={posterDetail.title} />
                      </div>
                      {posterDetail.episodes.length > 1 && (
                          <EpisodePicker
                            episodes={posterDetail.episodes}
                            onPick={(episode) => {
                              const episodeIndex = posterDetail.episodes.findIndex(
                                (candidate) => candidate.url === episode.url,
                              );
                              if (episodeIndex >= 0) {
                                navigate(`/xem/${encodeURIComponent(posterDetail.id)}?tap=${episodeIndex}`);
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

      <footer className="footer">
        <Logo />
        <span className="muted small">
          Đồ án môn học · Video YouTube, kho phim qua API và link video công khai.
          <br />
          Phiên bản web: {import.meta.env.VITE_APP_VERSION}
        </span>
      </footer>
      {pinModalRoom && (
        <div className="modal-backdrop" onClick={() => setPinModalRoom(null)}>
          <div className="modal-card pin-modal-card" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <div>
                <p className="kicker"><LockIcon className="kicker-icon" /> Phòng Riêng Tư</p>
                <h3 className="pin-modal-title" title={pinModalRoom.title}>
                  {pinModalRoom.title}
                </h3>
                <span className="room-code-pill">#{pinModalRoom.id}</span>
              </div>
              <button className="btn btn-ghost" onClick={() => setPinModalRoom(null)} aria-label="Đóng">
                <CloseIcon />
              </button>
            </header>
            <form className="pin-modal-form" onSubmit={submitPinJoin}>
              <p className="muted">Phòng này được bảo vệ bằng mã PIN / mật khẩu. Nhập mã PIN để vào phòng:</p>
              <input
                type="password"
                value={joinPinInput}
                onChange={(e) => {
                  setJoinPinInput(e.target.value);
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
                <button type="submit" className="btn btn-primary" disabled={busy === 'pin-verify'}>
                  {busy === 'pin-verify' ? 'Đang kiểm tra…' : 'Mở khoá & Vào phòng'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
