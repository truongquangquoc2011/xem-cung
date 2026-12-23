import { SHARPNESS_KERNELS } from './videoSharpness';

/** Inline SVG definitions, scoped to this video player; no network or decoder changes. */
export function VideoSharpnessFilter({ id }: { id: string }) {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }}>
      <defs>
        {Object.entries(SHARPNESS_KERNELS).map(([level, kernel]) => (
          <filter key={level} id={`${id}-${level}`} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feConvolveMatrix in="SourceGraphic" order="3" kernelMatrix={kernel} divisor="1" edgeMode="duplicate" preserveAlpha="true" />
          </filter>
        ))}
      </defs>
    </svg>
  );
}
