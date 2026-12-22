import { expect, it } from 'vitest';
import { NOEL_END } from '../src/noelSeason.ts';

it('the standalone download page uses the same midnight cutoff', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const source = readFileSync(new URL('../public/noel-download.js', import.meta.url), 'utf8');
  let attached = false;
  let now = NOEL_END - 1;
  let scheduled;
  const sandbox = { Date: { parse: Date.parse, now: () => now },
    document: { documentElement: { classList: { toggle: (_, on) => { attached = on; } } }, addEventListener() {} },
    window: { addEventListener() {} }, localStorage: { getItem: () => '1' },
    clearTimeout() {}, setTimeout: (fn) => { scheduled = fn; return 1; } };
  runInNewContext(source, sandbox);
  expect(attached).toBe(true);
  now = NOEL_END; scheduled?.();
  expect(attached).toBe(false);
});
