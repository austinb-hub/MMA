/**
 * Every grappling situation in the game, played through stepMatch and the real animator, measured every tick.
 *   npx tsx tools/grapple-audit.ts [moves|fails|subs|strikes|entries|holds|all] [--pairs all|quick|2-0,5-7] [--only text] [--top 12] [--json file]
 * Cases: every edge x role x start side x end side; every edge driven to 62% and pushed back; every submission to the tap and to the
 * escape; every strike button in every position; every entry from standing; every position held. Each on every pairing asked for.
 * Measured, worst value per case (tick and place it happened are kept):
 *   arm, leg   degrees a segment (upper arm, forearm, thigh, shin) turns in one tick, seen from the trunk: what the eye reads as a snap
 *   roll       degrees any limb joint turns in one tick, turning about its own axis included: skin twisting on the spot
 *   trunk      degrees hips, spine, chest, neck or head turn in one tick
 *   hip        cm the hips travel in one tick
 *   torso      cm torso inside torso      limb  cm a limb is inside the other man's torso       cross  cm limb inside limb
 *   floor      cm anything is under the canvas
 *   grip       cm between a palm and what it is holding, at rest or in the last fifth of a move
 *   float      cm of air under a man who ought to be lying, kneeling or standing on something
 *   root       cm between where the simulation has him and where he is drawn
 *   short      cm between the striking surface and the skin it is aimed at when a blow lands
 *   jump       cm a hand, foot or head travels in one tick in the world
 *   deep       ticks of the case in which a limb is over 9 cm, or a trunk over 8 cm, inside the other man's trunk
 *   face       degrees a man looks away from the other half a second after they come apart
 */
import { writeFileSync } from 'node:fs';
import { createMatch, stepMatch } from '../src/sim';
import { Btn, type InputFrame } from '../src/shared/input';
import type { MatchState } from '../src/shared/state';
import { ActionKind, MatchPhase, Mode, Move, Pos, StrikeId, Sub, SubStage } from '../src/shared/ids';
import { cloneState } from '../src/shared/stateCodec';
import { ROSTER, WEIGHT_CLASSES } from '../src/data/roster';
import { By, EDGES, MOVE_DEFS, POSITIONS, isGuard, type Edge } from '../src/sim/grapple/graph';
import { SUB_ENTRIES } from '../src/sim/grapple/subTable';
import { placeInPosition, tryEnterGrapple, type GrappleEntry, placeSubmission } from '../src/sim/grapple';
import { startSub } from '../src/sim/grapple/subs';
import { MatchAnim } from '../src/render/anim/match';
import { nodeClips, nodeRig } from '../src/render/body/loadNode';
import { closest, segSeg } from '../src/render/anim/collide';
import { q4, qrel, qrotInv, v3, vsub } from '../src/render/core/q';
import type { BodySolver } from '../src/render/anim/solver';
import type { Hold } from '../src/render/anim/pair';

export const METRICS = ['arm', 'leg', 'roll', 'trunk', 'hip', 'torso', 'limb', 'cross', 'floor', 'grip', 'float', 'root', 'face', 'short', 'jump', 'deep'] as const;
export type Metric = (typeof METRICS)[number];
/** What is worth looking at: a value over this is counted as a fault. */
export const LIMIT: Record<Metric, number> = { arm: 40, leg: 32, roll: 60, trunk: 14, hip: 8, torso: 8, limb: 9, cross: 6, floor: 3, grip: 6, float: 7, root: 30, face: 25, short: 5, jump: 26, deep: 6 };
export interface Worst { v: number; at: string }
export interface Result { name: string; pair: string; m: Record<Metric, Worst> }
const DEG = 180 / Math.PI, hit = closest(), Q = q4(), V = v3(), U = v3();
const IDLE: InputFrame = { b: 0, mx: 0, mz: 0 };

export class Rig2 {
  readonly an: MatchAnim; s: MatchState; private prev: { q: Float64Array; d: number[][]; hip: number[]; pt: number[][] }[] = []; private deepN = 0; m!: Record<Metric, Worst>;
  constructor(readonly a: number, readonly b: number) { this.an = new MatchAnim([nodeRig(a), nodeRig(b)], [a, b], nodeClips()); this.s = this.fresh(1); this.clear(); }
  clear(): void { this.m = Object.fromEntries(METRICS.map((k) => [k, { v: 0, at: '' }])) as Record<Metric, Worst>; this.prev = []; this.deepN = 0; }
  fresh(seed: number, gap = 0.9): MatchState {
    const s = createMatch({ seed, weightClass: ROSTER[this.a].weightClass, fighters: [this.a, this.b], rounds: 3, roundSeconds: 300 }), [p, q] = s.fighters;
    s.phase = MatchPhase.Fighting; s.phaseT = 0; p.mode = q.mode = Mode.Standing; p.x = q.x = 0; p.z = -gap / 2; q.z = gap / 2; p.yaw = 0; q.yaw = Math.PI; return s;
  }
  /** One tick of the fight, drawn. Nobody tires or gets hurt: this is about bodies. */
  tick(inp: [InputFrame, InputFrame], measure = true, tag = ''): void {
    const p = cloneState(this.s); stepMatch(this.s, inp); for (const f of this.s.fighters) { f.stamina = f.staminaMax = 1; Object.assign(f.body, { head: 0, body: 0, stun: 0, stunTicks: 0, trauma: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 }); }
    this.an.update(p, this.s, 1, 1 / 60); this.look(measure, tag);
  }
  private put(k: Metric, v: number, at: string): void { if (v > this.m[k].v) this.m[k] = { v, at }; }
  private look(measure: boolean, tag: string): void {
    const s = this.s, g = s.grapple, p = g.move ? g.mt / Math.max(1, g.mdur) : 0, where = `${tag}${g.move ? `p${p.toFixed(2)}` : g.pos ? (g.sub.id ? `sub${g.sub.stage}` : `hold${g.t}`) : 'free'}`, S = this.an.f.map((f) => f.solver);
    for (let i = 0; i < 2; i++) {
      const o = S[i], P = o.pose, rig = o.rig, id = rig.id, n = rig.n, L = new Float64Array(n * 4), who = `${i === g.top ? 'top' : 'bot'}`;
      for (let b = 0; b < n; b++) { const pa = rig.parent[b]; if (pa < 0) L.set(P.W[b], b * 4); else { qrel(Q, P.W[pa], P.W[b]); L.set(Q, b * 4); } }
      const dirs: number[][] = []; for (let l = 0; l < 4; l++) { const d = l < 2 ? rig.arm[l] : rig.leg[l - 2], base = P.W[l < 2 ? id.upper : id.hips]; for (const [x, y] of [[d.root, d.mid], [d.mid, d.end]]) { vsub(V, P.P[y], P.P[x]); qrotInv(U, base, V); const h = Math.hypot(U[0], U[1], U[2]) || 1; dirs.push([U[0] / h, U[1] / h, U[2] / h]); } }
      const hip = [P.P[0][0], P.P[0][1], P.P[0][2]], pt = [id.handL, id.handR, id.footL, id.footR, id.head].map((b) => [P.P[b][0], P.P[b][1], P.P[b][2]]), old = this.prev[i];
      if (old && measure) {
        for (let k = 0; k < 8; k++) { const a = dirs[k], b = old.d[k], c = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])); this.put(k < 4 ? 'arm' : 'leg', Math.acos(c) * DEG, `${who} ${['uarmL', 'farmL', 'uarmR', 'farmR', 'thighL', 'shinL', 'thighR', 'shinR'][k]} ${where}`); }
        for (let b = 0; b < n; b++) { const nm = rig.names[b]; if (/^f\d|^eye|jaw|T[LR]$|delt|glute|toe/.test(nm)) continue; const k = b * 4, d = Math.abs(L[k] * old.q[k] + L[k + 1] * old.q[k + 1] + L[k + 2] * old.q[k + 2] + L[k + 3] * old.q[k + 3]), a = 2 * Math.acos(Math.min(1, d)) * DEG; this.put(/arm|hand|clav|thigh|shin|foot/.test(nm) ? 'roll' : 'trunk', a, `${who} ${nm} ${where}`); }
        pt.forEach((q, k) => this.put('jump', Math.hypot(q[0] - old.pt[k][0], q[1] - old.pt[k][1], q[2] - old.pt[k][2]) * 100, `${who} ${['handL', 'handR', 'footL', 'footR', 'head'][k]} ${where}`));
        this.put('hip', Math.hypot(hip[0] - old.hip[0], hip[1] - old.hip[1], hip[2] - old.hip[2]) * 100, `${who} ${where}`);
      }
      this.prev[i] = { q: L, d: dirs, hip, pt }; if (!measure) continue;
      let low = 9; for (const c of o.caps.all) { const y = Math.min(c.a[1], c.b[1]) - c.r; low = Math.min(low, y); this.put('floor', -y * 100, `${who} ${c.name} ${where}`); }
      const f = s.fighters[i]; if (g.pos) this.put('root', Math.hypot(hip[0] - f.x, hip[2] - f.z) * 100, `${who} ${where}`);
      if (g.pos && !g.move && g.t > 20) this.support(i, S, `${who} ${where}`, low);
      if (g.pos && (!g.move || p > 0.8 || p < 0.1) && f.action.kind === 0) this.grips(i, S, `${who} ${where}`);
    }
    if (measure && g.pos) for (let i = 0; i < 2; i++) { const a = s.fighters[i].action; if (a.kind === ActionKind.Strike && a.t === a.startup) this.put('short', this.an.f[i].weaponError * 100, `${i === g.top ? 'top' : 'bot'} ${StrikeId[a.strike]} ${where}`); }
    if (measure) {
      const t0 = this.m.torso.v, l0 = this.m.limb.v; this.m.torso.v = 0; this.m.limb.v = 0; const ta = this.m.torso.at, la = this.m.limb.at;
      for (const a of S[0].caps.torso) for (const b of S[1].caps.torso) { if (a.name === 'neck' || b.name === 'neck') continue; segSeg(hit, a.a, a.b, b.a, b.b); this.put('torso', (a.r + b.r - hit.d) * 100, `${a.name}/${b.name} ${where}`); }
      for (let i = 0; i < 2; i++) for (const a of [...S[i].caps.legs, ...S[i].caps.arms]) { for (const b of S[1 - i].caps.torso) { if (b.name === 'neck') continue; segSeg(hit, a.a, a.b, b.a, b.b); this.put('limb', (a.r + b.r - hit.d) * 100, `${i === g.top ? 'top' : 'bot'} ${a.name} in ${b.name} ${where}`); } if (i === 0) for (const b of [...S[1].caps.legs, ...S[1].caps.arms]) { segSeg(hit, a.a, a.b, b.a, b.b); this.put('cross', (a.r + b.r - hit.d) * 100, `f0 ${a.name}/f1 ${b.name} ${where}`); } }
      if (this.m.torso.v > 8 || this.m.limb.v > 9) this.put('deep', ++this.deepN, `${this.m.torso.v > 8 ? this.m.torso.at : this.m.limb.at}`); if (t0 >= this.m.torso.v) this.m.torso = { v: t0, at: ta }; if (l0 >= this.m.limb.v) this.m.limb = { v: l0, at: la };
    }
  }
  /** Air between a settled man and whatever holds him up: canvas or the other body. */
  private support(i: number, S: BodySolver[], at: string, low: number): void {
    const torsoLow = Math.min(...S[i].caps.torso.filter((c) => c.name !== 'neck').map((c) => Math.min(c.a[1], c.b[1]) - c.r)); let touch = 9;
    for (const a of S[i].caps.all) for (const b of S[1 - i].caps.all) { segSeg(hit, a.a, a.b, b.a, b.b); touch = Math.min(touch, hit.d - a.r - b.r); }
    const g = this.s.grapple, lying = i !== g.top && [Pos.FullGuard, Pos.ClosedGuard, Pos.HalfGuard, Pos.SideControl, Pos.NorthSouth, Pos.KneeOnBelly, Pos.Mount, Pos.BackMount, Pos.OpenGuardStanding].includes(g.pos);
    this.put('float', (lying ? torsoLow : Math.min(low, touch)) * 100, at); if (g.pos) this.put('float', touch * 100, `${at} apart`);
  }
  private grips(i: number, S: BodySolver[], at: string): void {
    // the player keeps its two ends private; reading them here beats widening its interface for a tool
    const pp = (this.an as unknown as { pair: { pp: { u: number; wa: { hold: Hold[] }[]; wb: { hold: Hold[] }[] } } }).pair.pp, H = (pp.u > 0.9 ? pp.wb : pp.wa)[i].hold; if (pp.u > 0.1 && pp.u < 0.9) return;
    for (let l = 0; l < 2; l++) { const h = H[l]; if (h.who !== 2 || h.raw) continue; const o = S[1 - i], an = o.rig.anchors[h.anchor]; for (let k = 0; k < 3; k++) V[k] = an.off[k] + h.off[k]; o.pose.point(U, an.bone, V); S[i].pose.point(V, S[i].rig.arm[l].end, S[i].rig.palmPoint[l]); this.put('grip', Math.hypot(U[0] - V[0], U[1] - V[1], U[2] - V[2]) * 100, `${at} hand${l ? 'R' : 'L'} on ${h.anchor}`); }
  }
}
/** The same thing beginMove does, for any edge including the automatic ones. */
export function begin(s: MatchState, e: Edge, mover: number, toSide: number): void {
  const g = s.grapple; g.move = e.move; g.mover = mover; g.to = e.to; g.toTop = e.moverTop ? mover : 1 - mover; g.toSide = toSide; g.mt = 0; g.hold = 0; g.success = -1; g.burst = 0; g.entry = 0; g.edge = 1.2; g.contest = 0.54; g.driveV = 0;
  g.mdur = Math.max(8, Math.round(MOVE_DEFS[e.move].dur * WEIGHT_CLASSES[s.weightClass].grappleTime));
}
export const edgeName = (e: Edge): string => `${Pos[e.from]}>${Move[e.move]}>${Pos[e.to]}`;
export const settle = (r: Rig2, pos: Pos, top: number, side: number, n = 24): void => { r.s = r.fresh(1); placeInPosition(r.s, pos, top, { side }); (r.an as unknown as { pair: { rest(): void } }).pair.rest(); /* nothing carries over from the last case */ r.an.f.forEach((f) => { f.reset(); f.solver.forget(); }); r.clear(); for (let t = 0; t < n; t++) r.tick([IDLE, IDLE], false); };

type Case = { name: string; run: (r: Rig2) => void };
export function cases(kind: string): Case[] {
  const out: Case[] = [];
  if (kind === 'moves' || kind === 'fails') for (const e of EDGES) {
    if (e.from === Pos.None || e.move === Move.KnockdownFollow || (e.i >= 0 && e.label === 'Tie up') || (e.from === e.to && [Move.EnterThai, Move.ShootDouble, Move.ShootSingle].includes(e.move))) continue;
    for (const role of e.by === By.Either ? [0, 1] : [e.by]) for (const side of [0, 1]) for (const to of e.pick && kind === 'moves' ? [side, 1 - side] : [side]) out.push({ name: `${edgeName(e)} ${role ? 'bot' : 'top'} s${side}${to}`, run: (r) => {
      settle(r, e.from, 0, side); const who = role === 0 ? 0 : 1; begin(r.s, e, who, to); const g = r.s.grapple; let back = false;
      for (let t = 0; t < 260 && g.move === e.move; t++) { if (kind === 'fails') { if (g.mt > g.mdur * 0.62) back = true; g.edge = back ? -1.5 : 1.2; if (back) { g.success = -1; g.contest = -0.7; } } r.tick([IDLE, IDLE]); }
      for (let t = 0; t < 34; t++) { r.tick([IDLE, IDLE]); }
      if (r.s.grapple.pos === Pos.None) for (let i = 0; i < 2; i++) { const f = r.s.fighters[i], o = r.s.fighters[1 - i], P = r.an.f[i].pose, q = P.W[0], fx = 2 * (q[0] * q[2] + q[3] * q[1]), fz = 1 - 2 * (q[0] * q[0] + q[1] * q[1]), d = Math.abs(((Math.atan2(fx, fz) - Math.atan2(o.x - f.x, o.z - f.z)) * DEG + 540) % 360 - 180); r.m.face = d - 55 > r.m.face.v ? { v: d - 55, at: `f${i}` } : r.m.face; }
    } });
  }
  if (kind === 'subs') for (const u of SUB_ENTRIES) for (const side of [0, 1]) for (const end of ['tap', 'escape', 'early']) out.push({ name: `${Sub[u.sub]}@${Pos[u.pos]} ${u.role ? 'bot' : 'top'} s${side} ${end}`, run: (r) => {
    settle(r, u.pos, 0, side); const A = u.role === 0 ? 0 : 1, g = r.s.grapple; startSub(r.s, A, u, 0.6, () => {}); g.edge = 0.6;
    for (let t = 0; t < 620 && (g.sub.id || g.move) && r.s.fighters[1 - A].mode === Mode.Grappling; t++) {
      const inp: [InputFrame, InputFrame] = [IDLE, IDLE]; if (end !== 'early' || t < 30) inp[A] = { b: Btn.Sub, mx: Math.round(-127 * Math.max(-1, Math.min(1, g.wx * 4))), mz: Math.round(-127 * Math.max(-1, Math.min(1, g.wz * 4))) }; if (end === 'early' && t === 30) g.sub.defense = 1; if (end === 'escape' && g.sub.stage >= SubStage.Locked && g.sub.t > 50) g.sub.defense = 1.1 /* more than the leak of one tick */; r.tick(inp);
    }
    for (let t = 0; t < (end === 'tap' ? 130 : 45); t++) r.tick([IDLE, IDLE]);
  } });
  if (kind === 'strikes') for (const p of POSITIONS) { if (!p.id) continue; const seen = new Set<string>(); for (const role of [0, 1]) if (role ? p.strikes.bottom : p.strikes.top) for (const [bn, b] of KEYS) for (const press of [1, 0]) for (const side of [0, 1]) out.push({ name: `${bn}@${p.name.replace(/ /g, '')} ${role ? 'bot' : 'top'} s${side} ${press ? 'heavy' : 'postured'}`, run: (r) => {
    settle(r, p.id, 0, side); const g = r.s.grapple, A = role; g.pressure = press; g.posture = role ? 0 : -0.5; for (let t = 0; t < 30; t++) { g.pressure = press; r.tick([IDLE, IDLE], false); } let id = 0;
    for (let t = 0; t < 66; t++) { const inp: [InputFrame, InputFrame] = [IDLE, IDLE]; if (t === 1 || t === 30) inp[A] = { b, mx: 0, mz: 0 }; g.pressure = press; g.posture = Math.min(g.posture, -0.4); r.tick(inp); id = id || r.s.fighters[A].action.strike; } if (!id) r.clear(); void seen;
  } }); }
  if (kind === 'entries') for (const e of ['tieUp', 'shootDouble', 'shootSingle', 'caughtKick', 'thaiPlum', 'guillotinePull'] as GrappleEntry[]) for (const who of [0, 1]) for (const gap of [0.75, 1.0, 1.5]) for (const off of [0, 0.6]) for (const st of [0, 1, 2, 3]) out.push({ name: `${e} by ${who} at ${gap} off${off} stance${st}`, run: (r) => {
    r.s = r.fresh(3, gap); r.s.fighters[0].stance = st & 1; r.s.fighters[1].stance = st >> 1; r.s.fighters[1 - who].yaw += off; r.an.f.forEach((f) => { f.reset(); f.solver.forget(); }); r.clear(); for (let t = 0; t < 10; t++) r.tick([IDLE, IDLE], false);
    if (!tryEnterGrapple(r.s, who, e, () => {})) { r.clear(); return; } r.s.grapple.edge = 1.2; for (let t = 0; t < 110; t++) { if (r.s.grapple.move) r.s.grapple.edge = 1.2; r.tick([IDLE, IDLE]); }
  } });
  if (kind === 'holds') for (const p of POSITIONS) if (p.id && !p.limit) for (const side of [0, 1]) for (const [n, pr, po] of [['heavy', 1, -0.9], ['light', 0, 0.9], ['mid', 0.5, 0]] as const) out.push({ name: `hold ${Pos[p.id]} s${side} ${n}`, run: (r) => { settle(r, p.id, 0, side); const g = r.s.grapple; for (let t = 0; t < 90; t++) { g.pressure = pr; g.posture = po; r.tick([IDLE, IDLE]); } } });
  if (kind === 'bells') for (const p of POSITIONS) if (p.id) for (const side of [0, 1]) for (const during of ['still', ...(p.id === Pos.BodyLock ? ['takedown early', 'takedown late'] : []), ...(p.id === Pos.BackControl ? ['choke'] : [])]) out.push({ name: `bell ${Pos[p.id]} s${side} ${during}`, run: (r) => {
    settle(r, p.id, 0, side); const e = EDGES.find((q) => q.from === Pos.BodyLock && q.move === Move.BodyLockTakedown); if (during.startsWith('takedown') && e) { begin(r.s, e, 0, side); for (let t = 0; t < (during.endsWith('late') ? 200 : 12) && r.s.grapple.mt < r.s.grapple.mdur * 0.6; t++) { r.s.grapple.edge = 1.2; r.tick([IDLE, IDLE]); } } else if (during === 'choke') placeSubmission(r.s, Sub.RearNakedChoke, 0, () => {});
    r.s.clock = 1; for (let t = 0; t < 230; t++) r.tick([IDLE, IDLE]);
  } });
  return out;
}
const KEYS: [string, number][] = [['punchR', Btn.RearPunch], ['punchL', Btn.LeadPunch], ['elbowR', Btn.RearPunch | Btn.Mod], ['elbowL', Btn.LeadPunch | Btn.Mod], ['bodyR', Btn.RearPunch | Btn.Body], ['bodyL', Btn.LeadPunch | Btn.Body], ['kickR', Btn.RearKick], ['kickL', Btn.LeadKick], ['stomp', Btn.LeadKick | Btn.Body], ['powerKick', Btn.RearKick | Btn.Power]];
void isGuard;
export function pairsOf(spec: string): [number, number][] {
  if (spec === 'quick') return [[2, 0], [1, 3], [7, 5], [5, 7]]; const all: [number, number][] = []; for (const w of [0, 4]) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b) all.push([w + a, w + b]);
  return spec === 'all' ? all : spec.split(',').map((x) => x.split('-').map(Number) as [number, number]);
}
if (process.argv[1]?.endsWith('grapple-audit.ts')) {
  const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, kinds = a[0] && !a[0].startsWith('--') && a[0] !== 'all' ? [a[0]] : ['moves', 'fails', 'subs', 'strikes', 'entries', 'holds'], only = opt('only', ''), top = +opt('top', '10'), res: (Result & { kind: string })[] = [];
  for (const [x, y] of pairsOf(opt('pairs', 'quick'))) { const r = new Rig2(x, y); for (const kind of kinds) for (const c of cases(kind)) { if (only && !c.name.includes(only)) continue; r.clear(); c.run(r); res.push({ kind, name: c.name, pair: `${x}-${y}`, m: r.m }); } }
  for (const kind of kinds) { const R = res.filter((r) => r.kind === kind); if (!R.length) continue; console.log(`\n######## ${kind}: ${R.length} cases, ${R.filter((r) => METRICS.some((k) => r.m[k].v > LIMIT[k])).length} with a fault`);
    for (const k of METRICS) { const w = R.map((r) => r.m[k].v).sort((p, q) => p - q), n = R.filter((r) => r.m[k].v > LIMIT[k]).length; console.log(`\n== ${k}: median ${w[w.length >> 1].toFixed(1)}  p95 ${w[Math.floor(w.length * 0.95)].toFixed(1)}  max ${w[w.length - 1].toFixed(1)}  over ${LIMIT[k]}: ${n}`); const by = new Map<string, { v: number; r: Result; n: number }>(); for (const r of R) { const key = r.name.replace(/ s\d+/, ''), q = by.get(key); if (!q) by.set(key, { v: r.m[k].v, r, n: +(r.m[k].v > LIMIT[k]) }); else { q.n += +(r.m[k].v > LIMIT[k]); if (r.m[k].v > q.v) { q.v = r.m[k].v; q.r = r; } } } for (const [key, q] of [...by].sort((p, z) => z[1].v - p[1].v).slice(0, n ? top : 1)) console.log(`   ${q.v.toFixed(1).padStart(6)}  x${String(q.n).padEnd(3)} ${key}  [${q.r.pair} ${q.r.m[k].at}]`); } }
  if (opt('json', '')) writeFileSync(opt('json', ''), JSON.stringify(res));
}
