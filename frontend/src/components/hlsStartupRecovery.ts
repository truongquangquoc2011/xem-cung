/** Startup-only HLS recovery. Never switch a stream that is already playable. */
export type StartupEngine = 'hls' | 'native';
export type StartupFailure = 'timeout' | 'error';
export const HLS_STARTUP_TIMEOUT_MS = 20_000;

interface Options {
  initial: StartupEngine;
  nativeAvailable: boolean;
  isVisible(): boolean;
  isReady(): boolean;
  onNativeFallback(): void;
  onFailure(reason: StartupFailure): void;
  timeoutMs?: number;
}

export function createHlsStartupRecovery(options: Options) {
  let engine = options.initial;
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cancelTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const ready = () => {
    settled = true;
    cancelTimer();
  };
  const arm = () => {
    if (settled || timer !== undefined || !options.isVisible()) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!options.isVisible()) return;
      if (options.isReady()) ready();
      else fail('timeout');
    }, options.timeoutMs ?? HLS_STARTUP_TIMEOUT_MS);
  };
  const fail = (reason: StartupFailure) => {
    if (settled) return false;
    cancelTimer();
    if (engine === 'hls' && options.nativeAvailable) {
      engine = 'native';
      options.onNativeFallback();
      arm();
    } else {
      ready();
      options.onFailure(reason);
    }
    return true;
  };
  const visibilityChanged = () => {
    if (options.isVisible()) arm();
    else cancelTimer();
  };
  return { arm, ready, fail, visibilityChanged, dispose: ready };
}
