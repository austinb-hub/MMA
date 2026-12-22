/**
 * What a fight has done to the two bodies by the end of each round, and where the marks are. CPU level 2.
 *   npx tsx tools/probe/damage.ts [--n 3] [--level 2]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { MatchPhase, Spot, ActionKind, Mode, Region } from '../../src/shared/ids';
import type { FighterState } from '../../src/shared/state';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '3'), lv = +opt('level', '2') as Level;
const V: [string, (f: FighterState) => number][] = [['stamina', (f) => f.stamina], ['staminaMax', (f) => f.staminaMax], ['head', (f) => f.body.head], ['trauma', (f) => f.body.trauma], ['body', (f) => f.body.body], ['lead leg', (f) => (f.stance ? f.body.rightLeg : f.body.leftLeg)], ['rear leg', (f) => (f.stance ? f.body.leftLeg : f.body.rightLeg)], ['worst arm', (f) => Math.max(f.body.leftArm, f.body.rightArm)], ['bleed', (f) => f.body.bleed], ['worst cut', (f) => Math.max(...f.cuts)], ['worst eye', (f) => Math.max(f.swelling[0], f.swelling[1])], ['worst bruise', (f) => Math.max(...f.bruises)], ['spots marked', (f) => f.bruises.filter((x) => x > 0.08).length]];
const got = V.map(() => [[], [], []] as number[][]), spots = new Float64Array(Spot.COUNT), cuts = new Float64Array(Spot.COUNT); const how = new Map<string, number>(); let ends = 0, stumbles = 0, stuns = 0, fights = 0, kd = 0;
const rec = (s: { fighters: FighterState[]; round: number }): void => { for (const f of s.fighters) V.forEach(([, g], i) => got[i][s.round - 1].push(g(f))); };
for (let w = 0; w < 2; w++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) for (let n = 0; n < N; n++) {
  const seed = 5000 + w * 1000 + i * 100 + j * 10 + n, s = createMatch({ seed, weightClass: w, fighters: [w * 4 + i, w * 4 + j], rounds: 3, roundSeconds: 300 }), c = [createCpu(0, lv, seed), createCpu(1, lv, seed + 1)]; let was = 1;
  while (s.phase !== MatchPhase.Over) {
    stepMatch(s, [c[0].think(s), c[1].think(s)], (e) => { if (e.type === 'contact' && e.cut) cuts[e.spot]++; if (e.type === 'knockdown') { const r = s.fighters[e.who].react, k = `${w ? 'H' : 'L'} ${s.fighters[e.who].mode === Mode.Unconscious ? 'KO' : r.region === Region.Body ? 'body' : r.region >= Region.LeftLeg ? 'leg' : 'head'}`; how.set(k, (how.get(k) ?? 0) + 1); } });
    for (const f of s.fighters) if (f.action.t === 1) { if (f.action.kind === ActionKind.Stumble) stumbles++; if (f.action.kind === ActionKind.Stunned) stuns++; }
    if (was === MatchPhase.Fighting && s.phase !== MatchPhase.Fighting) rec(s); was = s.phase;
  }
  for (const f of s.fighters) { for (let k = 0; k < Spot.COUNT; k++) spots[k] += f.bruises[k]; ends++; kd += f.body.knockdowns; } fights++;
}
const q = (v: number[], p: number): string => { const o = [...v].sort((x, y) => x - y); return (o[Math.floor(p * (o.length - 1))] ?? 0).toFixed(2); };
console.log(`${fights} fights. median (p90) when the round, or the fight, ended`); V.forEach(([n], i) => console.log(`  ${n.padEnd(13)} ${got[i].map((r, k) => `R${k + 1} ${q(r, 0.5)} (${q(r, 0.9)})`).join('   ')}`));
console.log(`  per fight: knockdowns ${(kd / fights).toFixed(2)}, stumbles ${(stumbles / fights).toFixed(2)}, stuns ${(stuns / fights).toFixed(2)}; knockdowns by ${[...how].sort().map(([k, v]) => `${k} ${(v / fights * 2).toFixed(2)}`).join(', ')} per fight in that division`);
console.log('  mean bruise at the end: ' + [...spots].map((v, k) => `${Spot[k]} ${(v / ends).toFixed(2)}`).join(', ')); console.log('  cuts opened per fight: ' + [...cuts].map((v, k) => [k, v] as const).filter(([, v]) => v).map(([k, v]) => `${Spot[k]} ${(v / fights).toFixed(2)}`).join(', '));
