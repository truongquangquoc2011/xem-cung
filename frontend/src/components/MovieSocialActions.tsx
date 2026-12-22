import { useState } from 'react';
import { Link } from 'react-router-dom';
import { openAccount, setFavorite, useAccount } from '../account';
import { desktopInvoke } from '../accountTransport';
import { CloseIcon } from './UiIcons';

type Movie = { id: string; title: string; poster?: string };

export function movieDetailPath(id: string) {
  return '/phim/' + encodeURIComponent(id);
}

export function movieShareUrl(id: string, origin: string, desktop = false) {
  const webOrigin = desktop ? 'https://xem-cung.vercel.app' : origin;
  const url = new URL(movieDetailPath(id), webOrigin);
  // New URL version avoids old previews cached by messaging apps.
  if (url.hostname === 'xem-cung.vercel.app') url.searchParams.set('v', '2');
  return url.href;
}

function Heart({ filled }: { filled: boolean }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20.5 4.7 13.4C-1 7.9 6.6 1.2 12 7.2c5.4-6 13 0.7 7.3 6.2Z" />
  </svg>;
}

export function FavoriteMovieButton({ movie }: { movie: Movie }) {
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const favorite = account.favorites.some((item) => item.movieId === movie.id);
  if (!account.available) return null;
  return <button className="btn btn-outline movie-favorite-button" type="button" disabled={busy}
    aria-pressed={favorite} onClick={async () => {
      if (!account.username) { openAccount(); return; }
      setBusy(true);
      try { await setFavorite({ movieId: movie.id, title: movie.title, poster: movie.poster }, !favorite); }
      catch { /* AccountDialog reports sync errors. */ }
      finally { setBusy(false); }
    }}><Heart filled={favorite} /> Yêu thích</button>;
}

export function ShareMovieButton({ movie }: { movie: Movie }) {
  const [notice, setNotice] = useState('');
  const [manualLink, setManualLink] = useState('');
  async function share() {
    const url = movieShareUrl(movie.id, window.location.origin, !!desktopInvoke());
    const data = { title: movie.title, url };
    setNotice('');
    setManualLink('');
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      try { await navigator.share(data); return; }
      catch (e) { if (e instanceof Error && e.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Đã sao chép liên kết phim.');
    } catch {
      setManualLink(url);
    }
  }
  return <>
    <button className="btn btn-outline movie-share-button" type="button" onClick={() => void share()}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 15V3m-4 4 4-4 4 4M7 11H5v9h14v-9h-2" />
      </svg> Chia sẻ
    </button>
    {notice && <span className="movie-share-notice" role="status">{notice}</span>}
    {manualLink && <input className="movie-share-link" aria-label="Liên kết phim" readOnly value={manualLink}
      onFocus={(event) => event.target.select()} />}
  </>;
}

export function FavoritesList({ onBack, onPick }: { onBack: () => void; onPick: () => void }) {
  const { favorites } = useAccount();
  const [removing, setRemoving] = useState<string | null>(null);
  return <section className="account-favorites" aria-label="Phim yêu thích">
    <div className="account-favorites-head">
      <h3>Phim yêu thích</h3>
      <button type="button" className="btn btn-ghost" onClick={onBack}>Quay lại</button>
    </div>
    {favorites.length === 0 ? <p className="muted">Chưa có phim yêu thích. Bấm vào trái tim ở chi tiết phim để lưu.</p> :
      <ul>
        {favorites.map((movie) => <li key={movie.movieId}>
          <Link to={movieDetailPath(movie.movieId)} onClick={onPick}>
            {movie.poster && <img src={movie.poster} alt="" loading="lazy" />}
            <span>{movie.title}</span>
          </Link>
          <button type="button" className="btn btn-ghost icon" disabled={removing !== null}
            aria-label={`Bỏ yêu thích ${movie.title}`} onClick={async () => {
              setRemoving(movie.movieId);
              try { await setFavorite(movie, false); }
              catch { /* AccountDialog reports sync errors. */ }
              finally { setRemoving(null); }
            }}><CloseIcon /></button>
        </li>)}
      </ul>}
  </section>;
}
