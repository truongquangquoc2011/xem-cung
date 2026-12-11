import { useRef } from 'react';
import type { MovieSummary } from '../types';
import { ArrowLeftIcon, ArrowRightIcon, PlayIcon } from './UiIcons';

interface Props {
  title: string;
  items: MovieSummary[];
  busyId?: string | null;
  ranked?: boolean;
  onPick(movie: MovieSummary): void;
}

/** Hàng poster cuộn ngang, có nút mũi tên trái/phải. */
export function PosterRow({ title, items, busyId, ranked = false, onPick }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) => {
    const el = trackRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' });
  };

  if (items.length === 0) {
    return (
      <section className="row">
        <h2 className="row-title">{title}</h2>
        <div className="row-track">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="poster skeleton" />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="row">
      <h2 className="row-title">{title}</h2>
      <div className="row-wrap">
        <button className="row-arrow left" onClick={() => scroll(-1)} aria-label="Cuộn trái">
          <ArrowLeftIcon />
        </button>
        <div className="row-track" ref={trackRef}>
          {items.map((m, idx) => (
            <button
              key={m.id}
              className="poster"
              onClick={() => onPick(m)}
              disabled={!!busyId}
              title={m.title}
            >
              {m.poster && <img src={m.poster} alt="" loading="lazy" />}
              {ranked && <span className={`rank-badge ${idx < 3 ? 'top' : ''}`}>#{idx + 1}</span>}
              {m.currentEpisode && <span className="ep-badge">{m.currentEpisode}</span>}
              <div className="poster-shade">
                <span className="poster-play">{busyId === m.id ? '…' : <PlayIcon />}</span>
                <span className="poster-name">{m.title}</span>
                <span className="poster-year">
                  {[m.year, m.quality].filter(Boolean).join(' · ')}
                </span>
              </div>
            </button>
          ))}
        </div>
        <button className="row-arrow right" onClick={() => scroll(1)} aria-label="Cuộn phải">
          <ArrowRightIcon />
        </button>
      </div>
    </section>
  );
}
