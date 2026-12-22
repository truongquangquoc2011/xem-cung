import { useEffect, useState } from 'react';

// A slow or missing resource must never leave a page stuck on a loading screen.
export function withDeadline<T>(work: Promise<T>, ms = 18_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Tải dữ liệu quá lâu. Vui lòng thử lại.')), ms);
    work.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

const loadedImages = new Map<string, Promise<boolean>>();
function loadImage(url: string): Promise<boolean> {
  const cached = loadedImages.get(url);
  if (cached) return cached;
  const result = new Promise<boolean>(resolve => {
    if (typeof Image === 'undefined') { resolve(true); return; }
    const image = new Image();
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 4500);
    image.onload = () => {
      if (typeof image.decode === 'function') image.decode().then(() => finish(true), () => finish(image.naturalWidth > 0));
      else finish(true);
    };
    image.onerror = () => finish(false);
    image.src = url;
    if (image.complete && image.naturalWidth > 0) finish(true);
  });
  loadedImages.set(url, result);
  void result.then(ok => { if (!ok && loadedImages.get(url) === result) loadedImages.delete(url); });
  if (loadedImages.size > 200) loadedImages.delete(loadedImages.keys().next().value!);
  return result;
}

export function preloadImages(urls: (string | null | undefined)[]): Promise<boolean[]> {
  const unique = [...new Set(urls.filter((url): url is string => Boolean(url)))];
  return Promise.all(unique.map(loadImage));
}

/** A page is revealed once per navigation key, only after its data and essential images settle. */
export function usePageReveal(key: string, ready: boolean, images: (string | null | undefined)[] = []) {
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const imageKey = JSON.stringify([...new Set(images.filter(Boolean))]);
  useEffect(() => {
    if (!ready || revealedKey === key) return;
    let active = true;
    const fonts = typeof document !== 'undefined' && document.fonts ? withDeadline(document.fonts.ready, 1500).catch(() => undefined) : Promise.resolve();
    void Promise.all([preloadImages(JSON.parse(imageKey) as string[]), fonts]).then(() => {
      if (active) setRevealedKey(key);
    });
    return () => { active = false; };
  }, [key, ready, imageKey, revealedKey]);
  return revealedKey === key;
}
