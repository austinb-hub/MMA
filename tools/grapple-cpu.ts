/**
 * Whole fights, CPU against CPU, watched for the grappling: finishes by type, takedowns, control, submissions.
 *   npx tsx tools/grapple-cpu.ts [fights per pairing] [level 0-3]
 */
import { createMatch, stepMatch } from '../src/sim';
import { createCpu } from '../src/sim/ai';
import type { Level } from '../src/sim/ai';
import type { SimEvent } from '../src/shared/state';
import { Finish, MatchPhase, Move, Pos, StrikeId, Sub } from '../src/shared/ids';
import { POSITIONS } from '../src/sim/grapple';
import { ROSTER } from '../src/data/roster';
const N = Number(process.argv[2] ?? 3), L = Number(process.argv[3] ?? 2) as Level;
for (const w of [0, 4]) {
  const fin: Record<string, number> = {}, ko: Record<string, number> = {}, subs: Record<string, number[]> = {}, moves: Record<string, number[]> = {}, pos: Record<string, number> = {};
  const per = [0, 1, 2, 3].map(() => ({ f: 0, w: 0, att: 0, td: 0, ctl: 0, sub: 0, subW: 0, conceded: 0, faced: 0, ko: 0 }));
  let ticks = 0, ground = 0, clinch = 0, n = 0, spells = 0, cSpells = 0, gSpells = 0; const start: Record<string, number> = {}, end: Record<string, number> = {};
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b) for (let k = 0; k < N; k++) {
    const s = createMatch({ seed: k * 7919 + a * 131 + b * 17 + 5, weightClass: ROSTER[w].weightClass, fighters: [w + a, w + b], rounds: 3, roundSeconds: 300 });
    const c = [createCpu(0, L, k * 31 + a + 1), createCpu(1, L, k * 57 + b + 9)];
    const ev = (e: SimEvent): void => {
      if (e.type === 'sub') { const v = (subs[Sub[e.sub]] ??= [0, 0, 0, 0]); if (e.outcome === 'attempt') v[0]++; if (e.outcome === 'advance' && e.stage === 2) v[1]++; if (e.outcome === 'escaped') v[2]++; if (e.outcome === 'finish') v[3]++; }
      if (e.type === 'grapple' && e.outcome !== 'start') { const v = (moves[Move[e.move]] ??= [0, 0]); v[1]++; if (e.outcome === 'success') v[0]++; }
    };
    let was = 0, wasK = 0, lastM = 0;
    for (let t = 0; t < 90000 && s.phase !== MatchPhase.Decision && s.phase !== MatchPhase.Over; t++) {
      stepMatch(s, [c[0].think(s), c[1].think(s)], ev);
      if (s.phase === MatchPhase.Fighting) { const g = s.grapple, k = g.pos === 0 ? 0 : POSITIONS[g.pos].standing ? 1 : 2; if (g.pos && !was) { spells++; const m = Move[g.move]; start[m] = (start[m] ?? 0) + 1; } if (!g.pos && was) { const m = Move[lastM]; end[m] = (end[m] ?? 0) + 1; } if (k !== wasK) { if (k === 1) cSpells++; if (k === 2) gSpells++; } was = g.pos; wasK = k; lastM = g.move; ticks++; const p = s.grapple.pos; pos[Pos[p]] = (pos[Pos[p]] ?? 0) + 1; if (p) POSITIONS[p].standing ? clinch++ : ground++; }
    }
    if (s.finish === Finish.KO || s.finish === Finish.TKO) { const k = StrikeId[s.finishStrike]; ko[k] = (ko[k] ?? 0) + 1; }
    n++; const kind = s.finish === Finish.KO || s.finish === Finish.TKO ? 'KO/TKO' : s.finish === Finish.Submission || s.finish === Finish.TechnicalSubmission ? 'SUB' : 'DEC'; fin[kind] = (fin[kind] ?? 0) + 1;
    [a, b].forEach((r, i) => { const q = per[r], st = s.fighters[i].stats, o = s.fighters[1 - i].stats; q.f++; q.att += st.tdAttempts; q.td += st.tdLanded; q.ctl += st.controlTicks; q.sub += st.subAttempts; q.conceded += o.tdLanded; q.faced += o.tdAttempts; if (s.winner === i) { q.w++; if (kind === 'SUB') q.subW++; if (kind === 'KO/TKO') q.ko++; } });
  }
  const pct = (x: number, y: number): string => (y ? `${Math.round((100 * x) / y)}%` : '-');
  const f = (fin['KO/TKO'] ?? 0) + (fin.SUB ?? 0);
  console.log(`\n${w ? 'HEAVY' : 'LIGHT'}WEIGHT  ${n} fights, level ${L}: ${JSON.stringify(fin)}  subs ${pct(fin.SUB ?? 0, f)} of finishes; mean fight ${(ticks / n / 3600).toFixed(1)} min, ground ${pct(ground, ticks)}, clinch ${pct(clinch, ticks)}`);
  for (let i = 0; i < 4; i++) { const q = per[i]; console.log(`${ROSTER[w + i].last.padEnd(13)} won ${pct(q.w, q.f).padStart(4)} (ko ${q.ko} sub ${q.subW})  TD ${(q.td / q.f).toFixed(1)}/${(q.att / q.f).toFixed(1)} ${pct(q.td, q.att)}  TDD ${pct(q.faced - q.conceded, q.faced)}  control ${(q.ctl / q.f / 60).toFixed(0)} s  sub att ${(q.sub / q.f).toFixed(1)}`); }
  console.log(Object.entries(pos).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${((100 * v) / ticks).toFixed(1)}`).join('  '));
  console.log(Object.entries(moves).sort((x, y) => y[1][1] - x[1][1]).map(([k, v]) => `${k} ${pct(v[0], v[1])}/${v[1]}`).join('  '));
  console.log(`tie-ups and shots ${(spells / n).toFixed(1)} a fight, ${((ground + clinch) / spells / 60).toFixed(0)} s each; clinch spell ${(clinch / cSpells / 60).toFixed(1)} s, ground spell ${(ground / gSpells / 60).toFixed(1)} s; grappling ${pct(ground + clinch, ticks)} of the fight`);
  console.log('starts', JSON.stringify(start), 'ends', JSON.stringify(end));
  console.log('KO by', JSON.stringify(ko));
  console.log(Object.entries(subs).map(([k, v]) => `${k} ${v.join('/')}`).join('  '), ' (attempts/locked/escaped/finished)');
}
