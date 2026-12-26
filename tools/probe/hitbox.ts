/**
 * Does what counts agree with what is seen? Whole fights, on the bodies as they are drawn (two ticks later, road.ts), standing only.
 *   air     something landed, but the weapon as drawn came no nearer to him than this
 *   ghost   it is called a miss, but the weapon as drawn touched the part it was thrown at
 *   part    head, body or leg: the part that counts is not one that is touched
 *   early   the weapon had been on him for some ticks before anything happened (+), or got there only afterwards (-)
 *   figure  how far the head and the middle of the trunk of the simulation's man are from the drawn ones
 *   npx tsx tools/probe/hitbox.ts [--by cpu,mash] [--pairs 0-1,2-3,4-5,6-7] [--ticks 5000] [--worst 12]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { STRIKES } from '../../src/sim/combat';
import { strikePoint } from '../../src/sim/combat/body';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, Guard, HeadMove, HitResult, Limb, MatchPhase, Mode, Region, StrikeId, Weapon, Zone } from '../../src/shared/ids';
import { AHEAD } from '../../src/shared/lag';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { MatchAnim } from '../../src/render/anim/match';
import { closest, segSeg } from '../../src/render/anim/collide';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';
import { masher } from './masher';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, BY = opt('by', 'cpu,mash').split(','), PAIRS = opt('pairs', '0-1,2-3,4-5,6-7').split(',').map((p) => p.split('-').map(Number) as [number, number]), T = +opt('ticks', '5000'), W = +opt('worst', '12');
type Cap = { n: string; a: Float64Array; b: Float64Array; r: number }; const HIT = closest(), BACK = 14;
const HEAD = /^(head|neck)$/, BODY = /^(shoulders|chest|belly|pelvis)$/, ARMS = /^(uarm|farm|hand)/, LEGS = /^(thigh|shin|foot)/;
const weapon = (caps: Cap[], strike: number, stance: number): Cap[] => { const d = STRIKES[strike], lead = stance === 0 ? 'L' : 'R', rear = stance === 0 ? 'R' : 'L', s = d.limb === Limb.LeadHand || d.limb === Limb.LeadLeg ? lead : rear, get = (n: string): Cap => caps.find((c) => c.n === n + s)!, end = (c: Cap, k: 'a' | 'b'): Cap => ({ ...c, a: c[k], b: c[k] }); switch (d.weapon) { case Weapon.Fist: return [get('hand')]; case Weapon.Elbow: return [end(get('farm'), 'a'), end(get('uarm'), 'b')]; case Weapon.Knee: return [end(get('shin'), 'a'), end(get('thigh'), 'b')]; case Weapon.Shin: return [get('shin'), get('foot')]; default: return [get('foot')]; } };
const gap = (w: Cap[], v: Cap[]): number => { let m = 9; for (const p of w) for (const q of v) { segSeg(HIT, p.a, p.b, q.a, q.b); m = Math.min(m, HIT.d - p.r - q.r); } return m; };
interface Shot { who: number; strike: number; tick: number; res: number; region: number; stance: number; q: string; aim: number }
const pct = (v: number[], q: number): number => { const o = [...v].sort((x, y) => x - y); return o[Math.min(o.length - 1, Math.floor(q * o.length))] ?? 0; }, P = (n: number, m: number): string => `${((100 * n) / Math.max(1, m)).toFixed(1)}%`, cm = (v: number): string => (v * 100).toFixed(1);
for (const by of BY) {
  const rows: (Shot & { air: number; to: number; touched: string; early: number; pair: string })[] = [], fig: Record<string, { h: number[]; b: number[]; hv: number[][] }> = {};
  for (const F of PAIRS) {
    const seed = 3 + F[0], s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300, striking: a.includes('--striking') }), cpu = [createCpu(0, 2, seed * 3), createCpu(1, 2, seed * 5)], man = [masher(seed), masher(seed + 7)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips()); if (by === 'mash') s.phase = MatchPhase.Fighting;
    const hist: { tick: number; caps: [Cap[], Cap[]] }[] = [], wait: Shot[] = [], old: MatchState[] = [];
    for (let t = 0; t < T && s.phase !== MatchPhase.Over; t++) {
      const p = cloneState(s), ev: SimEvent[] = []; stepMatch(s, by === 'cpu' ? [cpu[0].think(s), cpu[1].think(s)] : [man[0](), man[1]()], (e) => ev.push(e)); an.update(p, s, 1, 1 / 60); old.push(cloneState(s)); if (old.length > AHEAD + 1) old.shift(); const was = old[0];
      const caps = [0, 1].map((i) => { const c = an.caps(i); return c.all.map((q) => ({ n: q.name, a: Float64Array.from(q.a), b: Float64Array.from(q.b), r: q.r })); }) as [Cap[], Cap[]]; hist.push({ tick: s.tick - AHEAD, caps }); if (hist.length > 40) hist.shift();
      if (was.phase === MatchPhase.Fighting && !was.grapple.pos) for (const i of [0, 1]) { const f = was.fighters[i]; if (f.mode !== Mode.Standing) continue; const c = caps[i], mid = (n: string): number[] => { const q = c.find((x) => x.n === n)!; return [0, 1, 2].map((k) => (q.a[k] + q.b[k]) / 2); }, H = strikePoint(was, i, Zone.Head), B = strikePoint(was, i, Zone.Body), h = mid('head'), b = mid('chest'), key = f.body.stunTicks > 0 ? 'hurt' : f.react.t < 30 && f.react.mag > 0.2 ? 'being hit' : f.headMove ? HeadMove[f.headMove] : f.action.kind === ActionKind.Strike ? 'striking' : f.action.kind ? ActionKind[f.action.kind] : f.guard ? `guard ${Guard[f.guard]}` : 'stance', e = fig[key] ??= { h: [], b: [], hv: [] }; const y = f.yaw, dx = h[0] - H.x, dz = h[2] - H.z; e.h.push(Math.hypot(dx, h[1] - H.y, dz)); e.hv.push([dx * Math.sin(y) + dz * Math.cos(y), h[1] - H.y, dx * -Math.cos(y) + dz * Math.sin(y)]); e.b.push(Math.hypot(b[0] - B.x, b[2] - B.z)); }
      for (const e of ev) if (e.type === 'contact' && !s.grapple.pos && !p.grapple.pos && s.fighters[e.victim].mode === Mode.Standing) { const v = s.fighters[e.victim], f = s.fighters[e.who]; wait.push({ who: e.who, strike: e.strike, tick: s.tick, res: e.result, region: e.region, stance: f.stance, aim: STRIKES[e.strike].zone, q: `${v.action.kind === ActionKind.Strike ? 'striking' : ActionKind[v.action.kind]}${v.headMove ? ' ' + HeadMove[v.headMove] : ''}${v.guard ? ' guard' : ''} apart ${Math.hypot(v.x - f.x, v.z - f.z).toFixed(2)}` }); }
      while (wait.length && s.tick - AHEAD >= wait[0].tick + 6) {
        const w = wait.shift()!, d = STRIKES[w.strike], from = w.res === HitResult.Miss || w.res === HitResult.Slipped ? w.tick - d.active - 1 : w.tick - 1, to = w.res === HitResult.Miss || w.res === HitResult.Slipped ? w.tick : w.tick + 2; let air = 9, dt = 0, on = ''; const want = d.zone === Zone.Head ? HEAD : d.zone === Zone.Body ? BODY : LEGS, counts = w.region === Region.Head ? HEAD : w.region === Region.Body ? BODY : w.region >= Region.LeftArm && w.res === HitResult.Blocked ? ARMS : LEGS; let part = 9, first = NaN;
        for (const h of hist) { const L = weapon(h.caps[w.who], w.strike, w.stance), V = h.caps[1 - w.who]; if (h.tick >= from && h.tick <= to) { for (const c of V) { const g = gap(L, [c]); if (g < air) { air = g; on = c.n; } } part = Math.min(part, gap(L, V.filter((c) => (w.res === HitResult.Miss || w.res === HitResult.Slipped ? want : counts).test(c.n)))); } if (Number.isNaN(first) && h.tick >= w.tick - BACK && gap(L, V) < 0.012) first = h.tick; } void dt;
        rows.push({ ...w, air, to: part, touched: on, early: Number.isNaN(first) ? NaN : w.tick - first, pair: F.join('v') });
      }
    }
  }
  const hit = rows.filter((r) => r.res !== HitResult.Miss && r.res !== HitResult.Slipped), miss = rows.filter((r) => r.res === HitResult.Miss || r.res === HitResult.Slipped), airs = hit.filter((r) => r.air > 0.04), ghosts = miss.filter((r) => r.to < 0.005), wrong = hit.filter((r) => r.air <= 0.04 && r.to > 0.06), E = hit.filter((r) => !Number.isNaN(r.early)).map((r) => r.early);
  console.log(`\n=== ${by}: ${hit.length} landed, ${miss.length} missed. Landed on nothing you see (over 4 cm away): ${P(airs.length, hit.length)}, distance p50 ${cm(pct(hit.map((r) => r.air), 0.5))} p90 ${cm(pct(hit.map((r) => r.air), 0.9))} cm. Misses that touch him: ${P(ghosts.length, miss.length)}. Counts for a part it does not touch: ${P(wrong.length, hit.length)}. On him before it counts: p50 ${pct(E, 0.5)} p90 ${pct(E, 0.9)} p10 ${pct(E, 0.1)} ticks, over 3 ticks ${P(E.filter((x) => x > 3).length, E.length)}`);
  const table = (name: string, L: typeof rows, all: typeof rows): void => { const G = new Map<string, number>(); for (const r of L) { const k = StrikeId[r.strike]; G.set(k, (G.get(k) ?? 0) + 1); } console.log(`${name}: ${[...G].sort((x, y) => y[1] - x[1]).slice(0, W).map(([k, n]) => `${k} ${n}/${all.filter((r) => StrikeId[r.strike] === k).length}`).join('  ')}`); };
  table('air', airs, hit); table('ghost', ghosts, miss); table('part', wrong, hit); for (const [n, L] of [['air', airs], ['ghost', ghosts], ['part', wrong]] as const) for (const r of [...L].sort((x, y) => (n === 'ghost' ? x.to - y.to : n === 'air' ? y.air - x.air : y.to - x.to)).slice(0, Math.ceil(W / 2))) console.log(`  ${n} ${StrikeId[r.strike]} ${HitResult[r.res]} ${Region[r.region]} nearest ${cm(r.air)} (${r.touched}), part ${cm(r.to)} ${r.pair} man ${r.who} tick ${r.tick} he: ${r.q}`);
  console.log('figure against picture, cm: head p50 p90 (ahead, up, to his right) | trunk p50 p90'); for (const [k, e] of Object.entries(fig).filter(([, e]) => e.h.length > 100).sort((x, y) => y[1].h.length - x[1].h.length)) console.log(`  ${k.padEnd(14)} ${String(e.h.length).padStart(6)}  ${cm(pct(e.h, 0.5)).padStart(5)} ${cm(pct(e.h, 0.9)).padStart(5)} (${[0, 1, 2].map((q) => cm(pct(e.hv.map((x) => x[q]), 0.5))).join(', ')}) | ${cm(pct(e.b, 0.5))} ${cm(pct(e.b, 0.9))}`);
}
