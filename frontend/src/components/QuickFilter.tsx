import { useEffect, useRef, useState } from 'react';

interface QuickFilterOption {
  slug: string;
  label: string;
}

interface Props {
  filterId: string;
  label: string;
  allLabel: string;
  value: string;
  options: QuickFilterOption[];
  onSelect(value: string): void;
}

export function QuickFilter({
  filterId,
  label,
  allLabel,
  value,
  options,
  onSelect,
}: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);
  const selectedOption = options.find((option) => option.slug === value);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open]);

  useEffect(() => {
    const closeOtherFilter = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== filterId) setOpen(false);
    };
    window.addEventListener('quick-filter-open', closeOtherFilter);
    return () => window.removeEventListener('quick-filter-open', closeOtherFilter);
  }, [filterId]);

  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const openFilter = () => {
    cancelClose();
    window.dispatchEvent(new CustomEvent('quick-filter-open', { detail: filterId }));
    setOpen(true);
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      closeTimer.current = null;
    }, 180);
  };

  const selectOption = (selectedValue: string) => {
    onSelect(selectedValue);
    setOpen(false);
  };

  return (
    <div
      ref={rootRef}
      className={`quick-filter ${open ? 'quick-filter-open' : ''}`}
      onMouseEnter={openFilter}
      onMouseLeave={scheduleClose}
    >
      <button
        className={`quick-filter-trigger ${value ? 'active' : ''}`}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={openFilter}
      >
        <span>{selectedOption?.label ?? label}</span>
        <span className="quick-filter-chevron" aria-hidden="true">⌄</span>
      </button>

      {open && (
        <div
          className="quick-filter-menu"
          role="menu"
          aria-label={`Chọn ${label.toLowerCase()}`}
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
        >
          {[{ slug: '', label: allLabel }, ...options].map((option) => (
            <button
              key={option.slug || 'all'}
              className={`quick-filter-option ${value === option.slug ? 'active' : ''}`}
              type="button"
              role="menuitem"
              aria-current={value === option.slug ? 'true' : undefined}
              onClick={() => selectOption(option.slug)}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
