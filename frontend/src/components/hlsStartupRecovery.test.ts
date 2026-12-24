import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHlsStartupRecovery, type StartupEngine } from './hlsStartupRecovery';

afterEach(() => vi.useRealTimers());
function setup(initial: StartupEngine = 'hls', nativeAvailable = true) {
  vi.useFakeTimers();
  let visible = true;
  let playable = false;
  const onNativeFallback = vi.fn();
  const onFailure = vi.fn();
  const guard = createHlsStartupRecovery({
    initial, nativeAvailable, isVisible: () => visible, isReady: () => playable,
    onNativeFallback, onFailure, timeoutMs: 1000,
  });
  return { guard, onNativeFallback, onFailure, hide: () => { visible = false; guard.visibilityChanged(); },
    show: () => { visible = true; guard.visibilityChanged(); }, playable: () => { playable = true; } };
}

describe('HLS startup recovery', () => {
  it('switches a stalled HLS.js startup to native once, then reports timeout', () => {
    const s = setup(); s.guard.arm();
    vi.advanceTimersByTime(1000);
    expect(s.onNativeFallback).toHaveBeenCalledTimes(1);
    expect(s.onFailure).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(s.onFailure).toHaveBeenCalledWith('timeout');
    vi.advanceTimersByTime(10000);
    expect(s.onNativeFallback).toHaveBeenCalledTimes(1);
    expect(s.onFailure).toHaveBeenCalledTimes(1);
  });
  it('fallbacks immediately on a fatal startup error and stops after native works', () => {
    const s = setup(); s.guard.arm();
    expect(s.guard.fail('error')).toBe(true);
    expect(s.onNativeFallback).toHaveBeenCalledOnce();
    s.guard.ready();
    vi.advanceTimersByTime(3000);
    expect(s.onFailure).not.toHaveBeenCalled();
    expect(s.guard.fail('error')).toBe(false);
  });
  it('does not switch working HLS playback', () => {
    const s = setup(); s.guard.arm(); s.playable();
    vi.advanceTimersByTime(1000);
    expect(s.onNativeFallback).not.toHaveBeenCalled();
  });
  it('reports native-only failure without looping', () => {
    const s = setup('native'); s.guard.arm();
    vi.advanceTimersByTime(1000);
    expect(s.onNativeFallback).not.toHaveBeenCalled();
    expect(s.onFailure).toHaveBeenCalledOnce();
  });
  it('does not start timers in hidden tabs or after disposal', () => {
    const s = setup(); s.guard.arm(); s.hide();
    vi.advanceTimersByTime(5000);
    expect(s.onNativeFallback).not.toHaveBeenCalled();
    s.show(); vi.advanceTimersByTime(999);
    s.guard.dispose(); vi.advanceTimersByTime(5000);
    expect(s.onNativeFallback).not.toHaveBeenCalled();
    s.guard.arm(); vi.advanceTimersByTime(5000);
    expect(s.onFailure).not.toHaveBeenCalled();
  });
  it('does not try native if the browser lacks support', () => {
    const s = setup('hls', false); s.guard.arm(); s.guard.fail('error');
    expect(s.onNativeFallback).not.toHaveBeenCalled();
    expect(s.onFailure).toHaveBeenCalledWith('error');
  });
});
