/**
 * Every man knocked down and knocked out from every side, animated in Node. How ugly is the fall?
 *   npx tsx tools/probe/falls.ts [--fighters 0,4] [--film out.png]
 * Columns: worst turn in one tick (degrees), worst neck and spine bend, body under the canvas, into the winner, into the referee, hips from where the simulation says (cm).
 */
import { createMatch, stepMatch } from '../../src/sim';
import { cloneState } from '../../src/shared/stateCodec';
import { Mode } from '../../src/shared/ids';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { RefAnim } from '../../src/render/anim/referee';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { loadRaw } from '../../src/render/body/loadNode';
import { Rig } from '../../src/render/body/rig';
import { closest, segSeg } from '../../src/render/anim/collide';
import type { CapsuleSet } from '../../src/render/anim/solver';
import { len, q4, qlog, qrel, v3 } from '../../src/render/core/q';
import { Meter } from '../assets/measure';
import { BLUE, RED, Sheet, meshOf, orbit, skin } from '../assets/soft';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, who = opt('fighters', ROSTER.map((_, i) => i).join()).split(',').map(Number), film = opt('film', '');
const BLOWS: [string, number, number, number, number][] = [['straight back', 0, 0, 0.15, 1], ['hook from his left', 0, -0.95, 0.05, 0.3], ['hook from his right', 0, 0.95, 0.05, 0.3], ['uppercut', 0, 0.1, 0.8, 0.5], ['overhand down', 0, 0.3, -0.5, 0.8], ['liver', 1, 0.5, 0, 0.8]];
const clips = nodeClips(), raw = loadRaw(), refRig = new Rig(raw, raw.bodies.referee), none = { b: 0, mx: 0, mz: 0 }, hit = closest(), Q = q4(), V = v3(), N = 10, W = 170, H = 150, sh = film ? new Sheet(N * W, BLOWS.length * 2 * H) : null;
const into = (x: CapsuleSet, y: CapsuleSet): number => { let m = 0; for (const c of x.all) for (const d of y.all) { segSeg(hit, c.a, c.b, d.a, d.b); m = Math.max(m, c.r + d.r - hit.d); } return m; };
const note = new Map<string, number>(); const all: number[][] = [], flips: string[] = [];
for (const w of who) { const foe = fightersIn(ROSTER[w].weightClass).find((x) => x !== w)!; let worst: [string, number[]] = ['', []]; for (const mode of [Mode.Unconscious, Mode.KnockedDown]) BLOWS.forEach(([name, region, dx, dy, dz], row) => {
  if (mode === Mode.Unconscious && region === 1) return; const F: [number, number] = [foe, w], s = createMatch({ seed: 3, weightClass: ROSTER[w].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), an = new MatchAnim([nodeRig(foe), nodeRig(w)], F, clips), ref = new RefAnim(refRig), m = new Meter(an); s.fighters[0].z = -0.55; s.fighters[1].z = 0.55; an.others = [ref.solver.caps]; const Mx = sh && w === who[0] ? F.map(meshOf) : null; let k = 0, neck = 0, spine = 0, opp = 0, rf = 0, v0 = 0;
  const step = (): void => { const p = cloneState(s); stepMatch(s, [none, none]); s.ref.x = 0.75; s.ref.z = 1.15; s.ref.vx = s.ref.vz = 0; an.update(p, s, 1, 1 / 60); ref.update(p, s, 1, 1 / 60, an.head, null); m.tick(`t${v0}`); };
  for (let i = 0; i < 20; i++) step(); for (const q of ['popTrunk', 'popArm', 'popLeg', 'floor'] as const) m.r[q] = 0; const v = s.fighters[1]; v.mode = mode; v.modeT = 0; v.downT = 400; Object.assign(v.react, { t: 0, dur: 30, region, mag: 1.2, dx, dy, dz, result: 1 });
  for (let t = 0; t < 200; t++) { v0 = t; step(); const P = an.pose(1), id = P.rig.id; qrel(Q, P.W[id.upper], P.W[id.head]); qlog(V, Q); neck = Math.max(neck, len(V) * 57.3); qrel(Q, P.W[id.hips], P.W[id.upper]); qlog(V, Q); spine = Math.max(spine, len(V) * 57.3); an.f[1].solver.caps.update(); an.f[0].solver.caps.update(); ref.solver.caps.update(); if (t > 4) { opp = Math.max(opp, into(an.f[1].solver.caps, an.f[0].solver.caps)); rf = Math.max(rf, into(an.f[1].solver.caps, ref.solver.caps)); }
    if (Mx && k < N && t >= [1, 6, 12, 18, 24, 31, 39, 50, 80, 190][k]) { const B = [0, 1].map((q) => ({ v: skin(Mx[q], an.pose(q)), m: Mx[q], rgb: q ? RED : BLUE })); if (mode === Mode.Unconscious || region === 1) for (const [q, y] of [[0, -Math.PI / 2], [1, -0.5]]) sh!.tile(k * W, (row * 2 + q) * H, W, H, orbit([0, 0.7, 0.7], y, 0.18, 4.4), B); k++; } }
  if (m.r.popArm > 100) flips.push(`${ROSTER[w].last} ${Mode[mode]} ${name}: ${m.r.popArm.toFixed(0)} ${m.r.popArmAt}`); const P = an.pose(1).P[0], r = [m.r.popTrunk, m.r.popArm, m.r.popLeg, neck, spine, (m.r.floor > 0.08 && note.set(m.r.floorAt, (note.get(m.r.floorAt) ?? 0) + 1), m.r.floor * 100), opp * 100, rf * 100, Math.hypot(P[0] - v.x, P[2] - v.z) * 100]; all.push(r); if (!worst[0] || r[0] + r[3] > worst[1][0] + worst[1][3]) worst = [`${Mode[mode]} ${name}`, r];
}); console.log(ROSTER[w].last.padEnd(14), 'worst:', worst[0].padEnd(34), worst[1].map((x) => x.toFixed(0).padStart(4)).join('')); }
const N2 = ['trunk/tick', 'arm/tick', 'leg/tick', 'neck', 'spine', 'floor', 'winner', 'referee', 'hips']; console.log(''); N2.forEach((n, i) => { const o = all.map((r) => r[i]).sort((x, y) => x - y); console.log(n.padEnd(12), 'median', o[o.length >> 1].toFixed(1).padStart(6), ' p90', o[Math.floor(o.length * 0.9)].toFixed(1).padStart(6), ' max', o[o.length - 1].toFixed(1).padStart(6)); });
for (const f of flips.slice(0, 12)) console.log('arm', f);
if (sh) sh.save(film);
if (note.size) console.log("more than 8 cm into the canvas:", [...note].map(([k, n]) => `${k} ${n}`).join("  "));
