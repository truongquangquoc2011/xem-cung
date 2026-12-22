import { Link } from 'react-router-dom';

export function PageLoading({ label = 'Đang tải…', canExit = false }: { label?: string; canExit?: boolean }) {
  return <main className="xc-page-loading" role="status" aria-live="polite">
    <img src="/xem-cung-mark.svg" alt="" width="42" height="42" />
    <div className="spinner" aria-hidden="true" />
    <p>{label}</p>
    {canExit && <Link className="btn btn-ghost" to="/">Về trang chủ</Link>}
  </main>;
}
