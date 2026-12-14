import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CloseIcon } from './UiIcons';
import { authenticate, openAccount, refreshAccount, toggleWatchLater, useAccount } from '../account';

function BookmarkIcon({ saved = false }: { saved?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill={saved ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v15l-6-4-6 4Z" />
    </svg>
  );
}

export function AccountButton({ onOpen }: { onOpen?: () => void }) {
  const { username, available } = useAccount();
  if (!available) return null;
  const label = username ? `Tài khoản ${username}` : 'Đăng nhập';
  return (
    <button className="icon-btn account-nav-button" type="button" aria-label={label} aria-haspopup="dialog"
      title={label} onClick={() => { onOpen?.(); openAccount(); }}>
      {username ? (
        <span className="account-avatar" aria-hidden="true">{username.charAt(0).toUpperCase()}</span>
      ) : (
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="8" r="3.25" />
          <path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1" />
        </svg>
      )}
    </button>
  );
}

export function AccountDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const account = useAccount();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void refreshAccount();
    const open = () => {
      setError('');
      setMode('login');
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
    };
    const focus = () => { if (document.visibilityState === 'visible') void refreshAccount(); };
    window.addEventListener('xemcung:open-account', open);
    document.addEventListener('visibilitychange', focus);
    return () => {
      window.removeEventListener('xemcung:open-account', open);
      document.removeEventListener('visibilitychange', focus);
    };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError('');
    try {
      await authenticate(mode, String(fields.get('username') ?? ''), String(fields.get('password') ?? ''));
      form.reset();
      dialog.current?.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chưa thể đăng nhập.');
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    setError('');
    try { await authenticate('logout'); dialog.current?.close(); }
    catch { setError('Chưa đăng xuất được. Bạn thử lại nhé.'); }
    finally { setBusy(false); }
  }
  return (
    <>
      {account.error && <div className="account-sync-message" role="status">{account.error}</div>}
      <dialog className="account-dialog" ref={dialog} aria-labelledby="account-title">
        <button className="btn btn-ghost icon account-close" type="button" onClick={() => dialog.current?.close()} aria-label="Đóng"><CloseIcon /></button>
        <header className="account-dialog-head">
          <span className="account-kicker">Xem Cùng</span>
          <h2 id="account-title">{account.username ? 'Tài khoản của bạn' : mode === 'register' ? 'Tạo tài khoản' : 'Đăng nhập'}</h2>
          {!account.username && <p>Lưu phim để xem sau và tiếp tục từ chỗ bạn dừng.</p>}
        </header>
        {account.username ? (
          <>
            <div className="account-identity">
              <span className="account-avatar" aria-hidden="true">{account.username.charAt(0).toUpperCase()}</span>
              <span><strong>{account.username}</strong><small>Đang đăng nhập</small></span>
            </div>
            <button type="button" className="btn btn-outline account-signout" disabled={busy} onClick={() => void logout()}>Đăng xuất</button>
          </>
        ) : (
          <form className="account-form" onSubmit={submit}>
            <label>Tên đăng nhập<input name="username" autoComplete="username" required maxLength={32}
              pattern={mode === 'register' ? '[a-zA-Z0-9._\\-]{3,32}' : undefined} /></label>
            <label>Mật khẩu<input name="password" type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              required minLength={mode === 'register' ? 8 : undefined} maxLength={128} /></label>
            {mode === 'register' && <p className="muted">Tên từ 3–32 ký tự, không dấu. Mật khẩu ít nhất 8 ký tự.</p>}
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Đang xử lý…' : mode === 'register' ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
            <p className="account-switch">
              {mode === 'login' ? 'Chưa có tài khoản?' : 'Đã có tài khoản?'}
              <button type="button" disabled={busy} onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login'); setError('');
              }}>{mode === 'login' ? 'Đăng ký' : 'Đăng nhập'}</button>
            </p>
          </form>
        )}
        {error && <p className="account-error" role="alert">{error}</p>}
      </dialog>
    </>
  );
}

export function WatchLaterButton({ movie }: { movie: { id: string; title: string; poster?: string } }) {
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const saved = account.watchLater.some((item) => item.movieId === movie.id);
  async function toggle() {
    if (!account.username) { openAccount(); return; }
    setBusy(true);
    try { await toggleWatchLater({ movieId: movie.id, title: movie.title, poster: movie.poster }); }
    catch { /* thông báo đồng bộ hiển thị từ AccountDialog */ }
    finally { setBusy(false); }
  }
  if (!account.available) return null;
  return (
    <button type="button" className="btn btn-outline watch-later-button" aria-pressed={saved}
      aria-label={saved ? 'Bỏ lưu khỏi Xem sau' : 'Lưu vào Xem sau'} disabled={busy} onClick={() => void toggle()}>
      <BookmarkIcon saved={saved} /> {saved ? 'Đã lưu' : 'Xem sau'}
    </button>
  );
}

export function WatchLaterRow() {
  const { username, watchLater } = useAccount();
  const navigate = useNavigate();
  if (!username || watchLater.length === 0) return null;
  return (
    <section className="row account-later" aria-label="Xem sau">
      <h2 className="row-title">Xem sau</h2>
      <div className="row-track">
        {watchLater.map((movie) => (
          <div className="continue-card" key={movie.movieId}>
            <button className="poster" type="button" onClick={() => navigate('/xem/' + encodeURIComponent(movie.movieId))}>
              {movie.poster && <img src={movie.poster} alt="" loading="lazy" />}
              <span className="poster-shade always"><span className="poster-name">{movie.title}</span></span>
            </button>
            <button className="continue-remove" type="button" aria-label={`Bỏ lưu ${movie.title}`}
              onClick={() => void toggleWatchLater(movie).catch(() => {})}><CloseIcon /></button>
          </div>
        ))}
      </div>
    </section>
  );
}
