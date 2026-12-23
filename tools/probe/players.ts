/**
 * Scripted people for tools/probe/habits.ts: each has one habit and otherwise behaves like somebody at a keyboard. They see late, misjudge
 * distance, rest between attacks and forget to cover. Three hands: slow, quick, good. None of them reads the CPU's mind.
 */
import { Btn, type InputFrame } from '../../src/shared/input';
import type { MatchState } from '../../src/shared/state';
import { ActionKind, Mode, Move, Phase, Pos, StrikeId as S, Sub } from '../../src/shared/ids';
import { STRIKES, fenceGap, isLegStrike, rangeScale } from '../../src/sim/combat';
import { availableMoves } from '../../src/sim/grapple';
import { ROSTER } from '../../src/data/roster';
import { ENTRY_BITS, Entry, isEntry, pressFor, type Beat } from '../../src/sim/ai/combos';

export type Player = (s: MatchState, me: number) => InputFrame;
export interface Hand { delay: number; rest: readonly [number, number]; err: number; cover: number; /** covers up after his own attack */ home: number; /** breath he wants before starting one */ breath: number; /** answers each strike with the right thing instead of just covering, and steps out after his own */ school?: boolean }
export const HANDS: Record<string, Hand> = {
  slow: { delay: 24, rest: [55, 170], err: 0.16, cover: 0.15, home: 0.15, breath: 0.25 },
  quick: { delay: 18, rest: [20, 85], err: 0.09, cover: 0.45, home: 0.5, breath: 0.4 },
  good: { delay: 14, rest: [15, 65], err: 0.045, cover: 0.75, home: 0.9, breath: 0.55 },
  /** The man on the sofa: average reactions, average distance, sometimes remembers to cover. */
  normal: { delay: 21, rest: [35, 130], err: 0.12, cover: 0.3, home: 0.35, breath: 0.33 },
  expert: { delay: 13, rest: [25, 90], err: 0.03, cover: 0.85, home: 1, breath: 0.6, school: true },
};
type R = () => number;
const rng = (seed: number): R => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const any = <T>(r: R, l: readonly T[]): T => l[Math.floor(r() * l.length)];

/** Anything at all, in any order: variety without a thought behind it. */
const ANY: readonly Beat[][] = [[S.Jab], [S.Jab, S.Cross], [S.Cross], [S.RearLowKick], [S.CalfKick], [S.LeadLowKick], [S.LeadHook], [S.Jab, S.BodyCross], [S.LeadBodyHook, S.LeadHook], [S.Overhand], [S.RearBodyKick], [S.Jab, S.RearLowKick], [S.RearHeadKick], [S.LeadTeep], [S.Jab, S.Cross, S.LeadHook], [S.RearTeep], [S.Jab, S.LeadBodyKick], [S.LeadHook, S.RearUppercut], [Entry.Double], [S.Jab, Entry.Double], [S.RearHook], [S.LeadHeadKick]];
/** What somebody who mixes throws: big things behind small ones, every height, both hands and both legs, sorted by where they end. */
const UP: readonly Beat[][] = [[S.Jab, S.Cross], [S.Jab, S.Cross, S.LeadHook], [S.Jab, S.Overhand], [S.LeadBodyHook, S.LeadHook], [S.BodyCross, S.LeadHook], [S.Jab, S.Jab, S.Cross], [S.Jab, S.RearHeadKick], [S.Cross, S.LeadHook]];
const MIDDLE: readonly Beat[][] = [[S.Jab, S.BodyCross], [S.Jab, S.Cross, S.LeadBodyHook], [S.LeadHook, S.RearBodyHook], [S.RearBodyKick], [S.Jab, S.RearBodyKick], [S.LeadHook, S.RearUppercut]];
const DOWN: readonly Beat[][] = [[S.Jab, S.RearLowKick], [S.CalfKick], [S.Jab, S.Cross, S.RearLowKick], [S.LeadHook, S.RearLowKick], [S.Cross, S.LeadLowKick], [S.RearLowKick], [S.Jab, Entry.Double]];
/** Looks where the hands are, goes somewhere else, and not where he went the last two times. */
const sensible = (r: R, s: MatchState, me: number, last: string[]): readonly Beat[] => {
  const g = s.fighters[1 - me].guard, w = g === 1 ? [0.22, 0.4, 0.38] : g === 2 ? [0.6, 0.08, 0.32] : [0.45, 0.25, 0.3]; let c: readonly Beat[] = UP[0];
  for (let n = 0; n < 6; n++) { const q = r(); c = any(r, q < w[0] ? UP : q < w[0] + w[1] ? MIDDLE : DOWN); if (!last.includes(String(c))) break; }
  last.push(String(c)); if (last.length > 2) last.shift(); return c;
};

export interface Habit {
  /** The next thing to throw. */
  next: (r: R, s: MatchState, me: number, last: string[]) => readonly Beat[];
  /** Counts as the habit in the report. Default: everything he throws. */
  is?: (id: Beat) => boolean;
  walk?: boolean; circle?: number; shell?: boolean;
}
const only = (...l: Beat[][]): Habit => ({ next: (r) => any(r, l) });
const round = (s: MatchState): number => s.rules.roundTicks - s.clock;
export const HABITS: Record<string, Habit> = {
  lowKick: only([S.RearLowKick]), calfKick: only([S.CalfKick]), oneTwo: only([S.Jab, S.Cross]), overhand: only([S.Overhand]), headKick: only([S.RearHeadKick]),
  body: only([S.BodyCross], [S.LeadBodyHook], [S.RearBodyKick]), knee: only([S.RearKnee]), elbow: only([S.RearElbow]), shoot: only([Entry.Double]),
  oneTwoLow: only([S.Jab, S.Cross, S.RearLowKick]),
  forward: { next: (r) => any(r, [[S.LeadHook, S.RearHook], [S.Cross, S.LeadHook], [S.LeadBodyHook, S.LeadHook], [S.Jab, S.Cross]]), walk: true },
  circler: { next: (r) => any(r, [[S.Jab], [S.Jab, S.Cross], [S.Cross]]), circle: 1 },
  shell: { next: (r) => any(r, [[S.Cross], [S.Cross, S.LeadHook], [S.RearUppercut]]), shell: true },
  opening: { next: (r, s) => (round(s) < 480 ? [S.Overhand, S.LeadHook] : any(r, ANY)) },
  /** Six times out of ten the low kick, else anything. */
  favourite: { next: (r) => (r() < 0.6 ? [S.RearLowKick] : any(r, ANY)), is: (b) => b === S.RearLowKick },
  mixer: { next: sensible },
  /** The same without a single shot: what his hands and feet are worth by themselves. */
  standup: { next: (r, s, me, last) => { let c = sensible(r, s, me, last); while (c.some(isEntry)) c = sensible(r, s, me, last); return c; } }, random: { next: (r) => any(r, ANY) },
  /** Three things he likes, and something else one time in three. */
  normal: { next: (r, s, me, last) => (r() < 0.65 ? any(r, [[S.Jab, S.Cross], [S.RearLowKick], [S.LeadHook]]) : sensible(r, s, me, last)) },
  /** The one-two until half time, then low kicks; and the other way round. `lowKick` and `oneTwo` at the same minute are what to compare with. */
  halfLow: { next: (_r, s) => (s.round === 1 || (s.round === 2 && s.clock > s.rules.roundTicks / 2) ? [S.Jab, S.Cross] : [S.RearLowKick]) },
  halfTwo: { next: (_r, s) => (s.round === 1 || (s.round === 2 && s.clock > s.rules.roundTicks / 2) ? [S.RearLowKick] : [S.Jab, S.Cross]) },
  bodyKick: only([S.RearBodyKick]), bodyCross: only([S.BodyCross]), bodyHook: only([S.LeadBodyHook]),
  switchUp: { next: (r, s) => (Math.floor(round(s) / 1200) % 3 < 2 ? [S.RearLowKick] : any(r, [[S.RearHeadKick], [S.Overhand], [S.Cross, S.LeadHook]])) },
  setter: { next: (r) => (r() < 0.4 ? [S.RearLowKick] : any(r, [[S.RearHeadKick], [S.Cross, S.LeadHook], [S.Jab, S.Overhand], [Entry.Double]])) },
};
export const LEFT_ALONE = { b: 0, mx: 0, mz: 0 } as const;

export function person(h: Habit, hand: Hand, seed: number): Player {
  const r = rng(seed), past: { kind: number; strike: number; t: number; phase: number; mode: number }[] = [], c = (v: number): number => Math.max(-127, Math.min(127, Math.round(v)));
  const last: string[] = []; let plan: Beat[] = [], since = 0, rest = 60, want = 1.75, side = 0, feet = 0, cover = 0, lift = 0, down = 0, noise = 0, tap = 0, /** ticks a press can still turn into a strike */ out4 = 0, was = 0, answered = -1;
  return (s, me) => {
    const f = s.fighters[me], o = s.fighters[1 - me], a = f.action, d = Math.hypot(o.x - f.x, o.z - f.z), def = ROSTER[f.def], out: InputFrame = { b: 0, mx: 0, mz: 0 };
    past.push({ kind: o.action.kind, strike: o.action.strike, t: o.action.t, phase: o.action.phase, mode: o.mode }); if (past.length > 40) past.shift();
    const seen = past[Math.max(0, past.length - 1 - hand.delay)];
    if (s.grapple.pos) { plan = []; rest = 40; return hold(s, me, r); }
    if (f.mode === Mode.KnockedDown) return { b: Btn.Guard | Btn.Disengage, mx: -127, mz: 0 };
    if (f.mode !== Mode.Standing) return out;
    if (o.mode === Mode.KnockedDown) return { b: d < 1 && s.tick % 9 === 0 ? Btn.RearPunch : 0, mx: d > 0.7 ? 127 : 0, mz: 0 };
    if (o.mode === Mode.GettingUp) { rest = 20; return { b: 0, mx: d < 1.2 ? -80 : 0, mz: 0 }; }
    if (--feet <= 0) { feet = 30 + r() * 70; want = (h.walk ? 1.0 : hand.school ? 1.8 : 1.55) + r() * (h.walk ? 0.25 : 0.4); side = h.circle ?? (r() < 0.4 ? 0 : r() < 0.5 ? 1 : -1); noise = (r() * 2 - 1) * hand.err; }
    // --- covers when he has seen it coming, as often as he does
    if (seen.kind === ActionKind.Strike && seen.phase === Phase.Startup && d < 1.8 && answered !== s.tick - seen.t) { if (Math.abs(answered - (s.tick - seen.t)) > 3 && r() < hand.cover) { cover = 26; const z = STRIKES[seen.strike].zone; down = hand.school && z === 1 ? 1 : 0; if (hand.school && z === 2) { cover = 0; lift = Math.max(1, o.action.startup - seen.t - hand.delay - 12); } } answered = s.tick - seen.t; }
    if (cover > 0) cover--; if (lift > 0 && --lift === 0 && a.kind === ActionKind.None) return { b: Btn.Guard | Btn.LeadKick, mx: 0, mz: 0 };
    if (!plan.length && --rest <= 0 && f.stamina > Math.min(hand.breath, f.staminaMax * 0.8)) { plan = h.next(r, s, me, last).slice(); since = 0; }
    const guard = h.shell && !plan.length ? Btn.Guard : cover > 0 && !(a.kind === ActionKind.Strike && a.phase !== Phase.Recovery) ? Btn.Guard | (down ? Btn.Body : 0) : hand.school && !plan.length && d < 1.6 ? Btn.Guard : 0;
    if (plan.length) {
      const b = plan[0], leg = !isEntry(b) && isLegStrike(STRIKES[b]), k = isEntry(b) ? 1 : rangeScale(def, leg), sc = d / k, q = isEntry(b) ? 1.4 : STRIKES[b].bestRange + STRIKES[b].step * 0.6 + noise;
      if (++since > 150) { plan = []; rest = 20; return out; }
      // A press took: it is out there, on to the next one.
      if (a.kind === ActionKind.Strike && a.t <= 1 && was !== a.t && !isEntry(b) && out4 > 0) { was = a.t; plan.shift(); tap = 0; out4 = 0; since = 0; if (!plan.length) { rest = hand.rest[0] + r() * (hand.rest[1] - hand.rest[0]); if (r() < hand.home) cover = 55; } return out; }
      was = a.kind === ActionKind.Strike ? a.t : 99;
      const min = isEntry(b) ? 0 : STRIKES[b].minRange;
      out.mx = c((sc - q) * 700 + (h.walk ? 80 : 0)); if (sc > q + 0.09) { out.b = guard && sc > q + 0.3 ? guard : 0; out.mz = c(side * 35); return out; }
      if (sc < min * 0.9) { out.mx = -110; }
      if (out4 > 0) out4--; if (tap > 0) { tap--; return out; }
      if (a.kind === ActionKind.None || a.phase === Phase.Recovery || a.kind === ActionKind.Burst) {
        if (isEntry(b)) { out.b = ENTRY_BITS[b]; out.mx = 100; plan.shift(); rest = hand.rest[0] + r() * (hand.rest[1] - hand.rest[0]) + 30; return out; }
        const bits = pressFor(b, sc, false); if (!bits) { out.mx = sc > q ? 110 : -110; return out; }
        out.b = bits; tap = 5; out4 = 16; return out;
      }
      return out;
    }
    out.mx = c((d - want) * 300); if (Math.abs(d - want) < 0.1) out.mx = 0; if (h.walk) out.mx = d > 0.95 ? 127 : 40;
    out.mz = c(side * (h.circle ? 110 : 60)); if (fenceGap(f) < 0.7 && !h.circle) out.mz = 110;
    out.b = guard; return out;
  };
}
/** Tied up or on the floor and that is not his habit: he gets out of it, a little late and not always the right way. */
function hold(s: MatchState, me: number, r: R): InputFrame {
  const g = s.grapple, t = s.tick;
  if (g.sub.id) return g.sub.attacker === me ? { b: t % 40 < 30 ? Btn.Sub : 0, mx: 0, mz: 0 } : { b: r() < 0.02 ? Btn.Burst : Btn.Guard, mx: Math.sign(Math.round(g.sub.ax)) * 100, mz: Math.sign(Math.round(g.sub.ay)) * 100 };
  if (g.move) return g.mover === me ? { b: 0, mx: 100, mz: 0 } : { b: Btn.Guard, mx: t % 90 < 45 ? -127 : 127, mz: 0 };
  if (t % 50 === 0) { const l = availableMoves(s, me).filter((m) => m.kind === 'move' && !m.wait); if (l.length) { const m = l[Math.floor(r() * Math.min(3, l.length))]; return { b: m.b, mx: m.mx * 127, mz: m.mz * 127 }; } }
  if (g.top === me && t % 50 === 25) return { b: Btn.RearPunch, mx: -110, mz: 0 };
  return { b: t % 50 < 2 ? 0 : Btn.Guard, mx: -110, mz: 0 };
}

/** The same thing over and over from one position on the floor; `ids` empty: whatever is there. */
export interface Drill { pos: Pos; /** he is on top */ top: boolean; moves?: readonly Move[]; sub?: Sub }
export const DRILLS: Record<string, Drill> = {
  sameSweep: { pos: Pos.FullGuard, top: false, moves: [Move.ScissorSweep] }, mixedGuard: { pos: Pos.FullGuard, top: false },
  sameEscape: { pos: Pos.SideControl, top: false, moves: [Move.RecoverGuard] }, mixedEscape: { pos: Pos.SideControl, top: false },
  samePass: { pos: Pos.FullGuard, top: true, moves: [Move.PassToSide] }, mixedPass: { pos: Pos.FullGuard, top: true },
  sameSub: { pos: Pos.FullGuard, top: false, sub: Sub.Triangle },
};
/** Holds the direction of his move until it is over, as the lessons teach. */
export function driller(d: Drill, seed: number): Player {
  const r = rng(seed); let held = { mx: 0, mz: 0 }, wait = 30;
  return (s, me) => {
    const g = s.grapple; if (!g.pos) return LEFT_ALONE;
    if (g.sub.id) { if (g.sub.attacker !== me) return hold(s, me, r); const u = g.sub; if (u.t % 90 === 1) held = { mx: any(r, [-127, 0, 127]), mz: any(r, [-127, 0, 127]) }; return { b: u.still > 14 ? Btn.Sub : 0, mx: held.mx, mz: held.mz }; }
    if (g.move) return g.mover === me ? { b: 0, mx: held.mx, mz: held.mz } : hold(s, me, r);
    if (wait-- > 0) return LEFT_ALONE; wait = 24;
    const l = availableMoves(s, me).filter((m) => !m.wait && (d.sub ? m.kind === 'sub' && m.id === d.sub : m.kind === 'move' && (d.moves ? d.moves.includes(m.id) : m.id !== Move.LetUp && m.id !== Move.CloseGuard && m.id !== Move.OpenGuard)));
    if (!l.length) return LEFT_ALONE; const m = any(r, l); held = { mx: m.mx * 127, mz: m.mz * 127 }; return { b: m.b, ...held };
  };
}
