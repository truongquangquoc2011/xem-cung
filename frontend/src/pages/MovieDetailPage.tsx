import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { usePageReveal, withDeadline } from '../pageLoading';
import { PageLoading } from '../components/PageLoading';
import { useAccount } from '../account';
import { WatchLaterButton } from '../components/AccountControls';
import { EpisodePicker } from '../components/EpisodePicker';
import { MovieMetadata } from '../components/MovieMetadata';
import { FavoriteMovieButton, ShareMovieButton } from '../components/MovieSocialActions';
import { MovieTrailerButton } from '../components/MovieTrailerButton';
import { SiteNav } from '../components/SiteNav';
import { CloseIcon, FilmIcon, PlayIcon, UsersIcon } from '../components/UiIcons';
import { MOVIE_CATEGORIES, MOVIE_COUNTRIES } from '../constants/movies';
import { formatEpisodeLabel, groupEpisodes } from '../episodes';
import { useRoomDisplayName } from '../hooks/useRoomDisplayName';
import { getProgress, isNearEnd } from '../progress';
import type { MovieDetail, MovieSummary } from '../types';
import { saveName, toVideoSource } from '../utils';
import './movie-detail-page.css';

type MetadataKind = 'country' | 'genre' | 'tag' | 'director' | 'actor';
function metadataPath(kind: MetadataKind, value: string) {
  const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  if (kind === 'country' || kind === 'genre') {
    const options = kind === 'country' ? MOVIE_COUNTRIES : MOVIE_CATEGORIES;
    const match = options.find(option => normalize(option.label) === normalize(value));
    return '/movies?' + new URLSearchParams(match ? { [kind === 'country' ? 'country' : 'category']: match.slug } : { q: value });
  }
  return '/movies?' + new URLSearchParams({ [kind]: value });
}

export function MovieDetailLayout({ movie, preview, onWatch, onRoom, onMetadata }: {
  movie: MovieDetail; preview?: MovieSummary; onWatch: (index?: number) => void;
  onRoom: () => void; onMetadata: (kind: MetadataKind, value: string) => void;
}) {
  const backdrop = movie.backdrop || preview?.backdrop || movie.poster || preview?.poster;
  const poster = movie.poster || preview?.poster;
  const [expandedDescription, setExpandedDescription] = useState(false);
  const groups = groupEpisodes(movie.episodes);
  const countLabel = groups.length > 1 ? groups.length + ' bản' : movie.episodes.length + ' tập';
  const progress = getProgress(movie.id);
  const resume = !!progress && !isNearEnd(progress.position, progress.duration) && progress.position > 0 &&
    progress.epIndex >= 0 && progress.epIndex < movie.episodes.length;
  return <article className="film-detail">
    <header className="film-hero">
      {backdrop && <img className="film-hero-image" src={backdrop} alt="" aria-hidden="true" />}
      <div className="film-hero-shade" />
      <div className="film-shell film-hero-content">
        <div className="film-cover">
          {poster ? <img src={poster} alt={movie.title} /> : <div className="film-cover-empty"><FilmIcon width={44} height={44}/></div>}
        </div>
        <div className="film-intro">
          <h1>{movie.title}</h1>
          {movie.originalTitle && movie.originalTitle !== movie.title && <p className="film-original">{movie.originalTitle}</p>}
          <div className="film-badges">
            {movie.year && <span>{movie.year}</span>}
            {preview?.quality && <span>{preview.quality}</span>}
            {preview?.currentEpisode && <span>{preview.currentEpisode}</span>}
            {!preview?.currentEpisode && movie.episodes.length > 0 && <span>{countLabel}</span>}
          </div>
          <MovieMetadata detail={movie} onSelect={onMetadata}/>
          <div className="film-actions">
            <button type="button" className="btn btn-primary film-watch" disabled={!movie.episodes.length} onClick={() => onWatch()}>
              <PlayIcon /> {resume ? 'Xem tiếp' : 'Xem ngay'}
            </button>
            <button type="button" className="btn btn-outline film-watch-together" disabled={!movie.episodes.length} onClick={onRoom}><UsersIcon /> Xem cùng</button>
            <FavoriteMovieButton movie={movie} />
            <WatchLaterButton movie={movie} />
            <ShareMovieButton movie={movie} />
            <MovieTrailerButton trailerUrl={movie.trailerUrl} movieTitle={movie.title} />
          </div>
        </div>
      </div>
    </header>
    <div className="film-shell film-bottom">
      <aside className="film-description">
        <h2>Giới thiệu</h2>
        <p className={expandedDescription ? '' : 'film-desc-clamped'}>{movie.description || 'Nội dung đang được cập nhật.'}</p>
        {(movie.description?.length ?? 0) > 220 && <button className="film-desc-more" type="button" aria-expanded={expandedDescription} onClick={() => setExpandedDescription(value => !value)}>{expandedDescription ? 'Thu gọn' : 'Xem thêm'}</button>}
      </aside>
      <div className="film-main-column">
        <section className="film-episode-panel">
          <div className="film-section-heading"><h2><FilmIcon /> Tập phim</h2><span>{movie.episodes.length > 0 ? countLabel : ''}</span></div>
          <EpisodePicker key={movie.id} episodes={movie.episodes} singleLabel="Xem phim" onPick={(ep) => {
            const index = movie.episodes.indexOf(ep); if (index >= 0) onWatch(index);
          }}/>
        </section>
      </div>
    </div>
  </article>;
}

export function MovieDetailPage() {
  const { movieId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const preview = location.state?.preview?.id === movieId ? location.state.preview as MovieSummary : undefined;
  const { username, ready: accountReady } = useAccount();
  const { name, setName } = useRoomDisplayName(username);
  const [movie, setMovie] = useState<MovieDetail | null>(null);
  const [error, setError] = useState('');
  const [roomTitle, setRoomTitle] = useState('');
  const [pin, setPin] = useState('');
  const [selected, setSelected] = useState(0);
  const [creating, setCreating] = useState(false);
  const [roomError, setRoomError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    setMovie(null); setError(''); setRoomTitle(''); setPin(''); setSelected(0); setRoomError('');
    window.scrollTo({ top: 0, behavior: 'instant' });
    withDeadline(api.movieDetail(movieId)).then(data => { if (active) setMovie(data); })
      .catch((err: Error) => { if (active) setError(err.message || 'Không tải được thông tin phim.'); });
    return () => { active = false; };
  }, [movieId]);
  useEffect(() => {
    if (movie) document.title = movie.title + ' | Xem Cùng';
    return () => { document.title = 'Xem Cùng'; };
  }, [movie]);

  const currentMovie = movie?.id === movieId ? movie : null;
  const revealed = usePageReveal('detail:' + movieId, accountReady && Boolean(currentMovie || error),
    currentMovie ? [currentMovie.backdrop || preview?.backdrop || currentMovie.poster, currentMovie.poster || preview?.poster] : []);

  function watch(index?: number) {
    if (!movie || !movie.episodes.length) return;
    navigate('/xem/' + encodeURIComponent(movie.id) + (index === undefined ? '' : '?tap=' + index));
  }
  function openRoom() {
    if (!movie?.episodes.length) return;
    setSelected(groupEpisodes(movie.episodes)[0]?.episodes[0]?.index ?? 0);
    setRoomError('');
    dialog.current?.showModal();
  }
  async function createRoom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!movie?.episodes[selected] || creating || !name.trim()) return;
    setCreating(true); setRoomError('');
    try {
      const episode = movie.episodes[selected];
      if (!username) saveName(name.trim());
      const room = await api.createRoom(roomTitle.trim() || ('Phòng xem ' + movie.title).slice(0,50), pin.trim());
      if (room.hostToken) {
        try { localStorage.setItem('xemcung.host.' + room.id, room.hostToken); } catch {}
      }
      dialog.current?.close();
      navigate('/room/' + room.id, { state: { name: name.trim(), pin: pin.trim(),
        initialSource: toVideoSource(episode.url, movie.episodes.length > 1 ? movie.title + ' · ' + formatEpisodeLabel(episode.name) : movie.title),
        initialMovieDetail: movie } });
    } catch (e) { setRoomError((e as Error).message); }
    finally { setCreating(false); }
  }
  if (!revealed) return <PageLoading label="Đang tải thông tin phim…"/>;
  return <div className="film-detail-page">
    <SiteNav displayName={name}/>
    {!movie && <main className="film-loading">
      {error ? <><h1>Không mở được phim</h1><p>{error}</p><Link className="btn btn-primary" to="/movies">Khám phá phim</Link></> : <div className="spinner" role="status" aria-label="Đang tải thông tin phim" />}
    </main>}
    {movie && <MovieDetailLayout key={movie.id} movie={movie} preview={preview} onWatch={watch} onRoom={openRoom} onMetadata={(kind, value) => navigate(metadataPath(kind, value))}/>}
    {movie && <dialog ref={dialog} className="account-dialog film-room-dialog" aria-label="Tạo phòng xem chung" onCancel={event => { if (creating) event.preventDefault(); }}>
      <button className="btn btn-ghost icon account-close" type="button" disabled={creating} onClick={() => dialog.current?.close()} aria-label="Đóng"><CloseIcon /></button>
      <header className="account-dialog-head"><h2>Xem cùng bạn bè</h2><p>{movie.title}</p></header>
      <form onSubmit={createRoom} className="film-room-form">
        <label>Tên của bạn<input required maxLength={30} value={name} onChange={e => setName(e.target.value)} placeholder="Nhập tên của bạn" disabled={creating}/></label>
        <label>Tên phòng<input maxLength={50} value={roomTitle} onChange={e => setRoomTitle(e.target.value)} placeholder={('Phòng xem ' + movie.title).slice(0,50)} disabled={creating}/></label>
        {movie.episodes.length > 1 && <label>Tập phim<select value={selected} onChange={e => setSelected(Number(e.target.value))} disabled={creating}>
          {movie.episodes.map((episode, index) => <option key={index} value={index}>{episode.name}</option>)}
        </select></label>}
        <label>Mã PIN (không bắt buộc)<input value={pin} onChange={e => setPin(e.target.value)} maxLength={12} placeholder="Để trống nếu không khóa phòng" disabled={creating}/></label>
        {roomError && <p className="account-error" role="alert">{roomError}</p>}
        <button className="btn btn-primary" type="submit" disabled={creating || !name.trim()}>{creating ? 'Đang tạo phòng…' : 'Tạo phòng'}</button>
      </form>
    </dialog>}
  </div>;
}
