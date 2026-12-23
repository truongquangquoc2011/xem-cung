import { describe, expect, it } from 'vitest';
import { hasDescriptionOverflow } from './ExpandableDescription';

describe('description overflow', () => {
  it('hides show more when everything fits even for a long sentence', () => {
    expect(hasDescriptionOverflow(69, 23, 4)).toBe(false);
    expect(hasDescriptionOverflow(92, 23, 4)).toBe(false);
  });
  it('shows more only if text exceeds the line limit', () => {
    expect(hasDescriptionOverflow(115, 23, 4)).toBe(true);
    expect(hasDescriptionOverflow(207, 23, 8)).toBe(true);
  });
  it('ignores insignificant layout rounding and invalid measurements', () => {
    expect(hasDescriptionOverflow(92.8, 23, 4)).toBe(false);
    expect(hasDescriptionOverflow(100, NaN, 4)).toBe(false);
  });
});
