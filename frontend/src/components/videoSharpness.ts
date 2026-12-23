export const SHARPNESS_LEVELS = ['off', 'medium', 'high'] as const;
export type Sharpness = typeof SHARPNESS_LEVELS[number];
export const SHARPNESS_KEY = 'xemcung.video.sharpness.v1';

export function parseSharpness(value: string | null): Sharpness {
  return value === 'medium' || value === 'high' ? value : 'off';
}

// Sum = 1 to preserve mean brightness; a small edge boost, not invented pixels or AI.
export const SHARPNESS_KERNELS = {
  medium: '0 -0.10 0 -0.10 1.40 -0.10 0 -0.10 0',
  high: '0 -0.22 0 -0.22 1.88 -0.22 0 -0.22 0',
} as const;

export function sharpnessFilter(id: string, level: Sharpness): string | undefined {
  return level === 'off' ? undefined : `url("#${id}-${level}")`;
}
