/** Two bodies with mass: what a blow, a miss, a push and the canvas do to where they are. Pictures and numbers: tools/assets/weigh.ts, tools/probe/weight.ts, forces.py, arrive.ts. */
import { afterEach, describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { STRIKES } from '../../src/sim/combat/strikes';
import { momentumOf, push } from '../../src/sim/combat/weight';
import { Btn, type InputFrame } from '../../src/shared/input';
import { HitResult, StrikeId } from '../../src/shared/ids';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { cloneState } from '../../src/shared/stateCodec';
import type { FighterDef } from '../../src/shared/fighter';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { Ground, newPush } from '../../src/render/anim/ground';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { qangle, v3 } from '../../src/render/core/q';
import { masher } from '../../tools/probe/masher';
import { run as play } from '../../tools/probe/weightCases';

const none: InputFrame = { b: 0, mx: 0, mz: 0 }, roster = ROSTER as FighterDef[], kept = [...ROSTER];
afterEach(() => { kept.forEach((d, i) => { roster[i] = d; }); });
/** Fighters 0 and 1 with bodies of our own: the same men, only more or less of them. */
const weigh = (a: number, b: number): void => { [a, b].forEach((kg, i) => { roster[i] = { ...kept[i], physique: { ...kept[i].physique, massKg: kg } }; }); };
const arena = (d: number, seed = 7): MatchState => { const s = createMatch({ seed, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }); s.fighters[0].z = -d / 2; s.fighters[1].z = d / 2; return s; };
interface Told { moved: number; back: number; result: number; s: MatchState }
/** One strike on a man who stands there; how far it moves both by a second later. */
function hit(button: number, d: number, guard = 0): Told {
  const s = arena(d), p = { x: 0, z: 0, ax: 0, az: 0 }; let result = -1; for (let t = 0; t < 30; t++) stepMatch(s, [none, { ...none, b: guard }]);
  for (let t = 0; t < 110; t++) { const [a, b] = s.fighters; if (result < 0) { p.x = b.x; p.z = b.z; p.ax = a.x; p.az = a.z; } stepMatch(s, [{ ...none, b: t < 2 ? button : 0 }, { ...none, b: guard }], (e: SimEvent) => { if (e.type === 'contact' && result < 0) result = e.result; }); }
  const [a, b] = s.fighters; return { moved: Math.hypot(b.x - p.x, b.z - p.z), back: Math.hypot(a.x - p.ax, a.z - p.az), result, s };
}
const CROSS = Btn.RearPunch, KICK = Btn.RearKick | Btn.Body, OVERHAND = Btn.RearPunch | Btn.Power;

describe('a blow is momentum', () => {
  it('the same blow moves a heavy man less, all the way from 57 to 120 kilograms', () => {
    for (const [b, d] of [[CROSS, 1.05], [KICK, 1.2]] as const) { let last = 9; for (const kg of [57, 66, 77, 93, 120]) { weigh(70.3, kg); const r = hit(b, d); expect(r.result, `${kg} kg`).toBeLessThanOrEqual(HitResult.Partial); expect(r.moved, `${kg} kg`).toBeLessThan(last * 0.97); last = r.moved; } expect(last).toBeGreaterThan(0.01); }
  });
  it('a heavy man hits harder with the same technique, but not in proportion to his weight', () => {
    weigh(57, 120); const s = arena(1), [a, b] = s.fighters, d = STRIKES[StrikeId.Cross], light = momentumOf(a, d, 0.5), big = momentumOf({ ...b, def: 1 }, d, 0.5) * ((0.8 + 0.4 * roster[0].attr.handPower * 0.01) / (0.8 + 0.4 * roster[1].attr.handPower * 0.01)); expect(big / light).toBeGreaterThan(1.3); expect(big / light).toBeLessThan(120 / 57 - 0.3);
    expect(momentumOf(a, d, 0.5)).toBeGreaterThan(18); expect(momentumOf(a, d, 0.5)).toBeLessThan(36); // an Olympic boxer's straight: 2.9 kg at 9.1 m/s
  });
  it('a clean cross moves the root, a kick moves it further, a blocked power shot still moves it, and a tap does not', () => {
    const jab = hit(Btn.LeadPunch, 1.08), cross = hit(CROSS, 1.05), kick = hit(KICK, 1.2), over = hit(OVERHAND, 0.98), blocked = hit(OVERHAND, 0.98, Btn.Guard);
    expect(blocked.result).toBe(HitResult.Blocked); expect(cross.moved).toBeGreaterThan(0.04); expect(kick.moved).toBeGreaterThan(cross.moved * 2); expect(kick.moved).toBeLessThan(0.45); expect(blocked.moved).toBeGreaterThan(over.moved * 0.4); expect(jab.moved).toBeLessThan(cross.moved * 0.6);
  });
  it('the man who kicks gets some of it back', () => { expect(hit(KICK, 1.2).back).toBeGreaterThan(0.02); });
  it('he works it off in under a second and nobody is shot across the cage', () => {
    const s = arena(2), f = s.fighters[1]; for (let i = 0; i < 6; i++) push(f, 0, 1, 90); expect(Math.hypot(f.kx, f.kz)).toBeLessThanOrEqual(2.001); const z = f.z; let t = 0; while (Math.hypot(f.kx, f.kz) > 0 && t < 200) { stepMatch(s, [none, none]); t++; } expect(t).toBeLessThan(60); expect(f.z - z).toBeLessThan(0.7); expect(Math.hypot(f.vx, f.vz)).toBeLessThan(1e-6);
  });
  it('being knocked back takes nothing away from his own legs: they answer in the same tick as ever', () => {
    const run = (hit: boolean): number[] => { const s = arena(2.4), f = s.fighters[1], v: number[] = []; if (hit) push(f, 0, 1, 60); for (let t = 0; t < 20; t++) { stepMatch(s, [none, { ...none, mz: 127 }]); v.push(f.vx - f.kx); } return v; }; const a = run(false), b = run(true); a.forEach((x, i) => expect(b[i]).toBeCloseTo(x, 1));
  });
});

describe('nothing stops a man who misses', () => {
  it('a missed power shot costs balance and carries him on, a missed jab hardly does', () => {
    const miss = (b: number): { low: number; on: number } => { const s = arena(2.6), a = s.fighters[0]; let low = 1, on = 0; for (let t = 0; t < 70; t++) { stepMatch(s, [{ ...none, b: t < 2 ? b : 0 }, none]); low = Math.min(low, a.balance); on = Math.max(on, a.kz); } return { low, on }; };
    const jab = miss(Btn.LeadPunch), over = miss(OVERHAND), kick = miss(Btn.RearKick | Btn.Power); expect(over.low).toBeLessThan(jab.low - 0.2); expect(over.on).toBeGreaterThan(0.25); expect(kick.on).toBeGreaterThan(0.3); expect(jab.on).toBeLessThan(over.on * 0.35);
  });
});

describe('two men who hold each other', () => {
  const shove = (a: number, b: number, both: boolean): number[] => { weigh(a, b); roster[1] = { ...roster[1], attr: { ...roster[0].attr } }; const s = arena(0.95), z: number[] = []; for (let t = 0; t < 170; t++) { const p = t > 60 && t < 130; stepMatch(s, [{ ...none, b: t < 2 ? Btn.Grapple : 0, mx: p ? 127 : 0 }, { ...none, mx: p && both ? 127 : 0 }]); z.push(s.grapple.z); } expect(s.grapple.pos).not.toBe(0); return z; };
  it('the heavier one walks the lighter one back when both push', () => { const big = shove(93, 70, true), small = shove(70, 93, true); expect(big[129] - big[60]).toBeGreaterThan(0.08); expect(small[129] - small[60]).toBeLessThan(big[129] - big[60] - 0.1); });
  it('two bodies that have been got going do not stop when the stick is let go', () => { const z = shove(70, 70, false); expect(z[129] - z[60]).toBeGreaterThan(0.2); expect(z[145] - z[130]).toBeGreaterThan(0.05); expect(z[169] - z[160]).toBeLessThan(0.03); });
});

describe('what the picture makes of it', () => {
  it('hips follow a movement legs can make exactly, and are carried past one they cannot stop', () => {
    const g = new Ground(), p = newPush(), w = v3(); let v = 0, x = 0; for (let t = 0; t < 40; t++) { v = Math.min(1.5, v + 7 / 60); x += v / 60; w[0] = x; g.step(w, 1 / 60, p); expect(Math.abs(g.off[0])).toBeLessThan(0.02); }
    let past = 0; for (let t = 0; t < 60; t++) { g.step(w, 1 / 60, p); past = Math.max(past, g.off[0]); } expect(past).toBeGreaterThan(0.05); expect(past).toBeLessThan(0.25); expect(Math.abs(g.off[0])).toBeLessThan(0.03);
  });
  it('fists and shins arrive with speed, on a man of any weight, and the head they hit goes at once', () => {
    const clips = nodeClips(); for (const [button, bone, d, least] of [[CROSS, 'handR', 1.05, 4], [KICK, 'footR', 1.2, 7]] as [number, string, number, number][]) {
      const s = arena(d), an = new MatchAnim([nodeRig(0), nodeRig(1)], [0, 1], clips), v: number[] = [], head: number[] = []; let was: number[] = [], at = -1; for (let t = -30; t < 60; t++) { const p = cloneState(s); let c = false; stepMatch(s, [{ ...none, b: t === 0 || t === 1 ? button : 0 }, none], (e) => { c ||= e.type === 'contact'; }); an.update(p, s, 1, 1 / 60); const P = an.f[0].solver.pose, h = [...P.P[P.rig.id[bone]]], Q = an.f[1].solver.pose; v.push(was.length ? Math.hypot(h[0] - was[0], h[1] - was[1], h[2] - was[2]) * 60 : 0); was = h; head.push(Q.P[Q.rig.id.head][2]); if (c && at < 0) at = v.length - 1; }
      expect(at).toBeGreaterThan(0); expect(Math.max(v[at - 1], v[at])).toBeGreaterThan(least); if (bone === 'handR') { const far = (n: number): number => head[at + n] - head[at - 1], most = Math.max(...Array.from({ length: 30 }, (_, n) => far(n))); expect(most).toBeGreaterThan(0.07); expect(far(7)).toBeGreaterThan(most * 0.6); }
    }
  }, 30000);
  it('nobody\'s hips are thrown about by an invisible hand: behind a blow they gather and lose speed as fast as strong legs could, not faster', () => {
    for (const [k, was] of [['jab', 36], ['bodyKick', 30], ['missJab', 74]] as const) for (const F of [[0, 1], [6, 7]] as [number, number][]) { const z: number[] = []; play(k, F, 30, ({ an }) => { z.push(an.f[0].solver.pose.P[0][2]); }); const v = (n: number): number => (z[n] - z[n - 3]) * 20; let most = 0; for (let n = 10; n < z.length; n++) most = Math.max(most, Math.abs(v(n) - v(n - 3)) * 20); expect(most, `${k} by ${F[0]}, m/s2; it was ${was}`).toBeLessThan(26); }
  }, 60000);
});

it('a man folded over his own arms by a knee does not go on with his pelvis the wrong way round', () => {
  const F: [number, number] = [2, 3], seed = 522, s = createMatch({ seed, weightClass: ROSTER[2].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), who = [masher(seed + 1), masher(seed + 77)], an = new MatchAnim([nodeRig(2), nodeRig(3)], F, nodeClips()); let worst = 0;
  for (let t = 0; t < 180; t++) { const p = cloneState(s); stepMatch(s, [who[0](), who[1]()]); an.update(p, s, 1, 1 / 60); for (const f of an.f) if (!f.grounded) worst = Math.max(worst, qangle(f.g.pelvisQ, f.solver.pose.W[f.rig.id.hips]) * 57.3); }
  expect(worst).toBeLessThan(60);
});
