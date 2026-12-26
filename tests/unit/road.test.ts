/** What is drawn goes smoothly from one thing to the next (src/render/anim/road.ts), and blows still land where they are due. Whole fights: tools/probe/jumps.ts. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { ActionKind, HitResult, MatchPhase } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import { AHEAD, Lag } from '../../src/shared/lag';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { Road } from '../../src/render/anim/road';
import { Pose } from '../../src/render/anim/solver';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { masher } from '../../tools/probe/masher';

const PLACES = ['hips', 'upper', 'head', 'farmL', 'farmR', 'handL', 'handR', 'shinL', 'shinR', 'toeL', 'toeR'];
const places = (p: Pose): Float64Array => Float64Array.from(PLACES.flatMap((n) => Array.from(p.P[p.rig.id[n]], (v) => v * 100)));
/** By how much the worst place was off its way one picture ago, cm. */
const jump = (h: Float64Array[]): number => { let top = 0; for (let i = 0; i < PLACES.length; i++) { let b = 0; for (let k = i * 3; k < i * 3 + 3; k++) b -= (h[3][k] - 2 * h[2][k] + h[1][k]) * (h[2][k] - 2 * h[1][k] + h[0][k]); top = Math.max(top, b); } return Math.sqrt(top); };

describe('the smooth road', () => {
  it('a joint that leaves its place for one tick and comes back is not drawn doing so', () => {
    const rig = nodeRig(0), road = new Road(rig), p = new Pose(rig), at = rig.id.farmL, seen: number[] = []; for (let t = 0; t < 30; t++) { const a = t === 15 ? 0.6 : 0; p.W[at].set([Math.sin(a / 2), 0, 0, Math.cos(a / 2)]); p.fk(rig.id.handL); const o = road.step(p, [0, 0, 0, 0], [true, true]); seen.push(2 * Math.asin(Math.min(1, Math.abs(o.W[at][0])))); }
    expect(Math.max(...seen)).toBeLessThan(0.25); expect(seen[29]).toBeLessThan(0.02);
  });
  it('a movement a body can make is drawn as it is, two ticks later', () => {
    const rig = nodeRig(0), road = new Road(rig), p = new Pose(rig), x = (t: number): number => 0.2 * Math.sin(t * 0.12); let off = 0; for (let t = 0; t < 120; t++) { for (let i = 0; i < rig.n; i++) p.P[i][0] = rig.rest[i * 3] + x(t); const o = road.step(p, [0, 0, 0, 0], [false, false]); if (t > 10) off = Math.max(off, Math.abs(o.P[0][0] - rig.rest[0] - x(t - AHEAD))); }
    expect(off).toBeLessThan(0.004);
  });
  it('two people who mash: few jumps, and what lands lands', () => {
    const F: [number, number] = [2, 3], s = createMatch({ seed: 6, weightClass: ROSTER[2].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), who = [masher(6), masher(13)], an = new MatchAnim([nodeRig(2), nodeRig(3)], F, nodeClips()), raw: Float64Array[][] = [[], []], drawn: Float64Array[][] = [[], []]; s.phase = MatchPhase.Fighting; let before = 0, after = 0; const off: number[] = [], T = 1500;
    for (let t = 0; t < T; t++) {
      const p = cloneState(s); stepMatch(s, [who[0](), who[1]()]); an.update(p, s, 1, 1 / 60);
      for (const i of [0, 1]) { const r = raw[i], d = drawn[i]; r.push(places(an.f[i].solver.pose)); d.push(places(an.road[i].out)); if (r.length > 4) { r.shift(); d.shift(); } if (r.length < 4) continue; if (jump(r) > 3) before++; if (jump(d) > 3) after++; }
      for (const i of [0, 1]) { const a = s.fighters[i].action; if (a.kind !== ActionKind.Strike || a.t !== a.startup + AHEAD || a.resolved === HitResult.Miss || raw[i].length < 4) continue; let k = 0; const L = an.f[i].lands; for (let l = 1; l < 4; l++) if (L[l] > L[k]) k = l; if (L[k] < 0.5) continue; const q = [5, 6, 9, 10][k] * 3, A = raw[i][3 - AHEAD], B = drawn[i][3]; off.push(Math.hypot(A[q] - B[q], A[q + 1] - B[q + 1], A[q + 2] - B[q + 2])); }
    }
    off.sort((a, b) => a - b); expect(before).toBeGreaterThan(100); expect(after).toBeLessThan(before * 0.2); expect(off.length).toBeGreaterThan(5); expect(off[off.length >> 1]).toBeLessThan(3);
  }, 120000);
  it('sound and sparks wait for the picture', () => {
    const lag = new Lag(), s = createMatch({ seed: 1, weightClass: 0, fighters: [0, 1], rounds: 1, roundSeconds: 60 }), none = { b: 0, mx: 0, mz: 0 }; for (let t = 0; t < 10; t++) { const prev = cloneState(s); stepMatch(s, [none, none]); const l = lag.take({ prev, curr: s, alpha: 1 }); if (t > 3) { expect(l.curr.tick).toBe(s.tick - AHEAD); expect(l.prev.tick).toBe(s.tick - AHEAD - 1); } }
    const e = { type: 'bell', tick: s.tick } as never; expect(lag.events([e], s)).toHaveLength(0); const later = cloneState(s); later.tick += AHEAD; expect(lag.events([], later)).toHaveLength(1);
  });
});
