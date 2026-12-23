/**
 * OWNER: Agent 5. Rounds, breaks, introductions, stoppages, results. See docs/RULES.md.
 * Runs first in every tick. It never decides what a blow does; it decides what happens because of it.
 */
import type { InputFrame } from '../../shared/input';
import { Btn, held } from '../../shared/input';
import type { Emit, MatchState } from '../../shared/state';
import { JUDGES, MAX_ROUNDS } from '../../shared/state';
import { ActionKind, Finish, Guard, MatchPhase, Mode, Phase, Region, RefSignal, Spot } from '../../shared/ids';
import { DT, ROUND_BREAK_SECONDS, TICK_RATE, secs } from '../../shared/constants';
import { clamp01, hypot2 } from '../../shared/math';
import { chance } from '../../shared/rng';
import type { MatchConfig } from '../index';
import { decide, judgeRound, markRound, MARKS, roundWork, totals } from './judges';
import { isGround, signal, stepReferee } from './referee';
import { CORNER_Z, MARK_Z, TOUCH_Z, placeAt, settle, walkBoth } from './staging';
import { BREAK, DECISION, INTRO, SKIP_AFTER, STOPPED_TICKS } from './timing';
import { legGone, recoverBetweenRounds } from '../combat';
import { letGo, refView, refereeBreak } from '../grapple';

export { BREAK, DECISION, INTRO, STOPPED_TICKS, introBeat, type IntroBeat } from './timing';
export { decide, effective, roundWork, scoreRound, totals, JUDGE_EYES } from './judges';

/** Any of these says "ready" during introductions, breaks and the reading of the cards. */
export const READY_BUTTONS = Btn.LeadPunch | Btn.RearPunch | Btn.LeadKick | Btn.RearKick | Btn.Grapple;
/** Hold Disengage this long on the stool to have your corner stop it. */
export const TOWEL_TICKS = secs(2);

export function createMatchFields(c: MatchConfig): Omit<MatchState, 'fighters' | 'grapple'> {
  const roundTicks = Math.max(1, Math.round(c.roundSeconds * TICK_RATE));
  return {
    tick: 0, rng: c.seed >>> 0, phase: c.intro ? MatchPhase.Intro : MatchPhase.Fighting, phaseT: 0, round: 1, rounds: Math.min(MAX_ROUNDS, Math.max(1, c.rounds)),
    clock: roundTicks, weightClass: c.weightClass,
    ref: { x: 1.9, z: 0, yaw: -1.5707963267948966, signal: 0, t: 0, vx: 0, vz: 0, goal: 1.5707963267948966 },
    finish: 0, finishStrike: 0, finishSub: 0, winner: -1,
    scoreA: new Array(JUDGES * MAX_ROUNDS).fill(0), scoreB: new Array(JUDGES * MAX_ROUNDS).fill(0),
    intelligentDefense: 0, readyMask: 0,
    rules: { roundTicks, intro: c.intro ? 1 : 0, worry: [0, 0], sigSeen: [0, 0], hurtTicks: [0, 0], subThreat: [0, 0], mark: new Array(2 * MARKS).fill(0), towel: [0, 0], doctor: 0, warned: 0, idle: 0, stopIn: 0 },
  };
}
/** Called once by createMatch, when the fighters exist. */
export function openMatch(s: MatchState): void {
  for (let i = 0; i < 2; i++) {
    settle(s.fighters[i], s.rules.intro ? Mode.Walkout : Mode.Standing);
    placeAt(s.fighters[i], i, s.rules.intro ? CORNER_Z : MARK_Z);
  }
  markRound(s);
}

const go = (s: MatchState, phase: MatchPhase): void => { s.phase = phase; s.phaseT = 0; s.readyMask = 0; };

function startRound(s: MatchState, emit: Emit): void {
  go(s, MatchPhase.Fighting);
  s.clock = s.rules.roundTicks;
  const r = s.rules;
  for (let i = 0; i < 2; i++) { settle(s.fighters[i], Mode.Standing); r.worry[i] = 0; s.fighters[i].taken = 0; r.sigSeen[i] = s.fighters[i].stats.sigLanded; r.towel[i] = 0; }
  r.warned = r.idle = r.stopIn = r.doctor = 0;
  s.intelligentDefense = 0;
  markRound(s);
  signal(s, RefSignal.Fight);
  emit({ type: 'ref', tick: s.tick, signal: RefSignal.Fight });
  emit({ type: 'bell', tick: s.tick, kind: 'start' });
}

/** The contest is over. Bodies settle for a few seconds in Stopped before Over. */
function finish(s: MatchState, kind: Finish, winner: number, emit: Emit): void {
  if (s.finish) return;
  s.finish = kind; s.winner = winner;
  s.rules.stopIn = 0;
  go(s, MatchPhase.Stopped);
  const loser = winner >= 0 ? s.fighters[1 - winner] : null;
  s.finishStrike = loser && (kind === Finish.KO || kind === Finish.TKO) ? loser.react.strike : 0;
  s.finishSub = kind === Finish.Submission || kind === Finish.TechnicalSubmission ? s.grapple.sub.id : 0;
  signal(s, RefSignal.WaveOff);
  emit({ type: 'ref', tick: s.tick, signal: RefSignal.WaveOff });
  emit({ type: 'finish', tick: s.tick, finish: kind, winner });
}
/** The server ends a fight when a player quits or never comes back. */
export function endByForfeit(s: MatchState, loser: number, kind: Finish, emit: Emit = () => {}): void {
  if (s.finish || s.phase === MatchPhase.Over) return;
  finish(s, kind, loser < 0 ? -1 : 1 - loser, emit);
}

/** What one significant strike adds to the referee's worry at full risk: a flat part, and a part for how hard it visibly landed. Swept by tools/balance.ts. */
export const WORRY = { base: 0.1, force: 0.26 };
/** Knockdowns in one round after which it is over, however quickly he gets up. */
export const ENOUGH = 4;
/**
 * Seven to ten strikes in a row without an answer and it is over, as in life: `taken` (combat/condition.ts) reaches `most`. Throwing something, a move of his own or
 * a defence that is timed answers them all; walking away and covering only win time; standing there wins none. A second figures per second.
 */
export const ANSWER = { most: 7.5, moving: 0.35, covering: 0.05, nothing: 0, /** A badly hurt man who swings wildly keeps this share of the count per tick. */ wild: 0.97 };
/** Judged by the referee: is this fighter still defending himself? Returns true when he has seen enough. */
function watchFighter(s: MatchState, i: number): boolean {
  const f = s.fighters[i], o = s.fighters[1 - i], r = s.rules, g = s.grapple;
  const landed = o.stats.sigLanded - r.sigSeen[1 - i];
  r.sigSeen[1 - i] = o.stats.sigLanded;
  const down = f.mode === Mode.KnockedDown, under = isGround(g.pos) && g.top !== i;
  const badly = f.body.stun > 0.5;
  if (down || badly) r.hurtTicks[i]++;
  if (landed > 0) {
    // The same punch worries him far more when the man taking it is already hurt or pinned.
    const risk = (down ? 0.75 : 0) + (under ? 0.22 : 0) + (badly ? 0.55 : 0) + clamp01(f.body.stun) * 0.25;
    r.worry[i] += Math.min(1, risk) * landed * (WORRY.base + WORRY.force * Math.min(1.5, f.react.mag));
  }
  const fighting = (f.action.kind === ActionKind.Strike && f.action.phase !== Phase.None) || f.mode === Mode.GettingUp || (g.pos !== 0 && ((g.move !== 0 && g.mover === i) || (g.sub.id !== 0 && g.sub.attacker === i))); // attacking a limb or a neck from underneath is fighting back
  const covering = f.guard !== Guard.None || f.headMove !== 0;
  // A rocked man swinging from his back is not defending himself, and no referee is fooled by it for long.
  const decay = fighting ? (badly && (down || under) ? 0.003 : 0.012) : !down && !under && !badly ? 0.01 : covering ? (badly ? 0.002 : 0.0045) : 0.0012;
  r.worry[i] = Math.max(0, r.worry[i] - decay);
  // Nobody has to be hurt first: somebody who only gets hit is not in a fight any more.
  if (fighting) f.taken = badly ? f.taken * ANSWER.wild : 0;
  else f.taken = Math.max(0, f.taken - DT * (covering ? ANSWER.covering : f.mode === Mode.Standing && hypot2(f.vx - f.kx, f.vz - f.kz) > 0.4 ? ANSWER.moving : ANSWER.nothing));
  if (f.taken >= ANSWER.most) r.worry[i] = Math.max(1, r.worry[i]);
  return r.worry[i] >= 1;
}

function stepFighting(s: MatchState, emit: Emit): void {
  const r = s.rules, [a, b] = s.fighters, g = s.grapple;
  // --- it is over the moment someone cannot continue
  const out = [a, b].map((f) => f.mode === Mode.Unconscious || f.mode === Mode.Tapped);
  if (out[0] || out[1]) {
    if (out[0] && out[1]) return finish(s, Finish.Draw, -1, emit);
    const loser = out[0] ? 0 : 1, asleep = s.fighters[loser].mode === Mode.Unconscious;
    const choked = g.sub.id !== 0 && g.sub.attacker === 1 - loser;
    return finish(s, !asleep ? Finish.Submission : choked ? Finish.TechnicalSubmission : Finish.KO, 1 - loser, emit);
  }
  // --- a leg that will not hold him, or a body shot he is not getting up from: no count, it is stopped
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i];
    if (f.mode !== Mode.KnockedDown) continue;
    if ((legGone(f) && f.modeT > secs(0.8)) || (f.react.region === Region.Body && f.modeT > secs(4))) return finish(s, Finish.TKO, 1 - i, emit);
  }
  // --- down again and again: he may be getting up every time, but nobody lets that go on
  for (let i = 0; i < 2; i++) if (s.fighters[i].mode === Mode.KnockedDown && s.fighters[i].modeT > secs(0.8) && roundWork(s, 1 - i).knockdowns >= ENOUGH) return finish(s, Finish.TKO, 1 - i, emit);
  // --- intelligent defence
  const stop0 = watchFighter(s, 0), stop1 = watchFighter(s, 1);
  s.intelligentDefense = clamp01(Math.max(r.worry[0], r.worry[1], a.taken / ANSWER.most, b.taken / ANSWER.most));
  if (r.stopIn > 0) {
    r.stopIn--;
    const loser = r.worry[0] >= r.worry[1] ? 0 : 1, v = s.fighters[loser];
    const dx = s.ref.x - v.x, dz = s.ref.z - v.z;
    if (r.stopIn === 0 || dx * dx + dz * dz < 0.85 * 0.85) return finish(s, Finish.TKO, 1 - loser, emit);
  } else if (stop0 || stop1) {
    r.stopIn = secs(0.6);
    signal(s, RefSignal.Stop);
    emit({ type: 'ref', tick: s.tick, signal: RefSignal.Stop });
  } else if (s.intelligentDefense > 0.62 && s.ref.signal !== RefSignal.FightBack) {
    signal(s, RefSignal.FightBack);
    emit({ type: 'ref', tick: s.tick, signal: RefSignal.FightBack });
  }
  // --- judges' notes
  if (g.sub.id !== 0 && g.sub.attacker >= 0) r.subThreat[g.sub.attacker] += g.sub.danger * 0.012;
  // --- nobody is paid to lie there
  if (g.pos !== 0 && g.sub.id === 0 && r.stopIn === 0) {
    r.idle = 0;
    const ground = isGround(g.pos), view = refView(s), warnAt = secs(ground ? 12 : 9);
    if (g.stall < warnAt / 2) r.warned = 0;
    if (g.stall >= warnAt && !r.warned && !view.busy) {
      r.warned = 1; signal(s, RefSignal.Work); emit({ type: 'ref', tick: s.tick, signal: RefSignal.Work });
    } else if (view.standUp || view.separate) {
      const k = ground ? RefSignal.StandUp : RefSignal.Separate;
      if (refereeBreak(s, emit)) { r.warned = 0; signal(s, k); emit({ type: 'ref', tick: s.tick, signal: k }); }
    }
  } else if (g.pos === 0) {
    r.warned = 0;
    r.idle = a.action.kind === ActionKind.Strike || b.action.kind === ActionKind.Strike || a.mode !== Mode.Standing || b.mode !== Mode.Standing ? 0 : r.idle + 1;
    if (r.idle === secs(20)) { signal(s, RefSignal.Work); emit({ type: 'ref', tick: s.tick, signal: RefSignal.Work }); r.idle = 0; }
  }
  // --- the clock
  s.clock--;
  if (s.clock === secs(10) && r.roundTicks > secs(20)) emit({ type: 'bell', tick: s.tick, kind: 'tenSeconds' });
  if (s.clock > 0) return;
  s.clock = 0;
  emit({ type: 'bell', tick: s.tick, kind: 'end' });
  judgeRound(s);
  for (const f of s.fighters) settle(f, Mode.Walkout);
  r.stopIn = 0; r.worry[0] = r.worry[1] = 0; a.taken = b.taken = 0; s.intelligentDefense = 0;
  signal(s, RefSignal.Stop);
  if (s.round >= s.rounds) { go(s, MatchPhase.Decision); const d = decide(totals(s)); s.finish = d.finish; s.winner = d.winner; }
  else { go(s, MatchPhase.RoundBreak); r.doctor = examine(s); }
}

/** Would the ringside doctor let this fighter see the next round? Eyes first: a fighter who cannot see cannot defend. */
function examine(s: MatchState): number {
  // How badly each of them needs looking at. The doctor goes to the worse one: with both marked up, the blue corner used to be the only one he ever saw.
  let who = -1, worst = 0;
  for (let i = 0; i < 2; i++) {
    const c = s.fighters[i].cuts, w = s.fighters[i].swelling, cut = Math.max(c[Spot.LeftEye], c[Spot.RightEye], c[Spot.Forehead] * 0.85), shut = Math.max(w[Spot.LeftEye], w[Spot.RightEye]);
    if (cut < 0.75 && shut < 0.85) continue;
    const need = 1 + danger(s, i) + 0.01 * (cut + shut); if (need > worst) { worst = need; who = i; }
  }
  return who < 0 ? 0 : (chance(s, danger(s, who)) ? 2 : 1) + who * 4;
}
/** Chance that he is stopped. Rare on purpose: a bad cut is usually worked on and sent back out; one he cannot see through is not. */
function danger(s: MatchState, i: number): number {
  const f = s.fighters[i], c = f.cuts, w = f.swelling, cut = Math.max(c[Spot.LeftEye], c[Spot.RightEye], c[Spot.Forehead] * 0.85), both = Math.min(w[Spot.LeftEye], w[Spot.RightEye]);
  return clamp01(clamp01((cut - 0.88) * 2.4) * (0.35 + 0.65 * f.body.bleed) + clamp01((both - 0.82) * 2.5));
}

function takeReady(s: MatchState, inputs: readonly [InputFrame, InputFrame]): boolean {
  if (s.phaseT < SKIP_AFTER) return false;
  for (let i = 0; i < 2; i++) if ((inputs[i].b & ~s.fighters[i].prevButtons & READY_BUTTONS) !== 0) s.readyMask |= 1 << i;
  return s.readyMask === 3;
}

function stepIntro(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  const t = s.phaseT;
  if (t < INTRO.marks && takeReady(s, inputs)) {
    // A cut, not a run: straight to the referee's raised hand.
    for (let i = 0; i < 2; i++) { settle(s.fighters[i], Mode.Walkout); placeAt(s.fighters[i], i, MARK_Z); }
    s.phaseT = INTRO.marks; s.readyMask = 0;
    return;
  }
  walkBoth(s, t < INTRO.centre ? CORNER_Z : t < INTRO.touch + secs(0.4) ? TOUCH_Z : MARK_Z);
  if (t >= INTRO.fight) startRound(s, emit);
}

/** The bell caught them holding each other: first they come apart and get up, then they walk. */
function leaveEachOther(s: MatchState, z: number, emit: Emit): void {
  if (s.grapple.pos === 0) return walkBoth(s, z);
  if (!letGo(s, emit)) for (const f of s.fighters) settle(f, Mode.Walkout);
}
function stepBreak(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  const r = s.rules, free = s.grapple.pos === 0, skip = free && s.phaseT < BREAK.walkOut && takeReady(s, inputs);
  const patient = r.doctor >= 4 ? 1 : 0;
  if ((r.doctor & 3) === 2 && (skip || s.phaseT >= BREAK.doctor)) return finish(s, Finish.DoctorStoppage, 1 - patient, emit);
  for (let i = 0; i < 2; i++) {
    r.towel[i] = free && held(inputs[i], Btn.Disengage) && s.phaseT > SKIP_AFTER ? r.towel[i] + 1 : 0;
    if (r.towel[i] >= TOWEL_TICKS) return finish(s, Finish.CornerStoppage, 1 - i, emit);
  }
  if (skip) {
    for (let i = 0; i < 2; i++) placeAt(s.fighters[i], i, CORNER_Z);
    s.phaseT = BREAK.walkOut;
  }
  leaveEachOther(s, s.phaseT < BREAK.walkOut ? CORNER_Z : MARK_Z, emit);
  if (s.phaseT === BREAK.end) {
    // The minute is always worth a minute, even when both agreed not to sit through it.
    for (let i = 0; i < 2; i++) recoverBetweenRounds(s, i, ROUND_BREAK_SECONDS);
    s.round++;
    startRound(s, emit);
  }
}

export function stepRules(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  s.phaseT++;
  switch (s.phase) {
    case MatchPhase.Intro: stepIntro(s, inputs, emit); break;
    case MatchPhase.Fighting: stepFighting(s, emit); break;
    case MatchPhase.RoundBreak: stepBreak(s, inputs, emit); break;
    case MatchPhase.Stopped: if (s.phaseT >= STOPPED_TICKS || (s.phaseT > secs(3) && takeReady(s, inputs))) go(s, MatchPhase.Over); break;
    case MatchPhase.Decision:
      leaveEachOther(s, 0.8, emit);
      if (s.phaseT < DECISION.reveal && takeReady(s, inputs)) { s.phaseT = DECISION.reveal; s.readyMask = 0; }
      if (s.phaseT === DECISION.reveal) emit({ type: 'finish', tick: s.tick, finish: s.finish, winner: s.winner });
      if (s.phaseT >= DECISION.end) go(s, MatchPhase.Over);
      break;
    default: break;
  }
  if (s.phase !== MatchPhase.Over) stepReferee(s);
}
