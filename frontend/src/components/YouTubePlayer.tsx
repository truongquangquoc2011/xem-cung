import { useEffect, useRef } from 'react';
import { loadYouTubeApi, type YTPlayer } from '../youtube';
import type { PlayerHandle } from '../types';
import type { PlayerCallbacks } from './VideoPlayer';

interface Props extends PlayerCallbacks {
  videoId: string;
}

export function YouTubePlayer({ videoId, ...callbacks }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cb = useRef(callbacks);
  const videoIdRef = useRef(videoId);
  const loadedVideoIdRef = useRef<string | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const readyRef = useRef(false);
  const lastTimeRef = useRef(0);
  const lastTickRef = useRef(Date.now());
  const programmaticSeekUntilRef = useRef(0);
  cb.current = callbacks;
  videoIdRef.current = videoId;

  useEffect(() => {
    let player: YTPlayer | null = null;
    let cancelled = false;
    let pollTimer: number | undefined;
    const host = hostRef.current;

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !host) return;
        const el = document.createElement('div');
        host.appendChild(el);
        loadedVideoIdRef.current = videoId;

        const handle: PlayerHandle = {
          play: () => player?.playVideo(),
          pause: () => player?.pauseVideo(),
          seek: (t) => {
            programmaticSeekUntilRef.current = Date.now() + 1500;
            lastTimeRef.current = t;
            lastTickRef.current = Date.now();
            player?.seekTo(t, true);
          },
          getTime: () => player?.getCurrentTime() ?? 0,
          getDuration: () => player?.getDuration() ?? 0,
          isPlaying: () => {
            const s = player?.getPlayerState();
            return s === YT.PlayerState.PLAYING || s === YT.PlayerState.BUFFERING;
          },
        };

        const detectUserSeek = () => {
          if (!player) return;
          const now = Date.now();
          const t = player.getCurrentTime();
          const st = player.getPlayerState();
          const dt = (now - lastTickRef.current) / 1000;
          const expectedLocal = st === YT.PlayerState.PLAYING
            ? lastTimeRef.current + Math.max(0, dt)
            : lastTimeRef.current;
          if (now > programmaticSeekUntilRef.current && Math.abs(t - expectedLocal) > 2.5) {
            lastTimeRef.current = t;
            lastTickRef.current = now;
            cb.current.onSeek(t, true);
            return;
          }
          lastTimeRef.current = t;
          lastTickRef.current = now;
        };

        player = new YT.Player(el, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: { autoplay: 0, rel: 0, playsinline: 1, modestbranding: 1 },
          events: {
            onReady: () => {
              if (!player) return;
              readyRef.current = true;
              if (videoIdRef.current !== loadedVideoIdRef.current) {
                loadedVideoIdRef.current = videoIdRef.current;
                lastTimeRef.current = 0;
                lastTickRef.current = Date.now();
                programmaticSeekUntilRef.current = Date.now() + 1500;
                player.loadVideoById(videoIdRef.current);
              }
              lastTimeRef.current = player.getCurrentTime();
              lastTickRef.current = Date.now();
              playerRef.current = player;
              pollTimer = window.setInterval(detectUserSeek, 300);
              cb.current.onReady(handle);
            },
            onStateChange: (e: { data: number }) => {
              if (!player) return;
              detectUserSeek();
              if (e.data === YT.PlayerState.PLAYING) cb.current.onPlay(player.getCurrentTime());
              else if (e.data === YT.PlayerState.PAUSED) cb.current.onPause(player.getCurrentTime());
            },
            onAutoplayBlocked: () => cb.current.onBlocked?.(),
            onError: () => cb.current.onError('Video YouTube này không phát được (có thể bị chặn nhúng).'),
          },
        });
      })
      .catch((e: Error) => cb.current.onError(e.message));

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      player?.destroy();
      player = null;
      playerRef.current = null;
      readyRef.current = false;
      loadedVideoIdRef.current = null;
      if (host) host.innerHTML = '';
    };
  }, []);

  useEffect(() => {
    const player = playerRef.current;
    if (!readyRef.current || !player || loadedVideoIdRef.current === videoId) return;
    loadedVideoIdRef.current = videoId;
    lastTimeRef.current = 0;
    lastTickRef.current = Date.now();
    programmaticSeekUntilRef.current = Date.now() + 1500;
    player.loadVideoById(videoId);
  }, [videoId]);

  return <div className="player-frame" ref={hostRef} />;
}
