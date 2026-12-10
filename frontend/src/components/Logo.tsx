import { Link } from 'react-router-dom';

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <Link to="/" className={`logo logo-${size}`} aria-label="Xem Cùng - Trang chủ">
      <svg viewBox="0 0 24 24" className="logo-mark" aria-hidden="true">
        <rect x="2" y="3" width="20" height="18" rx="3" fill="currentColor" />
        <path d="M7 3v18m10-18v18" stroke="#0a0a0b" strokeWidth="1.5" />
        <path
          d="M4.5 5.5h1m-1 4h1m-1 4h1m-1 4h1m12-12h1m-1 4h1m-1 4h1m-1 4h1"
          stroke="#0a0a0b"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path d="M10 8v8l6-4z" fill="#fff" />
      </svg>
      <span>
        XEM<span className="logo-accent">CÙNG</span>
      </span>
    </Link>
  );
}
