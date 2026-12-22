/**
 * Every standing strike, thrown by every fighter, at close, best and long range, standing still, walking in and backing up,
 * fresh and spent, in both stance pairings, at a man who does nothing, guards, slips, ducks, or has turned away.
 * Looks for results a body could not produce.   npx tsx tools/probe/matrix.ts [--seeds 2]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { STANDING_STRIKES, STRIKES, STRIKE_MAP, rangeScale, strikePoint } from '../../src/sim/combat';
import { ActionKind, HitResult, Region, StrikeId, Zone } from '../../src/shared/ids';
import { Btn, type InputFrame } from '../../src/shared/input';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { angleDelta, yawTo } from '../../src/shared/math';
import type { MatchState, SimEvent } from '../../src/shared/state';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, SEEDS = +opt('seeds', '2');
const N: InputFrame = { b: 0, mx: 0, mz: 0 }, bad = new Map<string, { n: number; eg: string; worst: number }>(); let runs = 0;
const flag = (k: string, eg: string, v = 0): void => { const r = bad.get(k) ?? bad.set(k, { n: 0, eg, worst: v }).get(k)!; r.n++; if (v > r.worst) { r.worst = v; r.eg = eg; } };
const reach = new Map<string, number[]>(), table = new Map<string, number[]>();
const DEF: [string, (t: number, at: number) => InputFrame][] = [['nothing', () => N], ['guard', () => ({ b: Btn.Guard, mx: 0, mz: 0 })], ['low guard', () => ({ b: Btn.Guard | Btn.Body, mx: 0, mz: 0 })], ['slip', (t, at) => (t >= at - 7 && t < at + 6 ? { b: Btn.Head, mx: 0, mz: 127 } : N)], ['duck', (t, at) => (t >= at - 10 && t < at + 6 ? { b: Btn.Head, mx: 0, mz: 0 } : N)], ['turned', () => N], ['check', (t, at) => (t === at - 8 ? { b: Btn.Guard | Btn.LeadKick, mx: 0, mz: 0 } : N)]];
for (const w of [0, 1]) for (const A of fightersIn(w)) for (const id of STANDING_STRIKES) for (const range of ['close', 'best', 'long'] as const) for (const move of [0, 127, -127]) for (const tired of [0, 1]) for (const mirror of [0, 1]) for (const [dn, dfn] of DEF) for (let sd = 0; sd < SEEDS; sd++) {
  if (dn !== 'nothing' && (move || tired)) continue;
  const V = fightersIn(w)[(fightersIn(w).indexOf(A) + 1 + sd) % 4], d = STRIKES[id], leg = d.limb >= 2, k = rangeScale(ROSTER[A], leg), arrive = range === 'close' ? d.minRange + 0.08 : range === 'best' ? d.bestRange : d.maxRange - 0.05, dist = Math.max(0.64, arrive * k + d.step * (range === 'close' ? 0 : 0.8));
  const e = STRIKE_MAP.find((m) => (m.strike === id && (m.close === undefined || dist / k >= m.closeUnder!) && (m.far === undefined || dist / k <= m.farOver!)) || (m.close === id && dist / k < m.closeUnder!) || (m.far === id && dist / k > m.farOver!)); if (!e) continue;
  const s: MatchState = createMatch({ seed: 9 + sd * 77 + A, weightClass: w, fighters: [A, V], rounds: 1, roundSeconds: 60 }), [f, v] = s.fighters; f.x = v.x = 0; f.z = -dist / 2; v.z = dist / 2; f.yaw = 0; v.yaw = dn === 'turned' ? 0.2 : Math.PI; if (mirror) v.stance = 1 - f.stance; else v.stance = f.stance; if (tired) { f.stamina = 0.05; f.staminaMax = 0.5; }
  let hit: Extract<SimEvent, { type: 'contact' }> | undefined, lockX = 0, lockZ = 0, moved = 0, startup = 0, reacted = false, headOff = 0; const c = { x: 0, y: 0, z: 0 }; runs++;
  for (let t = 0; t < 80; t++) {
    stepMatch(s, [{ b: t === 0 ? e.button | e.mods : 0, mx: move, mz: 0 }, dfn(t, startup || d.startup)], (ev) => { if (ev.type === 'contact' && ev.who === 0 && !hit && ev.result !== HitResult.Miss) { hit = ev; } });
    if (t === 0) { startup = f.action.startup; if (f.action.strike !== id) break; } if (s.grapple.pos) break;
    if (f.action.kind === ActionKind.Strike && f.action.t === Math.round(startup * 0.6) + 1) { lockX = f.action.tx; lockZ = f.action.tz; } if (f.action.kind === ActionKind.Strike && f.action.t === startup) moved = Math.hypot(f.action.tx - lockX, f.action.tz - lockZ);
    if (hit && hit.tick === s.tick && v.mode === 0) { strikePoint(s, 1, Zone.Head, c); headOff = Math.hypot(hit.x - c.x, hit.y - c.y, hit.z - c.z); }
    if (hit && (v.action.kind || v.react.t < 5 || v.mode)) reacted = true;
    if (hit && s.tick > hit.tick + 3) break;
  }
  const name = `${StrikeId[id]} ${ROSTER[A].last} ${range} ${move > 0 ? 'walking in' : move < 0 ? 'backing up' : 'still'}${tired ? ' tired' : ''} ${mirror ? 'open' : 'closed'} v ${dn}`;
  const key = `${StrikeId[id]}`, row = table.get(key) ?? table.set(key, new Array(14).fill(0)).get(key)!, di = DEF.findIndex(([q]) => q === dn);
  if (range !== 'close' && move === 0 && !tired) { row[di * 2]++; if (hit && (hit.result === HitResult.Clean || hit.result === HitResult.Partial)) row[di * 2 + 1]++; }
  if (!hit) { if (dn === 'nothing' && range === 'best' && move === 0) flag('missed a still man at best range', name); continue; }
  const arm = (ROSTER[A].physique.reachM - 0.4) / 2 + 0.02, L = leg ? ROSTER[A].physique.legM + 0.12 : arm, side = 0.17, far = Math.hypot(hit.x - f.x, hit.z - f.z), lim = Math.sqrt(Math.max(0, L * L - (leg ? (hit.y - ROSTER[A].physique.heightM * 0.5) ** 2 : (hit.y - ROSTER[A].physique.heightM * 0.8) ** 2))) + (leg ? 0.16 : side + 0.2);
  if (far > lim) { const r = reach.get(StrikeId[id]) ?? reach.set(StrikeId[id], [0, 0]).get(StrikeId[id])!; r[0]++; r[1] = Math.max(r[1], far - lim); }
  if (far > lim + 0.05) flag(`${leg ? 'leg' : 'arm'} longer than the body`, `${name}: contact ${far.toFixed(2)} m from the hips, anatomy allows ${lim.toFixed(2)}`, far - lim);
  if (moved > 0.12) flag('target slid after the strike was committed', `${name}: ${(moved * 100).toFixed(0)} cm`, moved);
  if (hit.region === Region.Head && hit.result !== HitResult.Blocked && hit.result !== HitResult.Slipped && headOff > 0.24) flag('head hit where the head is not', `${name}: ${(headOff * 100).toFixed(0)} cm`, headOff);
  if (dn === 'turned' && (hit.result === HitResult.Blocked || hit.result >= HitResult.Checked)) flag('defended from behind', `${name}: ${HitResult[hit.result]}`);
  if (Math.abs(angleDelta(f.yaw, yawTo(f.x, f.z, v.x, v.z))) > 1.05) flag('landed facing away', name);
  if (hit.result !== HitResult.Slipped && !reacted) flag('no reaction', name);
  if (hit.power > 0.3 && hit.result === HitResult.Clean && !v.bruises.some((b) => b > 0)) flag('no mark', name);
  if (dn === 'slip' && d.arcSide < 0.1 && d.arcUp < 0.3 && hit.region === Region.Head && (hit.result === HitResult.Clean) && !leg) flag('straight landed clean on a timed slip', name);
}
console.log(`${runs} strikes thrown`); for (const [k, v] of [...bad].sort((x, y) => y[1].n - x[1].n)) console.log(`  ${String(v.n).padStart(6)}  ${k}\n            e.g. ${v.eg}`);
console.log('  beyond anatomy, worst in cm: ' + [...reach].sort((x, y) => y[1][1] - x[1][1]).map(([k, [n, m]]) => `${k} ${(m * 100).toFixed(0)} (${n})`).join(', '));
console.log(`\nshare landed (best and long range, still, fresh)\n${''.padEnd(18)}${DEF.map(([n]) => n.padStart(10)).join('')}`); for (const [k, r] of table) console.log(k.padEnd(18) + DEF.map((_, i) => (r[i * 2] ? `${Math.round((100 * r[i * 2 + 1]) / r[i * 2])}%` : '-').padStart(10)).join(''));
