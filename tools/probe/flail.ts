/**
 * Limbs that move fast although they have no job: hands that do not strike, legs that do not kick, measured in the frame of the chest or the hips.
 * Lists who does it during what, per 1000 body ticks, and the worst moments.   npx tsx tools/probe/flail.ts [--ticks 6000] [--level 2]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, Mode, StrikeId } from '../../src/shared/ids';
import { STRIKES } from '../../src/sim/combat/strikes';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';
import { qconj, qrot, q4, v3, vsub, len } from '../../src/render/core/q';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, T = +opt('ticks', '6000'), level = +opt('level', '2') as Level, clips = nodeClips();
const tally = new Map<string, number>(), worst: [number, string][] = []; let ticks = 0;
for (const [F, seed] of [[[0, 1], 3], [[2, 3], 5], [[4, 5], 7], [[6, 7], 9], [[1, 3], 11], [[5, 6], 13]] as [[number, number], number][]) {
  const s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), c = [createCpu(0, level, seed), createCpu(1, level, seed + 1)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips), was: (Float64Array | null)[][] = [[], []], q = q4(), d = v3();
  for (let t = 0; t < T && !s.finish; t++) {
    const p = cloneState(s); stepMatch(s, [c[0].think(s), c[1].think(s)]); an.update(p, s, 1, 1 / 60);
    for (let i = 0; i < 2; i++) {
      const f = s.fighters[i]; if (s.grapple.pos || f.mode !== Mode.Standing || s.phase !== 1) { was[i] = []; continue; } ticks++;
      const P = an.pose(i), id = P.rig.id, act = f.action, st = act.kind === ActionKind.Strike ? STRIKES[act.strike] : null, lead = f.stance === 0 ? 0 : 1, busy = st ? [st.limb === 0 ? lead : st.limb === 1 ? 1 - lead : -1, st.limb === 2 ? lead : st.limb === 3 ? 1 - lead : -1] : [-1, -1];
      for (let l = 0; l < 4; l++) {
        const arm = l < 2, side = l & 1, j = id[(arm ? 'hand' : 'shin') + (side ? 'R' : 'L')], b = id[arm ? 'chest' : 'hips']; vsub(d, P.P[j], P.P[id[(arm ? 'uarm' : 'thigh') + (side ? 'R' : 'L')]]); qconj(q, P.W[b]); qrot(d, q, d); const x = Float64Array.from(d), o = was[i][l]; was[i][l] = x; if (!o || busy[arm ? 0 : 1] === side) continue; vsub(d, x, o); const v = len(d) * 60;
        if (v < (arm ? 3.2 : 3)) continue; const what = `${arm ? 'hand' : 'knee'}  during ${st ? StrikeId[act.strike] + (act.t < act.startup ? ' (going in)' : ' (after)') : ActionKind[act.kind]}${an.v[i].reactT < 25 ? ' + just hit' : ''}`; tally.set(what, (tally.get(what) ?? 0) + 1); worst.push([v, `${v.toFixed(1)} m/s ${ROSTER[F[i]].last} ${side ? 'right' : 'left'} ${what} t ${act.t}/${act.startup} tick ${s.tick} fight ${F} seed ${seed}`]);
      }
    }
  }
}
console.log(ticks, 'body ticks'); for (const [k, n] of [...tally].sort((x, y) => y[1] - x[1]).slice(0, 26)) console.log(((1000 * n) / ticks).toFixed(2).padStart(7), k); worst.sort((x, y) => y[0] - x[0]); console.log(worst.slice(0, 14).map((w) => w[1]).join('\n'));
