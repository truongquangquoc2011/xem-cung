import { Link } from 'react-router-dom';

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <Link to="/" className={`logo logo-${size}`} aria-label="Xem Cùng - Trang chủ">
      <span className="logo-mark-wrap">
        <img src="/xem-cung-mark.svg" className="logo-mark" alt="" />
        <svg className="noel-santa-hat" viewBox="0 0 32 26" aria-hidden="true">
          <path
            d="M4 21 C7 9, 17 3, 27 8 C23 11, 21 15, 22 21 Z"
            fill="#e5232f"
          />
          <rect x="2" y="19" width="22" height="5" rx="2.5" fill="#fffaf2" />
          <circle cx="28" cy="9" r="3.2" fill="#fffaf2" />
        </svg>
      </span>
      <span>
        XEM<span className="logo-accent">CÙNG</span>
      </span>
    </Link>
  );
}
