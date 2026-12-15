import { useSyncExternalStore } from 'react';
import { accountFetch } from './accountTransport';
import type { WatchProgress } from './progress';

export interface SavedMovie {
  movieId: string;
  title: string;
  poster?: string;
  savedAt: number;
}

interface AccountLibrary {
  username: string | null;
  recoveryAvailable?: boolean;
  emailVerified?: boolean;
  progress: WatchProgress[];
  watchLater: SavedMovie[];
  favorites: SavedMovie[];
}

interface AccountState extends AccountLibrary {
  ready: boolean;
  available: boolean;
  error: string;
}

type Change =
  | { kind: 'save-progress'; movieId: string; progress: WatchProgress }
  | { kind: 'remove-progress'; movieId: string }
  | { kind: 'save-later' | 'save-favorite'; movieId: string; movie: SavedMovie }
  | { kind: 'remove-later' | 'remove-favorite'; movieId: string };

const empty: AccountLibrary = { username: null, progress: [], watchLater: [], favorites: [] };
let current: AccountState = { ...empty, ready: false, available: false, error: '' };
let writes: Promise<void> = Promise.resolve();
let pending = 0;
let revision = 0;
let authBusy = false;
let authAttempts = 0;
const listeners = new Set<() => void>();

function publish(state: AccountState) {
  current = state;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function accountSnapshot() { return current; }
export function useAccount() { return useSyncExternalStore(subscribe, accountSnapshot); }
export function openAccount() { window.dispatchEvent(new Event('xemcung:open-account')); }

class AccountError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request(path: string, data?: unknown): Promise<AccountLibrary> {
  const response = await accountFetch(path, data);
  if (!response.ok) {
    const message = ({
      400: 'Dữ liệu chưa hợp lệ.',
      410: 'Liên kết đã hết hạn hoặc đã được dùng. Bạn có thể yêu cầu một liên kết mới.',
      503: 'Tính năng email chưa sẵn sàng. Bạn thử lại sau nhé.',
      401: 'Sai thông tin đăng nhập hoặc phiên đã hết hạn.',
      409: path === 'register' ? 'Tên đăng nhập đã có người dùng.' : 'Dữ liệu vừa thay đổi. Bạn thử lại nhé.',
      429: 'Bạn thử nhiều lần quá. Chờ một lát rồi thử lại nhé.',
    } as Record<number, string>)[response.status] ?? 'Không kết nối được với tài khoản. Thử lại nhé.';
    throw new AccountError(response.status, message);
  }
  const library: AccountLibrary = await response.json();
  return { ...library, username: library.username ?? null, favorites: library.favorites ?? [] };
}

export async function refreshAccount() {
  if (pending || authBusy) return;
  const started = revision;
  const attempt = ++authAttempts;
  try {
    const library = await request('session');
    if (started === revision && attempt === authAttempts && !pending && !authBusy) {
      publish({ ...library, ready: true, available: true, error: '' });
    }
  } catch {
    if (started === revision && attempt === authAttempts && !current.ready) publish({ ...current, ready: true });
  }
}

export async function authenticate(mode: 'login' | 'register' | 'logout', username = '', password = '') {
  if (authBusy) return;
  authBusy = true;
  revision++;
  try {
    await writes;
    const library = await request(mode, mode === 'logout' ? {} : { username, password });
    revision++;
    publish({ ...library, ready: true, available: true, error: '' });
  } finally {
    authBusy = false;
  }
}

export async function accountSecurity(
  path: 'change-password' | 'link-email' | 'verify-email' | 'forgot-password' | 'reset-password',
  data: Record<string, string>
) {
  if (authBusy) throw new Error('Tài khoản đang xử lý. Bạn thử lại nhé.');
  authBusy = true;
  revision++;
  try {
    await writes;
    const library = await request(path, data);
    revision++;
    if (path !== 'forgot-password') publish({ ...library, ready: true, available: true, error: '' });
  } finally {
    authBusy = false;
  }
}

function write(change: Change): Promise<void> {
  const { username } = current;
  if (!username || authBusy) return Promise.reject(new Error('Bạn cần đăng nhập.'));
  const started = revision;
  pending++;
  const job = writes.then(async () => {
    try {
      if (current.username !== username) return;
      const library = await request('library', { ...change, username });
      if (started === revision && current.username === username && pending === 1) {
        publish({ ...library, ready: true, available: true, error: '' });
      }
    } catch (e) {
      if (current.username === username) {
        if (e instanceof AccountError && e.status === 401) {
          revision++;
          publish({ ...empty, ready: true, available: true, error: 'Phiên đã hết hạn. Bạn đăng nhập lại nhé.' });
        } else {
          publish({ ...current, error: 'Chưa đồng bộ được dữ liệu. Kiểm tra kết nối rồi thử lại.' });
        }
      }
      throw e;
    } finally {
      pending--;
    }
  });
  writes = job.catch(() => {});
  return job;
}

export function changeAccountProgress(item: WatchProgress | null, movieId: string) {
  if (!current.username || authBusy) return;
  const existing = current.progress.find((p) => p.movieId === movieId);
  if (!item && !existing) return;
  if (item && existing && existing.epIndex === item.epIndex &&
      Math.abs(existing.position - item.position) < 1 && existing.duration === item.duration && !current.error) return;
  const others = current.progress.filter((p) => p.movieId !== movieId);
  publish({ ...current, progress: item ? [item, ...others].slice(0, 30) : others });
  void write(item ? { kind: 'save-progress', movieId, progress: item } : { kind: 'remove-progress', movieId })
    .catch(() => {});
}

export function toggleWatchLater(movie: Omit<SavedMovie, 'savedAt'>) {
  const { movieId } = movie;
  if (current.watchLater.some((item) => item.movieId === movieId)) return write({ kind: 'remove-later', movieId });
  return write({ kind: 'save-later', movieId, movie: { ...movie, savedAt: Date.now() } });
}

export function setFavorite(movie: Omit<SavedMovie, 'savedAt'>, saved: boolean) {
  const { movieId } = movie;
  return write(saved ? { kind: 'save-favorite', movieId, movie: { ...movie, savedAt: Date.now() } }
    : { kind: 'remove-favorite', movieId });
}
