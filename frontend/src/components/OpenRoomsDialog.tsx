import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { RoomSummary } from '../types';
import { ArrowRightIcon, CloseIcon, FilmIcon, LockIcon } from './UiIcons';

export function OpenRoomsDialog({ onClose, onJoin }: {
  onClose: () => void;
  onJoin: (room: RoomSummary) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reload, setReload] = useState(0);
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    const request = new AbortController();
    setRooms(null);
    setError('');
    void api.listOpenRooms(request.signal).then((result) => {
      if (!request.signal.aborted) setRooms(result);
    }).catch((err: Error) => {
      if (!request.signal.aborted) setError(err.message);
    });
    return () => request.abort();
  }, [reload]);

  const loading = rooms === null && !error;

  return (
    <dialog className="account-dialog open-rooms-dialog" ref={dialog} onClose={onClose} aria-labelledby="open-rooms-title" aria-describedby="open-rooms-description">
      <button className="btn btn-ghost icon account-close" type="button" onClick={() => dialog.current?.close()} aria-label="Đóng">
        <CloseIcon />
      </button>
      <header className="account-dialog-head open-rooms-heading">
        <h2 id="open-rooms-title">Phòng đang mở</h2>
        <p id="open-rooms-description">Chọn phòng để vào xem cùng.</p>
      </header>
      <div className="open-rooms-toolbar">
        <span className="open-rooms-count" aria-live="polite">
          {rooms === null ? 'Danh sách phòng' : rooms.length + ' phòng'}
        </span>
        <button className="btn btn-ghost open-rooms-refresh" type="button"
          onClick={() => setReload((n) => n + 1)} disabled={loading}>
          {loading ? 'Đang tải…' : 'Làm mới'}
        </button>
      </div>
      {error ? <div className="open-rooms-empty open-rooms-error" role="alert">{error}</div>
        : loading ? <div className="open-rooms-empty" role="status">Đang tải danh sách phòng…</div>
        : rooms?.length === 0 ? <div className="open-rooms-empty">
          <span className="open-rooms-empty-icon"><FilmIcon width={20} height={20} /></span>
          <strong>Chưa có phòng nào</strong>
          <p>Bạn có thể tạo phòng để bắt đầu xem cùng.</p>
        </div>
        : <ul className="open-rooms-list">
          {rooms?.map((room) => (
            <li key={room.id}>
              <button className="open-room-row" type="button" onClick={() => onJoin(room)}>
                <span className="open-room-info">
                  <strong>{room.title}</strong>
                  {room.hasPin ? <small className="open-room-pin"><LockIcon width={12} height={12} /> Cần mã PIN</small>
                    : <small className="open-room-showing">{room.playingTitle ? 'Đang chiếu: ' + room.playingTitle : 'Chưa phát phim'}</small>}
                </span>
                <small className="open-room-occupancy">
                  <span className={room.memberCount > 0 ? 'open-room-dot active' : 'open-room-dot'} aria-hidden="true" />
                  {room.memberCount} người
                </small>
                <ArrowRightIcon className="open-room-arrow" width={16} height={16} />
              </button>
            </li>
          ))}
        </ul>}
    </dialog>
  );
}
