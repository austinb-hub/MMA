/**
 * How far apart a man's feet get, whether anybody stands still like a statue, and whether planted feet stay where they are, over CPU fights (standing only).
 *   npx tsx tools/probe/spread.ts [--pairs 1-2,4-6] [--ticks 3600] [--seed 7] [--list 6]
 * spread: ankle to ankle along the canvas as a share of the leg, median / 9 in 10 / 99 in 100, time over 1.0 (a split) by what he is doing. longest: how many ticks in a row.
 * still: share of quiet time in which hips, head and hands together move less than 3 cm/s. steps: steps a minute while his root moves less than 0.2 m/s. slip: standing feet, cm a second.
 */
import { createMatch, stepMatch } from '../../src/sim'; import { createCpu } from '../../src/sim/ai'; import { ActionKind, MatchPhase, Mode, StrikeId } from '../../src/shared/ids'; import { cloneState } from '../../src/shared/stateCodec'; import { MatchAnim } from '../../src/render/anim/match'; import { nodeClips, nodeRig } from '../../src/render/body/loadNode'; import { ROSTER } from '../../src/data/roster';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, clips = nodeClips(), T = +opt('ticks', '3600'), seed = +opt('seed', '7'), pct = (x: number[], q: number): number => { const y = [...x].sort((p, r) => p - r); return y.length ? y[Math.min(y.length - 1, Math.floor(q * y.length))] : 0; };
const all: number[] = [], worst: [number, string][] = [], split: Record<string, number> = {}; let quiet = 0, still = 0, steps = 0, slip = 0, stood = 0, longest = 0, n = 0;
for (const pr of opt('pairs', '1-2,4-6,8-9,12-15,17-19').split(',')) {
  const F = pr.split('-').map(Number) as [number, number], s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, seed * 3 + 1), createCpu(1, 2, seed * 5 + 2)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips), was: number[][][] = [[], []], run = [0, 0], down = [[true, true], [true, true]], since = [0, 0];
  for (let t = 0; t < T; t++) {
    const p = cloneState(s); stepMatch(s, [cpu[0].think(s), cpu[1].think(s)]); an.update(p, s, 1, 1 / 60); if (s.phase !== MatchPhase.Fighting) continue;
    for (let i = 0; i < 2; i++) {
      const q = s.fighters[i], f = an.f[i], P = f.solver.pose, id = P.rig.id, J = ['hips', 'head', 'handL', 'handR', 'toeL', 'toeR'].map((b) => [...P.P[id[b]]]), old = was[i]; was[i] = J; if (q.mode !== Mode.Standing || s.grapple.pos) { since[i] = 0; run[i] = 0; continue; } if (since[i]++ < 40) continue; n++;
      const A = P.P[id.footL], B = P.P[id.footR], d = Math.hypot(A[0] - B[0], A[2] - B[2]) / P.rig.legLen, kick = q.action.kind === ActionKind.Strike && f.feet.f.some((x) => x.held), what = q.action.kind === ActionKind.Strike ? StrikeId[q.action.strike] : ActionKind[q.action.kind]; if (!kick && q.action.kind !== ActionKind.Sprawl) { all.push(d); if (d > 1) { split[what] = (split[what] ?? 0) + 1; run[i]++; longest = Math.max(longest, run[i]); worst.push([d, `${pr} t${t} ${ROSTER[F[i]].last} ${what} react ${q.react.t}`]); } else run[i] = 0; }
      const v = (k: number): number => Math.hypot(...[0, 1, 2].map((c) => J[k][c] - old[k][c])) * 6000, sp = Math.hypot(q.vx, q.vz); for (let k = 0; k < 2; k++) { const now = f.feet.f[k].down; if (now && down[i][k]) { stood++; slip += Math.hypot(J[4 + k][0] - old[4 + k][0], J[4 + k][2] - old[4 + k][2]) * 6000; } if (!now && down[i][k] && sp < 0.2 && q.action.kind === ActionKind.None) steps++; down[i][k] = now; }
      if (q.action.kind === ActionKind.None && q.react.t > 40 && sp < 0.2) { quiet++; if ((v(0) + v(1) + v(2) + v(3)) / 4 < 3) still++; }
    }
  }
}
console.log(`spread ${[0.5, 0.9, 0.99].map((q) => pct(all, q).toFixed(2)).join(' / ')}, over 1.0: ${((100 * Object.values(split).reduce((x, y) => x + y, 0)) / all.length).toFixed(2)}% (${Object.entries(split).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(', ')}), longest ${longest}; still ${((100 * still) / quiet).toFixed(1)}% of ${quiet} quiet ticks; steps ${((steps / quiet) * 3600).toFixed(0)} a minute; slip ${(slip / stood).toFixed(2)} cm/s; ${n} men`);
worst.sort((x, y) => y[0] - x[0]); const seen = new Set<string>(); for (const [d, w] of worst) { const k = w.replace(/t(\d+)/, (_, x) => String(Math.floor(+x / 40))); if (seen.has(k.slice(0, 14)) || seen.size >= +opt('list', '8')) continue; seen.add(k.slice(0, 14)); console.log(d.toFixed(2), w); }
