type NativeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

export function desktopInvoke(): NativeInvoke | undefined {
  if (typeof window === 'undefined') return;
  const native = window as Window & { __TAURI__?: { core?: { invoke?: NativeInvoke } } };
  return native.__TAURI__?.core?.invoke;
}

export async function accountFetch(path: string, data?: unknown, signal?: AbortSignal): Promise<Response> {
  signal?.throwIfAborted();
  const invoke = desktopInvoke();
  if (invoke) {
    const result = await invoke<{ status: number; body: string }>('desktop_account_request', {
      action: path, payload: data === undefined ? null : JSON.stringify(data),
    });
    signal?.throwIfAborted();
    return new Response([204, 205, 304].includes(result.status) ? null : result.body, { status: result.status });
  }
  return fetch('/api/account/' + path, {
    ...(data === undefined ? {} : {
      method: 'POST', body: JSON.stringify(data), keepalive: true,
      headers: { 'Content-Type': 'application/json', 'X-XemCung-Account': '1' },
    }),
    credentials: 'same-origin', cache: 'no-store',
    signal: signal ?? (typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(8000) : undefined),
  });
}
