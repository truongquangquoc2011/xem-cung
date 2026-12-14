import { useRef, type RefObject } from 'react';
import { CloseIcon } from './UiIcons';

interface Props {
  value: string;
  onChange(value: string): void;
  onClear(): void;
  inputRef?: RefObject<HTMLInputElement>;
}

export function MovieSearchInput({ value, onChange, onClear, inputRef }: Props) {
  const ownRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? ownRef;
  return (
    <div className="movie-search-field">
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Tìm theo tên Việt, tên gốc hoặc diễn viên…"
        aria-label="Tìm phim hoặc diễn viên"
      />
      {value.length > 0 && (
        <button
          type="button"
          className="movie-search-clear"
          aria-label="Xóa từ khóa"
          title="Xóa từ khóa"
          onClick={() => {
            onClear();
            ref.current?.focus();
          }}
        >
          <CloseIcon />
        </button>
      )}
    </div>
  );
}
