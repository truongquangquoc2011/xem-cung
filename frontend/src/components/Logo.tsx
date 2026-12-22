import { Link } from 'react-router-dom';

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <Link to="/" className={`logo logo-${size}`} aria-label="Xem Cùng - Trang chủ">
      <span className="logo-mark-wrap">
        <img src="/xem-cung-mark.svg" className="logo-mark" alt="" />
        <img className="noel-santa-climber" src="/noel-santa-climber.svg" alt="" aria-hidden="true" />
      </span>
      <span>
        XEM<span className="logo-accent">CÙNG</span>
      </span>
    </Link>
  );
}
