import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/api';

afterEach(() => vi.unstubAllGlobals());

describe('Danh sách phòng', () => {
  it.each([
    [401, 'Phiên đăng nhập đã hết hạn'],
    [404, 'chưa hỗ trợ danh sách phòng'],
    [503, 'Bạn thử làm mới'],
  ])('hiện đúng hướng xử lý khi API trả %s', async (status, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status })));
    await expect(api.listOpenRooms()).rejects.toThrow(message);
  });

  it('giữ cookie phiên và hiển thị cả phòng có PIN', async () => {
    const rooms = [{ id: 'TEST', title: 'Phòng thử', hasPin: true }];
    const fetch = vi.fn().mockResolvedValue(Response.json(rooms));
    vi.stubGlobal('fetch', fetch);
    await expect(api.listOpenRooms()).resolves.toEqual(rooms);
    expect(fetch).toHaveBeenCalledWith('/api/account/rooms',
      expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' }));
  });
});
