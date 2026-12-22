/**
 * Film strip of anything the sim can do, without a browser. Drives stepMatch with real inputs.
 *   npx tsx tools/assets/strip.ts Cross Jab --fighters 0,1 --dist 1.15 --frames 9 --views side,front,low
 * Also: --move "mx,mz" (hold a direction instead of striking), --press "Guard|Body", --by 1 (the other fighter does it), --slow 1 (one frame per tick)
 */
import { createMatch, stepMatch } from '../../src/sim';
import { STRIKE_MAP } from '../../src/sim/combat/strikemap';
import { STRIKES } from '../../src/sim/combat/strikes';
import { Btn, type InputFrame } from '../../src/shared/input';
import { StrikeId } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import type { MatchState } from '../../src/shared/state';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';
import { BLUE, RED, Sheet, meshOf, orbit, skin } from './soft';

const argv = process.argv.slice(2), names: string[] = [], opt: Record<string, string> = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else names.push(argv[i]);
const F = (opt.fighters ?? '0,1').split(',').map(Number) as [number, number], by = +(opt.by ?? 0), N = +(opt.frames ?? 9), views = (opt.views ?? 'side').split(','), W = +(opt.w ?? 210), H = +(opt.h ?? 250);
const VIEW: Record<string, [number, number, number, number]> = { side: [-Math.PI / 2, 0.08, 3.9, 0.95], front: [Math.PI, 0.1, 3.3, 1], back: [0, 0.1, 3.3, 1], low: [-Math.PI / 2 - 0.5, -0.06, 3.4, 0.7], other: [Math.PI / 2, 0.08, 3.9, 0.95], three: [-0.9, 0.18, 3.6, 0.95], three2: [Math.PI + 0.8, 0.15, 3.4, 1], top: [-Math.PI / 2, 1.3, 4, 0.9], face: [Math.PI, 0.02, 1.3, 1.6] };
export const inputFor = (id: number): number => { const e = STRIKE_MAP.find((x) => x.strike === id) ?? STRIKE_MAP.find((x) => x.close === id || x.far === id); return e ? e.button | e.mods : 0; };
export function setup(dist: number): MatchState { const s = createMatch({ seed: 7, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }); s.fighters[0].z = -dist / 2; s.fighters[1].z = dist / 2; return s; }
const none: InputFrame = { b: 0, mx: 0, mz: 0 };
const rows = names.length ? names : [opt.move ? 'move' : 'idle'];
const sheet = new Sheet(N * W, rows.length * views.length * H), clips = nodeClips();
rows.forEach((name, row) => {
  const id = StrikeId[name as keyof typeof StrikeId] ?? 0, d = STRIKES[id], s = setup(+(opt.dist ?? (id ? d.bestRange + 0.02 : 1.6))), an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips), mesh = F.map(meshOf);
  let prev = cloneState(s); const mv = (opt.move ?? '0,0').split(',').map(Number); let press = 0; for (const p of (opt.press ?? '').split('|')) if (p) press |= Btn[p as keyof typeof Btn];
  const adv = (i: InputFrame): void => { prev = cloneState(s); const inp: [InputFrame, InputFrame] = [none, none]; inp[by] = i; stepMatch(s, inp); an.update(prev, s, 1, 1 / 60); };
  for (let i = 0; i < 30; i++) adv(none);
  const total = id ? d.startup + d.active + d.recovery : +(opt.ticks ?? 60), marks: number[] = [];
  for (let i = 0; i < N; i++) marks.push(id ? Math.round(i < N * 0.6 ? 1 + (i / Math.floor(N * 0.55)) * d.startup : d.startup + ((i - Math.floor(N * 0.55)) / (N - 1 - Math.floor(N * 0.55))) * (total - d.startup)) : Math.round((i / (N - 1)) * total));
  let n = 0, best = 9;
  for (let t = 0; t <= total + 2 && n < N; t++) {
    adv(id ? { b: t < 2 ? inputFor(id) : 0, mx: 0, mz: 0 } : { b: press, mx: mv[0], mz: mv[1] }); const a = s.fighters[by].action; if (id && a.kind === 1 && a.t === a.startup) best = an.f[by].weaponError;
    while (n < N && marks[n] <= (id && a.kind === 1 ? a.t : t)) {
      const c = [(s.fighters[0].x + s.fighters[1].x) / 2, 0, (s.fighters[0].z + s.fighters[1].z) / 2], B = [0, 1].map((i) => ({ v: skin(mesh[i], an.pose(i)), m: mesh[i], rgb: i ? RED : BLUE }));
      views.forEach((w, k) => { const q = VIEW[w]; sheet.tile(n * W, (row * views.length + k) * H, W, H, orbit([c[0], q[3], w === 'face' ? s.fighters[by].z : c[2]], q[0] + (by ? Math.PI : 0) * +(w === 'front' || w === 'back' || w === 'face' || w === 'three' || w === 'three2'), q[1], q[2]), B); }); n++;
    }
  }
  console.log(name.padEnd(18), id ? `error at contact ${(best * 100).toFixed(1)} cm, startup ${d.startup}, resolved ${s.fighters[by].action.resolved}` : '');
});
sheet.save(opt.out ?? '/tmp/strip.png');
