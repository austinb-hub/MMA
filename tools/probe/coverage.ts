/**
 * What actually happens in CPU fights: every strike, result, position, move, submission and finish, counted.
 * Anything at zero has only ever been reached by a script, or not at all.   npx tsx tools/probe/coverage.ts [--n 6] [--level 2]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { ROSTER } from '../../src/data/roster';
import { hashState } from '../../src/shared/stateCodec';
import { ActionKind, Finish, HitResult, MatchPhase, Mode, Move, Pos, StrikeId, Sub, HeadMove, RefSignal } from '../../src/shared/ids';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '4'), lv = +opt('level', '2') as Level;
const C: Record<string, Record<string, number>> = {}; const hit = (g: string, k: string, n = 1): void => { (C[g] ??= {})[k] = (C[g][k] ?? 0) + n; };
let fights = 0, ticks = 0, bad = 0; const t0 = Date.now();
for (let w = 0; w < 2; w++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { if (i === j) continue; for (let n = 0; n < N; n++) {
  const f: [number, number] = [w * 4 + i, w * 4 + j], seed = 1000 * w + 100 * i + 10 * j + n + 1, s = createMatch({ seed, weightClass: w, fighters: f, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, lv, seed * 3 + 1), createCpu(1, lv, seed * 5 + 2)];
  let lastPos = 0, stuck = 0, lastHash = 0;
  while (s.phase !== MatchPhase.Over && s.tick < 80000) {
    stepMatch(s, [cpu[0].think(s), cpu[1].think(s)], (e) => {
      if (e.type === 'strike') hit('thrown', StrikeId[e.strike]);
      else if (e.type === 'contact') { hit('result', HitResult[e.result]); if (e.result === HitResult.Clean || e.result === HitResult.Partial) hit('landed', StrikeId[e.strike]); }
      else if (e.type === 'grapple') hit('move ' + e.outcome, Move[e.move]);
      else if (e.type === 'sub') hit('sub ' + e.outcome, Sub[e.sub]);
      else if (e.type === 'ref') hit('ref', RefSignal[e.signal]);
      else if (e.type === 'finish') hit('finish', Finish[e.finish] + (e.finish === Finish.KO || e.finish === Finish.TKO ? '' : ''));
      else hit('event', e.type);
    });
    ticks++;
    if (s.grapple.pos !== lastPos) { lastPos = s.grapple.pos; if (lastPos) hit('pos', Pos[lastPos]); }
    for (const q of s.fighters) { if (q.action.t === 1 && q.action.kind !== ActionKind.Strike) hit('action', ActionKind[q.action.kind]); if (q.headT === 1 && q.headMove) hit('head', HeadMove[q.headMove]); if (q.modeT === 0 || q.modeT === 1) hit('mode', Mode[q.mode], q.modeT === 1 ? 1 : 0); }
    if (s.tick % 600 === 0) { const h = hashState(s); if (h === lastHash) stuck++; lastHash = h; }
    for (const q of s.fighters) if (!Number.isFinite(q.x + q.z + q.yaw + q.stamina + q.balance)) bad++;
  }
  if (s.phase !== MatchPhase.Over) hit('finish', 'NEVER ENDED'); fights++; if (stuck) hit('event', 'state identical 10 s apart', stuck);
} }
console.log(`${fights} fights, ${(ticks / 3600).toFixed(0)} minutes, ${((Date.now() - t0) / 1000).toFixed(0)} s, non-finite: ${bad}`);
const all: Record<string, string[]> = { thrown: Object.keys(StrikeId).filter((k) => isNaN(+k) && k !== 'None' && k !== 'COUNT'), landed: Object.keys(StrikeId).filter((k) => isNaN(+k) && k !== 'None' && k !== 'COUNT'), result: Object.keys(HitResult).filter((k) => isNaN(+k)), pos: Object.keys(Pos).filter((k) => isNaN(+k) && k !== 'None' && k !== 'COUNT'), 'move start': Object.keys(Move).filter((k) => isNaN(+k) && k !== 'None' && k !== 'COUNT'), 'move success': Object.keys(Move).filter((k) => isNaN(+k) && k !== 'None' && k !== 'COUNT'), 'sub attempt': Object.keys(Sub).filter((k) => isNaN(+k) && k !== 'None' && k !== 'COUNT'), 'sub finish': Object.keys(Sub).filter((k) => isNaN(+k) && k !== 'None' && k !== 'COUNT'), finish: Object.keys(Finish).filter((k) => isNaN(+k) && k !== 'None'), action: Object.keys(ActionKind).filter((k) => isNaN(+k) && k !== 'None' && k !== 'Strike'), head: Object.keys(HeadMove).filter((k) => isNaN(+k) && k !== 'None'), ref: Object.keys(RefSignal).filter((k) => isNaN(+k) && k !== 'None') };
for (const g of Object.keys(C).sort()) { const m = C[g], keys = [...new Set([...(all[g] ?? []), ...Object.keys(m)])]; console.log(`\n${g}: ` + keys.sort((x, y) => (m[y] ?? 0) - (m[x] ?? 0)).map((k) => `${k} ${m[k] ?? 0}`).join(', ')); const zero = keys.filter((k) => !m[k]); if (zero.length) console.log(`   NEVER: ${zero.join(', ')}`); }
