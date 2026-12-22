import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

/** Bật/tắt toàn bộ giao diện mùa Giáng Sinh bằng 1 dòng duy nhất */
export const NOEL_THEME_ENABLED = true;

const STORAGE_KEY = 'xemcung.noel.enabled';

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
  phase: number;
}

const BULB_COLORS = ['gold', 'cream', 'red', 'gold', 'pine'] as const;
const BULB_COUNT = 24;

export function NoelTheme() {
  const location = useLocation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [enabled, setEnabled] = useState<boolean>(() => {
    if (!NOEL_THEME_ENABLED) return false;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [isFullscreen, setIsFullscreen] = useState(false);

  const isPlayerRoute =
    location.pathname.startsWith('/room/') || location.pathname.startsWith('/xem/');

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (enabled && NOEL_THEME_ENABLED) {
      root.classList.add('noel-theme');
    } else {
      root.classList.remove('noel-theme');
    }
    return () => {
      root.classList.remove('noel-theme');
    };
  }, [enabled]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (!enabled || !NOEL_THEME_ENABLED || isFullscreen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Subtle, sparse snowflakes so text & posters stay crystal-clear
    const count = isPlayerRoute ? 12 : width < 768 ? 16 : 26;
    const flakes: Flake[] = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 1.3,
      vy: 0.25 + Math.random() * 0.55,
      vx: (Math.random() - 0.5) * 0.22,
      alpha: 0.16 + Math.random() * 0.3,
      phase: Math.random() * Math.PI * 2,
    }));

    let t = 0;
    const draw = () => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }
      t += 0.01;
      ctx.clearRect(0, 0, width, height);

      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(t + f.phase) * 0.22;

        if (f.y > height + 6) {
          f.y = -6;
          f.x = Math.random() * width;
        }
        if (f.x > width + 6) f.x = -6;
        if (f.x < -6) f.x = width + 6;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 248, 236, ${f.alpha})`;
        ctx.fill();
      }
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [enabled, isFullscreen, isPlayerRoute]);

  if (!NOEL_THEME_ENABLED) return null;

  const toggleNoel = () => {
    setEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  return (
    <>
      {enabled && !isFullscreen && (
        <>
          <div className="noel-lights" aria-hidden="true">
            <div className="noel-lights-wire" />
            <div className="noel-lights-row">
              {Array.from({ length: BULB_COUNT }, (_, i) => {
                const color = BULB_COLORS[i % BULB_COLORS.length];
                return (
                  <span
                    key={i}
                    className={`noel-bulb noel-bulb-${color}`}
                    style={{ animationDelay: `${(i % 6) * 0.5}s` }}
                  />
                );
              })}
            </div>
          </div>
          <canvas ref={canvasRef} className="noel-snow-canvas" aria-hidden="true" />
        </>
      )}

      {!isFullscreen && (
        <button
          type="button"
          className={`noel-toggle-fab ${enabled ? 'active' : ''}`}
          onClick={toggleNoel}
          title={enabled ? 'Tắt hiệu ứng Giáng Sinh' : 'Bật hiệu ứng Giáng Sinh'}
          aria-label={enabled ? 'Tắt hiệu ứng Giáng Sinh' : 'Bật hiệu ứng Giáng Sinh'}
        >
          <span className="noel-toggle-icon" aria-hidden="true">❄</span>
        </button>
      )}
    </>
  );
}
