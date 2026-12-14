import { useEffect, useState } from 'react';
import { desktopInvoke } from '../accountTransport';

const RELEASES_API = 'https://api.github.com/repos/truongquangquoc2011/xem-cung/releases/latest';

function newerVersion(next: string, current: string) {
  const parse = (value: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value)?.slice(1).map(Number);
  const latest = parse(next);
  const installed = parse(current);
  if (!latest || !installed) return false;
  const difference = latest.findIndex((value, index) => value !== installed[index]);
  return difference !== -1 && latest[difference] > installed[difference];
}

export function DesktopUpdateBanner() {
  const [version, setVersion] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    const invoke = desktopInvoke();
    if (!invoke) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const current = await invoke<string>('get_app_version');
        const response = await fetch(RELEASES_API, { signal: controller.signal });
        if (!response.ok || controller.signal.aborted) return;
        const release = await response.json() as { tag_name?: string; assets?: Array<{ name?: string }> };
        const platform = navigator.platform;
        const suffix = /Mac/i.test(platform) ? /\.dmg$/i : /Win/i.test(platform) ? /-setup\.exe$/i : null;
        if (suffix && release.assets?.some((asset) => suffix.test(asset.name ?? '')) &&
            release.tag_name && newerVersion(release.tag_name, current) && !controller.signal.aborted) {
          setVersion(release.tag_name);
        }
      } catch { /* Mất mạng không cản trở việc mở app. */ }
    })();
    return () => controller.abort();
  }, []);

  if (!version) return null;
  return (
    <aside className="desktop-update" aria-label="Cập nhật ứng dụng">
      <span>Có bản mới <strong>{version}</strong></span>
      <button type="button" className="btn btn-primary"
        onClick={() => { void desktopInvoke()?.('open_download_page').catch(() => setError(true)); }}>
        Mở trang tải
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => setVersion('')}>Để sau</button>
      {error && <span role="status">Không mở được trang tải. Bạn vào xem-cung.vercel.app/download.html nhé.</span>}
    </aside>
  );
}
