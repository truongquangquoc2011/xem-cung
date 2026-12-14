import { useEffect, useId, useRef, useState } from 'react';
import type { Member } from '../types';
import { colorFor, initials } from '../utils';
import { CloseIcon } from './UiIcons';

export function RoomMembersDialog({ members, me, canRemove, error, onRemove, onClose }: {
  members: Member[];
  me: string | null;
  canRemove: boolean;
  error: string | null;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const target = canRemove ? members.find((member) => member.id === confirmId && member.id !== me && !member.host) : null;

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return (
    <dialog className="account-dialog room-members-dialog" ref={dialog} aria-labelledby={titleId} onClose={onClose}>
      <button className="btn btn-ghost icon account-close" type="button" aria-label="Đóng danh sách người xem"
        onClick={() => dialog.current?.close()}><CloseIcon /></button>
      <header className="account-dialog-head">
        <h2 id={titleId}>Đang xem cùng</h2>
        <p aria-live="polite">{members.length} người trong phòng</p>
      </header>
      {members.length === 0 && <p className="muted">Chưa có người xem.</p>}
      <ul className="room-members-list">
        {members.map((member) => (
          <li key={member.id}>
            <span className="avatar room-member-avatar" aria-hidden="true" style={{ background: colorFor(member.name) }}>
              {initials(member.name)}
            </span>
            <span className="room-member-info">
              <strong>{member.name}</strong>
              {(member.host || member.id === me) && <small>{[member.host && 'Chủ phòng', member.id === me && 'Bạn'].filter(Boolean).join(' · ')}</small>}
            </span>
            {canRemove && member.id !== me && !member.host && (
              <button type="button" className="btn room-member-remove" aria-label={`Mời ${member.name} ra khỏi phòng`}
                onClick={() => setConfirmId(member.id)}>Mời ra</button>
            )}
          </li>
        ))}
      </ul>
      {target && (
        <section className="room-member-confirm" aria-label="Xác nhận mời ra">
          <p>Mời <strong>{target.name}</strong> ra khỏi phòng?</p>
          <div>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmId(null)}>Hủy</button>
            <button type="button" className="btn btn-primary" onClick={() => { onRemove(target.id); setConfirmId(null); }}>
              Xác nhận
            </button>
          </div>
        </section>
      )}
      {error && <p className="account-error" role="alert">{error}</p>}
    </dialog>
  );
}
