import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Logo } from './Logo';
import { AccountButton } from './AccountControls';
import { MovieSearchInput } from './MovieSearchInput';
import { RoomHub } from './RoomHub';
import { QuickFilter } from './QuickFilter';
import { EMPTY_MOVIE_FILTERS, type MovieFilters } from './MovieFilterDrawer';
import { COUNTRY_CATEGORY_SLUGS, MOVIE_COUNTRIES, MOVIE_GENRES } from '../constants/movies';

export function SiteNav({displayName, onCreateRoom}: {displayName?: string; onCreateRoom?: () => void}) {
  const navigate = useNavigate();
  const navSearchInputRef = useRef<HTMLInputElement>(null);
  const navSearchControlRef = useRef<HTMLDivElement>(null);
  const [navSearchOpen, setNavSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [searchInput, setSearchInput] = useState(() => {
    try {
      return sessionStorage.getItem('xemcung.home.query') ?? '';
    } catch {
      return '';
    }
  });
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
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
    setMobileMenuOpen(false);
    navigateToMovies('', '', { ...EMPTY_MOVIE_FILTERS, country });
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
    setMobileMenuOpen(false);
    const filters = COUNTRY_CATEGORY_SLUGS.includes(slug)
      ? { ...EMPTY_MOVIE_FILTERS, country: '' }
      : EMPTY_MOVIE_FILTERS;
    navigateToMovies('', slug, filters);
  };

  return (
      <nav className={`topnav ${scrolled ? 'solid' : ''} ${mobileMenuOpen ? 'mobile-menu-open' : ''}`}>
        <Logo size="lg" />
        <div className="topnav-menu-panel" id="site-mobile-menu">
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
        <div className="nav-search-control" ref={navSearchControlRef}>
          <AccountButton onOpen={() => setNavSearchOpen(false)} />
          <button
            className={`icon-btn nav-search-toggle ${navSearchOpen ? 'active' : ''}`}
            type="button"
            aria-label="Tìm kiếm phim"
            aria-expanded={navSearchOpen}
            aria-controls="site-nav-search"
            onClick={() => setNavSearchOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 4.5 4.5" />
            </svg>
          </button>
          {navSearchOpen && (
            <div className="nav-search-panel" id="site-nav-search">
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
        <RoomHub displayName={displayName} onOpen={() => setNavSearchOpen(false)}
          onCreate={onCreateRoom} />
        <button
          className="icon-btn nav-menu-toggle"
          type="button"
          aria-label={mobileMenuOpen ? 'Đóng menu' : 'Mở menu'}
          aria-expanded={mobileMenuOpen}
          aria-controls="site-mobile-menu"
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
  );
}
