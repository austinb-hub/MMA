/**
 * Film strip of attack after attack, pressed the way a person does.  Every row one combination, a picture every `--every` ticks.
 *   npx tsx tools/assets/combo.ts "Jab Cross LeadHook" "Cross RearLowKick" --fighters 2,3 --dist 0.95 --every 2 --from 8 --frames 16 --view side --gap 9 --out /tmp/c.png
 * `--mash 0-1:3:1200`: instead of combinations, that many ticks of two mashers (pair:seed:from tick), `--both`: the other man does it too.
 */
import { createMatch, stepMatch } from '../../src/sim';
import { STRIKE_MAP } from '../../src/sim/combat/strikemap';
import type { InputFrame } from '../../src/shared/input';
import { StrikeId } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips } from '../../src/render/body/loadNode';
import { pairOf, rigOf } from '../probe/people';
import { ROSTER } from '../../src/data/roster';
import { masher } from '../probe/masher';
import { BLUE, RED, Sheet, meshOf, orbit, skin } from './soft';
const argv = process.argv.slice(2), rows: string[] = [], opt: Record<string, string> = {}; for (let i = 0; i < argv.length; i++) if (argv[i] === '--both') opt.both = '1'; else if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else rows.push(argv[i]);
const F = pairOf((opt.fighters ?? '0,1').replace(',', '-')), N = +(opt.frames ?? 16), E = +(opt.every ?? 2), from = +(opt.from ?? 6), W = +(opt.w ?? 200), H = +(opt.h ?? 250), gap = +(opt.gap ?? 10), none: InputFrame = { b: 0, mx: 0, mz: 0 };
const A: Record<string, number[]> = { side: [-Math.PI / 2, 0.08, 3.3], other: [Math.PI / 2, 0.08, 3.3], front: [0.35, 0.12, 3.1], back: [Math.PI + 0.35, 0.12, 3.1], three: [-0.9, 0.2, 3.3], top: [-Math.PI / 2, 1.2, 3.6] }, views = (opt.view ?? 'side').split(',');
const button = (n: string): number => { const id = StrikeId[n as keyof typeof StrikeId], e = STRIKE_MAP.find((x) => x.strike === id) ?? STRIKE_MAP.find((x) => x.close === id || x.far === id); if (!e) throw new Error(n); return e.button | e.mods; };
const mash = opt.mash?.split(':'); if (mash) { rows.length = 0; rows.push('mash'); const p = pairOf(mash[0]); F[0] = p[0]; F[1] = p[1]; }
const sheet = new Sheet(N * W, rows.length * views.length * H), clips = nodeClips(), mesh = F.map(meshOf);
rows.forEach((row, y) => {
  const seed = mash ? +mash[1] * 10 + F[0] : 7, s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), an = new MatchAnim([rigOf(F[0]), rigOf(F[1])], F, clips), men = [masher(seed + 1), masher(seed + 77)], list = row.split(' ').filter(Boolean), d = +(opt.dist ?? 1); if (!mash) { s.fighters[0].z = -d / 2; s.fighters[1].z = d / 2; }
  const start = mash ? +mash[2] : from; let k = 0, wait = 0, hold = 0, b = 0, n = 0; for (let t = mash ? 0 : -30; n < N; t++) {
    let inp: [InputFrame, InputFrame] = [none, none]; if (mash) inp = [men[0](), men[1]()]; else if (t >= 0) { if (hold > 0) hold--; else if (b) { b = 0; wait = gap - 3; } else if (wait-- <= 0 && k < list.length) { b = button(list[k++]); hold = 2; } const q = { b, mx: 0, mz: 0 }; inp = [q, opt.both ? q : none]; }
    const p = cloneState(s); stepMatch(s, inp); an.update(p, s, 1, 1 / 60); if (t < start || (t - start) % E) continue;
    const c = [(s.fighters[0].x + s.fighters[1].x) / 2, 0.95, (s.fighters[0].z + s.fighters[1].z) / 2], turn = Math.atan2(s.fighters[1].x - s.fighters[0].x, s.fighters[1].z - s.fighters[0].z), B = [0, 1].map((i) => ({ v: skin(mesh[i], an.pose(i)), m: mesh[i], rgb: i ? RED : BLUE })); views.forEach((w, q) => sheet.tile(n * W, (y * views.length + q) * H, W, H, orbit(c, A[w][0] + turn, A[w][1], A[w][2]), B)); if (opt.log) console.log(n, s.tick, s.fighters.map((f) => `${StrikeId[f.action.strike]}@${f.action.t}/${f.action.startup}/${f.action.recovery}`).join('  ')); n++;
  }
}); sheet.save(opt.out ?? '/tmp/combo.png');
