import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, resolveApiUrl } from '../api';
import { PageLoading } from '../components/PageLoading';
import { withDeadline } from '../pageLoading';
import { nextEpisode } from '../episodes';
import { Chat } from '../components/Chat';
import { EpisodePicker } from '../components/EpisodePicker';
import { Logo } from '../components/Logo';
import { RoomMembersDialog } from '../components/RoomMembersDialog';
import { SourcePicker } from '../components/SourcePicker';
import { VideoPlayer } from '../components/VideoPlayer';
import {
  ChatIcon,
  ArrowLeftIcon,
  CloseIcon,
  FilmIcon,
  HeadphonesIcon,
  LockIcon,
  MicIcon,
  MicOffIcon,
  PlayIcon,
  SkipForwardIcon,
} from '../components/UiIcons';
import { formatEpisodeLabel } from '../episodes';
import { useStageFullscreen } from '../hooks/useStageFullscreen';
import { VoicePanel } from '../components/VoicePanel';
import { usePlaybackSync } from '../hooks/usePlaybackSync';
import { useRoom } from '../hooks/useRoom';
import { useVoiceChat } from '../hooks/useVoiceChat';
import type { MovieDetail, MovieSummary, RoomSummary, SkipSegment, VideoSource } from '../types';
import { colorFor, initials, isEmojiOnly, loadName, saveName, toVideoSource } from '../utils';

interface FloatingEmoji {
  id: string;
  emoji: string;
  left: number;
}

interface NavState {
  name?: string;
  pin?: string;
  initialSource?: VideoSource;
  initialMovieDetail?: MovieDetail;
  /** Đến từ "Xem một mình" -> "Mời bạn xem cùng": tiếp tục đúng giây đang xem. */
  initialPosition?: number;
  /** Link mời đã được chép vào clipboard trước khi vào phòng. */
  copiedInvite?: boolean;
}

function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractFranchiseBase(rawTitle: string): string {
  if (!rawTitle) return '';
  let base = rawTitle.split(' · ')[0].trim();
  base = base
    .replace(/\s*\((?:phần|phan|season|part|mùa|mua|movie|ova|special|tập|tap)\s*[^)]*\)/gi, '')
    .replace(/\s*(?:[-–—:]\s*)?(?:phần|phan|season|part|mùa|mua|movie|ova)\s*\d+.*$/gi, '')
    .replace(/\s+\d+\s*$/, '')
    .trim();
  const colonIdx = base.indexOf(':');
  if (colonIdx >= 5) {
    base = base.slice(0, colonIdx).trim();
  }
  return base;
}

export function RoomPage() {
  const { roomId = '' } = useParams();
  const id = roomId.toUpperCase();
  return <RoomScreen key={id} id={id}/>;
}

function RoomScreen({ id }: { id: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const navState = (location.state as NavState | null) ?? {};
  const hostToken = useMemo(() => {
    try {
      return localStorage.getItem(`xemcung.host.${id}`) ?? '';
    } catch {
      return '';
    }
  }, [id]);

  const [exists, setExists] = useState<boolean | null>(null);
  const [roomMeta, setRoomMeta] = useState<RoomSummary | null>(null);
  const [name, setName] = useState<string | null>(navState.name ?? null);
  const [draftName, setDraftName] = useState(navState.name || loadName());
  const [pin, setPin] = useState<string>(navState.pin ?? '');
  const [draftPin, setDraftPin] = useState<string>(navState.pin ?? '');
  const [pinVerified, setPinVerified] = useState<boolean>(Boolean(navState.pin));
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);

  useEffect(() => {
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        const info = await withDeadline(api.getRoom(id));
        if (stopped) return;
        setRoomMeta(info);
        setExists(true);
        if (!info.hasPin) setPinVerified(true);
      } catch (error) {
        if (stopped) return;
        if ((error as { status?: number }).status === 404) setExists(false);
        else retry = setTimeout(check, 2500);
      }
    };
    void check();
    return () => { stopped = true; clearTimeout(retry); };
  }, [id]);

  const canConnect = Boolean(exists && name && (!roomMeta?.hasPin || pinVerified));
  const room = useRoom(id, canConnect ? name : null, pin, hostToken);
  const sync = usePlaybackSync({ state: room.state, serverNow: room.serverNow, control: room.control });
  const source = room.state?.source;
  const connected = room.status === 'connected' && room.me !== null;
  const joinedOnce = useRef(false);
  useEffect(() => { if (connected) joinedOnce.current = true; }, [connected]);
  const voice = useVoiceChat({
    me: room.me,
    members: room.members,
    connected,
    sendVoiceState: room.sendVoiceState,
    sendVoiceSignal: room.sendVoiceSignal,
    setVoiceSignalListener: room.setVoiceSignalListener,
  });

  const [playerError, setPlayerError] = useState<string | null>(null);
  // Đến từ "Mời bạn xem cùng": link mời đã được chép sẵn -> báo cho người dùng biết vài giây
  const [copied, setCopied] = useState(Boolean(navState.copiedInvite));
  useEffect(() => {
    if (!navState.copiedInvite) return;
    const t = window.setTimeout(() => setCopied(false), 4000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [floats, setFloats] = useState<FloatingEmoji[]>([]);
  const [marqueeChats, setMarqueeChats] = useState<Array<{ id: string; user: string; text: string; lane: number }>>([]);
  const danmakuLaneRef = useRef(0);
  const [showNotice, setShowNotice] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [mobilePanel, setMobilePanel] = useState<'voice' | 'chat' | null>(null);
  const [rememberedMovie, setRememberedMovie] = useState<MovieDetail | null>(navState.initialMovieDetail ?? null);
  const [skipSegments, setSkipSegments] = useState<SkipSegment[]>([]);
  const [activeSkip, setActiveSkip] = useState<SkipSegment | null>(null);
  const [epModalOpen, setEpModalOpen] = useState(false);
  const [episodeLoading, setEpisodeLoading] = useState(false);
  const [relatedMovies, setRelatedMovies] = useState<MovieSummary[]>([]);
  const [relatedLoadingId, setRelatedLoadingId] = useState<string | null>(null);
  const { ref: stageRef, isFullscreen, pseudo: pseudoFullscreen, toggle: toggleFullscreen } =
    useStageFullscreen<HTMLDivElement>(Boolean(exists && canConnect && (connected || joinedOnce.current)));
  const lastChatId = useRef<string | null>(null);
  const initialLoaded = useRef(false);

  const titleParts = source?.title?.split(' · ') ?? [];
  const movieTitle = rememberedMovie?.title || titleParts[0] || source?.title || '';
  const episodeTitle = titleParts.length > 1 ? formatEpisodeLabel(titleParts[titleParts.length - 1]) : '';
  // Tập tiếp theo trong CÙNG bản (Vietsub -> Vietsub), sắp theo số tập chứ không theo thứ tự danh sách gốc
  const nextEp = useMemo(
    () =>
      rememberedMovie && source?.type === 'video' ? nextEpisode(rememberedMovie.episodes, source.url) : null,
    [rememberedMovie, source?.type, source?.url],
  );

  const handleNextEpisode = () => {
    if (!nextEp || !rememberedMovie || !connected) return;
    room.control(
      'load',
      0,
      toVideoSource(nextEp.url, `${rememberedMovie.title} · ${formatEpisodeLabel(nextEp.name)}`),
    );
  };

  const openEpisodePicker = async () => {
    if (!source || source.type !== 'video') return;
    if (rememberedMovie) {
      setEpModalOpen(true);
      return;
    }

    const title = source.title.split(' · ')[0]?.trim();
    if (!title) return;
    setEpisodeLoading(true);
    try {
      const result = await api.searchMovies(title, 1);
      const normalize = (value: string) =>
        value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
      const matched = result.items.find((item) => normalize(item.title) === normalize(title)) ?? result.items[0];
      if (!matched) throw new Error('Không tìm thấy danh sách tập của phim này.');
      const detail = await api.movieDetail(matched.id);
      setRememberedMovie(detail);
      setEpModalOpen(true);
    } catch (error) {
      setPlayerError((error as Error).message);
    } finally {
      setEpisodeLoading(false);
    }
  };

  // Tự động tìm các phần tiếp theo / Movie cùng bộ (ví dụ Solo Leveling Phần 2, Movie...)
  useEffect(() => {
    if (!source || source.type !== 'video' || !movieTitle) {
      setRelatedMovies([]);
      return;
    }
    const baseTitle = extractFranchiseBase(movieTitle);
    const origBase = extractFranchiseBase(rememberedMovie?.originalTitle ?? '');
    if (baseTitle.length < 3 && origBase.length < 3) {
      setRelatedMovies([]);
      return;
    }
    let cancelled = false;
    const queries = Array.from(new Set([baseTitle, origBase].filter((q) => q.length >= 3)));
    Promise.allSettled(queries.map((q) => api.searchMovies(q, 1))).then((results) => {
      if (cancelled) return;
      const normBase = normalizeForMatch(baseTitle);
      const normOrig = normalizeForMatch(origBase);
      const normCurrentTitle = normalizeForMatch(movieTitle);
      const seen = new Set<string>();
      const matched: MovieSummary[] = [];

      for (const res of results) {
        if (res.status !== 'fulfilled') continue;
        for (const item of res.value.items) {
          if (seen.has(item.id)) continue;
          if (rememberedMovie && item.id === rememberedMovie.id) continue;
          const normItemTitle = normalizeForMatch(item.title);
          const normItemOrig = normalizeForMatch(item.originalTitle ?? '');
          if (normItemTitle === normCurrentTitle && !rememberedMovie) continue;

          const matchesBase =
            (normBase.length >= 3 && (normItemTitle.includes(normBase) || normItemOrig.includes(normBase))) ||
            (normOrig.length >= 3 && (normItemTitle.includes(normOrig) || normItemOrig.includes(normOrig)));

          if (matchesBase) {
            seen.add(item.id);
            matched.push(item);
          }
        }
      }
      setRelatedMovies(matched.slice(0, 8));
    });
    return () => {
      cancelled = true;
    };
  }, [source?.type, movieTitle, rememberedMovie?.id, rememberedMovie?.originalTitle]);

  const handlePickRelatedMovie = async (m: MovieSummary) => {
    if (!connected || relatedLoadingId) return;
    setRelatedLoadingId(m.id);
    try {
      const detail = await api.movieDetail(m.id);
      setRememberedMovie(detail);
      if (detail.episodes.length > 0) {
        const ep = detail.episodes[0];
        const label = detail.episodes.length > 1 ? `${detail.title} · ${ep.name}` : detail.title;
        room.control('load', 0, toVideoSource(ep.url, label));
      }
    } catch (e) {
      setPlayerError((e as Error).message);
    } finally {
      setRelatedLoadingId(null);
    }
  };

  // Chọn phim từ trang chủ -> chiếu ngay khi vào phòng (chỉ khi phòng chưa có gì)
  const { control, serverNow } = room;
  useEffect(() => {
    if (!connected || initialLoaded.current || !room.state) return;
    initialLoaded.current = true;
    if (navState.initialSource && !room.state.source) {
      const startAt = Math.max(0, Math.floor(navState.initialPosition ?? 0));
      control('load', startAt, navState.initialSource);
      // Gửi kèm lệnh tua để chắc chắn bắt đầu đúng giây (kể cả backend cũ luôn load từ 0:00)
      if (startAt > 1) control('seek', startAt);
    }
  }, [connected, room.state, navState.initialSource, navState.initialPosition, control]);

  // Đổi video -> reset trình phát & tra cứu mốc Skip Intro/Outro (AniSkip)
  const { resetPlayer } = sync;
  const previousSourceType = useRef(source?.type);
  useEffect(() => {
    const keepYouTubePlayer = previousSourceType.current === 'youtube' && source?.type === 'youtube';
    previousSourceType.current = source?.type;
    resetPlayer(keepYouTubePlayer);
    setPlayerError(null);
    setSkipSegments([]);
    setActiveSkip(null);
    if (!source || source.type !== 'video' || !source.title) return;

    const parts = source.title.split(' · ');
    const baseTitle = rememberedMovie?.title || parts[0] || source.title;
    const epLabel = parts.length > 1 ? parts[parts.length - 1] : '1';
    let cancelled = false;
    api
      .getSkipTimes(baseTitle, rememberedMovie?.originalTitle ?? '', epLabel)
      .then((segs) => {
        if (!cancelled) setSkipSegments(segs);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [source?.type, source?.url, source?.title, rememberedMovie?.title, rememberedMovie?.originalTitle, resetPlayer]);

  // Theo dõi mốc thời gian đang phát để bật nút "Bỏ qua giới thiệu" giống Netflix
  useEffect(() => {
    if (skipSegments.length === 0 || !room.state?.source) {
      setActiveSkip(null);
      return;
    }
    const update = () => {
      const st = room.state;
      if (!st?.source) {
        setActiveSkip(null);
        return;
      }
      const pos = st.playing ? st.position + Math.max(0, serverNow() - st.updatedAt) / 1000 : st.position;
      const match = skipSegments.find((seg) => pos >= seg.startTime && pos < seg.endTime - 1.5) ?? null;
      setActiveSkip(match);
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [skipSegments, room.state, serverNow]);

  useEffect(() => {
    if (!room.notice) return;
    setShowNotice(true);
    const t = setTimeout(() => setShowNotice(false), 4000);
    return () => clearTimeout(t);
  }, [room.notice]);

  // Giữ Render Free không bị ngủ giữa chừng khi cả phòng đang xem phim dài (chỉ ping khi đang ở trong phòng)
  useEffect(() => {
    if (!id) return;
    const ping = () => {
      void fetch(resolveApiUrl('/api/time'), { cache: 'no-store' }).catch(() => undefined);
    };
    const timer = window.setInterval(ping, 4 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [id]);

  // Tin nhắn mới -> emoji bay lên hoặc chữ chạy ngang từ phải qua trái trên màn hình phim
  useEffect(() => {
    const last = room.chat[room.chat.length - 1];
    if (!last || last.id === lastChatId.current) return;
    lastChatId.current = last.id;
    if (last.type !== 'USER' || serverNow() - last.timestamp > 5000) return;

    if (isEmojiOnly(last.text)) {
      const f = { id: last.id, emoji: last.text, left: 10 + Math.random() * 80 };
      setFloats((list) => [...list, f]);
      setTimeout(() => setFloats((list) => list.filter((x) => x.id !== f.id)), 2600);
      return;
    }

    const lane = danmakuLaneRef.current % 3;
    danmakuLaneRef.current += 1;
    const item = { id: last.id, user: last.user ?? 'Thành viên', text: last.text, lane };
    setMarqueeChats((list) => [...list.slice(-8), item]);
    setTimeout(() => setMarqueeChats((list) => list.filter((x) => x.id !== item.id)), 7600);
  }, [room.chat, serverNow]);

  const copyLink = async () => {
    const isTauri =
      window.location.hostname === 'tauri.localhost' ||
      window.location.protocol === 'tauri:' ||
      '__TAURI_INTERNALS__' in window ||
      '__TAURI__' in window;
    const shareOrigin = isTauri
      ? (import.meta.env.VITE_PUBLIC_WEB_URL || 'https://xem-cung.vercel.app').replace(/\/$/, '')
      : window.location.origin;
    try {
      await navigator.clipboard.writeText(`${shareOrigin}/room/${id}`);
    } catch {
      /* clipboard bị chặn */
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const enter = async (e: FormEvent) => {
    e.preventDefault();
    const n = draftName.trim();
    if (!n) return;
    if (roomMeta?.hasPin) {
      const candidate = draftPin.trim();
      if (!candidate) {
        setPinError('Vui lòng nhập mã PIN / mật khẩu của phòng.');
        return;
      }
      setVerifyingPin(true);
      setPinError(null);
      try {
        const res = await api.verifyRoomPin(id, candidate);
        setVerifyingPin(false);
        if (!res.ok) {
          setPinError('Mã PIN / mật khẩu không đúng!');
          return;
        }
        setPin(candidate);
        setPinVerified(true);
      } catch (err) {
        setVerifyingPin(false);
        setPinError((err as Error).message);
        return;
      }
    }
    saveName(n);
    setName(n);
  };

  const [closingRoom, setClosingRoom] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);

  const handleCloseRoom = async () => {
    if (closingRoom) return;
    if (!window.confirm('Đóng phòng này và ngắt kết nối tất cả mọi người?')) return;
    setClosingRoom(true);
    room.closeRoom(hostToken);
    try {
      await api.closeRoom(id, hostToken);
    } catch {
      /* phòng có thể đã đóng qua WS */
    }
    try {
      localStorage.removeItem(`xemcung.host.${id}`);
    } catch {
      /* ignore */
    }
    if (voice.inVoice) voice.leaveVoice();
    navigate('/');
  };

  useEffect(() => {
    if (!room.closedReason && !room.removed) return;
    if (voice.inVoice) voice.leaveVoice();
    if (room.removed) return;
    try {
      localStorage.removeItem(`xemcung.host.${id}`);
    } catch {
      /* ignore */
    }
  }, [room.closedReason, room.removed, id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (room.closedReason || room.removed) {
    return (
      <main className="center-page">
        <div className="ticket">
          <Logo />
          <h1>{room.removed ? 'Bạn đã rời phòng' : 'Phòng đã đóng'}</h1>
          <p className="muted">{room.removed ? 'Chủ phòng đã mời bạn ra khỏi phòng.' : room.closedReason}</p>
          <Link className="btn btn-primary block" to="/">
            <ArrowLeftIcon /> Về trang chủ
          </Link>
        </div>
      </main>
    );
  }

  if (exists === false) {
    return (
      <main className="center-page">
        <div className="ticket">
          <Logo />
          <h1>Không tìm thấy phòng</h1>
          <p className="muted">Phòng {id} không tồn tại hoặc đã đóng.</p>
          <Link className="btn btn-primary block" to="/">
            Về trang chủ
          </Link>
        </div>
      </main>
    );
  }

  if (exists && !canConnect) {
    return (
      <main className="center-page">
        <form className="ticket" onSubmit={enter}>
          <Logo />
          <div className="ticket-stub">
            <span className="kicker">
              {roomMeta?.hasPin ? <LockIcon className="kicker-icon" /> : null}
              {roomMeta?.hasPin ? 'Phòng khoá PIN' : 'Vé vào phòng'}
            </span>
            <strong className="ticket-code" title={roomMeta?.title || id}>
              {roomMeta?.title || id}
            </strong>
            {roomMeta?.title && <span className="ticket-id">#{id}</span>}
          </div>
          <h1>{roomMeta?.hasPin ? 'Nhập tên & Mã PIN' : 'Bạn tên gì?'}</h1>
          <input
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="Tên hiển thị của bạn"
            maxLength={30}
            autoFocus
            aria-label="Tên hiển thị"
          />
          {roomMeta?.hasPin && (
            <input
              type="password"
              value={draftPin}
              onChange={(e) => {
                setDraftPin(e.target.value);
                setPinError(null);
              }}
              placeholder="Mã PIN / mật khẩu phòng"
              maxLength={12}
              aria-label="Mã PIN phòng"
            />
          )}
          {pinError && <p className="error-text">{pinError}</p>}
          <button className="btn btn-primary btn-lg block" disabled={!draftName.trim() || verifyingPin}>
            <PlayIcon className="button-icon" />
            {verifyingPin ? 'Đang kiểm tra…' : 'Vào phòng chiếu'}
          </button>
        </form>
      </main>
    );
  }

  // Wait for the first snapshot only; keep the player mounted on reconnect.
  if (exists === null || (canConnect && !connected && !joinedOnce.current)) return <PageLoading label="Đang kết nối phòng xem chung…" canExit/>;

  const ambient = source?.type === 'youtube' ? `https://i.ytimg.com/vi/${source.url}/hqdefault.jpg` : null;

  return (
    <div className={`room ${chatOpen ? '' : 'theater'} mobile-panel-${mobilePanel ?? 'closed'}`}>
      <header className="room-header">
        <Logo />
        <div className="room-pill">
          <span className="kicker">
            {room.hasPin || roomMeta?.hasPin ? <LockIcon className="room-inline-icon" /> : null}
            Phòng
          </span>
          <strong className="room-pill-title" title={room.roomTitle || roomMeta?.title || id}>
            {room.roomTitle || roomMeta?.title || id}
          </strong>
          <span className="room-pill-code">#{id}</span>
          <button className="pill-btn" onClick={copyLink}>
            {copied ? 'Đã chép ✓' : 'Mời bạn'}
          </button>
          {(room.isHost || Boolean(hostToken)) && !roomMeta?.pinned && (
            <button
              type="button"
              className="pill-btn"
              disabled={closingRoom}
              onClick={() => void handleCloseRoom()}
              style={{
                background: 'rgba(229, 9, 20, 0.18)',
                borderColor: 'rgba(229, 9, 20, 0.5)',
                color: '#fca5a5',
              }}
              title="Đóng phòng và ngắt kết nối toàn bộ người đang xem"
            >
              {closingRoom ? 'Đang đóng…' : 'Đóng phòng'}
            </button>
          )}
        </div>

        <div className="room-header-right">
          <button type="button" className="members room-member-trigger" aria-haspopup="dialog"
            aria-label={connected ? `Xem danh sách: ${room.members.length} đang xem` : 'Đang kết nối'}
            disabled={!connected} onClick={() => { room.clearError(); setMembersOpen(true); }}>
            <span className="avatar-stack" aria-hidden="true">
              {room.members.slice(0, 5).map((m) => {
                const talking = Boolean(voice.speakingIds[m.id]);
                return (
                  <span
                    key={m.id}
                    className={`avatar ${talking ? 'speaking-ring' : ''}`}
                    style={{ background: colorFor(m.name) }}
                  >
                    {initials(m.name)}
                  </span>
                );
              })}
            </span>
            <span className="members-count">
              <span className={`status-dot ${connected ? 'ok' : 'warn'}`} />
              {connected ? <span>{room.members.length}<span className="members-count-label"> đang xem</span></span> : 'Đang kết nối…'}
            </span>
          </button>
          <button
            type="button"
            className={`voice-header-pill ${voice.inVoice ? 'connected' : ''} ${mobilePanel === 'voice' ? 'active' : ''}`}
            disabled={!connected}
            onClick={() => {
              if (window.matchMedia('(max-width: 960px)').matches) {
                setMobilePanel((current) => (current === 'voice' ? null : 'voice'));
                return;
              }
              if (!voice.inVoice) {
                void voice.joinVoice();
                setChatOpen(true);
              } else {
                voice.toggleMute();
              }
            }}
            title={
              mobilePanel === 'voice'
                ? 'Đóng Voice Chat'
                : voice.inVoice
                ? voice.muted
                  ? 'Đang ở Voice (Đã tắt Mic) — bấm để bật Mic'
                  : 'Đang ở Voice (Mic đang bật) — bấm để tắt Mic'
                : 'Tham gia Voice Chat'
            }
          >
            {voice.inVoice ? (
              voice.muted ? <MicOffIcon className="voice-header-icon" /> : <MicIcon className="voice-header-icon" />
            ) : (
              <HeadphonesIcon className="voice-header-icon" />
            )}
            <span className="voice-header-label">
              {voice.inVoice ? (voice.muted ? 'Đã tắt Mic' : 'Voice ON') : 'Voice Chat'}
            </span>
          </button>
          <button
            className={`icon-btn ${chatOpen || mobilePanel === 'chat' ? 'active' : ''}`}
            onClick={() => {
              if (window.matchMedia('(max-width: 960px)').matches) {
                setMobilePanel((current) => (current === 'chat' ? null : 'chat'));
                return;
              }
              setChatOpen((open) => !open);
            }}
            aria-pressed={chatOpen || mobilePanel === 'chat'}
            title={
              mobilePanel === 'chat'
                ? 'Đóng chat'
                : chatOpen
                  ? 'Chế độ rạp (ẩn chat)'
                  : 'Hiện chat'
            }
          >
            <ChatIcon className="room-action-icon" />
          </button>
        </div>
      </header>

      {membersOpen && <RoomMembersDialog members={room.members} me={room.me}
        canRemove={connected && room.isHost} error={room.error} onRemove={room.removeMember}
        onClose={() => { setMembersOpen(false); room.clearError(); }} />}

      {room.error && !membersOpen && (
        <div className="toast" role="alert">
          {room.error}
          <button className="btn btn-ghost small" onClick={room.clearError}>
            Đóng
          </button>
        </div>
      )}

      <main className="room-main">
        <div className="stage-col">
          <div className="screen-wrap">
            <div
              className="ambient"
              style={ambient ? { backgroundImage: `url(${ambient})` } : undefined}
              aria-hidden="true"
            />
            <div className={`stage ${pseudoFullscreen ? 'pseudo-fullscreen' : ''}`} ref={stageRef}>
              {source ? (
                <VideoPlayer
                  source={source}
                  {...sync.playerCallbacks}
                  onBlocked={sync.onBlocked}
                  onError={setPlayerError}
                  movieTitle={movieTitle}
                  episodeTitle={episodeTitle}
                  hasEpisodes={source?.type === 'video'}
                  onOpenEpisodes={() => void openEpisodePicker()}
                  episodeLoading={episodeLoading}
                  hasNextEpisode={Boolean(nextEp)}
                  onNextEpisode={handleNextEpisode}
                  onToggleFullscreen={toggleFullscreen}
                  isFullscreen={isFullscreen}
                />
              ) : (
                <div className="stage-empty">
                  <div className="curtain left" aria-hidden="true" />
                  <div className="curtain right" aria-hidden="true" />
                  <div className="stage-empty-content">
                    <span className="kicker">Sắp chiếu</span>
                    <p className="stage-empty-title">Màn hình đang chờ</p>
                    <p className="muted">Dán link YouTube hoặc chọn phim trong kho ở bên dưới.</p>
                  </div>
                </div>
              )}

              {sync.needsGesture && !playerError && (
                <button className="stage-overlay" onClick={sync.resumeWithGesture}>
                  <span className="play-big"><PlayIcon /></span>
                  Bấm để xem cùng mọi người
                </button>
              )}
              {playerError && (
                <div className="stage-overlay error">
                  <p>{playerError}</p>
                </div>
              )}

              {activeSkip && source && !sync.needsGesture && !playerError && (
                <button
                  type="button"
                  className="skip-intro-btn"
                  onClick={() => room.control('seek', Math.ceil(activeSkip.endTime), source)}
                >
                  <SkipForwardIcon /> {activeSkip.type === 'op' ? 'Bỏ qua giới thiệu' : 'Bỏ qua kết thúc'}
                </button>
              )}

              <div className="danmaku-layer" aria-hidden="true">
                {marqueeChats.map((m) => (
                  <div key={m.id} className="danmaku-item" style={{ top: `${11 + m.lane * 8}%` }}>
                    <strong>{m.user}:</strong> {m.text}
                  </div>
                ))}
              </div>

              <div className="floats" aria-hidden="true">
                {floats.map((f) => (
                  <span key={f.id} className="float-emoji" style={{ left: `${f.left}%` }}>
                    {f.emoji}
                  </span>
                ))}
              </div>

              {epModalOpen &&
                createPortal(
                <div
                  className="modal-backdrop episode-picker-backdrop"
                  onMouseDown={(event) => event.target === event.currentTarget && setEpModalOpen(false)}
                >
                  <section
                    className={`modal episode-picker-modal ${isFullscreen ? 'episode-picker-drawer' : ''}`}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="episode-picker-title"
                  >
                    <header className="modal-head">
                      <div>
                        <p className="kicker">DANH SÁCH TẬP</p>
                        <h2 id="episode-picker-title">{rememberedMovie?.title ?? movieTitle}</h2>
                      </div>
                      <button
                        className="btn btn-ghost icon"
                        type="button"
                        onClick={() => setEpModalOpen(false)}
                        aria-label="Đóng danh sách tập"
                      >
                        <CloseIcon />
                      </button>
                    </header>
                    <div className="modal-body episode-picker-body">
                      {rememberedMovie && (
                        <EpisodePicker
                          episodes={rememberedMovie.episodes}
                          playingUrl={source?.type === 'video' ? source.url : undefined}
                          disabled={!connected}
                          onPick={(episode) => {
                            if (!connected) return;
                            room.control(
                              'load',
                              0,
                              toVideoSource(
                                episode.url,
                                `${rememberedMovie.title} · ${formatEpisodeLabel(episode.name)}`,
                              ),
                            );
                            setEpModalOpen(false);
                          }}
                        />
                      )}
                    </div>
                  </section>
                </div>,
                document.fullscreenElement ?? stageRef.current ?? document.body,
              )}
            </div>
          </div>

          <div className="now-playing">
            <div className="np-title">
              <span className="kicker">
                {source ? (
                  <>
                    <span className="live-dot" /> Đang chiếu · {source.type === 'youtube' ? 'YouTube' : 'Video'}
                  </>
                ) : (
                  'Chưa chọn phim'
                )}
              </span>
              <h1>{source?.title ?? 'Chọn một bộ phim để bắt đầu'}</h1>
            </div>
            <span className={`np-notice ${showNotice ? 'show' : ''}`}>{room.notice?.text}</span>
          </div>

          <SourcePicker
            disabled={!connected}
            playingUrl={source?.type === 'video' ? source.url : undefined}
            onRememberMovie={setRememberedMovie}
            onLoad={(s) => room.control('load', 0, s)}
          />

          {relatedMovies.length > 0 && (
            <section className="related-franchise-sec" aria-label="Phần tiếp theo và phim cùng bộ">
              <div className="related-head">
                <div>
                  <span className="kicker">✦ Đề xuất theo phim đang chiếu</span>
                  <h2 className="related-title"><FilmIcon /> Phần tiếp theo &amp; Phim cùng bộ</h2>
                </div>
              </div>
              <div className="related-row">
                {relatedMovies.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="related-card"
                    disabled={!connected || relatedLoadingId === m.id}
                    onClick={() => void handlePickRelatedMovie(m)}
                  >
                    <div className="related-poster">
                      {m.poster ? (
                        <img src={m.poster} alt={m.title} loading="lazy" />
                      ) : (
                        <div className="poster-fallback"><FilmIcon /></div>
                      )}
                      {m.currentEpisode && <span className="related-ep-badge">{m.currentEpisode}</span>}
                    </div>
                    <div className="related-info">
                      <strong className="related-name">{m.title}</strong>
                      <span className="related-meta">
                        {[m.year, m.quality].filter(Boolean).join(' · ') || 'Chiếu ngay'}
                      </span>
                      <span className="related-cta">
                        {relatedLoadingId === m.id ? 'Đang tải…' : <><PlayIcon /> Chuyển sang phần này</>}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {(chatOpen || mobilePanel) && (
          <aside className="side-col" aria-label="Kênh thoại và trò chuyện">
            <VoicePanel me={room.me} members={room.members} connected={connected} voice={voice} />
            <Chat
              messages={room.chat}
              myName={name ?? ''}
              memberCount={room.members.length}
              onSend={room.sendChat}
              disabled={!connected}
            />
          </aside>
        )}
      </main>
    </div>
  );
}
