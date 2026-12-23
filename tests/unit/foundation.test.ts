import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createMatch, DEFAULT_CONFIG, stepMatch } from '../../src/sim';
import { cloneState, describeSlots, flatten, hashState, unflatten } from '../../src/shared/stateCodec';
import { datan2, dcos, dexp, dsin, rightX, rightZ, forwardX, forwardZ, wrapAngle } from '../../src/shared/math';
import { ROSTER, fightersIn } from '../../src/data/roster';
import type { InputFrame } from '../../src/shared/input';

/** Random but reproducible button mashing. */
export function fuzzInput(n: number): InputFrame {
  const r = (k: number): number => { let t = Math.imul(n * 7919 + k * 104729, 0x9e3779b1) >>> 0; t ^= t >>> 15; t = Math.imul(t, 0x85ebca6b) >>> 0; return (t ^ (t >>> 13)) >>> 0; };
  return { b: r(1) & r(2) & 0x3fff, mx: (r(3) % 255) - 127, mz: (r(4) % 255) - 127 };
}
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

describe('foundation', () => {
  it('deterministic math matches Math to working precision', () => {
    for (let a = -12; a < 12; a += 0.0137) {
      expect(dsin(a)).toBeCloseTo(Math.sin(a), 6); expect(dcos(a)).toBeCloseTo(Math.cos(a), 6);
      expect(datan2(Math.sin(a), Math.cos(a))).toBeCloseTo(Math.atan2(Math.sin(a), Math.cos(a)), 4);
      expect(dexp(a) / Math.exp(a)).toBeCloseTo(1, 6);
      expect(Math.abs(wrapAngle(a))).toBeLessThanOrEqual(Math.PI + 1e-9);
    }
  });
  it('right is the fighter\'s own right: up x forward points left', () => {
    // facing +Z with Y up, own right is -X
    expect(rightX(0)).toBeCloseTo(-1); expect(rightZ(0)).toBeCloseTo(0); expect(forwardZ(0)).toBeCloseTo(1); expect(forwardX(Math.PI / 2)).toBeCloseTo(1);
  });
  it('simulation code never calls engine-dependent math, clocks or Math.random', () => {
    const bad = /Math\.(sin|cos|tan|atan2?|asin|acos|exp|pow|log\w*|random|hypot|cbrt|sinh|cosh|tanh)\b|\*\*|Date\.|performance\./;
    for (const f of walk('src/sim')) if (f.endsWith('.ts')) readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')).split('\n').forEach((l, i) => { if (bad.test(l.replace(/\/\/.*/, ''))) throw new Error(`${f}:${i + 1} ${l.trim()}`); });
  });
  it('state is flat, fixed-shape and finite under fuzzed input, and replays bit-exactly', () => {
    const a = createMatch(DEFAULT_CONFIG), b = createMatch(DEFAULT_CONFIG);
    const size = flatten(a).length;
    for (let t = 0; t < 6000; t++) {
      const i: [InputFrame, InputFrame] = [fuzzInput(t >> 3), fuzzInput((t >> 3) + 99991)];
      stepMatch(a, i); stepMatch(b, i);
      if (t % 60 === 0) {
        const f = flatten(a); expect(f.length).toBe(size);
        const k = f.findIndex((v) => typeof v !== 'number' || !Number.isFinite(v)); if (k >= 0) throw new Error(`bad value at ${describeSlots(a)[k]} tick ${t}`);
        expect(hashState(a)).toBe(hashState(b));
      }
    }
  });
  it('rolls back: clone, diverge, restore, resimulate', () => {
    const s = createMatch(DEFAULT_CONFIG); const run = (m: typeof s, from: number, n: number): void => { for (let t = from; t < from + n; t++) stepMatch(m, [fuzzInput(t), fuzzInput(t + 5)]); };
    run(s, 0, 300); const save = cloneState(s); const flat = flatten(s).slice(); run(s, 300, 60); const want = hashState(s);
    run(save, 300, 60); expect(hashState(save)).toBe(want);
    const again = unflatten(flat, createMatch(DEFAULT_CONFIG)); run(again, 300, 60); expect(hashState(again)).toBe(want);
  });
  it('has eight distinct fighters, four per class', () => {
    expect(ROSTER.length).toBe(20); for (let w = 0; w < 5; w++) expect(fightersIn(w).length).toBe(4);
    expect(new Set(ROSTER.slice(0, 8).map((f) => f.style.archetype)).size).toBe(8);
  });
});
