import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MovieSearchInput } from './MovieSearchInput';

describe('Ô tìm phim', () => {
  const actions = { onChange: vi.fn(), onClear: vi.fn() };
  it('không hiện nút xóa khi chưa có từ khóa', () => {
    expect(renderToStaticMarkup(<MovieSearchInput value="" {...actions} />)).not.toContain('Xóa từ khóa');
  });
  it('hiện nút xóa không gửi form khi đã nhập từ khóa', () => {
    const html = renderToStaticMarkup(<MovieSearchInput value="In the Grey" {...actions} />);
    expect(html).toContain('value="In the Grey"');
    expect(html).toContain('type="button" class="movie-search-clear" aria-label="Xóa từ khóa"');
  });
});
