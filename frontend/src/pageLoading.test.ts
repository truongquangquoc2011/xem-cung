import { afterEach, describe, expect, it, vi } from 'vitest';
import { preloadImages, withDeadline } from './pageLoading';

class FakeImage {
  static instances: FakeImage[] = [];
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  complete = false;
  naturalWidth = 0;
  src = '';
  constructor() { FakeImage.instances.push(this); }
  completeImage() { this.naturalWidth = 100; this.complete = true; this.onload?.(); }
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); FakeImage.instances = []; });

describe('coordinated page loading', () => {
  it('waits for each requested distinct image before revealing', async () => {
    vi.stubGlobal('Image', FakeImage);
    const reveal = vi.fn();
    const pending = preloadImages(['https://example.test/a.png', 'https://example.test/b.png','https://example.test/a.png']).then(reveal);
    expect(FakeImage.instances).toHaveLength(2);
    FakeImage.instances[0].completeImage();
    await Promise.resolve();
    expect(reveal).not.toHaveBeenCalled();
    FakeImage.instances[1].completeImage();
    await pending;
    expect(reveal).toHaveBeenCalledWith([true,true]);
  });
  it('releases page on image error or bounded wait', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('Image', FakeImage);
    const pending = preloadImages(['https://example.test/broken.png','https://example.test/slow.png']);
    FakeImage.instances[0].onerror?.();
    await vi.advanceTimersByTimeAsync(4500);
    expect(await pending).toEqual([false,false]);
  });
  it('returns data unchanged when it arrives within deadline', async () => {
    expect(await withDeadline(Promise.resolve('movie'), 200)).toBe('movie');
  });
  it('does not block forever on a pending API request', async () => {
    vi.useFakeTimers();
    const pending = withDeadline(new Promise(() => {}), 100);
    const asserted = expect(pending).rejects.toThrow('Tải dữ liệu quá lâu');
    await vi.advanceTimersByTimeAsync(100);
    await asserted;
  });
});
