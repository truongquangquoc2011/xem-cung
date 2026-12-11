import { useEffect, useState } from 'react';
import { parseYouTubeId } from '../youtube';
import { CloseIcon, PlayIcon } from './UiIcons';

interface Props {
  trailerUrl?: string;
  movieTitle: string;
}

export function MovieTrailerButton({ trailerUrl, movieTitle }: Props) {
  const [open, setOpen] = useState(false);
  const videoId = trailerUrl ? parseYouTubeId(trailerUrl) : null;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!videoId) return null;

  return (
    <>
      <button className="btn btn-secondary movie-trailer-button" type="button" onClick={() => setOpen(true)}>
        <PlayIcon /> Xem trailer
      </button>
      {open && (
        <div
          className="modal-backdrop movie-trailer-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && setOpen(false)}
        >
          <div className="modal movie-trailer-modal" role="dialog" aria-modal="true" aria-label={`Trailer ${movieTitle}`}>
            <header className="modal-head">
              <h2>Trailer · {movieTitle}</h2>
              <button className="btn btn-ghost icon" type="button" onClick={() => setOpen(false)} aria-label="Đóng trailer">
                <CloseIcon />
              </button>
            </header>
            <div className="movie-trailer-frame">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
                title={`Trailer ${movieTitle}`}
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
