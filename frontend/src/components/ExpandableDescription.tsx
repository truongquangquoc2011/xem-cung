import { useId, useLayoutEffect, useRef, useState } from 'react';

export function hasDescriptionOverflow(fullHeight: number, lineHeight: number, lines: number) {
  return Number.isFinite(fullHeight) && Number.isFinite(lineHeight) && lineHeight > 0
    && fullHeight > lineHeight * lines + 1.5;
}

type Props = {
  text: string;
  lines: number;
  paragraphClassName?: string;
  buttonClassName: string;
};

/** Measure the actual, unclamped text at its current responsive width, not a character count. */
export function ExpandableDescription({ text, lines, paragraphClassName, buttonClassName }: Props) {
  const measureRef = useRef<HTMLParagraphElement>(null);
  const textId = useId();
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);

  useLayoutEffect(() => { setExpanded(false); }, [text]);
  useLayoutEffect(() => {
    const measured = measureRef.current;
    if (!measured) return;
    let disposed = false;
    const sync = () => {
      if (disposed) return;
      const lineHeight = Number.parseFloat(getComputedStyle(measured).lineHeight);
      const next = hasDescriptionOverflow(measured.getBoundingClientRect().height, lineHeight, lines);
      setOverflow(next);
      if (!next) setExpanded(false);
    };
    sync();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(sync);
    observer?.observe(measured);
    window.addEventListener('resize', sync);
    void document.fonts?.ready.then(sync);
    return () => {
      disposed = true;
      observer?.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [text, lines]);

  return <>
    <div style={{ position: 'relative', minWidth: 0, overflow: 'hidden' }}>
      <p id={textId} className={paragraphClassName} style={{
        margin: 0,
        display: expanded ? 'block' : '-webkit-box',
        WebkitBoxOrient: 'vertical',
        WebkitLineClamp: expanded ? 'unset' : lines,
        overflow: expanded ? 'visible' : 'hidden',
      }}>{text}</p>
      <p ref={measureRef} aria-hidden="true" className={paragraphClassName} style={{
        position: 'absolute', insetInline: 0, top: 0, visibility: 'hidden',
        pointerEvents: 'none', margin: 0, display: 'block', WebkitLineClamp: 'unset',
        height: 'auto', maxHeight: 'none', overflow: 'visible',
      }}>{text}</p>
    </div>
    {overflow && <button type="button" className={buttonClassName} aria-expanded={expanded}
      aria-controls={textId} onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Thu gọn' : 'Xem thêm'}
    </button>}
  </>;
}
