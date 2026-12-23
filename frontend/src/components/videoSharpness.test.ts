import { describe, expect, it } from 'vitest';
import { parseSharpness, sharpnessFilter, SHARPNESS_KERNELS } from './videoSharpness';

describe('video sharpness', () => {
  it('defaults to original image and ignores invalid preferences', () => {
    expect(parseSharpness(null)).toBe('off');
    expect(parseSharpness('invalid')).toBe('off');
    expect(sharpnessFilter('test', 'off')).toBeUndefined();
  });
  it('applies different scoped filter references', () => {
    expect(parseSharpness('medium')).toBe('medium');
    expect(sharpnessFilter('test', 'medium')).toBe('url("#test-medium")');
    expect(sharpnessFilter('test', 'high')).toBe('url("#test-high")');
  });
  it('preserves mean brightness and increases edge boost for high', () => {
    const medium = SHARPNESS_KERNELS.medium.split(' ').map(Number);
    const high = SHARPNESS_KERNELS.high.split(' ').map(Number);
    expect(medium.reduce((a,b) => a+b,0)).toBeCloseTo(1);
    expect(high.reduce((a,b) => a+b,0)).toBeCloseTo(1);
    expect(high[4]).toBeGreaterThan(medium[4]);
  });
});
