/**
 * What being hit looks like: every kind of blow on a man in his stance, drawn over time, with the size and speed of what moves.
 *   npx tsx tools/probe/reactions.ts --out /tmp/reactions.png [--set head|body|legs|guard|hurt] [--who 0] [--view three|side|front]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { applyStrike } from '../../src/sim/combat/condition';
import { cloneState } from '../../src/shared/stateCodec';
import { HitResult, Region, Spot, StrikeId } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { RED, Sheet, meshOf, orbit, skin } from '../assets/soft';

const o: Record<string, string> = {}; for (let i = 2; i < process.argv.length; i += 2) o[process.argv[i].slice(2)] = process.argv[i + 1];
const who = +(o.who ?? 0), foe = fightersIn(ROSTER[who].weightClass).find((x) => x !== who)!, lib = nodeClips(), mesh = meshOf(who), C = HitResult.Clean, B = HitResult.Blocked;
/** name, region, spot, push (his left, up, forward), strength, result */
type Row = [string, number, number, [number, number, number], number, number] | [string, (s: MatchState) => void];
const { Head, Body, LeftLeg, RightLeg, LeftArm, RightArm } = Region;
const real = (id: number, boost: number, x: object = {}) => (s: MatchState): void => { applyStrike(s, 1, id, { boost, ...x }, () => {}); };
const SETS: Record<string, Row[]> = {
  head: [['jab, light 0.3', Head, Spot.Nose, [0, 0, -1], 0.3, C], ['cross 0.6', Head, Spot.Mouth, [0, 0, -1], 0.6, C], ['cross 1.3', Head, Spot.Mouth, [0, 0, -1], 1.3, C], ['hook on the left 0.6', Head, Spot.LeftCheek, [-0.8, 0, -0.6], 0.6, C], ['hook on the right 1.2', Head, Spot.RightCheek, [0.8, 0, -0.6], 1.2, C], ['uppercut 1.0', Head, Spot.Mouth, [0, 0.8, -0.6], 1, C], ['overhand 1.0', Head, Spot.Forehead, [-0.4, -0.5, -0.75], 1, C], ['head kick 0.9', Head, Spot.LeftEar, [-1, 0, 0], 0.9, C]],
  body: [['jab to the belly 0.3', Body, Spot.Solar, [0, 0, -1], 0.3, C], ['teep 0.8', Body, Spot.Solar, [0, 0, -1], 0.8, C], ['hook to the liver 0.6', Body, Spot.Liver, [0.8, 0, -0.6], 0.6, C], ['kick to the ribs 1.0', Body, Spot.LeftRibs, [-1, 0, -0.2], 1, C], ['kick to the liver 1.4', Body, Spot.Liver, [1, 0, -0.2], 1.4, C]],
  legs: [['outside, lead 0.4', LeftLeg, Spot.LeftThigh, [-1, 0, -0.3], 0.4, C], ['outside, lead 0.9', LeftLeg, Spot.LeftThigh, [-1, 0, -0.3], 0.9, C], ['calf 0.6', LeftLeg, Spot.LeftCalf, [-1, 0, -0.2], 0.6, C], ['inside, lead 0.5', LeftLeg, Spot.LeftThigh, [1, 0, -0.2], 0.5, C], ['rear leg 0.7', RightLeg, Spot.RightThigh, [1, 0, -0.3], 0.7, C], ['checked', LeftLeg, Spot.LeftCalf, [-1, 0, -0.3], 0.3, HitResult.Checked]],
  guard: [['cross on the guard 0.3', RightArm, Spot.RightForearm, [0, 0, -1], 0.3, B], ['hook on the guard 0.6', LeftArm, Spot.LeftForearm, [-0.9, 0, -0.5], 0.6, B], ['kick on the arms 0.7', LeftArm, Spot.LeftForearm, [-1, 0, 0], 0.7, B]],
  hurt: [['rocked, stays up', real(StrikeId.Overhand, 1.45)], ['rocked, long after', (s) => { s.fighters[0].body.stun = 0.7; s.fighters[0].body.stunTicks = 200; }], ['liver, a moment later', (s) => { const f = s.fighters[0]; real(StrikeId.LeadHook, 0.9, { side: 1, zone: 1 })(s); f.crumpleT = 16; f.crumple = 1.1; }]],
};
const T = [0, 2, 4, 6, 9, 13, 18, 26, 38, 60], W = 190, H = 250, rows = o.set ? SETS[o.set] : Object.values(SETS).flat(), sheet = new Sheet(T.length * W, rows.length * H), none = { b: 0, mx: 0, mz: 0 }, view = { three: [0.75, 0.1], side: [Math.PI / 2, 0.06], front: [0, 0.08] }[o.view ?? 'three']!;
rows.forEach((r, row) => {
  const s = createMatch({ seed: 7, weightClass: ROSTER[who].weightClass, fighters: [who, foe], rounds: 3, roundSeconds: 300 }), an = new MatchAnim([nodeRig(who), nodeRig(foe)], [who, foe], lib); s.fighters[0].z = -0.7; s.fighters[1].z = 0.7; let p = cloneState(s); const adv = (): void => { p = cloneState(s); stepMatch(s, [none, none]); an.update(p, s, 1, 1 / 60); }; for (let i = 0; i < 70; i++) adv();
  const f = s.fighters[0], P = an.pose(0), id = P.rig.id, q0 = [...P.W[id.head]], at = (b: string): number[] => [...P.P[id[b]]], h0 = at('head'), p0 = at('hips'), k0 = at('shinL'), a0 = at('handL'); let ang = 0, when = 0, half = 0, head = 0, drop = 0, knee = 0, hand = 0, n = 0;
  if (typeof r[1] === 'function') r[1](s); else { const [, region, spot, d, mag, result] = r as Extract<Row, { length: 6 }>, c = Math.cos(f.yaw), q = Math.sin(f.yaw), l = Math.hypot(...d); Object.assign(f.react, { t: 0, dur: Math.round(14 + 26 * mag), region, spot, mag, result, strike: 1, dx: (d[0] * c + d[2] * q) / l, dy: d[1] / l, dz: (d[2] * c - d[0] * q) / l }); }
  for (let t = 0; t <= 60; t++) {
    if (t) adv(); else an.update(p, s, 1, 1 / 60); const w = P.W[id.head], a = (2 * Math.acos(Math.min(1, Math.abs(w[0] * q0[0] + w[1] * q0[1] + w[2] * q0[2] + w[3] * q0[3]))) * 180) / Math.PI, d3 = (x: number[], y: number[]): number => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100; if (a > ang && t < 25) { ang = a; when = t; half = 0; } else if (!half && a < ang / 2) half = t; head = Math.max(head, d3(at('head'), h0)); drop = Math.max(drop, (p0[1] - at('hips')[1]) * 100); knee = Math.max(knee, d3(at('shinL'), k0)); hand = Math.max(hand, d3(at('handL'), a0));
    if (T[n] === t) { sheet.tile(n * W, row * H, W, H, orbit([f.x, 0.95 * P.rig.k, f.z], f.yaw + view[0], view[1], 3.45), [{ v: skin(mesh, P), m: mesh, rgb: RED }]); n++; }
  }
  console.log(`${String(r[0]).padEnd(24)} head turns ${ang.toFixed(0)} deg at tick ${when}, half back at ${half || '-'}; head moves ${head.toFixed(0)} cm, hips drop ${drop.toFixed(0)}, left knee ${knee.toFixed(0)}, left hand ${hand.toFixed(0)}`);
});
sheet.save(o.out ?? '/tmp/reactions.png');
