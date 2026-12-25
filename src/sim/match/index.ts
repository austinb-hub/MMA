/**
 * OWNER: Agent 5. Rounds, breaks, introductions, stoppages, results. See docs/RULES.md.
 * Runs first in every tick. It never decides what a blow does; it decides what happens because of it.
 */
import type { InputFrame } from '../../shared/input';
import { Btn, held } from '../../shared/input';
import type { Emit, FighterState, MatchState } from '../../shared/state';
import { JUDGES, MAX_ROUNDS } from '../../shared/state';
import { ActionKind, Finish, Guard, MatchPhase, Mode, Phase, Region, RefSignal, Spot } from '../../shared/ids';
import { DT, ROUND_BREAK_SECONDS, TICK_RATE, secs } from '../../shared/constants';
import { clamp01, hypot2, yawTo } from '../../shared/math';
import { chance } from '../../shared/rng';
import type { MatchConfig } from '../index';
import { decide, judgeRound, markRound, MARKS, roundWork, totals } from './judges';
import { isGround, signal, stepReferee } from './referee';
import { CORNER_Z, HOME_Z, MARK_Z, TOUCH_Z, comeOut, getLoose, lineUp, offStool, placeAt, placeComing, settle, walkBoth } from './staging';
import { BREAK, DECISION, GLOVE_OUT, INTRO, RISE, RISE_ON, SKIP_AFTER, STOPPED_TICKS } from './timing';
import { legGone, recoverBetweenRounds } from '../combat';
import { drop, letGo, refView, refereeBreak } from '../grapple';

export { BREAK, DECISION, INTRO, GLOVE_OUT, READY, RISE, RISE_ON, RULES, STOPPED_TICKS, introBeat, type IntroBeat } from './timing';
export { decide, effective, roundWork, scoreRound, totals, JUDGE_EYES } from './judges';

/** Any of these says "ready" during introductions, breaks and the reading of the cards. */
/** Held: his glove is out, at any time before the first bell. Let go: he takes it back, whether the other man has reached it or not. */
export const GLOVE_BUTTONS = Btn.LeadPunch | Btn.RearPunch;
/** Asks to go on with it. Not a button that does anything else in these scenes, so nobody asks by accident. */
export const READY_BUTTONS = Btn.Guard;
/** Hold Disengage this long on the stool to have your corner stop it. */
export const TOWEL_TICKS = secs(2);

export function createMatchFields(c: MatchConfig): Omit<MatchState, 'fighters' | 'grapple'> {
  const roundTicks = Math.max(1, Math.round(c.roundSeconds * TICK_RATE));
  return {
    tick: 0, rng: c.seed >>> 0, phase: c.intro ? MatchPhase.Intro : MatchPhase.Fighting, phaseT: 0, round: 1, rounds: Math.min(MAX_ROUNDS, Math.max(1, c.rounds)),
    clock: roundTicks, weightClass: c.weightClass,
    ref: { x: c.intro ? 3.9 : 1.9, z: 0, yaw: -1.5707963267948966, signal: 0, t: 0, vx: 0, vz: 0, goal: 1.5707963267948966 },
    finish: 0, finishStrike: 0, finishSub: 0, winner: -1,
    scoreA: new Array(JUDGES * MAX_ROUNDS).fill(0), scoreB: new Array(JUDGES * MAX_ROUNDS).fill(0),
    intelligentDefense: 0, readyMask: 0,
    rules: { roundTicks, intro: c.intro ? 1 : 0, worry: [0, 0], sigSeen: [0, 0], hurtTicks: [0, 0], subThreat: [0, 0], mark: new Array(2 * MARKS).fill(0), gloves: [0, 0], glove: 0, gloveT: 0, towel: [0, 0], doctor: 0, told: 0, warned: 0, idle: 0, stopIn: 0, striking: c.striking ? 1 : 0 },
  };
}
/** Called once by createMatch, when the fighters exist. */
export function openMatch(s: MatchState): void {
  for (let i = 0; i < 2; i++) {
    settle(s.fighters[i], s.rules.intro ? Mode.Walkout : Mode.Standing);
    placeAt(s.fighters[i], i, s.rules.intro ? HOME_Z : MARK_Z);
  }
  markRound(s);
}

const go = (s: MatchState, phase: MatchPhase): void => { s.phase = phase; s.phaseT = 0; s.readyMask = 0; };

function startRound(s: MatchState, emit: Emit): void {
  go(s, MatchPhase.Fighting);
  s.clock = s.rules.roundTicks;
  const r = s.rules;
  for (let i = 0; i < 2; i++) { settle(s.fighters[i], Mode.Standing); r.worry[i] = 0; s.fighters[i].taken = s.fighters[i].storm = 0; r.sigSeen[i] = s.fighters[i].stats.sigLanded; r.towel[i] = 0; }
  r.told = r.warned = r.idle = r.stopIn = r.doctor = 0;
  s.intelligentDefense = 0;
  markRound(s);
  signal(s, RefSignal.Fight);
  emit({ type: 'ref', tick: s.tick, signal: RefSignal.Fight });
  emit({ type: 'bell', tick: s.tick, kind: 'start' });
}

/** While the replays are on (the picture leaves the cage two seconds after the stoppage) the winner gets up off the man he has beaten and goes to the middle; it finds him there when it comes back. */
const APART = secs(2) + 4;
function apart(s: MatchState): void {
  if (s.winner < 0) return; const w = s.fighters[s.winner], l = s.fighters[1 - s.winner], held = s.grapple.pos !== 0;
  if (held) { const asleep = l.mode === Mode.Unconscious; drop(s); if (asleep) { l.mode = Mode.Unconscious; l.modeT = 400; l.fall.n = 0; } }
  const turn = (): void => { w.yaw = hypot2(w.x, w.z) > 0.9 ? yawTo(w.x, w.z, 0, 0) : yawTo(l.x, l.z, w.x, w.z); }; // his back to it: he looks into the hall
  if (!held && w.mode === Mode.Standing) { turn(); return; } settle(w, Mode.Standing);
  // a step and a half from him, on the side of the middle
  const d = hypot2(l.x, l.z), ux = d > 0.4 ? -l.x / d : s.winner ? 0 : 1, uz = d > 0.4 ? -l.z / d : s.winner ? 1 : 0; w.x = l.x + ux * 1.5; w.z = l.z + uz * 1.5; w.vx = w.vz = 0; turn();
  if (l.mode !== Mode.Unconscious) { settle(l, Mode.Standing); l.yaw = yawTo(l.x, l.z, l.x + 1, l.z - 0.35); }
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
/** Striking only: three times down in a round, or not up again when the referee has counted to ten. */
export const COUNT = { enough: 3, out: 10 };
/**
 * Seven to ten strikes in a row without an answer and it is over, as in life: `taken` (combat/condition.ts) reaches `most`. Throwing something, a move of his own or
 * a defence that is timed answers them all; walking away and covering only win time; standing there wins none. A second figures per second.
 */
export const ANSWER = { most: 7.5, moving: 0.35, covering: 0.05, nothing: 0, rush: 4.2, /** A badly hurt man who swings wildly keeps this share of the count per tick. */ wild: 0.97 };
/**
 * A man can be fighting back and still have to be saved. Two things the referee weighs then, measured on real stoppages (docs/RULES.md): the barrage of the last seconds
 * (`storm`; it halves every `half` seconds), and the beating the whole fight has been (`beaten`). `most` is what a fresh man in an even fight may take in one go; a beating
 * takes up to `beating` off that, being badly hurt and being down take off more. It never needs less than `least`, and it is always a blow that ends it.
 */
export const STORM = { half: 6, most: 9, beating: 2.2, hurt: 1.6, /** A beaten man who is hurt as well: that is the moment. */ moment: 3.2, down: 1, least: 2.4, /** `beaten` at which he starts to look for a reason, and at which he only needs one. */ from: 10, full: 34, /** What a second, and the minute between rounds, give back. */ fades: 0.03, corner: 0.85 };
/** 0 an even fight .. 1 nobody should have to take more of this. */
export const beating = (f: FighterState): number => clamp01((f.beaten - STORM.from) / (STORM.full - STORM.from) + 0.25 * Math.max(0, f.body.trauma - 0.5));
const stormLimit = (f: FighterState, badly: boolean, down: boolean): number => Math.max(STORM.least, STORM.most - STORM.beating * beating(f) - (badly ? STORM.hurt + STORM.moment * beating(f) : 0) - (down ? STORM.down : 0));
/** `worry` of the man the referee is on his way to. Far above anything blows add, so that nothing on the way changes his mind. */
const SAVED = 20;
/** How close it is to being stopped, for the warning. */
const stormShare = (f: FighterState): number => f.storm / stormLimit(f, f.body.stun > 0.5, f.mode === Mode.KnockedDown);
const unanswered = (s: MatchState, i: number): number => { const f = s.fighters[i], g = s.grapple; return (f.taken / ANSWER.most) * (isGround(g.pos) && g.top !== i ? Math.min(1, f.storm / ANSWER.rush) : 1); };
/** What is left of a barrage after one tick: halves in STORM.half seconds. Written out, because powers may round differently from one browser to the next. */
const HALF = 0.9980764;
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
  // Held down and tapped is not a beating: on the canvas it has to come in a rush as well.
  if (f.taken >= ANSWER.most && (!under || f.storm >= ANSWER.rush)) r.worry[i] = Math.max(1, r.worry[i]);
  // Fighting back or not: is he still in this, or is he only being hit?
  if (landed > 0 && f.storm >= stormLimit(f, badly, down)) r.worry[i] = Math.max(1, r.worry[i]);
  f.storm *= HALF; f.beaten = Math.max(0, f.beaten - STORM.fades * DT);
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
  for (let i = 0; i < 2; i++) if (s.fighters[i].mode === Mode.KnockedDown && s.fighters[i].modeT > secs(0.8) && roundWork(s, 1 - i).knockdowns >= (r.striking ? COUNT.enough : ENOUGH)) return finish(s, Finish.TKO, 1 - i, emit);
  if (r.striking) for (let i = 0; i < 2; i++) if (s.fighters[i].mode === Mode.KnockedDown && s.fighters[i].modeT >= secs(COUNT.out)) return finish(s, Finish.KO, 1 - i, emit);
  // --- intelligent defence
  const stop0 = watchFighter(s, 0), stop1 = watchFighter(s, 1);
  s.intelligentDefense = clamp01(Math.max(r.worry[0], r.worry[1], unanswered(s, 0), unanswered(s, 1), stormShare(a), stormShare(b)));
  if (r.stopIn > 0) {
    r.stopIn--;
    const loser = r.worry[1] >= SAVED / 2 ? 1 : 0, v = s.fighters[loser];
    const dx = s.ref.x - v.x, dz = s.ref.z - v.z;
    if (r.stopIn === 0 || dx * dx + dz * dz < 0.85 * 0.85) return finish(s, Finish.TKO, 1 - loser, emit);
  } else if (stop0 || stop1) {
    // He goes in for one man, and it stays that man whatever the last blows on the way do. Both at once: the one in deeper trouble, never simply the blue corner.
    const who = stop0 && stop1 ? (stormShare(a) + unanswered(s, 0) >= stormShare(b) + unanswered(s, 1) ? 0 : 1) : stop0 ? 0 : 1; r.worry[who] = SAVED; r.worry[1 - who] = Math.min(1, r.worry[1 - who]);
    r.stopIn = secs(0.6);
    signal(s, RefSignal.Stop);
    emit({ type: 'ref', tick: s.tick, signal: RefSignal.Stop });
  } else if (r.told > 0) r.told--;
  else if (s.intelligentDefense > 0.7) {
    r.told = secs(25);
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
  if (r.stopIn > 0) return finish(s, Finish.TKO, r.worry[1] >= SAVED / 2 ? 0 : 1, emit); // he was already stepping in: the bell does not undo it
  emit({ type: 'bell', tick: s.tick, kind: 'end' });
  judgeRound(s);
  for (const f of s.fighters) settle(f, Mode.Walkout);
  r.stopIn = 0; r.worry[0] = r.worry[1] = 0; for (const f of s.fighters) { f.taken = f.storm = 0; f.beaten *= STORM.corner; } s.intelligentDefense = 0;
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
    if (cut < 0.75 && shut < 0.85 && beating(s.fighters[i]) < 0.8) continue;
    const need = 1 + danger(s, i) + 0.01 * (cut + shut + beating(s.fighters[i])); if (need > worst) { worst = need; who = i; }
  }
  return who < 0 ? 0 : (chance(s, danger(s, who)) ? 2 : 1) + who * 4;
}
/** Chance that he is stopped. Rare on purpose: a bad cut is usually worked on and sent back out; one he cannot see through is not. */
function danger(s: MatchState, i: number): number {
  const f = s.fighters[i], c = f.cuts, w = f.swelling, cut = Math.max(c[Spot.LeftEye], c[Spot.RightEye], c[Spot.Forehead] * 0.85), both = Math.min(w[Spot.LeftEye], w[Spot.RightEye]);
  // He has seen the round too. Somebody who has only been hit for a whole round is not always sent out for another.
  const beat = 0.22 * clamp01((beating(f) - 0.8) * 5);
  return clamp01(beat + clamp01((cut - 0.88) * 2.4) * (0.35 + 0.65 * f.body.bleed) + clamp01((both - 0.82) * 2.5));
}

/** He says something: the sign and the words. */
function call(s: MatchState, kind: RefSignal, emit: Emit): void { signal(s, kind); emit({ type: 'ref', tick: s.tick, signal: kind }); }
function takeReady(s: MatchState, inputs: readonly [InputFrame, InputFrame]): boolean {
  if (s.phaseT < SKIP_AFTER) return false;
  for (let i = 0; i < 2; i++) if ((inputs[i].b & ~s.fighters[i].prevButtons & READY_BUTTONS) !== 0) s.readyMask |= 1 << i;
  return s.readyMask === 3;
}

/** Close enough for two gloves to meet. */
export const GLOVES_MEET = 1.65;
/** Gloves out and back. Touching takes both; whoever takes his away while the other's is on its way has made a fool of him. */
function handsOut(s: MatchState, inputs: readonly [InputFrame, InputFrame], may: boolean): void {
  const r = s.rules, g = r.gloves, [a, b] = s.fighters, near = hypot2(a.x - b.x, a.z - b.z) < GLOVES_MEET, was = [g[0], g[1]], on = [0, 1].map((i) => may && (inputs[i].b & GLOVE_BUTTONS) !== 0);
  for (let i = 0; i < 2; i++) g[i] = on[i] ? Math.min(GLOVE_OUT, was[i] + 1) : Math.max(0, was[i] - 2);
  if (!near) return; const met = Math.min(was[0], was[1]) >= GLOVE_OUT - 2;
  if (!met && Math.min(g[0], g[1]) >= GLOVE_OUT - 2) { r.glove = 1; r.gloveT = s.tick; }
  else if (!met && may) for (let i = 0; i < 2; i++) if (!on[i] && (s.fighters[i].prevButtons & GLOVE_BUTTONS) !== 0 && was[i] >= 9 && on[1 - i] && was[1 - i] >= 5) { r.glove = 2 + i; r.gloveT = s.tick; }
}
function stepIntro(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  const t = s.phaseT;
  if (t < INTRO.marks && takeReady(s, inputs)) {
    // From wherever they are to their marks: nobody is put anywhere, so the picture does not have to cut.
    for (const f of s.fighters) settle(f, Mode.Walkout); call(s, RefSignal.Ready, emit);
    s.phaseT = INTRO.marks; s.readyMask = 0;
    return;
  }
  if (t < INTRO.go) for (let i = 0; i < 2; i++) getLoose(s.fighters[i], i, HOME_Z, t);
  else if (t < INTRO.marks) walkBoth(s, TOUCH_Z);
  else comeOut(s, INTRO.fight - t);
  if (t === INTRO.rules) call(s, RefSignal.Rules, emit);
  handsOut(s, inputs, t < INTRO.fight - GLOVE_OUT);
  if (t === INTRO.marks) call(s, RefSignal.Ready, emit);
  if (t >= INTRO.fight) startRound(s, emit);
}

/** The bell caught them holding each other: first they come apart and get up, then they walk. */
function leaveEachOther(s: MatchState, z: number, emit: Emit): void {
  if (s.grapple.pos === 0) return walkBoth(s, z);
  if (!letGo(s, emit)) for (const f of s.fighters) settle(f, Mode.Walkout);
}
function stepBreak(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  const r = s.rules, free = s.grapple.pos === 0, skip = free && s.phaseT < BREAK.ask && takeReady(s, inputs);
  const patient = r.doctor >= 4 ? 1 : 0;
  if ((r.doctor & 3) === 2 && (skip || s.phaseT >= BREAK.doctor)) return finish(s, Finish.DoctorStoppage, 1 - patient, emit);
  for (let i = 0; i < 2; i++) {
    r.towel[i] = free && held(inputs[i], Btn.Disengage) && s.phaseT > SKIP_AFTER ? r.towel[i] + 1 : 0;
    if (r.towel[i] >= TOWEL_TICKS) return finish(s, Finish.CornerStoppage, 1 - i, emit);
  }
  if (skip) {
    placeComing(s); call(s, RefSignal.Ready, emit);
    s.phaseT = BREAK.cut;
  }
  if (free && s.phaseT >= BREAK.walkOut) comeOut(s, BREAK.end - s.phaseT);
  else if (free && s.phaseT >= BREAK.up + RISE) for (let i = 0; i < 2; i++) getLoose(s.fighters[i], i, CORNER_Z - RISE_ON, s.phaseT - BREAK.up - RISE);
  else if (free && s.phaseT >= BREAK.up) for (let i = 0; i < 2; i++) offStool(s.fighters[i], i, (s.phaseT - BREAK.up) / RISE, 1 / (RISE * DT));
  else leaveEachOther(s, CORNER_Z, emit);
  if (s.phaseT === BREAK.ask) call(s, RefSignal.Ready, emit);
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
    case MatchPhase.Stopped: if (s.phaseT === APART) apart(s); if (s.phaseT >= STOPPED_TICKS || (s.phaseT > secs(3) && takeReady(s, inputs))) go(s, MatchPhase.Over); break;
    case MatchPhase.Decision:
      if (s.grapple.pos === 0) lineUp(s); else leaveEachOther(s, 0.8, emit);
      if (s.phaseT < DECISION.reveal && takeReady(s, inputs)) { s.phaseT = DECISION.reveal; s.readyMask = 0; }
      if (s.phaseT === DECISION.reveal) emit({ type: 'finish', tick: s.tick, finish: s.finish, winner: s.winner });
      if (s.phaseT >= DECISION.end) go(s, MatchPhase.Over);
      break;
    default: break;
  }
  if (s.phase !== MatchPhase.Over) stepReferee(s);
}
