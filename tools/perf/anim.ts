/** Cost of the animation layer without a browser: ms per frame standing and grappling over CPU fights, and a checksum of every pose so a speed-up can be shown to change nothing. */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { ROSTER } from '../../src/data/roster';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';

const clips = nodeClips(), took: number[][] = [[], []]; let sim = 0, ticks = 0, sum = 0;
for (const [f, seed] of [[[2, 3], 5], [[0, 1], 3], [[6, 7], 8]] as [[number, number], number][]) {
  const s = createMatch({ seed, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: 1, roundSeconds: 60 }), cpu = [createCpu(0, 2, seed), createCpu(1, 2, seed + 9)], an = new MatchAnim([nodeRig(f[0]), nodeRig(f[1])], f, clips); an.warm(30);
  while (s.phase === 1) {
    const p = cloneState(s), i = [cpu[0].think(s), cpu[1].think(s)] as const; let t = performance.now(); stepMatch(s, i); sim += performance.now() - t; ticks++;
    t = performance.now(); an.update(p, s, 1, 1 / 60); took[s.grapple.pos ? 1 : 0].push(performance.now() - t);
    for (const k of [0, 1]) { const P = an.pose(k).p; for (let j = 0; j < P.length; j++) sum += P[j] * ((j % 7) + 1); }
  }
}
const q = (v: number[], x: number): string => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(x * v.length))].toFixed(3), mean = (v: number[]): string => (v.reduce((a, b) => a + b, 0) / v.length).toFixed(3);
for (const [n, v] of [['standing', took[0]], ['grappling', took[1]]] as const) console.log(`${n.padEnd(9)} ${v.length} frames  mean ${mean(v)}  median ${q(v, 0.5)}  p99 ${q(v, 0.99)}  max ${q(v, 1)} ms`);
console.log(`simulation ${(sim / ticks).toFixed(4)} ms a tick; pose checksum ${sum.toFixed(3)}`);
