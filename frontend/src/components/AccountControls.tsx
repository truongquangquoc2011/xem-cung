import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { FavoritesList } from './MovieSocialActions';
import { CloseIcon, EyeIcon, EyeOffIcon } from './UiIcons';
import { accountSecurity, authenticate, openAccount, refreshAccount, toggleWatchLater, useAccount } from '../account';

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

function AccountArrow() {
  return <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 4 4 4-4 4" />
  </svg>;
}

function PasswordField({ label, name, autoComplete, minLength }: {
  label: string; name: string; autoComplete: 'current-password' | 'new-password'; minLength?: number;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const toggleLabel = (shown ? 'Ẩn ' : 'Hiện ') + (name === 'confirmPassword'
    ? 'mật khẩu nhập lại' : label.toLocaleLowerCase('vi'));
  return (
    <div className="account-password-field">
      <label htmlFor={id}>{label}</label>
      <div className="account-password-input with-toggle">
        <input id={id} name={name} type={shown ? 'text' : 'password'} autoComplete={autoComplete}
          minLength={minLength} maxLength={128} required />
        <button type="button" className="account-password-toggle" aria-controls={id}
          aria-label={toggleLabel} title={toggleLabel} onClick={() => setShown((value) => !value)}>
          {shown ? <EyeOffIcon width={18} height={18} /> : <EyeIcon width={18} height={18} />}
        </button>
      </div>
    </div>
  );
}

type SecurityMode = 'change-password' | 'link-email' | 'forgot-password';
type RecoveryLink = { action: 'verify-email' | 'reset-password'; username: string; token: string };

function readRecoveryLink(): RecoveryLink | null {
  const match = window.location.hash.match(/^#account-(verify|reset)=([a-z0-9._-]{3,32})\.([A-Za-z0-9_-]{43})$/);
  if (!match) return null;
  return { action: match[1] === 'verify' ? 'verify-email' : 'reset-password', username: match[2], token: match[3] };
}

export function AccountDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const account = useAccount();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formVersion, setFormVersion] = useState(0);
  const [security, setSecurity] = useState<SecurityMode | null>(null);
  const [link, setLink] = useState<RecoveryLink | null>(null);
  const [showFavorites, setShowFavorites] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    void refreshAccount();
    const open = () => {
      setError('');
      setNotice('');
      setSecurity(null);
      setShowFavorites(false);
      setMode('login');
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
    };
    const readLink = () => {
      const found = readRecoveryLink();
      if (!found) return;
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      setLink(found);
      open();
    };
    readLink();
    window.addEventListener('hashchange', readLink);
    const focus = () => { if (document.visibilityState === 'visible') void refreshAccount(); };
    window.addEventListener('xemcung:open-account', open);
    document.addEventListener('visibilitychange', focus);
    return () => {
      window.removeEventListener('xemcung:open-account', open);
      window.removeEventListener('hashchange', readLink);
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
      if (link?.action !== 'verify-email') dialog.current?.close();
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
  function chooseSecurity(next: SecurityMode | null) {
    setSecurity(next);
    setError('');
    setNotice('');
  }

  const linkCanOpen = link?.action === 'reset-password' || link?.action === 'verify-email' && account.username === link.username;
  const action = linkCanOpen ? link?.action : security;
  const profile = !!account.username && !action;
  const heading = action === 'change-password' ? 'Đổi mật khẩu'
    : action === 'link-email' ? 'Thêm email khôi phục'
    : action === 'forgot-password' ? 'Quên mật khẩu'
    : action === 'verify-email' ? 'Xác minh email'
    : action === 'reset-password' ? 'Đặt lại mật khẩu'
    : account.username ? 'Tài khoản của bạn' : mode === 'register' ? 'Tạo tài khoản' : 'Đăng nhập';

  async function submitSecurity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    const fields = new FormData(event.currentTarget);
    const form = event.currentTarget;
    const values = Object.fromEntries([...fields].map(([key, value]) => [key, String(value)]));
    setError('');
    setNotice('');
    if (values.newPassword !== undefined && values.newPassword !== values.confirmPassword) {
      setError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    delete values.confirmPassword;
    if (linkCanOpen && link) Object.assign(values, { username: link.username, token: link.token });
    setBusy(true);
    try {
      await accountSecurity(action, values);
      form.reset();
      setSecurity(null);
      setShowFavorites(false);
      setMode('login');
      if (linkCanOpen) setLink(null);
      setNotice({
        'change-password': 'Đã đổi mật khẩu.',
        'link-email': 'Mở email và bấm vào liên kết để xác minh. Nhớ kiểm tra cả hộp thư rác.',
        'forgot-password': 'Nếu tài khoản có email đã xác minh, bạn sẽ nhận được liên kết đặt lại mật khẩu.',
        'verify-email': 'Đã xác minh email khôi phục.',
        'reset-password': 'Đã đặt lại mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới.',
      }[action]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Chưa xử lý được. Bạn thử lại nhé.'); }
    finally { setBusy(false); }
  }

  return (
    <>
      {account.error && <div className="account-sync-message" role="status">{account.error}</div>}
      <dialog className={profile ? "account-dialog account-profile" : "account-dialog"} ref={dialog} aria-labelledby="account-title"
        onClose={() => { setFormVersion((version) => version + 1); setSecurity(null); setLink(null); }}>
        <button className="btn btn-ghost icon account-close" type="button" onClick={() => dialog.current?.close()} aria-label="Đóng"><CloseIcon /></button>
        {profile ? (
          <header className="account-profile-head">
            <span className="account-avatar" aria-hidden="true">{account.username?.charAt(0).toUpperCase()}</span>
            <div className="account-profile-name">
              <p>Tài khoản</p>
              <h2 id="account-title">{account.username}</h2>
              {account.emailVerified && <small>Đã xác minh email khôi phục</small>}
            </div>
          </header>
        ) : (
          <header className="account-dialog-head">
            <span className="account-kicker">Xem Cùng</span>
            <h2 id="account-title">{heading}</h2>
            {!action && !account.username && <p>{link?.action === 'verify-email'
              ? 'Đăng nhập đúng tài khoản để xác minh email.'
              : 'Lưu phim để xem sau và tiếp tục từ chỗ bạn dừng.'}</p>}
          </header>
        )}
        {profile && link?.action === 'verify-email' && <p className="account-notice">
          Đăng xuất rồi đăng nhập đúng tài khoản để xác minh email.
        </p>}
        {action ? (
          <form className="account-form" key={action + formVersion} onSubmit={submitSecurity}>
            {(action === 'change-password' || action === 'link-email') &&
              <PasswordField label="Mật khẩu hiện tại" name="currentPassword" autoComplete="current-password" />}
            {action === 'link-email' && <label>Email khôi phục<input type="email" name="email" autoComplete="email" required maxLength={254} /></label>}
            {action === 'forgot-password' && <>
              <p className="muted">Nhập tên đăng nhập. Liên kết sẽ được gửi đến email khôi phục đã xác minh.</p>
              <label>Tên đăng nhập<input name="username" autoComplete="username" required minLength={3} maxLength={32} /></label>
            </>}
            {(action === 'change-password' || action === 'reset-password') && <>
              <PasswordField label="Mật khẩu mới" name="newPassword" autoComplete="new-password" minLength={8} />
              <PasswordField label="Nhập lại mật khẩu mới" name="confirmPassword" autoComplete="new-password" minLength={8} />
            </>}
            {action === 'verify-email' && <p className="muted">Xác nhận liên kết email này với tài khoản đang đăng nhập.</p>}
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Đang xử lý…' :
              action === 'forgot-password' ? 'Gửi liên kết' : action === 'verify-email' ? 'Xác minh email' :
              action === 'link-email' ? 'Gửi email xác minh' : 'Lưu mật khẩu mới'}</button>
            <button className="btn btn-outline" type="button" disabled={busy}
              onClick={() => { setLink(null); chooseSecurity(null); }}>Quay lại</button>
          </form>
        ) : account.username && showFavorites ? (
          <FavoritesList onBack={() => setShowFavorites(false)} onPick={() => dialog.current?.close()} />
        ) : account.username ? (
          <div className="account-actions">
            <button type="button" className="account-action" onClick={() => setShowFavorites(true)}>
              <span>Phim yêu thích</span><AccountArrow />
            </button>
            <button type="button" className="account-action" disabled={busy} onClick={() => chooseSecurity('change-password')}>
              <span>Đổi mật khẩu</span><AccountArrow />
            </button>
            {account.recoveryAvailable && !account.emailVerified && <button type="button" className="account-action"
              disabled={busy} onClick={() => chooseSecurity('link-email')}>
              <span>Thêm email khôi phục<small>Dùng khi quên mật khẩu</small></span><AccountArrow />
            </button>}
            <button type="button" className="account-action account-action-logout" disabled={busy} onClick={() => {
              if (link?.action === 'verify-email') {
                setBusy(true);
                void authenticate('logout').catch(() => setError('Chưa đăng xuất được.')).finally(() => setBusy(false));
              } else void logout();
            }}>Đăng xuất</button>
          </div>
        ) : (
          <form className="account-form" key={mode + formVersion} onSubmit={submit}>
            <label>Tên đăng nhập<input name="username" autoComplete="username" required maxLength={32}
              pattern={mode === 'register' ? '[a-zA-Z0-9._\\-]{3,32}' : undefined} /></label>
            <PasswordField label="Mật khẩu" name="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              minLength={mode === 'register' ? 8 : undefined} />
            {mode === 'login' && account.recoveryAvailable && !link && <div className="account-switch account-forgot">
              <button type="button" disabled={busy} onClick={() => chooseSecurity('forgot-password')}>Quên mật khẩu?</button>
            </div>}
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
        {notice && <p className="account-notice" role="status">{notice}</p>}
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
