/**
 * What the man being hit was doing when a standing strike arrived, and what it cost him. CPU against CPU.
 *   npx tsx tools/probe/defence.ts [--level 2] [--n 2]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { ActionKind, HeadMove, HitResult, MatchPhase, Phase } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import { STRIKES } from '../../src/sim/combat';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '2'), lv = +opt('level', '2') as Level;
const rows = new Map<string, { n: number; hit: number; blk: number; miss: number; beat: number; dmg: number }>(); let total = 0;
const note = (k: string, res: number, pw: number): void => { const r = rows.get(k) ?? rows.set(k, { n: 0, hit: 0, blk: 0, miss: 0, beat: 0, dmg: 0 }).get(k)!; r.n++; if (res === HitResult.Clean || res === HitResult.Partial) { r.hit++; r.dmg += pw; } else if (res === HitResult.Blocked) r.blk++; else if (res === HitResult.Miss) r.miss++; else r.beat++; };
for (let w = 0; w < 2; w++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) for (let n = 0; n < N; n++) {
  const seed = 300 + w * 1000 + i * 100 + j * 10 + n, s = createMatch({ seed, weightClass: w, fighters: [w * 4 + i, w * 4 + j], rounds: 3, roundSeconds: 300 }), c = [createCpu(0, lv, seed), createCpu(1, lv, seed + 1)]; let p = cloneState(s);
  while (s.phase !== MatchPhase.Over) {
    const standing = s.grapple.pos === 0; if (standing) p = cloneState(s);
    stepMatch(s, [c[0].think(s), c[1].think(s)], (e) => {
      if (e.type !== 'contact' || !standing) return; const v = p.fighters[e.victim], x = v.action, z = STRIKES[e.strike].zone; if (v.mode !== 0) return; total++;
      const st = v.guard ? `guard ${v.guard === 1 ? 'high' : 'low'}` : v.headMove ? `head ${HeadMove[v.headMove]}` : x.kind === ActionKind.Strike ? `striking (${Phase[x.phase]})` : x.kind ? ActionKind[x.kind] : 'nothing';
      note(`${['head', 'body', 'legs'][z]} | ${st}`, e.result, e.power); note(`ALL | ${st}`, e.result, e.power);
    });
  }
}
const pc = (x: number, n: number): string => `${Math.round((100 * x) / n)}%`.padStart(4);
console.log(`level ${lv}, ${total} standing strikes at a man in range`); for (const [k, r] of [...rows].filter(([, r]) => r.n > total * 0.004).sort((x, y) => (x[0].split('|')[0] === y[0].split('|')[0] ? y[1].n - x[1].n : x[0] < y[0] ? -1 : 1))) console.log(`${k.padEnd(28)} ${pc(r.n, total)} of all   landed ${pc(r.hit, r.n)} blocked ${pc(r.blk, r.n)} beaten ${pc(r.beat, r.n)} short ${pc(r.miss, r.n)}   damage per strike ${(r.dmg / r.n).toFixed(2)}`);
