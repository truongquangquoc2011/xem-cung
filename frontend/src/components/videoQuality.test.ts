import { describe, expect, it } from 'vitest';
import { qualityOptions, qualityLabel, qualityHint } from './videoQuality';

describe('video quality', () => {
  it('keeps actual HLS indices and only advertised heights, sorted descending', () => {
    expect(qualityOptions([{height: 360}, {height: 1080}, {height: 720}])).toEqual([
      {index: 1, height: 1080, bitrate: 0},
      {index: 2, height: 720, bitrate: 0},
      {index: 0, height: 360, bitrate: 0},
    ]);
  });
  it('deduplicates same resolution and preserves index of best bitrate', () => {
    expect(qualityOptions([{height: 720, bitrate: 1}, {height: 720, bitrate: 3}, {height: 720, bitrate: 2}]))
      .toEqual([{index: 1, height: 720, bitrate: 3}]);
  });
  it('does not invent resolutions for unknown or invalid manifest data', () => {
    expect(qualityOptions([{}, {height: 0}, {height: NaN}, {height: -720}, {height: Infinity}])).toEqual([]);
  });
  it('labels actual dimensions without claiming nonexistent HD or 4K', () => {
    expect(qualityLabel(800)).toBe('800p');
    expect(qualityLabel(0)).toBe('Chất lượng');
    expect(qualityHint(2160)).toBe('4K');
    expect(qualityHint(480)).toBe('');
  });
});
