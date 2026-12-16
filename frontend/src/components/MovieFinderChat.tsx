import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, type FinderFocus, type FinderReply } from '../api';
import { movieDetailPath } from './MovieSocialActions';
import { CloseIcon } from './UiIcons';

type ChatLine = { role: 'user'; text: string; startsSearch?: boolean } | { role: 'assistant'; reply: FinderReply };
const EXAMPLE = 'Phim Thái có cô gái thích thầm rồi cưới người mình thích. Hình như có cảnh xe lao xuống sông.';
const EMPTY: FinderReply = { message: 'Bạn kể một cảnh, cốt truyện hoặc diễn viên bạn nhớ nhé. Xem Cùng kiểm tra phim nào có trong kho.', matches: [] };

function MovieFinderMark({ size }: { size: number }) {
  return <svg className="movie-finder-mark" viewBox="0 0 32 32" width={size} height={size}
    aria-hidden="true" focusable="false">
    <path d="M10 4.5h12a6.5 6.5 0 0 1 6.5 6.5v6a6.5 6.5 0 0 1-6.5 6.5H13l-5.4 4.2c-.7.5-1.6.1-1.6-.8v-4.3A6.5 6.5 0 0 1 3.5 17v-6A6.5 6.5 0 0 1 10 4.5Z"
      fill="#fff6f5" />
    <image href="/xem-cung-mark.svg" x="6.8" y="5.6" width="18.4" height="18.4" />
  </svg>;
}

export function MovieFinderChat() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [activeClues, setActiveClues] = useState<string[]>([]);
  const [activeFilm, setActiveFilm] = useState<FinderFocus>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [failureNote, setFailureNote] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const inflight = useRef<AbortController | null>(null);
  const id = useId();
  const eligible = location.pathname === '/' || location.pathname === '/movies';
  const sharedDetail = location.pathname === '/' && new URLSearchParams(location.search).has('phim');

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, sharedDetail]);

  useEffect(() => {
    // Do not steal focus or pop up the software keyboard when the panel first opens.
    if (open && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [busy, lines, open]);

  useEffect(() => () => { inflight.current?.abort(); }, []);

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }

  function reset() {
    inflight.current?.abort();
    inflight.current = null;
    setBusy(false);
    setFailed('');
    setDraft('');
    setLines([]);
    setActiveClues([]);
    setActiveFilm(undefined);
    input.current?.focus();
  }

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || inflight.current) return;
    const request = new AbortController();
    inflight.current = request;
    const userLine: ChatLine = { role: 'user', text: clean };
    const next = [...lines, userLine].slice(-18);
    const clues = activeClues.length < 4 ? [...activeClues, clean] : [activeClues[0], ...activeClues.slice(-2), clean];
    setDraft('');
    setFailed('');
    setLines(next);
    setBusy(true);
    try {
      const reply = await api.findMovie(clues, request.signal, activeFilm);
      if (!request.signal.aborted) {
        if (!reply.keepClues) {
          setActiveClues(reply.newSearch ? [clean] : clues);
          const only = reply.matches.length === 1 ? reply.matches[0] : undefined;
          setActiveFilm(only ? { id: only.id, title: only.title, originalTitle: only.originalTitle, year: only.year } : undefined);
        }
        const shown: ChatLine[] = reply.newSearch && activeClues.length
          ? [...next.slice(0, -1), { ...userLine, startsSearch: true }] : next;
        setLines([...shown, { role: 'assistant', reply }]);
      }
    } catch (error) {
      if (!request.signal.aborted) {
        setFailureNote(error instanceof Error && !/fetch|load failed/i.test(error.message) ? error.message : 'Chưa kết nối được với Gemini.');
        setFailed(clean);
        setLines(lines);
      }
    } finally {
      if (inflight.current === request) {
        inflight.current = null;
        setBusy(false);
      }
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  if (!eligible || sharedDetail) return null;
  return <div className="movie-finder" onKeyDown={(event) => {
    if (event.key === 'Escape' && open) { event.stopPropagation(); close(); }
  }}>
    {open && <section id={id} className="movie-finder-panel" aria-label="Trợ lý tìm phim">
      <header className="movie-finder-header">
        <span className="movie-finder-emblem"><MovieFinderMark size={24} /></span>
        <div><h2>Trợ lý tìm phim</h2></div>
        <button type="button" className="btn btn-ghost movie-finder-reset" onClick={reset} disabled={!lines.length && !failed}>
          Tìm mới
        </button>
        <button type="button" className="btn btn-ghost icon" aria-label="Thu gọn trợ lý" onClick={close}><CloseIcon /></button>
      </header>
      <div className="movie-finder-log" ref={log} role="log" aria-label="Cuộc trò chuyện" aria-live="polite">
        <p className="movie-finder-message">{EMPTY.message}</p>
        {!lines.length && !failed && <button type="button" className="movie-finder-example"
          onClick={() => { setDraft(EXAMPLE); input.current?.focus(); }}>
          Ví dụ: {EXAMPLE}
        </button>}
        {lines.map((line, i) => line.role === 'user' ?
          <div key={i}>{line.startsSearch && <p className="movie-finder-search-divider">Lượt tìm mới</p>}
            <p className="movie-finder-message is-user">{line.text}</p></div> :
          <div key={i} className="movie-finder-turn">
            <p className="movie-finder-message">{line.reply.message}</p>
            {line.reply.matches.map((movie, filmIndex) => <article className="movie-finder-result" key={movie.id ?? filmIndex}>
              {movie.poster && <img src={movie.poster} alt="" loading="lazy" />}
              <div>
                <strong>{movie.title}{movie.year ? ` (${movie.year})` : ''}</strong>
                {movie.reason && <p>{movie.reason}</p>}
                {movie.unverified && <small>{movie.unverified}</small>}
                {movie.id ? <Link className="movie-finder-detail-label" to={movieDetailPath(movie.id)}
                  onClick={() => setOpen(false)}>Mở chi tiết</Link> :
                  <small className="movie-finder-catalog-label">{movie.catalogStatus === 'not_found'
                    ? 'Chưa thấy trong kho Xem Cùng' : movie.catalogStatus === 'edition_unconfirmed'
                      ? 'Chưa rõ phiên bản' : 'Chưa xác minh được trong kho'}</small>}
              </div>
            </article>)}
            {line.reply.question && <p className="movie-finder-message">{line.reply.question}</p>}
          </div>)}
        {busy && <p className="movie-finder-message" role="status">Đang phân tích manh mối…</p>}
        {failed && <div className="movie-finder-message" role="status">{failureNote}
          {' '}<button className="btn btn-ghost" type="button" onClick={() => void send(failed)}>Thử lại</button></div>}
      </div>
      <form className="movie-finder-form" onSubmit={submit}>
        <div className="movie-finder-compose" data-value={draft}>
          <textarea ref={input} rows={1} value={draft} maxLength={360} placeholder="Bạn nhớ gì về bộ phim?"
            aria-label="Mô tả phim" onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing ||
                  event.nativeEvent.keyCode === 229 || window.matchMedia('(pointer: coarse)').matches) return;
              event.preventDefault();
              if (!busy) void send(draft);
            }} />
        </div>
        <button type="submit" className="btn btn-primary" disabled={!draft.trim() || busy} aria-label="Gửi mô tả phim">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor"
            strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8"><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
        </button>
      </form>
    </section>}
    <button type="button" className="movie-finder-launch" ref={launcher} aria-expanded={open} aria-controls={open ? id : undefined}
      aria-label={open ? 'Thu gọn trợ lý tìm phim' : 'Tìm phim AI'} title="Tìm phim AI"
      onClick={() => setOpen((value) => !value)}>
      {open ? <CloseIcon /> : <MovieFinderMark size={34} />}
    </button>
  </div>;
}
