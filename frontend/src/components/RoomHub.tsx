import { useId, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAccount } from '../account';
import { api } from '../api';
import type { RoomSummary } from '../types';
import { loadName } from '../utils';
import { NavJoinFields } from './NavJoinFields';
import { OpenRoomsDialog } from './OpenRoomsDialog';
import { ArrowRightIcon, CloseIcon, UsersIcon } from './UiIcons';

export function readRoomCode(value: string): string {
  const trimmed = value.trim();
  const code = trimmed.match(/\/room\/([a-z0-9]{6})\/?(?:[?#].*)?$/i)?.[1] ?? trimmed;
  return /^[a-z0-9]{6}$/i.test(code) ? code.toUpperCase() : '';
}

export function RoomHub({ onCreate, onOpen, displayName }: {
  onCreate?: () => void;
  onOpen?: () => void;
  displayName?: string;
}) {
  const navigate = useNavigate();
  const { username } = useAccount();
  const dialog = useRef<HTMLDialogElement>(null);
  const requestRevision = useRef(0);
  const headingId = useId();
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [directory, setDirectory] = useState(false);

  function open() {
    onOpen?.();
    setError('');
    dialog.current?.showModal();
  }
  function reset() {
    requestRevision.current++;
    setJoining(false);
    setError('');
  }
  function goToRoom(room: RoomSummary) {
    const name = (displayName?.trim() || username?.slice(0, 30) || loadName()).trim();
    dialog.current?.close();
    setDirectory(false);
    setCode('');
    navigate('/room/' + encodeURIComponent(room.id), { state: name ? { name } : null });
  }
  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = readRoomCode(code);
    if (!id) {
      setError('Nhập mã phòng 6 ký tự hoặc dán link mời.');
      return;
    }
    const revision = ++requestRevision.current;
    setError('');
    setJoining(true);
    try {
      const room = await api.getRoom(id);
      if (revision === requestRevision.current && dialog.current?.open) goToRoom(room);
    } catch {
      if (revision === requestRevision.current && dialog.current?.open) setError('Không tìm thấy phòng. Bạn kiểm tra lại mã hoặc link nhé.');
    } finally {
      if (revision === requestRevision.current) setJoining(false);
    }
  }

  return (
    <>
      <button className="icon-btn nav-room-trigger" type="button" aria-label="Phòng xem chung" title="Phòng xem chung"
        aria-haspopup="dialog" aria-controls={headingId + '-dialog'} onClick={open}>
        <UsersIcon width={19} height={19} />
        <span>Phòng</span>
      </button>
      <dialog ref={dialog} id={headingId + '-dialog'} className="account-dialog room-hub-dialog" aria-labelledby={headingId} onClose={reset}>
        <button className="btn btn-ghost icon account-close" type="button" onClick={() => dialog.current?.close()} aria-label="Đóng">
          <CloseIcon />
        </button>
        <header className="account-dialog-head">
          <h2 id={headingId}>Phòng xem chung</h2>
          <p>Tạo phòng mới hoặc vào phòng bạn bè.</p>
        </header>
        <form className="room-hub-join nav-join" onSubmit={join}>
          <NavJoinFields disabled={joining || !code.trim()} joining={joining}>
            <input value={code} disabled={joining} onChange={(event) => { setCode(event.target.value); setError(''); }}
              aria-label="Mã phòng hoặc link mời" placeholder="Mã phòng / link mời" autoComplete="off" spellCheck={false} />
          </NavJoinFields>
          {error && <p className="account-error" role="alert">{error}</p>}
        </form>
        <div className="room-hub-actions">
          <button type="button" className="account-action" onClick={() => {
            dialog.current?.close();
            if (onCreate) onCreate();
            else navigate('/', { state: { openCreateRoom: true } });
          }}>
            <span>Tạo phòng</span><ArrowRightIcon width={16} height={16} />
          </button>
          {username && (
            <button type="button" className="account-action" aria-haspopup="dialog" onClick={() => {
              dialog.current?.close();
              setDirectory(true);
            }}>
              <span>Phòng đang mở</span><ArrowRightIcon width={16} height={16} />
            </button>
          )}
        </div>
      </dialog>
      {username && directory && <OpenRoomsDialog onClose={() => setDirectory(false)} onJoin={goToRoom} />}
    </>
  );
}
