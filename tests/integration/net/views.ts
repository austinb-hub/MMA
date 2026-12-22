/**
 * What each player actually sees: `npx tsx tests/integration/net/views.ts [fights] [rtt,rtt,...] [loss]`.
 * Two real clients and the real server in virtual time, and the real animation code drawing on both screens (bones, no
 * pixels). Compares the two pictures and the truth at the same simulation tick, and looks for jumps in the drawn bodies.
 */
import type { MatchState, SimEvent } from '../../../src/shared/state';
import { HitResult, MatchPhase, Mode } from '../../../src/shared/ids';
import { createCpu } from '../../../src/sim/ai';
import { cloneState } from '../../../src/shared/stateCodec';
import { MatchAnim } from '../../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../../src/render/body/loadNode';
import { Machine, World, net, startFight, type NetProfile } from './world';

export const JOINTS = ['head', 'hips', 'handL', 'handR', 'footL', 'footR'] as const;
export const pct = (a: number[], p: number): number => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0);
const DEFENDED = new Set<number>([HitResult.Blocked, HitResult.Parried, HitResult.Checked, HitResult.Slipped, HitResult.Miss, HitResult.Caught]);

/** One picture: when it belongs to, where twelve joints are, and the state it was drawn from. */
interface Shot { at: number; ms: number; j: Float64Array }
export interface Seen { x: number[]; z: number[]; strike: number[]; kind: number[]; t: number[]; mode: number[]; pos: number; top: number; move: number; p: number; sub: number; phase: number }
const seen = (s: MatchState): Seen => ({ x: s.fighters.map((f) => f.x), z: s.fighters.map((f) => f.z), strike: s.fighters.map((f) => f.action.strike), kind: s.fighters.map((f) => f.action.kind), t: s.fighters.map((f) => f.action.t), mode: s.fighters.map((f) => f.mode), pos: s.grapple.pos, top: s.grapple.top, move: s.grapple.move, p: s.grapple.move && s.grapple.mdur ? s.grapple.mt / s.grapple.mdur : 0, sub: s.grapple.sub.stage, phase: s.phase });

export interface Watch {
  /** cm between the drawn fighter and the true one at the same tick: [own fighter, opponent]. */
  root: [number[], number[]];
  /** cm between the two screens, worst of twelve joints, same tick. */
  screens: number[]; byJoint: number[][];
  /** Share of ticks at which a fighter was doing something else than in truth. */
  action: [number, number]; grapple: number; progress: number[]; ticks: number;
  /** Worst frame-to-frame travel of hips and head while the fight is on, cm, on screens and in an offline replay of the truth. */
  step: number[]; stepTrue: number[];
  /** The same for all twelve joints while they are tied up or on the floor: takedowns, transitions, submissions. */
  tied: number[]; tiedTrue: number[];
  /** Contacts in truth, those shown with another result, defended on the defender's screen and overturned, never shown before confirmation. */
  contacts: number; otherResult: number; overturned: number; phantom: Record<string, number>; heard: Record<string, number>;
  /** Ticks between a true knockdown and the moment each screen began to show it. */
  fall: number[];
  corrections: number[];
}
export const newWatch = (): Watch => ({ root: [[], []], screens: [], byJoint: JOINTS.map(() => []), action: [0, 0], grapple: 0, progress: [], ticks: 0, step: [], stepTrue: [], tied: [], tiedTrue: [], contacts: 0, otherResult: 0, overturned: 0, phantom: {}, heard: {}, fall: [], corrections: [] });

/** Set to a number of cm to have every larger trunk step printed with what the screen showed around it. */
const TRACE = Number(process.env.TRACE ?? 0);
function note(into: number[], k: 0 | 1, t: number, views: [Map<number, Seen>, Map<number, Seen>], truth: Map<number, Seen>, cm: number): void {
  into.push(cm);
  if (TRACE && cm > TRACE) { const d = (s: Seen | undefined): string => (s ? `mode ${s.mode} kind ${s.kind} strike ${s.strike} pos ${s.pos} move ${s.move} top ${s.top} sub ${s.sub} p ${s.p.toFixed(2)}` : '-'); console.log(`    ${cm.toFixed(0)} cm, screen ${k}, tick ${t}\n      before ${d(views[k].get(t - 1) ?? views[k].get(t - 2))}\n      after  ${d(views[k].get(t))}\n      truth  ${d(truth.get(t))}`); }
}

export async function watch(p: NetProfile, pb: NetProfile, seed: number, F: [number, number], out: Watch, o: { seconds?: number; fps?: [number, number]; draw?: boolean } = {}): Promise<void> {
  const w = new World(seed), a = new Machine(w, p, 'Anna'), b = new Machine(w, pb, 'Benno'), M = [a, b] as const;
  if (o.fps) { a.fps = o.fps[0]; b.fps = o.fps[1]; }
  const code = await startFight(w, a, b, { roundSeconds: o.seconds ?? 45, weightClass: F[0] > 3 ? 1 : 0, fighters: F });
  const host = w.server.rooms.get(code)!.match!, S = [a.session!, b.session!] as const;
  const cpu = [createCpu(0, 3, seed * 2 + 11), createCpu(1, 3, seed * 2 + 12)];
  a.sample = () => cpu[0].think(S[0].rb.pred); b.sample = () => cpu[1].think(S[1].rb.pred);
  const truth = new Map<number, Seen>(), events: SimEvent[] = [], states: MatchState[] = [];
  host.tap = (e) => events.push(structuredClone(e));
  // Every tick of the truth, also when the server runs several at once.
  const step = (host as unknown as { step(n: number): void }).step.bind(host); (host as unknown as { step(n: number): void }).step = (n) => { step(n); truth.set(host.tick, seen(host.state)); if (o.draw !== false) states.push(cloneState(host.state)); };
  const clips = nodeClips(), anim = (): MatchAnim => new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips);
  const joints = (an: MatchAnim): Float64Array => { const r = new Float64Array(36); let n = 0; for (let i = 0; i < 2; i++) { const ps = an.pose(i); for (const k of JOINTS) { const q = ps.P[ps.rig.id[k]]; r[n++] = q[0]; r[n++] = q[1]; r[n++] = q[2]; } } return r; };
  const shots: [Shot[], Shot[]] = [[], []], views: [Map<number, Seen>, Map<number, Seen>] = [new Map(), new Map()], said: [SimEvent[], SimEvent[]] = [[], []];
  for (const k of [0, 1] as const) {
    const an = o.draw === false ? null : anim(), s = S[k]; let at = w.now;
    const spy = s.ledger.predicted.bind(s.ledger); s.ledger.predicted = (e, now) => { if (e.type === 'contact') said[k].push(structuredClone(e)); spy(e, now); };
    M[k].onFrame = () => {
      const v = s.view(), dt = Math.min(0.1, (w.now - at) / 1000); at = w.now;
      if (!s.rb.predTick || s.disposed) return;
      views[k].set(s.rb.predTick, seen(v.curr));
      if (an) { an.update(v.prev, v.curr, v.alpha, dt); shots[k].push({ at: s.rb.predTick - 1 + v.alpha, ms: w.now, j: joints(an) }); }
    };
  }
  await w.until(() => host.ended, 600000, 'end'); await w.run(500);
  const span = host.tick - 60;
  // -------- state on screen against truth
  for (let t = 30; t < span; t++) {
    const T = truth.get(t); if (!T) continue;
    for (const k of [0, 1] as const) {
      const V = views[k].get(t); if (!V) continue; out.ticks++;
      for (const i of [0, 1] as const) { const mine = i === k ? 0 : 1; out.root[mine].push(100 * Math.hypot(V.x[i] - T.x[i], V.z[i] - T.z[i])); if (V.strike[i] !== T.strike[i] || V.kind[i] !== T.kind[i]) out.action[mine]++; }
      if (V.pos !== T.pos || V.top !== T.top || V.move !== T.move) out.grapple++; else if (T.move) out.progress.push(Math.abs(V.p - T.p));
    }
  }
  // -------- the two pictures against each other
  const lerpAt = (L: Shot[], n: { i: number }, t: number): Float64Array | null => { while (n.i < L.length - 2 && L[n.i + 1].at < t) n.i++; const x = L[n.i], y = L[n.i + 1]; if (!y || x.at > t || y.at < t || y.at - x.at > 3) return null; const u = y.at > x.at ? (t - x.at) / (y.at - x.at) : 0; return x.j.map((v, q) => v + (y.j[q] - v) * u); };
  const dist = (x: Float64Array, y: Float64Array, q: number): number => 100 * Math.hypot(x[q] - y[q], x[q + 1] - y[q + 1], x[q + 2] - y[q + 2]);
  if (o.draw !== false) {
    const ia = { i: 0 }, ib = { i: 0 };
    for (let t = 30; t < span; t++) { const x = lerpAt(shots[0], ia, t), y = lerpAt(shots[1], ib, t); if (x && y) { let worst = 0; for (let q = 0; q < 36; q += 3) { const d = dist(x, y, q); worst = Math.max(worst, d); out.byJoint[(q / 3) % 6].push(d); } out.screens.push(worst); } }
    const trunk = [0, 3, 18, 21], fighting = (t: number): boolean => truth.get(t)?.phase === MatchPhase.Fighting && truth.get(t - 2)?.phase === MatchPhase.Fighting;
    const all = Array.from({ length: 12 }, (_, q) => q * 3), tied = (t: number): boolean => fighting(t) && !!truth.get(t)?.pos;
    for (const L of shots) for (let i = 31; i < L.length; i++) if (tied(Math.ceil(L[i].at))) note(out.tied, L === shots[0] ? 0 : 1, Math.ceil(L[i].at), views, truth, Math.max(...all.map((q) => dist(L[i].j, L[i - 1].j, q))) / Math.max(1, (L[i].ms - L[i - 1].ms) * 0.06));
    for (const L of shots) for (let i = 31; i < L.length; i++) if (fighting(Math.ceil(L[i].at))) note(out.step, L === shots[0] ? 0 : 1, Math.ceil(L[i].at), views, truth,Math.max(...trunk.map((q) => dist(L[i].j, L[i - 1].j, q))) / Math.max(1, (L[i].ms - L[i - 1].ms) * 0.06));
    const an = anim(); let was: Float64Array | null = null; states.forEach((s, i) => { if (!i) return; an.update(states[i - 1], s, 1, 1 / 60); const j = joints(an); if (was && i > 30 && fighting(s.tick)) { const w0 = was; out.stepTrue.push(Math.max(...trunk.map((q) => dist(j, w0, q)))); if (tied(s.tick)) out.tiedTrue.push(Math.max(...all.map((q) => dist(j, w0, q)))); } was = j; });
  }
  // -------- blows and falls
  for (const e of events) if (e.type === 'contact') {
    out.contacts++;
    for (const k of [0, 1] as const) {
      // Every prediction of this blow, in the order the screen made them; the first is what was seen and heard.
      const first = said[k].find((x) => x.type === 'contact' && x.who === e.who && x.strike === e.strike && Math.abs(x.tick - e.tick) <= 12);
      if (first?.type !== 'contact' || first.result === e.result) continue;
      out.otherResult++; if (k === e.victim && DEFENDED.has(first.result) && !DEFENDED.has(e.result)) out.overturned++;
    }
  } else if (e.type === 'knockdown') for (const k of [0, 1] as const) for (let t = e.tick; t < e.tick + 120; t++) if ([0, 1].some((i) => { const m = views[k].get(t)?.mode[i]; return m === Mode.KnockedDown || m === Mode.Unconscious; })) { out.fall.push(t - e.tick); break; }
  for (const s of S) { out.corrections.push(...s.corrections.map((c) => c * 100)); for (const [n, src] of [['phantom', s.ledger.phantomsBy], ['heard', s.ledger.deliveredBy]] as const) for (const [t, c] of Object.entries(src)) out[n][t] = (out[n][t] ?? 0) + c; }
  a.kill(); b.kill();
}

if (process.argv[1]?.endsWith('views.ts')) {
  const fights = Number(process.argv[2] ?? 4), rtts = (process.argv[3] ?? '30,80,150,250').split(',').map(Number), loss = Number(process.argv[4] ?? 0.02), f = (n: number, k = 1): string => n.toFixed(k);
  console.log('| RTT | own / opponent root off truth p95 cm | screens apart p50/p95/max cm | doing something else: own / opponent | grapple differs | progress off p95 | trunk step p99/p99.9/max cm (truth) | contacts | other result | defence overturned | fall shown after ticks p50/max | corrections p95/max cm | false sounds |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rtts) {
    const W = newWatch(); for (let g = 0; g < fights; g++) { const h = (g & 1) * 4; await watch(net(r, loss), net(r, loss), 900 + g, [h + (g % 4), h + ((g + 1) % 4)], W); }
    const big = W.corrections.filter((c) => c > 1), sum = (o: Record<string, number>): number => Object.values(o).reduce((x, y) => x + y, 0), pc = (n: number, d: number): string => `${f((100 * n) / Math.max(1, d))}%`;
    console.log(`| ${r} | ${f(pct(W.root[0], 0.95))} / ${f(pct(W.root[1], 0.95))} | ${f(pct(W.screens, 0.5))}/${f(pct(W.screens, 0.95))}/${f(pct(W.screens, 1))} | ${pc(W.action[0], W.ticks)} / ${pc(W.action[1], W.ticks)} | ${pc(W.grapple, W.ticks)} | ${f(100 * pct(W.progress, 0.95))}% | ${f(pct(W.step, 0.99))}/${f(pct(W.step, 0.999))}/${f(pct(W.step, 1))} (${f(pct(W.stepTrue, 0.99))}/${f(pct(W.stepTrue, 0.999))}/${f(pct(W.stepTrue, 1))}) | ${W.contacts} | ${pc(W.otherResult, W.contacts * 2)} | ${pc(W.overturned, W.contacts)} | ${pct(W.fall, 0.5)}/${pct(W.fall, 1)} | ${f(pct(big, 0.95))}/${f(pct(big, 1))} | ${pc(sum(W.phantom), sum(W.heard))} |`);
    console.log(`  screens apart by joint p50/p95: ${JOINTS.map((j, i) => `${j} ${f(pct(W.byJoint[i], 0.5))}/${f(pct(W.byJoint[i], 0.95))}`).join(', ')}`);
    console.log(`  grappling, any joint, step p99/p99.9/max cm: ${[0.99, 0.999, 1].map((q) => f(pct(W.tied, q))).join('/')} (truth ${[0.99, 0.999, 1].map((q) => f(pct(W.tiedTrue, q))).join('/')})`);
    console.log(`  false by kind: ${Object.entries(W.phantom).map(([k, n]) => `${k} ${n}/${W.heard[k]}`).join(', ')}`);
  }
}
