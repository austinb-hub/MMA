/**
 * How far does each strike count, and how far does it touch in the picture? One man throws it at a still one, from every distance.
 *   counts   the furthest and the nearest distance at which it lands; looks: the same for the weapon as drawn (skin within 1.5 cm)
 *   npx tsx tools/probe/reach.ts [--pair 0-1] [--guard] [--only LeadHook]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { STRIKES } from '../../src/sim/combat';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, Guard, HitResult, Limb, MatchPhase, StrikeId, Weapon } from '../../src/shared/ids';
import { AHEAD } from '../../src/shared/lag';
import { Btn } from '../../src/shared/input';
import type { SimEvent } from '../../src/shared/state';
import { MatchAnim } from '../../src/render/anim/match';
import { closest, segSeg } from '../../src/render/anim/collide';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, F = opt('pair', '0-1').split('-').map(Number) as [number, number], only = opt('only', ''), HIT = closest(), L = Btn;
const PRESS: [string, number][] = [['jab', L.LeadPunch], ['cross', L.RearPunch], ['hook', L.LeadPunch | L.Mod], ['rhook', L.RearPunch | L.Mod], ['bodyL', L.LeadPunch | L.Body], ['bodyR', L.RearPunch | L.Body], ['bodyhookL', L.LeadPunch | L.Body | L.Mod], ['bodyhookR', L.RearPunch | L.Body | L.Mod], ['upL', L.LeadPunch | L.Power], ['upR', L.RearPunch | L.Power], ['upLb', L.LeadPunch | L.Power | L.Body], ['upRb', L.RearPunch | L.Power | L.Body], ['kL', L.LeadKick], ['kR', L.RearKick], ['kLb', L.LeadKick | L.Body], ['kRb', L.RearKick | L.Body], ['kLm', L.LeadKick | L.Mod], ['kRm', L.RearKick | L.Mod], ['kLp', L.LeadKick | L.Power], ['kRp', L.RearKick | L.Power], ['kLbm', L.LeadKick | L.Body | L.Mod], ['kRbm', L.RearKick | L.Body | L.Mod], ['sL', L.LeadPunch | L.Mod | L.Power], ['sR', L.RearPunch | L.Mod | L.Power], ['skL', L.LeadKick | L.Mod | L.Power], ['skR', L.RearKick | L.Mod | L.Power]];
const seen = new Map<number, { d: number; res: number; gap: number; hist: number[]; at: number }[]>(), clips = nodeClips(), rigs = [nodeRig(F[0]), nodeRig(F[1])] as const;
for (let dist = 0.7; dist < 2.35; dist += 0.05) for (const [, b] of PRESS) {
  const s = createMatch({ seed: 7, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300, striking: true }), an = new MatchAnim([rigs[0], rigs[1]], F, clips); s.phase = MatchPhase.Fighting;
  const [m, v] = s.fighters; m.x = -dist / 2; v.x = dist / 2; m.z = v.z = 0; m.yaw = Math.PI / 2; v.yaw = -Math.PI / 2; const g = a.includes('--guard') ? Btn.Guard : 0; let id = 0, res = -1, at = 0, n = -1; const gaps: [number, number, number][] = [];
  for (let t = 0; t < 75; t++) { if (t < 8) { m.x = -dist / 2; v.x = dist / 2; m.vx = v.vx = 0; } const p = cloneState(s), ev: SimEvent[] = []; stepMatch(s, [{ b: t === 8 || t === 9 ? b : 0, mx: 0, mz: 0 }, { b: g, mx: 0, mz: 0 }], (e) => ev.push(e)); an.update(p, s, 1, 1 / 60); void Guard;
    if (!id && m.action.kind === ActionKind.Strike) { id = m.action.strike; n = s.tick + m.action.startup; if (only && StrikeId[id] !== only) break; } for (const e of ev) if (e.type === 'contact' && e.who === 0 && res < 0) { res = e.result; at = s.tick; }
    if (!id) continue; const d = STRIKES[id], lead = m.stance === 0 ? 'L' : 'R', rear = m.stance === 0 ? 'R' : 'L', sd = d.limb === Limb.LeadHand || d.limb === Limb.LeadLeg ? lead : rear, C = an.caps(0).all, V = an.caps(1).all, W = d.weapon === Weapon.Fist ? ['hand'] : d.weapon === Weapon.Elbow ? ['farm', 'uarm'] : d.weapon === Weapon.Shin ? ['shin', 'foot'] : d.weapon === Weapon.Knee ? ['shin', 'thigh'] : ['foot']; let q = 9, z = 9; const part = d.zone === 0 ? /^(head|neck)$/ : d.zone === 1 ? /^(shoulders|chest|belly|pelvis)$/ : /^(thigh|shin|foot)/; for (const w of W) { const c = C.find((x) => x.name === w + sd)!, end = d.weapon === Weapon.Knee || d.weapon === Weapon.Elbow; for (const o of V) { { const e = w === 'uarm' || w === 'thigh' ? c.b : c.a; segSeg(HIT, end ? e : c.a, end ? e : c.b, o.a, o.b); }; q = Math.min(q, HIT.d - c.r - o.r); if (part.test(o.name)) z = Math.min(z, HIT.d - c.r - o.r); } } gaps.push([s.tick - AHEAD, q, z]); }
  if (!id || only && StrikeId[id] !== only) continue; const near = gaps.filter(([t]) => t >= n - 2 && t <= n + 5), gap = Math.min(...near.map((x) => x[1])), first = gaps.find(([t, , z]) => t > n - 14 && z < 0.012)?.[0] ?? NaN; (seen.get(id) ?? seen.set(id, []).get(id)!).push({ d: +dist.toFixed(2), res: res === HitResult.Slipped ? 0 : res, gap, hist: gaps.filter(([t]) => t >= n - 13 && t <= n + 8).map((x) => Math.round(x[2] * 100)), at: at - first });
}
console.log('strike                  counts from..to   looks from..to   counts but far away (cm)   touches but a miss          counts this many ticks after it first touches');
for (const [id, r] of [...seen].sort((x, y) => x[0] - y[0])) { const hit = r.filter((x) => x.res > 0), look = r.filter((x) => x.gap < 0.015), R = (l: typeof r): string => (l.length ? `${Math.min(...l.map((x) => x.d)).toFixed(2)}..${Math.max(...l.map((x) => x.d)).toFixed(2)}` : '-').padEnd(12); const far = hit.filter((x) => x.gap > 0.04), gh = r.filter((x) => x.res <= 0 && x.gap < 0.005), t = hit.map((x) => x.at).filter((x) => !Number.isNaN(x)).sort((x, y) => x - y);
  if (only) for (const x of r) console.log(x.d, HitResult[x.res] ?? x.res, 'gap per tick from -13 to +8:', x.hist.join(' ')); console.log(`${StrikeId[id].padEnd(20)} ${String(r.length).padStart(3)}  ${R(hit)}     ${R(look)}     ${far.map((x) => `${x.d}:${(x.gap * 100).toFixed(0)}`).slice(0, 5).join(' ').padEnd(26)} ${gh.map((x) => `${x.d}:${(x.gap * 100).toFixed(0)}`).slice(0, 7).join(' ').padEnd(42)} ${t[0] ?? ''} ${t[t.length >> 1] ?? ''} ${t[t.length - 1] ?? ''}`); }
