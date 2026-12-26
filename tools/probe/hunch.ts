/**
 * How far does a hit bend a man forward? Degrees of trunk (hips to shoulders) and drop of the head, most of it within 40 ticks after the blow, against the moment before it.
 *   npx tsx tools/probe/hunch.ts [--ticks 5000] [--pairs 0-1,2-3,4-5,6-7]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, HitResult, MatchPhase, Mode, Region } from '../../src/shared/ids';
import { AHEAD } from '../../src/shared/lag';
import type { SimEvent } from '../../src/shared/state';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';
import { masher } from './masher';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, T = +opt('ticks', '5000');
interface Row { region: string; mag: number; lean: number; drop: number; hurt: boolean; crumple: boolean; own: boolean } const rows: Row[] = [], base: number[] = [];
for (const by of ['cpu', 'mash']) for (const F of opt('pairs', '0-1,2-3,4-5,6-7').split(',').map((p) => p.split('-').map(Number) as [number, number])) {
  const s = createMatch({ seed: 11 + F[0], weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300, striking: true }), c = [createCpu(0, 2, 9), createCpu(1, 2, 10)], m = [masher(3), masher(8)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips()); if (by === 'mash') s.phase = MatchPhase.Fighting;
  const H: { lean: number; y: number }[][] = [[], []], open: { i: number; t: number; row: Row; l0: number; y0: number }[] = [];
  for (let t = 0; t < T && s.phase !== MatchPhase.Over; t++) {
    const p = cloneState(s), ev: SimEvent[] = []; stepMatch(s, by === 'cpu' ? [c[0].think(s), c[1].think(s)] : [m[0](), m[1]()], (e) => ev.push(e)); an.update(p, s, 1, 1 / 60);
    for (const i of [0, 1]) { const q = an.caps(i).by, f = s.fighters[i], hx = (q.pelvis.a[0] + q.pelvis.b[0]) / 2, hy = (q.pelvis.a[1] + q.pelvis.b[1]) / 2, hz = (q.pelvis.a[2] + q.pelvis.b[2]) / 2, sx = (q.shoulders.a[0] + q.shoulders.b[0]) / 2 - hx, sy = (q.shoulders.a[1] + q.shoulders.b[1]) / 2 - hy, sz = (q.shoulders.a[2] + q.shoulders.b[2]) / 2 - hz; H[i].push({ lean: (Math.atan2(sx * Math.sin(f.yaw) + sz * Math.cos(f.yaw), sy) * 180) / Math.PI, y: q.head.a[1] }); if (f.action.kind === ActionKind.None && f.react.t > 60 && !f.headMove && f.mode === Mode.Standing) base.push(H[i][t].lean); }
    for (const e of ev) if (e.type === 'contact' && e.result !== HitResult.Slipped && e.result !== HitResult.Miss && s.fighters[e.victim].mode === Mode.Standing && s.phase === MatchPhase.Fighting) { const f = s.fighters[e.victim]; open.push({ i: e.victim, t: t + AHEAD, row: { region: Region[e.region].replace(/Left|Right/, ''), mag: f.react.mag, lean: 0, drop: 0, hurt: f.body.stunTicks > 0, crumple: f.crumpleT > 0 || f.action.kind === ActionKind.Stunned, own: false }, l0: 0, y0: 0 }); }
    for (let k = open.length; k--; ) { const o = open[k], f = s.fighters[o.i]; if (f.mode !== Mode.Standing) { open.splice(k, 1); continue; } if (t === o.t) { o.l0 = H[o.i][t].lean; o.y0 = H[o.i][t].y; } if (t > o.t) { o.row.lean = Math.max(o.row.lean, H[o.i][t].lean); o.row.drop = Math.max(o.row.drop, o.y0 - H[o.i][t].y); } if (f.action.kind === ActionKind.Strike || f.headMove || f.action.kind === ActionKind.Shoot) o.row.own = true; if (t >= o.t + 40 || o.row.own) { if (t > o.t + 14) rows.push(o.row); open.splice(k, 1); } }
  }
}
const q = (v: number[], x: number): string => { const o = [...v].sort((m, n) => m - n); return (o[Math.min(o.length - 1, Math.floor(x * o.length))] ?? 0).toFixed(0).padStart(4); };
console.log(`stance: trunk leans forward p50 ${q(base, 0.5)} p90 ${q(base, 0.9)} degrees`);
for (const r of ['Head', 'Body', 'Arm', 'Leg']) for (const [lo, hi] of [[0, 0.25], [0.25, 0.5], [0.5, 0.8], [0.8, 9]]) { const v = rows.filter((x) => x.region === r && x.mag >= lo && x.mag < hi); if (v.length) console.log(`${r.padEnd(5)} strength ${lo}-${hi === 9 ? '' : hi}`.padEnd(26), `n ${String(v.length).padStart(4)}  trunk forward p50 ${q(v.map((x) => x.lean), 0.5)} p90 ${q(v.map((x) => x.lean), 0.9)}   over 35 degrees ${((100 * v.filter((x) => x.lean > 35).length) / v.length).toFixed(0).padStart(3)}%   head down p50 ${q(v.map((x) => x.drop * 100), 0.5)} p90 ${q(v.map((x) => x.drop * 100), 0.9)} cm   hurt ${v.filter((x) => x.hurt).length} liver ${v.filter((x) => x.crumple).length}`); }
