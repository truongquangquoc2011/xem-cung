import type { ReactNode } from 'react';

export function NavJoinFields({ children, disabled, joining }: {
  children: ReactNode;
  disabled: boolean;
  joining?: boolean;
}) {
  return (
    <div className="nav-join-group">
      {children}
      <button className="nav-join-submit" type="submit" disabled={disabled}>
        {joining ? 'Đang vào…' : 'Vào phòng'}
      </button>
    </div>
  );
}
