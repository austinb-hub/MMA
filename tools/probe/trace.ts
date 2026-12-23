/** Joint positions of a CPU fight, standing only, tick by tick, for comparing with captured people (tools/probe/style.py).  npx tsx tools/probe/trace.ts out.json [--f 0,1] [--seed 3] [--ticks 5000] [--by cpu|mash] */
import { writeFileSync } from 'node:fs';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';
import { masher } from './masher';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, F = opt('f', '0,1').split(',').map(Number) as [number, number], seed = +opt('seed', '3'), T = +opt('ticks', '5000');
const J = ['hips', 'chest', 'neck', 'head', 'uarmL', 'farmL', 'handL', 'uarmR', 'farmR', 'handR', 'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR'];
const s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, seed), createCpu(1, 2, seed + 9)], m = [masher(seed + 1), masher(seed + 77)], c = cpu.map((q, i) => (opt('by', 'cpu') === 'mash' ? { think: () => m[i]() } : q)), an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips()), out: unknown[] = [];
for (let t = 0; t < T; t++) { const p = cloneState(s); stepMatch(s, [c[0].think(s), c[1].think(s)]); an.update(p, s, 1, 1 / 60); const up = !s.grapple.pos && s.fighters.every((f) => f.mode === 0) && s.phase === 1; out.push([up ? 1 : 0, ...[0, 1].map((i) => { const P = an.pose(i).P, id = an.pose(i).rig.id, f = s.fighters[i]; return { p: J.flatMap((j) => Array.from(P[id[j]]).map((x) => Math.round(x * 1e4) / 1e4)), k: f.action.kind, s: f.action.strike, t: f.action.t, n: f.action.startup, st: f.stance, y: f.yaw, r: an.v[i].reactT }; })]); }
writeFileSync(a[0], JSON.stringify({ J, out }));
