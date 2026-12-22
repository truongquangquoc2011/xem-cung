import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { preloadImages, usePageReveal, withDeadline } from '../pageLoading';
import { PageLoading } from '../components/PageLoading';
import { useAccount } from '../account';
import { useRoomDisplayName } from '../hooks/useRoomDisplayName';
import { WatchLaterRow } from '../components/AccountControls';
import { ContinueRow } from '../components/ContinueRow';
import { EpisodePicker } from '../components/EpisodePicker';
import { formatEpisodeLabel } from '../episodes';
import { Logo } from '../components/Logo';
import { SiteNav } from '../components/SiteNav';
import { useNoelEnabled, useNoelSeason } from '../noelSeason';
import { NOEL_FEATURED, verifiedNoelMovie } from '../noelMovies';
import { WebVisitCount } from '../components/WebVisitCount';
import { CloseIcon, FlameIcon, PlayIcon, SparklesIcon, StarIcon } from '../components/UiIcons';
import { MovieMetadata } from '../components/MovieMetadata';
import { movieDetailPath } from '../components/MovieSocialActions';
import { PosterRow } from '../components/PosterRow';
import { listProgress, removeProgress } from '../progress';
import {
  HOT_PERIODS,
  MOVIE_CATEGORIES,
  MOVIE_COUNTRIES,
  type HotPeriod,
} from '../constants/movies';
import type { MovieDetail, MovieSummary, VideoSource } from '../types';
import { saveName, toVideoSource } from '../utils';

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
  const location = useLocation();
  const nameRef = useRef<HTMLInputElement>(null);
  const { username, ready: accountReady, watchLater } = useAccount();
  const { name, setName } = useRoomDisplayName(username);
  const [roomTitleInput, setRoomTitleInput] = useState('');
  const [roomPinInput, setRoomPinInput] = useState('');
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  useEffect(() => {
    if (!location.state?.openCreateRoom) return;
    setCreateRoomOpen(true);
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, navigate]);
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
  const [heroFeedLoaded, setHeroFeedLoaded] = useState(false);
  const [, setGuestProgressRevision] = useState(0);
  const continueItems = listProgress();

  // Tìm kiếm & lọc thể loại ngay trên trang chủ (giữ nguyên từ khoá khi quay lại)
  // Phim hot theo thời gian (today / week / month)
  const [hotPeriod, setHotPeriod] = useState<HotPeriod>('today');
  const [hotItems, setHotItems] = useState<MovieSummary[]>([]);
  const [hotLoading, setHotLoading] = useState(true);
  const noelSeason = useNoelSeason();
  const noelEnabled = useNoelEnabled();
  const [noelFeatured, setNoelFeatured] = useState<MovieSummary[]>([]);
  const [noelMovies, setNoelMovies] = useState<MovieSummary[]>([]);
  const [noelLoaded, setNoelLoaded] = useState(!noelSeason);

  useEffect(() => {
    if (!noelSeason) return;
    let alive = true;
    const featured = Promise.all(NOEL_FEATURED.map(async ([id, year, query]) => {
      const [detail, search] = await Promise.all([
        withDeadline(api.movieDetail(id), 7000).catch(() => null),
        withDeadline(api.searchMovies(query, 1), 7000).catch(() => ({ items: [] as MovieSummary[] })),
      ]);
      const summary = search.items.find(movie => movie.id === id && movie.year === year);
      const movie = verifiedNoelMovie(detail, id, year, summary);
      return { movie, detail };
    }));
    Promise.all([
      featured,
      withDeadline(api.searchMovies('giáng sinh', 1), 7000).catch(() => ({ items: [] as MovieSummary[] })),
      withDeadline(api.searchMovies('noel', 1), 7000).catch(() => ({ items: [] as MovieSummary[] })),
    ]).then(([results, a, b]) => {
      if (!alive) return;
      const picks = results.flatMap(result => result.movie ? [result.movie] : []);
      const details = Object.fromEntries(results.flatMap(result => result.movie && result.detail ? [[result.movie.id, result.detail]] : []));
      setHeroDetails(prev => ({ ...prev, ...details }));
      setNoelFeatured(picks);
      setNoelMovies(takeUniqueMovies([...picks, ...a.items, ...b.items], new Set(), 12));
      setNoelLoaded(true);
    });
    return () => { alive = false; };
  }, [noelSeason]);
  // Chọn tập cho phim nhiều tập trước khi tạo phòng
  const [pickedDetail, setPickedDetail] = useState<MovieDetail | null>(null);

  // Hero carousel lấy phim mới từ nhiều quốc gia
  interface HeroSlide {
    movie: MovieSummary;
    country: string;
    tagLabel: string;
  }
  const [regularHeroSlides, setRegularHeroSlides] = useState<HeroSlide[]>([]);
  const [regularHeroIndex, setRegularHeroIndex] = useState(0);
  const [noelHeroIndex, setNoelHeroIndex] = useState(0);
  const seasonalSlides = useMemo<HeroSlide[]>(() => noelFeatured.map(movie => ({ movie, country: '', tagLabel: 'Phim nổi bật' })), [noelFeatured]);
  const useSeasonHero = noelEnabled && seasonalSlides.length > 0;
  const heroSlides = useSeasonHero ? seasonalSlides : regularHeroSlides;
  const heroIndex = useSeasonHero ? noelHeroIndex : regularHeroIndex;
  const setHeroIndex = useSeasonHero ? setNoelHeroIndex : setRegularHeroIndex;
  const [heroPaused, setHeroPaused] = useState(false);
  const [heroDetails, setHeroDetails] = useState<Record<string, MovieDetail | null>>({});
  const heroRevision = useRef(0);
  useEffect(() => { heroRevision.current++; }, [useSeasonHero]);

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
    let cancelled = false;
    Promise.allSettled([
      withDeadline(api.searchMovies('', 1)),
      withDeadline(api.searchMovies('', 2)),
      withDeadline(api.searchMovies('', 1, 'phim-le')),
      withDeadline(api.searchMovies('', 2, 'phim-le')),
      withDeadline(api.searchMovies('', 1, 'phim-bo')),
      withDeadline(api.searchMovies('', 2, 'phim-bo')),
    ]).then(results => {
      if (cancelled) return;
      const items = (i: number) => {
        const result = results[i];
        return result.status === 'fulfilled' ? result.value.items : [];
      };
      setPopular(items(0)); setMore(items(1));
      setCategoryFeeds({ newMovies: items(2), moreMovies: items(3), newSeries: items(4), moreSeries: items(5) });
      setCategoryFeedsLoaded(true);
      if (results.every(result => result.status === 'rejected')) setError('Chưa kết nối được kho phim. Tải lại trang để thử lại nhé.');
    });
    Promise.allSettled(
      MOVIE_COUNTRIES.map(({ slug }) => withDeadline(api.searchMovies('', 1, slug, ''))),
    ).then((countryResults) => {
      if (cancelled) return;
      const combined = countryResults.flatMap((result, index): HeroSlide[] => {
        if (result.status !== 'fulfilled') return [];
        const country = MOVIE_COUNTRIES[index];
        const movie = pickNewestMovie(result.value.items.slice(0, 12));
        return movie
          ? [{ movie, country: country.slug, tagLabel: `Phim ${country.label}` }]
          : [];
      });
      if (combined.length > 0) {
        const index = Math.floor(Math.random() * combined.length);
        setRegularHeroIndex(index);
        // Keep the regular banner warm for the midnight transition.
        if (noelSeason) {
          const first = combined[index].movie;
          void Promise.all([
            withDeadline(api.movieDetail(first.id), 12000).catch(() => null),
            preloadImages(combined.map(slide => slide.movie.backdrop || slide.movie.poster)),
          ]).then(([detail]) => { if (!cancelled) setHeroDetails(prev => ({ ...prev, [first.id]: detail })); });
        }
      }
      setRegularHeroSlides(combined);
      setHeroFeedLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeHeroId = heroFeedLoaded && categoryFeedsLoaded ? (heroSlides[heroIndex]?.movie.id ?? popular[0]?.id) : undefined;
  const activeHeroSettled = !activeHeroId || Object.prototype.hasOwnProperty.call(heroDetails, activeHeroId);
  useEffect(() => {
    if (!activeHeroId || activeHeroSettled) return;
    let cancelled = false;
    withDeadline(api.movieDetail(activeHeroId), 12000)
      .catch(() => null)
      .then(d => { if (!cancelled) setHeroDetails(prev => ({ ...prev, [activeHeroId]: d })); });
    return () => { cancelled = true; };
  }, [activeHeroId, activeHeroSettled]);

  useEffect(() => {
    let cancelled = false;
    setHotLoading(true);
    withDeadline(api.searchMovies('', 1, '', hotPeriod))
      .then(async (p) => {
        await preloadImages(p.items.slice(0, 12).map(m => m.poster));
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

  const activeSlide = heroSlides[heroIndex] ?? (
    popular[0] ? { movie: popular[0], country: '', tagLabel: 'Mới cập nhật' } : null
  );
  const activeDetail = activeSlide ? heroDetails[activeSlide.movie.id] : undefined;
  const heroBg = activeSlide?.movie.backdrop || activeSlide?.movie.poster;
  const seenHomepageMovieIds = new Set(heroSlides.map((slide) => slide.movie.id));
  const visibleHotItems = takeUniqueMovies(hotItems, seenHomepageMovieIds, 12);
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
      ...(hotItems.filter((movie) => movieFeedIds.has(movie.id))),
      ...categoryFeeds.moreMovies,
    ],
    seenHomepageMovieIds,
  );
  const topSeriesItems = takeUniqueMovies(
    [
      ...(hotItems.filter((movie) => seriesFeedIds.has(movie.id))),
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

  const initialImages = [
    heroBg, ...heroSlides.map(slide => slide.movie.backdrop || slide.movie.poster),
    ...continueItems.map(movie => movie.poster), ...watchLater.map(movie => movie.poster),
    ...[noelEnabled ? noelMovies : [], newMovieItems, newSeriesItems, topMovieItems, topSeriesItems, dubbedItems, voicedItems, visibleHotItems, visibleMoreItems]
      .flatMap(row => row.slice(0, 6).map(movie => movie.poster)),
  ];
  const pageReady = usePageReveal('home',
    categoryFeedsLoaded && heroFeedLoaded && !hotLoading && accountReady && activeHeroSettled && noelLoaded,
    initialImages);

  async function chooseHero(index: number) {
    const slide = heroSlides[index];
    if (!slide || index === heroIndex) return;
    const revision = ++heroRevision.current;
    const [detail] = await Promise.all([
      Object.prototype.hasOwnProperty.call(heroDetails, slide.movie.id)
        ? Promise.resolve(heroDetails[slide.movie.id])
        : withDeadline(api.movieDetail(slide.movie.id), 12000).catch(() => null),
      preloadImages([slide.movie.backdrop || slide.movie.poster]),
    ]);
    if (revision !== heroRevision.current) return;
    setHeroDetails(prev => ({ ...prev, [slide.movie.id]: detail }));
    setHeroIndex(index);
  }
  useEffect(() => {
    if (!pageReady || heroSlides.length <= 1 || heroPaused) return;
    const timer = window.setTimeout(() => void chooseHero((heroIndex + 1) % heroSlides.length), 6000);
    return () => window.clearTimeout(timer);
  // The next slide is selected using the current visible index, not a stale interval.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageReady, heroIndex, heroSlides, heroPaused]);
  useEffect(() => () => { heroRevision.current++; }, []);

  const requireName = () => {
    const n = name.trim();
    if (!n) {
      setError('Nhập tên của bạn trước nhé.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setCreateRoomOpen(true);
      window.setTimeout(() => nameRef.current?.focus(), 0);
      return null;
    }
    if (!username) saveName(n);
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

  const openPosterDetail = (m: MovieSummary) => {
    setError(null);
    navigate(movieDetailPath(m.id), { state: { preview: m, from: location.pathname + location.search } });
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

  const selectHomeCategory = (slug: string) => navigate('/movies' + (slug ? '?category=' + encodeURIComponent(slug) : ''));

  if (!pageReady) return <PageLoading label="Đang tải trang chủ…"/>;

  return (
    <div className="home">
      <SiteNav displayName={name} onCreateRoom={() => { setError(null); setCreateRoomOpen(true); }} />

      <header
        className="hero hero-cinema"
        onMouseEnter={() => { heroRevision.current++; setHeroPaused(true); }}
        onMouseLeave={() => setHeroPaused(false)}
      >
        <div
          key={activeSlide?.movie.id ?? 'default'}
          className="hero-backdrop"
          style={heroBg ? { backgroundImage: `url(${heroBg})` } : undefined}
          aria-hidden="true"
        />
        <div className="hero-shade" aria-hidden="true" />
        {noelEnabled && <div className="noel-hero-decor" aria-hidden="true" />}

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
            {noelEnabled && (
              <span className="noel-hero-pill">
                <span aria-hidden="true">✦</span> Mùa Giáng Sinh
              </span>
            )}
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
                  onClick={() => void chooseHero(idx)}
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

        {noelEnabled && noelMovies.length > 0 && (
          <div className="noel-featured-row">
            <PosterRow title="Đêm Noel xem gì?" items={noelMovies} busyId={busy} onPick={openPosterDetail} />
          </div>
        )}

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
                  disabled={hotLoading}
                  className={`filter-pill hot ${hotPeriod === p.key ? 'active' : ''}`}
                  onClick={() => setHotPeriod(p.key)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          {visibleHotItems.length ? <PosterRow title="" items={visibleHotItems} busyId={busy} ranked onPick={openPosterDetail} />
            : <p className="muted">Chưa có phim xếp hạng trong kỳ này.</p>}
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
                <small>Phòng vẫn hiện trong danh sách; người vào cần nhập đúng PIN.</small>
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

      <footer className="footer">
        <Logo />
        <span className="muted small">
          Đồ án môn học · Video YouTube, kho phim qua API và link video công khai.
          <br />
          Phiên bản web: {import.meta.env.VITE_APP_VERSION}
          <WebVisitCount />
        </span>
      </footer>
    </div>
  );
}
