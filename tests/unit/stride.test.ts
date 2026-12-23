/** Two screens show the same men: at any refresh rate, and again soon after one of them saw something else for a moment. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { Mode } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import { Feet, stepBeat } from '../../src/render/anim/feet';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';

const states = (n: number): MatchState[] => { const s = createMatch({ seed: 3, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, 5), createCpu(1, 2, 8)], a = [cloneState(s)]; for (let t = 0; t < n; t++) { stepMatch(s, [cpu[0].think(s), cpu[1].think(s)]); a.push(cloneState(s)); } return a; };
const J = ['head', 'handL', 'handR', 'farmL', 'farmR', 'shinL', 'shinR', 'footL', 'footR'];

describe('both screens draw the same men', () => {
  it('30, 60 and 144 pictures a second show the same joints at the same tick', () => {
    const T = 500, S = states(T), lib = nodeClips();
    const run = (hz: number): Map<number, number[]> => { const an = new MatchAnim([nodeRig(0), nodeRig(1)], [0, 1], lib), out = new Map<number, number[]>(); let last = 0; an.update(S[0], S[0], 1, 0); for (let k = 1; ; k++) { let at = (k * 60) / hz; if (Math.abs(at - Math.round(at)) < 1e-6) at = Math.round(at); if (at > T) return out; const c = Math.ceil(at); an.update(S[c - 1], S[c], 1 - (c - at), (at - last) / 60); last = at; if (Number.isInteger(at)) out.set(at, [0, 1].flatMap((i) => J.flatMap((j) => [...an.pose(i).P[an.pose(i).rig.id[j]]]))); } };
    const base = run(60); for (const [hz, most] of [[144, 0.0001], [30, 0.06]]) { let w = 0, n = 0; for (const [t, x] of run(hz)) { n++; const y = base.get(t)!; for (let q = 0; q < x.length; q += 3) w = Math.max(w, Math.hypot(x[q] - y[q], x[q + 1] - y[q + 1], x[q + 2] - y[q + 2])); } expect(n).toBeGreaterThan(80); expect(w, `${hz} against 60 a second`).toBeLessThan(most); }
  }, 120000);

  it('a man who was seen elsewhere for a moment is back in much the same stride within a second and a half', () => {
    const S = states(5400), rig = nodeRig(0), k = rig.k, spot = { lead: 0, fwdLead: 0.27 * k, fwdRear: -0.25 * k, side: 0.15 * k, toeLead: 0.25, toeRear: 0.8 };
    // for 9 ticks out of every 90 the second screen has him up to 10 cm away and 0.8 m/s off
    const a = new Feet(rig), b = new Feet(rig), late: number[] = []; let on = false;
    for (let t = 0; t < S.length; t++) { const f = S[t].fighters[0], u = t % 90, e = u < 9 ? 1 : 0, w = Math.floor(t / 90) * 2.4, sh = 0.1 * Math.sin((Math.PI * u) / 9) * e; if (f.mode !== Mode.Standing) { on = false; continue; } if (!on) { a.snap(f.x, f.z, f.yaw, spot); b.snap(f.x, f.z, f.yaw, spot); on = true; }
      const beat = stepBeat({ every: 26, seed: 1 }, t), go = (q: Feet, d: number, v: number): void => q.update(1 / 60, f.x + d * Math.cos(w), f.z + d * Math.sin(w), f.yaw, f.vx + v * Math.cos(w), f.vz + v * Math.sin(w), f.yawV, spot, 0, 0.1, [0, 0], [0, 0.3], false, 0, beat, t); go(a, 0, 0); go(b, sh, 0.8 * e);
      if (u > 72) late.push(Math.max(...[0, 1].map((i) => Math.hypot(a.f[i].x - b.f[i].x, a.f[i].z - b.f[i].z)))); }
    late.sort((x, y) => x - y); expect(late.length).toBeGreaterThan(200); /* steps take their real time now (0.2 to 0.35 s), so two screens agree to a few centimetres, not exactly. The computer has moved about far more since December 23rd: the same footwork that gave 4 cm in the old fights gives 6 to 10 in the new ones (six fights, feet.ts of before and after identical) */ expect(late[late.length >> 1]).toBeLessThan(0.11); expect(late[Math.floor(late.length * 0.75)]).toBeLessThan(0.19);
  }, 60000);
});
