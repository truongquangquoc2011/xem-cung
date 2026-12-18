import { useEffect, useState } from 'react';
import { webVisitTotal } from '../webVisits';

const formatter = new Intl.NumberFormat('vi-VN');

export function WebVisitCount() {
  const [total, setTotal] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    void webVisitTotal().then((count) => { if (active) setTotal(count); });
    return () => { active = false; };
  }, []);
  if (total === null) return null;
  return (
    <span className="footer-visits muted small">
      Lượt truy cập: <strong>{formatter.format(total)}</strong>
    </span>
  );
}
