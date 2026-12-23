import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { accountSnapshot, useAccount } from '../account';
import { api } from '../api';
import { withDeadline } from '../pageLoading';
import { PageLoading } from '../components/PageLoading';
import { EpisodePicker } from '../components/EpisodePicker';
import { FavoriteMovieButton, ShareMovieButton, movieDetailPath } from '../components/MovieSocialActions';
import { WatchLaterButton } from '../components/AccountControls';
import { Logo } from '../components/Logo';
import { MovieMetadata } from '../components/MovieMetadata';
import { VideoPlayer } from '../components/VideoPlayer';
import { ArrowLeftIcon, CloseIcon, FilmIcon, PlayIcon, SkipForwardIcon, UsersIcon } from '../components/UiIcons';
import { formatEpisodeLabel, groupEpisodes, groupOfUrl, nextEpisode } from '../episodes';
import { useRoomDisplayName } from '../hooks/useRoomDisplayName';
import { useStageFullscreen } from '../hooks/useStageFullscreen';
import { getProgress, isNearEnd, removeProgress, saveProgress } from '../progress';
import type { MovieDetail, PlayerHandle, SkipSegment } from '../types';
import { formatTime, toVideoSource } from '../utils';
import './watchCinema.css';

/**
 * Xem một mình: không tạo phòng, không WebSocket — chỉ có trình phát.
 * Tự nhớ tập & giây đang xem để lần sau "Xem tiếp"; muốn rủ bạn thì bấm "Tạo phòng"
 * để mở phòng tiếp đúng tập, đúng giây.
 */
export function WatchPage() {
  const { ready: accountReady, username } = useAccount();
  const { name: roomName, setName: setRoomName } = useRoomDisplayName(username);
  const { movieId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [roomTitleInput, setRoomTitleInput] = useState('');
  const [roomPinInput, setRoomPinInput] = useState('');
  const [skipSegments, setSkipSegments] = useState<SkipSegment[]>([]);
  const [activeSkip, setActiveSkip] = useState<SkipSegment | null>(null);
  const [descriptionOpen, setDescriptionOpen] = useState(false);

  const handleRef = useRef<PlayerHandle | null>(null);
  /** Vị trí sẽ tua tới khi trình phát sẵn sàng (xem tiếp). */
  const resumeRef = useRef(0);
  /** Vị trí / độ dài đọc gần nhất — dùng khi lưu, vì lúc rời trang trình phát có thể đã bị huỷ. */
  const lastRef = useRef({ pos: 0, dur: 0 });
  const episodesRef = useRef<HTMLElement>(null);
  const { ref: stageRef, isFullscreen, pseudo, toggle: toggleFullscreen } = useStageFullscreen<HTMLDivElement>(Boolean(accountReady && detail?.id === movieId));

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setDescriptionOpen(false);
  }, [movieId]);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setError(null);
    withDeadline(api.movieDetail(movieId))
      .then((d) => !cancelled && setDetail(d))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [movieId]);

  // Tập đang xem: ?tap=<vị trí> -> tập đang xem dở -> tập đầu của bản đầu tiên (Vietsub)
  const epIndex = useMemo(() => {
    if (!accountReady || !detail || detail.episodes.length === 0) return -1;
    const fromUrl = params.get('tap');
    const n = fromUrl === null ? NaN : Number(fromUrl);
    if (Number.isInteger(n) && n >= 0 && n < detail.episodes.length) return n;
    const saved = getProgress(detail.id);
    if (saved && saved.epIndex >= 0 && saved.epIndex < detail.episodes.length) return saved.epIndex;
    return groupEpisodes(detail.episodes)[0]?.episodes[0]?.index ?? 0;
  }, [accountReady, username, detail, params]);

  const ep = detail && epIndex >= 0 ? detail.episodes[epIndex] : null;
  const multi = (detail?.episodes.length ?? 0) > 1;
  const episodeLabel = ep ? formatEpisodeLabel(ep.name) : '';
  const source = useMemo(
    () => (detail && ep ? toVideoSource(ep.url, multi ? `${detail.title} · ${episodeLabel}` : detail.title) : null),
    [detail, ep, multi, episodeLabel],
  );
  const next = useMemo(() => (detail && ep ? nextEpisode(detail.episodes, ep.url) : null), [detail, ep]);

  // Đổi tập -> tính lại vị trí xem tiếp
  useEffect(() => {
    if (!detail || !ep) return;
    const saved = getProgress(detail.id);
    const t = Number(params.get('t'));
    resumeRef.current =
      Number.isFinite(t) && t > 0
        ? t
        : saved && saved.epIndex === epIndex && !isNearEnd(saved.position, saved.duration)
          ? saved.position
          : 0;
    lastRef.current = { pos: resumeRef.current, dur: 0 };
    handleRef.current = null;
    setPlayerError(null);
    setNeedsTap(false);
    document.title = `${detail.title}${multi && ep ? ` · ${episodeLabel}` : ''} – Xem Cùng`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.id, epIndex]);

  useEffect(() => () => void (document.title = 'Xem Cùng'), []);

  useEffect(() => {
    setSkipSegments([]);
    setActiveSkip(null);
    if (!detail || !ep || source?.type !== 'video') return;

    const controller = new AbortController();
    api
      .getSkipTimes(detail.title, detail.originalTitle ?? '', ep.name)
      .then((segments) => {
        if (!controller.signal.aborted) setSkipSegments(segments);
      })
      .catch((requestError: Error) => {
        if (!controller.signal.aborted) {
          console.warn(`Không tải được mốc bỏ qua của ${detail.title}:`, requestError);
        }
      });
    return () => controller.abort();
  }, [detail, ep, source?.type]);

  useEffect(() => {
    if (skipSegments.length === 0) {
      setActiveSkip(null);
      return;
    }

    const update = () => {
      const position = handleRef.current?.getTime() ?? lastRef.current.pos;
      setActiveSkip(
        skipSegments.find(
          (segment) => position >= segment.startTime && position < segment.endTime - 1.5,
        ) ?? null,
      );
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [skipSegments]);

  const save = useCallback(() => {
    if (!detail || !ep || !handleRef.current || accountSnapshot().username !== username) return;
    const { pos, dur } = lastRef.current;
    if (isNearEnd(pos, dur)) {
      // Xem gần hết: phim bộ thì nhớ sang tập kế, phim lẻ thì xoá khỏi "Tiếp tục xem"
      const nxt = nextEpisode(detail.episodes, ep.url);
      if (nxt) {
        saveProgress({
          movieId: detail.id,
          title: detail.title,
          poster: detail.poster,
          epIndex: detail.episodes.indexOf(nxt),
          epName: nxt.name,
          multiEpisode: true,
          position: 0,
          duration: 0,
        });
      } else {
        removeProgress(detail.id);
      }
      return;
    }
    saveProgress({
      movieId: detail.id,
      title: detail.title,
      poster: detail.poster,
      epIndex,
      epName: multi ? ep.name : '',
      multiEpisode: multi,
      position: pos,
      duration: dur,
    });
  }, [detail, ep, epIndex, multi, username]);

  // Đọc vị trí mỗi giây, lưu mỗi 5 giây khi đang phát, và lưu khi rời trang / đổi tập
  useEffect(() => {
    let tick = 0;
    const timer = window.setInterval(() => {
      const h = handleRef.current;
      if (!h) return;
      const pos = h.getTime();
      const dur = h.getDuration?.() ?? 0;
      if (Number.isFinite(pos) && pos > 0) lastRef.current = { pos, dur: dur || lastRef.current.dur };
      if (h.isPlaying() && ++tick % 5 === 0) save();
    }, 1000);
    const onHide = () => save();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      save();
    };
  }, [save]);

  const goToEpisode = (index: number) => {
    if (!detail || index < 0) return;
    save();
    setParams({ tap: String(index) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const playerCallbacks = {
    onReady: (h: PlayerHandle) => {
      handleRef.current = h;
      if (resumeRef.current > 1) h.seek(resumeRef.current);
      h.play();
    },
    onPlay: () => setNeedsTap(false),
    onPause: (t: number) => {
      if (t > 0) lastRef.current = { ...lastRef.current, pos: t };
      save();
    },
    onSeek: (t: number) => {
      if (t > 0) lastRef.current = { ...lastRef.current, pos: t };
    },
    onBlocked: () => setNeedsTap(true),
    onError: (msg: string) => setPlayerError(msg),
  };

  /** Tạo phòng, chép link mời, chuyển sang phòng tiếp tục đúng tập & đúng giây. */
  const inviteFriends = async () => {
    if (!detail || !source || (username && !roomName.trim())) return;
    setInviting(true);
    const position = Math.floor(handleRef.current?.getTime() ?? lastRef.current.pos);
    try {
      save();
      const roomTitle = roomTitleInput.trim() || `Phòng xem ${detail.title}`;
      const room = await api.createRoom(roomTitle, roomPinInput.trim());
      try {
        await navigator.clipboard.writeText(`${location.origin}/room/${room.id}`);
      } catch {
        /* không chép được thì trong phòng vẫn có nút "Mời bạn" */
      }
      navigate(`/room/${room.id}`, {
        state: {
          name: roomName.trim() || undefined,
          pin: roomPinInput.trim() || undefined,
          initialSource: source,
          initialMovieDetail: detail,
          initialPosition: position,
          copiedInvite: true,
        },
      });
    } catch (e) {
      setToast((e as Error).message);
      setInviting(false);
    }
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  if (error) {
    return (
      <main className="center-page">
        <div className="ticket">
          <Logo />
          <h1>Không mở được phim</h1>
          <p className="muted">{error}</p>
          <Link className="btn btn-primary block" to="/">
            Về trang chủ
          </Link>
        </div>
      </main>
    );
  }

  if (!accountReady || !detail || detail.id !== movieId) return <PageLoading label="Đang tải phim…"/>;

  const groups = groupEpisodes(detail.episodes);
  const currentVersion = ep ? groupOfUrl(groups, ep.url)?.label : undefined;
  const hasSeveralEpisodes = groups.some(group => group.episodes.length > 1);
  const meta = [detail.year, detail.duration, currentVersion, multi && ep && episodeLabel !== 'Full' ? episodeLabel : null]
    .filter(Boolean);
  const longDescription = (detail.description?.length ?? 0) > 220;

  return (
    <div className="watch watch-cinema">
      <header className="watch-top">
        <div className="watch-top-inner">
          <Link to={movieDetailPath(movieId)} className="watch-back" aria-label="Quay lại" title="Quay lại">
            <ArrowLeftIcon /><span>Quay lại</span>
          </Link>
          <span className="watch-nav-divider" aria-hidden="true" />
          <Logo />
          <span className="watch-top-spacer" />
          <span className="watch-solo-badge"><span className="watch-status-dot" /> Xem một mình</span>
          <button
            className="btn btn-primary watch-invite"
            onClick={() => setCreateRoomOpen(true)}
            disabled={!source || inviting}
          >
            <UsersIcon />
            {inviting ? 'Đang mở…' : 'Tạo phòng'}
          </button>
        </div>
      </header>

      <main className="watch-main">
        <div className={`stage watch-stage ${pseudo ? 'pseudo-fullscreen' : ''} ${needsTap || playerError ? 'has-stage-overlay' : ''}`} ref={stageRef}>
          {source ? (
            <VideoPlayer
              source={source}
              {...playerCallbacks}
              movieTitle={detail?.title}
              episodeTitle={multi ? episodeLabel : undefined}
              hasEpisodes={multi}
              onOpenEpisodes={() => {
                if (isFullscreen) toggleFullscreen();
                episodesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              hasNextEpisode={Boolean(next)}
              onNextEpisode={() => next && goToEpisode(detail!.episodes.indexOf(next))}
              onToggleFullscreen={toggleFullscreen}
              isFullscreen={isFullscreen}
            />
          ) : (
            <div className="stage-empty">
              {detail && detail.episodes.length === 0 ? (
                <p className="muted">Phim này chưa có bản phát được.</p>
              ) : (
                <div className="spinner" aria-label="Đang tải" />
              )}
            </div>
          )}

          {needsTap && !playerError && (
            <button
              className="stage-overlay"
              onClick={() => {
                setNeedsTap(false);
                handleRef.current?.play();
              }}
            >
              <span className="play-big"><PlayIcon /></span>
              {resumeRef.current > 1 ? `Xem tiếp từ ${formatTime(resumeRef.current)}` : 'Bấm để phát'}
            </button>
          )}
          {playerError && (
            <div className="stage-overlay error">
              <p>{playerError}</p>
            </div>
          )}

          {activeSkip && !needsTap && !playerError && (
            <button
              type="button"
              className="skip-intro-btn"
              onClick={() => handleRef.current?.seek(Math.ceil(activeSkip.endTime))}
            >
              <SkipForwardIcon /> {activeSkip.type === 'op' ? 'Bỏ qua giới thiệu' : 'Bỏ qua kết thúc'}
            </button>
          )}
        </div>

        <section className="watch-now" aria-label="Phim đang xem">
          <div className="watch-now-identity">
            {detail.poster && <img className="watch-now-poster" src={detail.poster} alt="" loading="lazy" />}
            <div className="watch-now-copy">
              <span className="watch-now-kicker"><span className="watch-status-dot" /> Đang xem</span>
              <h1>{detail.title}</h1>
              <div className="watch-meta">{meta.map((value, index) => <span key={index}>{value}</span>)}</div>
            </div>
          </div>
          <div className="watch-now-actions" aria-label="Thao tác phim">
            <FavoriteMovieButton movie={detail} />
            <WatchLaterButton movie={detail} />
            <ShareMovieButton movie={detail} />
          </div>
        </section>

        <div className={`watch-content-grid ${multi ? 'has-episodes' : 'single-film'}`}>
          {multi && (
            <section className="watch-episodes" ref={episodesRef} aria-label="Danh sách tập">
              <div className="watch-panel-heading">
                <h2 className="row-title"><FilmIcon /> {hasSeveralEpisodes ? 'Danh sách tập' : 'Phiên bản phim'}</h2>
                {currentVersion && <span className="watch-current-version">{currentVersion}</span>}
              </div>
              <EpisodePicker
                key={detail.id}
                episodes={detail.episodes}
                playingUrl={ep?.url}
                scrollActiveIntoView={false}
                onPick={(e) => goToEpisode(detail.episodes.indexOf(e))}
              />
            </section>
          )}
          <section className="watch-info">
            <div className="watch-panel-heading">
              <h2 className="row-title">Giới thiệu</h2>
            </div>
            {detail.originalTitle && detail.originalTitle !== detail.title && <p className="watch-original-title">{detail.originalTitle}</p>}
            {detail.description ? (
              <>
                <p className={`watch-desc ${descriptionOpen ? 'is-expanded' : ''}`}>{detail.description}</p>
                {longDescription && <button type="button" className="watch-desc-toggle" aria-expanded={descriptionOpen} onClick={() => setDescriptionOpen(value => !value)}>
                  {descriptionOpen ? 'Thu gọn' : 'Xem thêm'}
                </button>}
              </>
            ) : <p className="muted small">Nội dung đang được cập nhật.</p>}
            <details className="watch-metadata-expand">
              <summary>Thông tin phim <span aria-hidden="true">⌄</span></summary>
              <MovieMetadata
                detail={detail}
                onSelect={(kind, value) => {
                  if (kind === 'country' || kind === 'genre') navigate(`/movies?q=${encodeURIComponent(value)}`);
                  else navigate(`/movies?${kind}=${encodeURIComponent(value)}`);
                }}
              />
            </details>
          </section>
        </div>
      </main>

      {toast && (
        <div className="toast" role="alert">
          {toast}
        </div>
      )}

      {createRoomOpen && (
        <div
          className="modal-backdrop create-room-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !inviting) {
              setCreateRoomOpen(false);
              setRoomPinInput('');
            }
          }}
        >
          <section
            className="modal-card create-room-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="watch-create-room-title"
          >
            <header className="create-room-modal-header">
              <div>
                <p className="kicker">MỞ PHÒNG CHIẾU CỦA BẠN</p>
                <h2 id="watch-create-room-title">Tạo phòng xem chung</h2>
                <p className="muted small">Đặt tên và mã PIN nếu bạn muốn khoá phòng.</p>
              </div>
              <button
                className="btn btn-ghost icon"
                type="button"
                disabled={inviting}
                onClick={() => {
                  setCreateRoomOpen(false);
                  setRoomPinInput('');
                }}
                aria-label="Đóng"
              >
                <CloseIcon />
              </button>
            </header>
            <form
              className="create-room-form"
              onSubmit={(event) => {
                event.preventDefault();
                void inviteFriends();
              }}
            >
              {username && <label className="create-room-field" htmlFor="watch-room-name">
                Tên của bạn
                <input id="watch-room-name" value={roomName} onChange={(event) => setRoomName(event.target.value)}
                  maxLength={30} required />
              </label>}
              <label className="create-room-field" htmlFor="watch-room-title">
                <span>Tên phòng <small>(tuỳ chọn)</small></span>
                <input
                  id="watch-room-title"
                  value={roomTitleInput}
                  onChange={(event) => setRoomTitleInput(event.target.value)}
                  placeholder={detail ? `Phòng xem ${detail.title}` : 'Tên phòng'}
                  maxLength={50}
                  autoFocus
                />
              </label>
              <label className="create-room-field" htmlFor="watch-room-pin">
                <span>Mã PIN <small>(tuỳ chọn)</small></span>
                <input
                  id="watch-room-pin"
                  type="password"
                  value={roomPinInput}
                  onChange={(event) => setRoomPinInput(event.target.value)}
                  placeholder="Đặt PIN để khoá phòng"
                  maxLength={12}
                />
                <small>Phòng vẫn hiện trong danh sách; người vào cần nhập đúng PIN.</small>
              </label>
              <footer className="create-room-modal-actions">
                <button
                  className="btn btn-ghost"
                  type="button"
                  disabled={inviting}
                  onClick={() => {
                    setCreateRoomOpen(false);
                    setRoomPinInput('');
                  }}
                >
                  Huỷ
                </button>
                <button className="btn btn-primary" type="submit" disabled={inviting}>
                  {inviting
                    ? 'Đang tạo…'
                    : roomPinInput.trim()
                      ? 'Tạo phòng khoá PIN'
                      : 'Tạo phòng'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
