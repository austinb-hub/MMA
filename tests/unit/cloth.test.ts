/** Where the cloth of a made fighter finds its print. A face that reads across half the sheet is a black stripe down his side. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ASSETS, nodeGz, nodeKit } from '../../src/render/body/loadNode';
import { sew, type Index } from '../../src/render/gfx/own';

const shape = nodeKit(), index = JSON.parse(readFileSync(`${ASSETS}creator/creator.json`, 'utf8')) as Index, file = nodeGz('kit.hkz');
it('every face of the shorts takes its print from one place on the sheet, and letters stay off the inside of the legs', () => {
  for (const n of [0, 1, 2]) {
    const g = sew(`shorts${n}`, index.kit.parts[`shorts${n}`], file, shape, shape.rest), u = (i: number): number => g.uv[i * 2] * 1024; let narrow = 0;
    for (let t = 0; t < g.tri.length; t += 3) {
      const x = [u(g.tri[t]), u(g.tri[t + 1]), u(g.tri[t + 2])], lo = Math.min(...x), hi = Math.max(...x); expect(lo).toBeGreaterThanOrEqual(0); expect(hi, 'the print and what hangs over its edge').toBeLessThanOrEqual(672); expect(hi - lo, 'the widest is the bridge between the legs').toBeLessThan(55);
      if (hi - lo > 0.1 && hi - lo < 3) { narrow++; const left = g.v[g.tri[t] * 3] > 0; expect(left ? lo : 320 - hi, 'inside of the leg').toBeGreaterThan(160); expect(left ? hi : 320 - lo).toBeLessThan(190); }
    }
    expect(narrow).toBeGreaterThan(50); expect(g.v.length / 3).toBe(g.uv.length / 2); expect(g.off.length).toBe(g.v.length / 3); expect(Math.max(...g.tri)).toBeLessThan(g.v.length / 3);
  }
});
