import { Link } from 'react-router-dom';

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <Link to="/" className={`logo logo-${size}`} aria-label="Xem Cùng - Trang chủ">
      <img src="/xem-cung-mark.svg" className="logo-mark" alt="" />
      <span>
        XEM<span className="logo-accent">CÙNG</span>
      </span>
    </Link>
  );
}
