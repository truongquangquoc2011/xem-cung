import { useCallback, useEffect, useRef, useState } from 'react';

type IOSVideo = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
};

function isIOSDevice() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

function lockLandscape() {
  const isMobile = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 900;
  if (!isMobile) return;
  try {
    void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })
      ?.lock?.('landscape')
      ?.catch(() => undefined);
  } catch {
    /* iOS Safari không hỗ trợ orientation.lock */
  }
}

function unlockLandscape() {
  try {
    (screen.orientation as unknown as { unlock?: () => void })?.unlock?.();
  } catch {
    /* ignore */
  }
}

/**
 * Toàn màn hình cho khung phát: dùng Fullscreen API, trình duyệt không cho (iOS) thì
 * "giả toàn màn hình" bằng CSS (.stage.pseudo-fullscreen). Điện thoại tự xoay ngang.
 */
export function useStageFullscreen<T extends HTMLElement>(enabled = true) {
  const ref = useRef<T>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pseudo, setPseudo] = useState(false);
  const nativeVideoRef = useRef<IOSVideo | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const onChange = () => {
      const active = Boolean(document.fullscreenElement) || pseudo;
      setIsFullscreen(active);
      if (!active) unlockLandscape();
    };
    const onNativeEnter = () => setIsFullscreen(true);
    const onNativeExit = () => {
      setIsFullscreen(false);
      unlockLandscape();
    };
    const attachVideo = () => {
      const previous = nativeVideoRef.current;
      previous?.removeEventListener('webkitbeginfullscreen', onNativeEnter);
      previous?.removeEventListener('webkitendfullscreen', onNativeExit);
      const video = ref.current?.querySelector('video') as IOSVideo | null;
      nativeVideoRef.current = video;
      video?.addEventListener('webkitbeginfullscreen', onNativeEnter);
      video?.addEventListener('webkitendfullscreen', onNativeExit);
    };
    const observer = new MutationObserver(attachVideo);
    document.addEventListener('fullscreenchange', onChange);
    attachVideo();
    if (ref.current) observer.observe(ref.current, { childList: true, subtree: true });
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      observer.disconnect();
      nativeVideoRef.current?.removeEventListener('webkitbeginfullscreen', onNativeEnter);
      nativeVideoRef.current?.removeEventListener('webkitendfullscreen', onNativeExit);
    };
  }, [enabled]);

  const toggle = useCallback(() => {
    const video = ref.current?.querySelector('video') as IOSVideo | null;
    if (isIOSDevice() && video?.webkitEnterFullscreen) {
      if (video.webkitDisplayingFullscreen) {
        video.webkitExitFullscreen?.();
      } else {
        video.webkitEnterFullscreen();
        setIsFullscreen(true);
        lockLandscape();
      }
      return;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
      unlockLandscape();
      setIsFullscreen(false);
      return;
    }
    if (pseudo) {
      unlockLandscape();
      setPseudo(false);
      setIsFullscreen(false);
      return;
    }
    const el = ref.current;
    const fallback = () => {
      setPseudo(true);
      setIsFullscreen(true);
      lockLandscape();
    };
    if (el?.requestFullscreen) {
      el.requestFullscreen()
        .then(() => {
          setIsFullscreen(true);
          lockLandscape();
        })
        .catch(fallback);
    } else {
      fallback();
    }
  }, [pseudo]);

  return { ref, isFullscreen, pseudo, toggle };
}
