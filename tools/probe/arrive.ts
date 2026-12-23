/**
 * Does a blow arrive with speed? Speed of the striking surface as drawn (m/s), tick by tick round the contact, and of the hips behind it, towards the other man.
 *   npx tsx tools/probe/arrive.ts [cross bodyKick ...] [--fighters 0,1]
 */
import { STRIKES } from '../../src/sim/combat/strikes';
import { StrikeId } from '../../src/shared/ids';
import { SPECS } from '../../src/render/anim/strikeSpecs';
import { v3 } from '../../src/render/core/q';
import { CASES, run } from './weightCases';
const argv = process.argv.slice(2), keys: string[] = [], opt: Record<string, string> = {}; for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else keys.push(argv[i]);
const F = (opt.fighters ?? '0,1').split(',').map(Number) as [number, number], f = (x: number): string => x.toFixed(1).padStart(5);
console.log('ticks from contact'.padEnd(16) + [-10, -8, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 5, 8].map((x) => String(x).padStart(5)).join(''));
for (const k of keys.length ? keys : Object.keys(CASES).filter((q) => CASES[q].strike && q !== 'ko' && q !== 'down')) {
  const c = CASES[k], sd = STRIKES[c.strike!], sp = SPECS[c.strike as StrikeId]!, tip: number[][] = [], hip: number[] = [], T: number[] = [], o = v3();
  run(k, F, 40, ({ s, an, t }) => { const st = s.fighters[0].stance === 0 ? 0 : 1, rear = (sd.limb & 1) === 1, side = rear ? 1 - st : st; an.f[0].tip(o, sp, side); tip.push([...o]); hip.push(an.f[0].solver.pose.P[0][2]); T.push(t); });
  const z = T.indexOf(0), at = (n: number): number => { const i = z + n; return i > 0 && i < tip.length ? Math.hypot(tip[i][0] - tip[i - 1][0], tip[i][1] - tip[i - 1][1], tip[i][2] - tip[i - 1][2]) * 60 : 0; }, h = (n: number): number => (hip[z + n] - hip[z + n - 1]) * 60, N = [-10, -8, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 5, 8];
  console.log(`${k.padEnd(12)}tip ${N.map((n) => f(at(n))).join('')}\n${''.padEnd(11)}hips ${N.map((n) => f(h(n))).join('')}`);
}
