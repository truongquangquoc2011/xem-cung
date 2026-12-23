export interface QualityOption {
  index: number;
  height: number;
  bitrate: number;
}

/** Chỉ hiển thị kích thước thực nằm trong manifest. Giữ index HLS gốc. */
export function qualityOptions(levels: readonly { height?: number; bitrate?: number }[]): QualityOption[] {
  const byHeight = new Map<number, QualityOption>();
  levels.forEach((level, index) => {
    const height = level.height;
    if (!height || !Number.isFinite(height) || height < 1) return;
    const bitrate = level.bitrate || 0;
    const existing = byHeight.get(height);
    if (!existing || bitrate > existing.bitrate) byHeight.set(height, { index, height, bitrate });
  });
  return [...byHeight.values()].sort((a, b) => b.height - a.height);
}

export function qualityLabel(height: number): string {
  return height > 0 ? `${height}p` : 'Chất lượng';
}

export function qualityHint(height: number): string {
  if (height === 2160) return '4K';
  if (height === 1440) return '2K';
  if (height === 1080) return 'Full HD';
  if (height === 720) return 'HD';
  return '';
}
