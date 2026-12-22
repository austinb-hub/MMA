/** Numeric animation audit: npx tsx tools/assets/check.ts [strikes|moves|all] [--fighters 0,1,...]. Distances in cm, angles in degrees per tick. */
import { createMatch, stepMatch } from '../../src/sim';
import { STANDING_STRIKES, STRIKES } from '../../src/sim/combat/strikes';
import { STRIKE_MAP } from '../../src/sim/combat/strikemap';
import { Btn, type InputFrame } from '../../src/shared/input';
import { Limb, StrikeId } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import type { MatchState } from '../../src/shared/state';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { Meter, type Report } from './measure';
const clips = nodeClips(), none: InputFrame = { b: 0, mx: 0, mz: 0 }, f1 = (x: number, k = 100): string => (x * k).toFixed(1).padStart(6);
export function run(who: number, foe: number, script: (t: number, s: MatchState) => InputFrame, ticks: number, dist: number, strike = 0): Report {
  const F: [number, number] = [who, foe], s = createMatch({ seed: 5, weightClass: ROSTER[who].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }); s.fighters[0].z = -dist / 2; s.fighters[1].z = dist / 2;
  const an = new MatchAnim([nodeRig(who), nodeRig(foe)], F, clips), m = new Meter(an), d = STRIKES[strike], lead = s.fighters[0].stance === 0 ? 'L' : 'R', rear = lead === 'L' ? 'R' : 'L', limb = !strike ? '' : (d.limb >= Limb.LeadLeg ? 'shin' : 'farm') + (d.limb === Limb.LeadHand || d.limb === Limb.LeadLeg ? lead : rear);
  for (let i = 0; i < 24; i++) { const p = cloneState(s); stepMatch(s, [none, none]); an.update(p, s, 1, 1 / 60); }
  for (let t = 0; t < ticks; t++) { const p = cloneState(s); stepMatch(s, [script(t, s), none]); an.update(p, s, 1, 1 / 60); const a = s.fighters[0].action; if (strike && a.kind === 1 && a.t === a.startup) m.r.weapon = an.f[0].weaponError; m.tick(`t${t}`, 0, limb); }
  return m.r;
}
const row = (n: string, r: Report): void => console.log(`${n.padEnd(26)} weapon ${f1(r.weapon)} skate ${f1(r.skateMax)} (${f1(r.skateSpeed)}/s) floor ${f1(r.floor)} own ${f1(r.own)} opp ${f1(r.opp)} pop trunk ${f1(r.popTrunk, 1)} arm ${f1(r.popArm, 1)} leg ${f1(r.popLeg, 1)} wrist ${f1(r.wrist, 1)} twist ${f1(r.spine, 1)}  ${r.popWhere} / ${r.popArmAt}`);
const a = process.argv.slice(2), what = a[0] && !a[0].startsWith('--') ? a[0] : 'all', i = a.indexOf('--fighters'), who = i >= 0 ? a[i + 1].split(',').map(Number) : ROSTER.map((_, k) => k), quiet = a.includes('--quiet');
const worst: Record<string, [number, string]> = {}; const note = (n: string, r: Report): void => { for (const k of ['weapon', 'skateMax', 'skateSpeed', 'floor', 'own', 'opp', 'popTrunk', 'popArm', 'popLeg', 'wrist', 'spine', 'roll', 'behind'] as const) if (!worst[k] || r[k] > worst[k][0]) worst[k] = [r[k], n]; if (!quiet) row(n, r); };
for (const w of who) {
  const foe = fightersIn(ROSTER[w].weightClass).find((x) => x !== w)!;
  if (what !== 'moves') for (const id of STANDING_STRIKES) { const d = STRIKES[id], e = STRIKE_MAP.find((x) => x.strike === id) ?? STRIKE_MAP.find((x) => x.close === id || x.far === id); if (!e) { console.log('no input for', StrikeId[id]); continue; } const r = run(w, foe, (t) => (t < 2 ? { b: e.button | e.mods, mx: 0, mz: 0 } : none), d.startup + d.active + d.recovery + 25, e.close === id ? 0.7 : e.far === id ? 1.5 : d.bestRange, id); note(`${w} ${StrikeId[id]}`, r); }
  if (what !== 'strikes') for (const [n, b, mx, mz] of [['forward', 0, 127, 0], ['back', 0, -127, 0], ['right', 0, 0, 127], ['left', 0, 0, -127], ['diag', 0, 90, 90], ['burst', Btn.Burst, 127, 0], ['burstBack', Btn.Burst, -127, 0], ['slipL', Btn.Head, 0, -127], ['slipR', Btn.Head, 0, 127], ['pull', Btn.Head, -127, 0], ['duck', Btn.Head, 0, 0], ['rollL', Btn.Head, 127, -127], ['guard', Btn.Guard, 0, 0], ['low', Btn.Guard | Btn.Body, 0, 0], ['switch', Btn.SwitchStance, 0, 0], ['parry', Btn.Guard, 0, 0]] as [string, number, number, number][]) note(`${w} ${n}`, run(w, foe, (t) => (t < (n === 'parry' || n === 'switch' || n.startsWith('burst') ? 4 : 70) ? { b, mx, mz } : none), 110, n === 'back' ? 1.2 : 2.6));
}
console.log('\nworst:'); for (const k in worst) console.log(`  ${k.padEnd(11)} ${(worst[k][0] * (/pop|wrist|spine|roll/.test(k) ? 1 : 100)).toFixed(1).padStart(7)}  ${worst[k][1]}`);
