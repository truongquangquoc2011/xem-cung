import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AccountButton, WatchLaterRow } from './AccountControls';

const state = vi.hoisted(() => ({ username: null as string | null, available: true, watchLater: [] as Array<{movieId: string; title: string; savedAt: number}> }));
vi.mock('../account', () => ({
  useAccount: () => state,
  openAccount: vi.fn(),
  authenticate: vi.fn(),
  refreshAccount: vi.fn(),
  toggleWatchLater: vi.fn(),
}));

describe('Biểu tượng tài khoản trên thanh điều hướng', () => {
  it('hiện icon người và nhãn truy cập khi chưa đăng nhập', () => {
    state.username = null;
    const markup = renderToStaticMarkup(<AccountButton />);
    expect(markup).toContain('aria-label="Đăng nhập"');
    expect(markup).toContain('<circle');
    expect(markup).not.toContain('>Đăng nhập</button>');
  });

  it('hiện chữ cái đầu viết hoa trong avatar khi đã đăng nhập', () => {
    state.username = 'duykhoa';
    const markup = renderToStaticMarkup(<AccountButton />);
    expect(markup).toContain('aria-label="Tài khoản duykhoa"');
    expect(markup).toContain('class="account-avatar" aria-hidden="true">D</span>');
    expect(markup).not.toContain('<circle');
  });
});

describe('Hàng Xem sau', () => {
  it('ẩn khi người dùng chưa lưu phim', () => {
    state.username = 'duykhoa';
    state.watchLater = [];
    expect(renderToStaticMarkup(<MemoryRouter><WatchLaterRow /></MemoryRouter>)).toBe('');
  });

  it('hiện lại khi người dùng lưu phim', () => {
    state.username = 'duykhoa';
    state.watchLater = [{ movieId: 'movie-1', title: 'Phim thử', savedAt: 1 }];
    const markup = renderToStaticMarkup(<MemoryRouter><WatchLaterRow /></MemoryRouter>);
    expect(markup).toContain('aria-label="Xem sau"');
    expect(markup).toContain('Phim thử');
  });
});
