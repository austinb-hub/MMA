/**
 * Headless balance harness.
 *   npx tsx tools/balance.ts                 striking only, all pairings in both classes
 *   npx tsx tools/balance.ts --ai            the whole game: both corners run the CPU opponent (--level=0..3, default 2)
 *   npx tsx tools/balance.ts --spam          degenerate strategies against styled fighters
 *   npx tsx tools/balance.ts --n=40 --set=ko:2.6,rock:1.2
 */
import { createMatch, stepMatch } from '../src/sim';
import { TUNE } from '../src/sim/combat';
import { WORRY } from '../src/sim/match';
import { ROSTER, WEIGHT_CLASSES, fightersIn } from '../src/data/roster';
import { Finish, HitResult, MatchPhase, Region } from '../src/shared/ids';
import { Btn } from '../src/shared/input';
import type { InputFrame } from '../src/shared/input';
import type { MatchState, SimEvent } from '../src/shared/state';
import { DEGENERATE, strikeName, styled } from './balance-bots';
import type { Bot, BotTuning } from './balance-bots';
import { createCpu } from '../src/sim/ai';
import type { Level } from '../src/sim/ai';

const arg = (k: string, d: string): string => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const flag = (k: string): boolean => process.argv.includes(`--${k}`);
for (const kv of arg('set', '').split(',').filter(Boolean)) { const [k, v] = kv.split(':'); if (k in WORRY) (WORRY as Record<string, number>)[k] = Number(v); else (TUNE as Record<string, number>)[k] = Number(v); }

// --class=0.chin:1.1,1.power:1.4  overrides a division's physics for one run
for (const kv of arg('class', '').split(',').filter(Boolean)) { const [k, v] = kv.split(':'), [w, f] = k.split('.'); (WEIGHT_CLASSES[Number(w)] as unknown as Record<string, number>)[f] = Number(v); }
// --attr=valadao.chin:66,valadao.takedownBias:0.5  overrides one fighter's attribute or AI style value for one run
for (const kv of arg('attr', '').split(',').filter(Boolean)) { const [k, v] = kv.split(':'), [id, f] = k.split('.'), d = ROSTER.find((x) => x.id === id); if (!d) throw new Error(`no fighter ${id}`); const t = (f in d.attr ? d.attr : d.style) as unknown as Record<string, number>; if (!(f in t)) throw new Error(`no field ${f}`); t[f] = Number(v); }
export interface Tally { fights: number; ko: number; tko: number; sub: number; dec: number; draw: number; secs: number; thrown: number; landed: number; min: number; kd: number; finishRound: number[]; by: Map<string, number>; results: number[]; regions: number[]; endStam: number; legs: number; trauma: number; causes: Map<string, number>; ground: number; td: number }
export const tally = (): Tally => ({ fights: 0, ko: 0, tko: 0, sub: 0, dec: 0, draw: 0, secs: 0, thrown: 0, landed: 0, min: 0, kd: 0, finishRound: [0, 0, 0], by: new Map(), results: new Array(8).fill(0), regions: new Array(6).fill(0), endStam: 0, legs: 0, trauma: 0, causes: new Map(), ground: 0, td: 0 });
const bump = (m: Map<string, number>, k: string): void => { m.set(k, (m.get(k) ?? 0) + 1); };

export function fight(a: number, b: number, botA: Bot, botB: Bot, seed: number, t: Tally): number {
  const s: MatchState = createMatch({ seed, weightClass: ROSTER[a].weightClass, fighters: [a, b], rounds: 3, roundSeconds: 300 });
  let fightTicks = 0;
  const emit = (e: SimEvent): void => { if (e.type === 'contact') { t.results[e.result]++; if (e.result === HitResult.Clean || e.result === HitResult.Partial) { bump(t.by, strikeName(e.strike)); t.regions[e.region]++; } } };
  while (s.phase !== MatchPhase.Decision && s.phase !== MatchPhase.Over && s.phase !== MatchPhase.Stopped) {
    if (s.phase === MatchPhase.Fighting) { fightTicks++; if (s.grapple.pos !== 0) t.ground++; }
    const ia = botA(s, 0), ib = botB(s, 1);
    stepMatch(s, flag('standing') ? [noGrab(ia), noGrab(ib)] : [ia, ib], emit);
  }
  while (s.finish === 0 && s.phase !== MatchPhase.Over) stepMatch(s, [{ b: 0, mx: 0, mz: 0 }, { b: 0, mx: 0, mz: 0 }], emit);
  t.fights++; t.min += fightTicks / 3600;
  for (const f of s.fighters) { t.thrown += f.stats.thrown; t.landed += f.stats.sigLanded; t.kd += f.body.knockdowns; t.endStam += f.staminaMax; t.legs += Math.max(f.body.leftLeg, f.body.rightLeg); t.trauma += f.body.trauma; t.td += f.stats.tdLanded; }
  if (s.finish === Finish.KO) { t.ko++; t.finishRound[s.round - 1]++; bump(t.causes, `KO ${strikeName(s.finishStrike)}`); }
  else if (s.finish === Finish.TKO) { t.tko++; t.finishRound[s.round - 1]++; const l = s.fighters[1 - s.winner]; bump(t.causes, l.body.leftLeg >= 1 || l.body.rightLeg >= 1 ? 'TKO legs' : l.react.region === Region.Body ? 'TKO body' : `TKO head ${strikeName(l.react.strike)}`); }
  else if (s.finish === Finish.Submission || s.finish === Finish.TechnicalSubmission) t.sub++;
  else if (s.winner < 0) t.draw++; else t.dec++;
  last.finish = s.finish; last.round = s.round; last.ground = [s.fighters[0].stats.controlTicks, s.fighters[1].stats.controlTicks]; last.td = [s.fighters[0].stats.tdLanded, s.fighters[1].stats.tdLanded]; last.kd = [s.fighters[0].stats.knockdowns, s.fighters[1].stats.knockdowns];
  return s.winner;
}
/** How the last fight() ended, for per-fighter breakdowns. */
export const last = { finish: 0, round: 0, ground: [0, 0], td: [0, 0], kd: [0, 0] };
/** --standing: same fighters, clinch and takedown buttons taped over, to judge the striking alone. */
const noGrab = (i: InputFrame): InputFrame => ({ b: i.b & ~(Btn.Grapple | Btn.Sub), mx: i.mx, mz: i.mz });
const cpu = (seed: number, level: number): Bot => { let c: ReturnType<typeof createCpu> | null = null; return (s, me) => (c ??= createCpu(me as 0 | 1, level as Level, seed)).think(s); };
const pc = (a: number, b: number): string => `${((100 * a) / Math.max(1, b)).toFixed(0)}%`;
export function report(name: string, t: Tally): void {
  const m = t.min * 2, contacts = t.results.reduce((x, y) => x + y, 0);
  console.log(`\n${name}: ${t.fights} fights, avg ${(t.min / t.fights).toFixed(1)} min`);
  console.log(`  finish ${pc(t.ko + t.tko + t.sub, t.fights)} (KO ${pc(t.ko, t.fights)} TKO ${pc(t.tko, t.fights)} sub ${pc(t.sub, t.fights)}) dec ${pc(t.dec, t.fights)} draw ${pc(t.draw, t.fights)}  finishes by round ${t.finishRound.join('/')}`);
  console.log(`  per fighter-minute: thrown ${(t.thrown / m).toFixed(1)} landed ${(t.landed / m).toFixed(2)} acc ${pc(t.landed, t.thrown)}  kd/fight ${(t.kd / t.fights).toFixed(2)}  end: staminaMax ${(t.endStam / t.fights / 2).toFixed(2)} worst leg ${(t.legs / t.fights / 2).toFixed(2)} trauma ${(t.trauma / t.fights / 2).toFixed(2)}  grappling ${pc(t.ground / 3600, t.min)} of the time, ${(t.td / t.fights).toFixed(1)} td/fight`);
  console.log(`  contacts: ${['miss', 'clean', 'partial', 'blocked', 'checked', 'parried', 'caught', 'slipped'].map((n, i) => `${n} ${pc(t.results[i], contacts)}`).join(' ')}`);
  console.log(`  landed head ${pc(t.regions[0], t.landed)} body ${pc(t.regions[1], t.landed)} legs ${pc(t.regions[2] + t.regions[3], t.landed)}  top: ${[...t.by].sort((x, y) => y[1] - x[1]).slice(0, 9).map(([k, v]) => `${k} ${pc(v, t.landed)}`).join(', ')}`);
  const conv = [...t.by].map(([k, v]) => [k, v, [...t.causes].filter(([c]) => c.endsWith(' ' + k)).reduce((x, [, c]) => x + c, 0)] as const).filter(([, , c]) => c > 0).sort((x, y) => y[2] - x[2]).slice(0, 10);
  console.log(`  finishes per 100 landed: ${conv.map(([k, v, c]) => `${k} ${((100 * c) / v).toFixed(1)}`).join(', ')}`);
  console.log(`  causes: ${[...t.causes].sort((x, y) => y[1] - x[1]).slice(0, 10).map(([k, v]) => `${k} ${v}`).join(', ')}`);
}
if (process.argv[1]?.endsWith('balance.ts')) {
  const n = Number(arg('n', '30')), bt: BotTuning = { grapple: flag('grapple'), pace: Number(arg('pace', '0.55')), reaction: Number(arg('reaction', '14')), skill: Number(arg('skill', '0.8')) }, level = Number(arg('level', '2'));
  const corner = (def: number, seed: number): Bot => (flag('ai') ? cpu(seed, level) : styled(def, seed, bt));
  const t0 = Date.now();
  if (flag('spam')) {
    for (const [name, bot] of Object.entries(DEGENERATE)) {
      if (arg('only', name) !== name) continue;
      const t = tally(); let w = 0, d = 0;
      for (const wc of [0, 1]) for (const a of fightersIn(wc)) for (const b of fightersIn(wc)) if (a !== b) for (let k = 0; k < Math.max(1, Math.round(n / 10)); k++) { const r = fight(a, b, bot, corner(b, 91 * k + b), k * 1013 + a * 7 + b, t); if (r === 0) w++; else if (r < 0) d++; }
      console.log(`${name.padEnd(16)} wins ${pc(w, t.fights).padStart(4)}  finish ${pc(t.ko + t.tko, t.fights).padStart(4)}  thrown/min ${(t.thrown / t.min / 2).toFixed(1)}  avg ${(t.min / t.fights).toFixed(1)} min  ${[...t.causes].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    }
  } else for (const wc of [0, 1]) {
    const ids = fightersIn(wc), t = tally(), wins = ids.map(() => 0), played = ids.map(() => 0), mat = ids.map(() => ids.map(() => 0));
    const how = ids.map(() => ({ wko: 0, wsub: 0, wdec: 0, lko: 0, lsub: 0, ldec: 0, ctl: 0, td: 0, kd: 0 }));
    for (let i = 0; i < ids.length; i++) for (let j = 0; j < ids.length; j++) if (i !== j) for (let k = 0; k < n; k++) {
      const seed = k * 7919 + i * 131 + j * 17 + 1, r = fight(ids[i], ids[j], corner(ids[i], seed), corner(ids[j], seed + 5), seed, t);
      played[i]++; played[j]++; if (r === 0) { wins[i]++; mat[i][j]++; } else if (r === 1) { wins[j]++; mat[j][i]++; }
      const kind = last.finish === Finish.KO || last.finish === Finish.TKO ? 'ko' : last.finish === Finish.Submission || last.finish === Finish.TechnicalSubmission ? 'sub' : 'dec';
      if (r >= 0) { const w = r === 0 ? i : j, l = r === 0 ? j : i; how[w][`w${kind}`]++; how[l][`l${kind}`]++; }
      how[i].ctl += last.ground[0]; how[j].ctl += last.ground[1]; how[i].td += last.td[0]; how[j].td += last.td[1]; how[i].kd += last.kd[0]; how[j].kd += last.kd[1];
    }
    report(wc ? 'HEAVYWEIGHT' : 'LIGHTWEIGHT', t);
    ids.forEach((id, i) => console.log(`  ${ROSTER[id].last.padEnd(14)} ${pc(wins[i], played[i]).padStart(4)}   vs ${ids.map((o, j) => (i === j ? '  - ' : pc(mat[i][j], 2 * n).padStart(4))).join(' ')}   wins ko/sub/dec ${how[i].wko}/${how[i].wsub}/${how[i].wdec}  losses ${how[i].lko}/${how[i].lsub}/${how[i].ldec}  per fight: control ${(how[i].ctl / played[i] / 60).toFixed(0)} s, td ${(how[i].td / played[i]).toFixed(1)}, kd ${(how[i].kd / played[i]).toFixed(1)}`));
  }
  console.log(`\n${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
