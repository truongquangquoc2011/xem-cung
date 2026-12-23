import { useEffect, useId, useRef } from 'react';
import { qualityHint, qualityLabel, type QualityOption } from './videoQuality';
import { SHARPNESS_LEVELS, type Sharpness } from './videoSharpness';
import './qualityControl.css';

type Props = {
  options: QualityOption[];
  selected: number;
  actualHeight: number;
  mode: 'loading' | 'hls' | 'native' | 'fixed';
  open: boolean;
  onOpenChange(open: boolean): void;
  onSelect(index: number): void;
  sharpness: Sharpness;
  onSharpnessChange(level: Sharpness): void;
};

export function QualityControl({ options, selected, actualHeight, mode, open, onOpenChange, onSelect, sharpness, onSharpnessChange }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const selectable = mode === 'hls' && options.length > 1;
  const featuredOptions = options.filter(option => [720, 1080, 2160].includes(option.height));
  const sharpnessLabels = { off: 'Tắt', medium: 'Vừa', high: 'Cao' } as const;
  const actual = actualHeight > 0 ? qualityLabel(actualHeight) : '';
  const fixedHeight = actualHeight || (options.length === 1 ? options[0].height : 0);
  const fixedLabel = fixedHeight ? qualityLabel(fixedHeight) : 'Chất lượng';
  const badge = selected >= 0
    ? qualityLabel(options.find(option => option.index === selected)?.height || actualHeight)
    : actual || (mode === 'hls' && options.length === 1 ? fixedLabel : 'Auto');

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) onOpenChange(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onOpenChange(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open, onOpenChange]);

  const choose = (index: number) => {
    onSelect(index);
    onOpenChange(false);
    trigger.current?.focus();
  };
  return (
    <div className="cp-quality" ref={root}>
      <button
        ref={trigger}
        type="button"
        className={`cp-btn cp-quality-trigger ${open ? 'is-open' : ''}`}
        aria-label="Chất lượng video"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={actual ? `Chất lượng video · đang phát ${actual}` : 'Chất lượng video'}
        onClick={() => onOpenChange(!open)}
      >
        <span>{badge}</span>
        <svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="cp-quality-menu" id={id} role="group" aria-label="Chất lượng video">
          <div className="cp-quality-heading">
            <div className="cp-quality-heading-row">
              <strong>Chất lượng video</strong>
              {(actual || fixedHeight > 0) && <span className="cp-quality-current">{actual || fixedLabel}</span>}
            </div>
            {!selectable && (
              <small>{mode === 'loading' ? 'Đang tải…' : mode === 'native' || (mode === 'hls' && !options.length) ? 'Tự động' : 'Chất lượng gốc'}</small>
            )}
          </div>
          {selectable && (
            <div className="cp-quality-choices">
              <button type="button" className="cp-quality-option" aria-pressed={selected === -1} onClick={() => choose(-1)}>
                <span>Tự động <small>Đề xuất</small></span><span aria-hidden="true">{selected === -1 ? '✓' : ''}</span>
              </button>
              {featuredOptions.map(option => (
                <button key={option.index} type="button" className="cp-quality-option" aria-pressed={selected === option.index} onClick={() => choose(option.index)}>
                  <span>{qualityLabel(option.height)} {qualityHint(option.height) && <small>{qualityHint(option.height)}</small>}</span>
                  <span aria-hidden="true">{selected === option.index ? '✓' : ''}</span>
                </button>
              ))}
              {!featuredOptions.length && <div className="cp-quality-info"><small>Nguồn chưa có 720p, Full HD hoặc 4K.</small></div>}
            </div>
          )}
          <section className="cp-sharpness" aria-label="Tăng độ nét" title="Tăng độ nét hình ảnh, không đổi độ phân giải.">
            <strong>Tăng độ nét</strong>
            <div className="cp-sharpness-segmented" role="group" aria-label="Mức tăng độ nét">
              {SHARPNESS_LEVELS.map(level => (
                <button type="button" key={level} aria-pressed={sharpness === level} onClick={() => onSharpnessChange(level)}>
                  {sharpnessLabels[level]}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
