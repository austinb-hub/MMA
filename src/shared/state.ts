import type { HitResult, StrikeId, Region, Spot } from './ids';
/**
 * THE FLAT STATE RULE
 * MatchState is a tree of plain objects and FIXED-LENGTH arrays whose leaves are all numbers
 * (enums and booleans are numbers; booleans are 0/1). No undefined, null, strings, Maps, class
 * instances, NaN or variable-length arrays. That is what lets stateCodec clone, hash, diff and send
 * it generically, and what makes rollback cheap. Any sim owner may ADD numeric fields to their own
 * section; the codec picks them up automatically. Initial values come from create*() in the
 * section's module, and every field must exist from tick 0.
 *
 * Anything the renderer needs for longer than one tick must be derivable from state, not events,
 * because predicted events can be rolled back.
 */

/** Current action. Owned by sim/combat. */
export interface ActionState {
  kind: number;        // ActionKind
  strike: number;      // StrikeId when kind = Strike
  phase: number;       // Phase
  t: number;           // ticks since the action began
  startup: number; active: number; recovery: number; // resolved durations in ticks (fatigue, damage and attributes applied)
  power: number;       // 0..1 commitment
  zone: number;        // Zone aimed at
  /** World-space point the weapon is travelling to. Tracks during startup, locked at contact. */
  tx: number; ty: number; tz: number;
  resolved: number;    // HitResult once decided, else -1
  dir: number;         // signed parameter (slip side, burst direction angle, stumble direction...)
  combo: number;       // strikes chained so far
  seq: number;         // the strikes of this combination, latest in the low six bits (sim/combat/chain.ts)
}
/** Last blow received: drives reactions. Survives rollback because it is state. */
export interface HitReact {
  t: number;           // ticks since impact (counts up; large = inactive)
  dur: number;
  region: number; spot: number; strike: number; result: number;
  mag: number;         // 0..1.5 visual magnitude
  dx: number; dy: number; dz: number; // unit direction of force, world
}
/**
 * How he went down, written once on the tick a knockdown or knockout happens and constant until the next one. The simulation never
 * reads it. The picture of a fall is computed from this alone, in fixed steps, so both players and every replay see the same fall.
 */
export interface FallState {
  n: number;           // falls so far, 0 = none
  x: number; z: number; yaw: number; vx: number; vz: number; // his root just before
  hx: number; hy: number; hz: number;                        // head offset he was hit at
  stance: number; region: number; mag: number;
  dx: number; dy: number; dz: number;                        // direction of the blow
  out: number;         // 1 = knocked out, 0 = still there
  ox: number; oz: number; oyaw: number;                      // the man who did it
  rx: number; rz: number;                                    // the referee
  seed: number;        // 0..1, made from the numbers above (no draw from the match's own dice)
}
export interface BodyState {
  /** 0 fresh .. 1 wrecked. Limbs are anatomical left/right. */
  head: number; body: number; leftArm: number; rightArm: number; leftLeg: number; rightLeg: number;
  trauma: number;      // accumulated head trauma, never recovers in-fight
  stun: number;        // 0..1 acute: rocked state, decays
  stunTicks: number;
  knockdowns: number;  // this fight
  koRisk: number;      // last computed, for debugging and commentary
  bleed: number;       // 0..1 rate
  wind: number;        // 0..1 how winded (body shots, exertion); drives visible breathing
}
export interface FighterState {
  def: number;         // index into ROSTER
  // --- root (owned by combat when Standing, by grapple when Grappling) ---
  x: number; z: number; yaw: number; vx: number; vz: number;
  stance: number;      // Stance currently stood in
  mode: number;        // Mode
  modeT: number;       // ticks in mode
  action: ActionState;
  // --- defence & posture ---
  guard: number;       // Guard
  guardT: number;      // ticks guard has been held
  headMove: number;    // HeadMove
  headT: number;       // ticks in head movement
  /** Head offset from neutral in fighter space (metres): right, up, forward. Hurt volumes AND the rendered head follow this. */
  hx: number; hy: number; hz: number;
  balance: number;     // 0..1
  weight: number;      // -1 all on rear leg .. +1 all on lead leg
  // --- condition ---
  stamina: number;     // 0..1 current
  staminaMax: number;  // 0..1 ceiling: falls over the fight
  breath: number;      // breathing phase 0..1 (deterministic so both players see the same)
  body: BodyState;
  /** Per-Spot cosmetic damage 0..1. Length Spot.COUNT each. */
  cuts: number[]; swelling: number[]; bruises: number[];
  react: HitReact;
  // --- input memory ---
  prevButtons: number; // last tick's buttons, for edge detection
  buffer: number;      // buffered command bits
  bufferT: number;     // ticks left on buffer
  next: number;        // the strike pressed after that one, waiting its turn; 0 = none
  // --- combat bookkeeping (Agent 1) ---
  yawV: number;        // turning speed, rad/s: lets the renderer step the feet through a pivot
  guardWear: number;   // 0..1 guard beaten open by recent blocked shots
  guardCd: number;     // ticks until another guard tap can parry or catch
  taken: number;       // strikes landed on him since he last answered one, weighted: the referee counts along, and a man who is not defending himself does not see them coming
  storm: number;       // the barrage he is in: what has landed on him in the last seconds, less what he has landed. Swinging does not take it away, hitting does
  beaten: number;      // the beating so far: what has landed on him all fight, less most of what he has landed; 0 = he gives as good as he gets
  guardOut: number;    // ticks his guard stays broken: beaten open, his arms do not come up; 0 = he can cover
  offbeat: number;     // ticks in which he cannot strike: what he pressed did not follow from what he had thrown
  evade: number;       // 0..1 head movement overuse: slower, shallower, readable
  repeatId: number; repeatN: number; repeatT: number; // same strike over and over: easier to read, less snap
  repeatId2: number; repeatN2: number; // his second favourite: one-two, one-two is as easy to read as one
  stagger: number;     // 0..1 recent hit-stun: makes the next one shorter, so nobody can be stunlocked
  crumpleT: number;    // ticks until a liver/solar shot folds them (0 = none pending)
  crumple: number;     // how bad that will be
  downT: number;       // ticks they must stay down before they can stand
  kx: number; kz: number; // m/s: the part of vx, vz that a blow gave him. He walks it off, he cannot switch it off
  fall: FallState;
  // --- stats for the results screen and judges ---
  stats: FighterStats;
}
export interface FighterStats {
  thrown: number; landed: number; sigLanded: number; headLanded: number; bodyLanded: number; legLanded: number;
  damage: number; knockdowns: number; tdAttempts: number; tdLanded: number; subAttempts: number;
  controlTicks: number; aggression: number;
}
export interface SubState {
  id: number;          // Sub
  attacker: number;    // fighter index, -1 none
  stage: number;       // SubStage
  t: number;           // ticks in stage
  progress: number;    // 0..1 within stage
  tightness: number;   // 0..1 overall; the renderer closes the grip with this
  defense: number;     // 0..1 escape progress
  /** Lane contest: attacker's angle and defender's answer, -1..1 on two axes. See GRAPPLING.md */
  ax: number; ay: number; dx: number; dy: number;
  danger: number;      // 0..1 toward tap / sleep / injury
  still: number;       // ticks the attacker's grip has been still; a squeeze only bites once it is set
  cdA: number; cdD: number; // cooldown ticks: attacker's next switch, defender's next escape commit
}
export interface GrappleState {
  pos: number;         // Pos (None when fighters are apart)
  top: number;         // fighter index in the dominant role, 0/1
  side: number;        // 0 left / 1 right variant (which side of the opponent; mirrored animation)
  t: number;           // ticks in pos
  // frame both fighters are posed in
  x: number; z: number; yaw: number;
  // --- transition in progress ---
  move: number;        // Move (None when settled)
  mover: number;       // fighter index doing the move
  to: number; toTop: number; toSide: number;
  mv: number;          // how fast mt is going: a body gets under way and does not jump
  mt: number; mdur: number;   // ticks elapsed / total. A contested move may slow or reverse mt.
  contest: number;     // -1 defender winning .. +1 mover winning
  success: number;     // -1 undecided, 0 failing (mt runs back), 1 succeeding
  // --- control ---
  control: number;     // 0..1 how settled/heavy top is
  posture: number;     // -1 bottom broken down/flat .. +1 bottom has frames/posture (or top postured up)
  pressure: number;    // 0..1 top's weight on bottom
  fence: number;       // 0..1 against the fence
  stall: number;       // ticks without meaningful work; the referee reads this
  clinchT: number;     // ticks the pair has been tied up on their feet without a break, whatever the grips; the referee reads this
  // --- on the canvas: where the weight of the two lies, seen by the man on top. +x the way he faces, +z to his right; -1..1 each. For the man underneath both signs turn round. ---
  wx: number; wz: number;
  wvx: number; wvz: number; // how fast it is going, a second
  lane: number;        // which way sideways the move under way goes: -1 up, 1 down, 0 not sideways
  links: number;       // how often in this one exchange somebody has gone over or gone with it
  open: number;        // how far the weight lay the way of the move when it began, -1..1
  // --- contest bookkeeping (sim/grapple only) ---
  edge: number;        // advantage fixed when the move began: attributes, set-up, timing, seeded roll
  burst: number;       // 1 when the move is the explosive version
  entry: number;       // 1 while the pair is still coming together from standing (blend from the standing layer)
  driveV: number;      // m/s the clinch is being walked along the frame's +Z
  hips: number;        // a sprawl against a shot on its way in: ticks until the hips are back, 0 = none yet, -1 = he has had his try
  slow: number;        // ticks the man being shot at is late with it: caught swinging, or behind a punch that landed
  hold: number;        // ticks the move has been contested, including time spent stalled or going backwards
  // Per fighter index: [0], [1]
  cd: number[];        // ticks until this fighter may start another move
  cmd: number[];       // buffered command, 0 = none
  cmdT: number[];      // ticks left on it
  aim: number[];       // on the canvas: which way the last command pointed while the button is held, 0 = none
  tried: number[];     // last Move this fighter failed with...
  triedN: number[];    // ...and how many times running: the other man has seen it
  unanswered: number[];// consecutive strikes taken without defending; the referee reads this
  sub: SubState;
}
export interface RoundScore { a: number; b: number }
export interface RefState { x: number; z: number; yaw: number; signal: number; /** ticks since the signal began */ t: number; vx: number; vz: number; /** angle around the fighters the referee is heading for */ goal: number }
/** Bookkeeping for rounds, judging and stoppages. Owned by sim/match. Pairs are indexed by fighter. */
export interface RulesState {
  roundTicks: number;  // full length of a round
  intro: number;       // 1 = the fight opened with introductions
  worry: number[];     // 0..1 how close the referee is to stopping it to save this fighter
  sigSeen: number[];   // stats.sigLanded already accounted for
  hurtTicks: number[]; // this round: ticks spent badly stunned or down
  subThreat: number[]; // this round: accumulated danger from this fighter's submissions
  mark: number[];      // stats at the start of the round, MARKS per fighter
  gloves: number[];    // introduction: how far this fighter's glove is out, 0 .. GLOVE_OUT ticks
  glove: number;       // what last happened with them: 0 nothing, 1 they touched, 2 + i fighter i pulled his away from the other's
  gloveT: number;      // the tick it happened
  towel: number[];     // ticks the fighter has asked their corner to stop it, between rounds
  doctor: number;      // break: 0 not needed, 1 checked and cleared, 2 will stop it, +4 = fighter 1 is the patient
  told: number;        // ticks until the referee asks a man who is taking a beating to show him something again
  warned: number;      // referee has told the grapplers to work
  idle: number;        // ticks since either standing fighter threw anything
  stopIn: number;      // referee is on the way in to stop it: ticks until the wave-off, 0 = not stopping
  striking: number;    // 1 = striking only (MatchConfig.striking)
}
export interface MatchState {
  tick: number;
  rng: number;
  phase: number;       // MatchPhase
  phaseT: number;
  round: number;       // 1-based
  rounds: number;
  clock: number;       // ticks left in round
  weightClass: number;
  fighters: [FighterState, FighterState];
  grapple: GrappleState;
  ref: RefState;
  finish: number;      // Finish
  finishStrike: number; finishSub: number;
  winner: number;      // -1 none/draw
  /** scores[judge * MAX_ROUNDS + round-1], three judges, five rounds. */
  scoreA: number[]; scoreB: number[];
  intelligentDefense: number; // ref's worry about the hurt fighter, 0..1 -> TKO
  readyMask: number;   // both players skipping intro/break
  rules: RulesState;
}
export const MAX_ROUNDS = 5;
export const JUDGES = 3;

/** One-shot outputs of a tick. Never stored in state. Used for sound, blood, commentary, camera. */
export type SimEvent =
  | { type: 'strike'; tick: number; who: number; strike: StrikeId }
  | { type: 'contact'; tick: number; who: number; victim: number; strike: StrikeId; result: HitResult; region: Region; spot: Spot; power: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; cut: boolean; /** Online: this blow was announced as a touch a moment ago, and this is the rest of it (net/doubts.ts). */ late?: boolean }
  | { type: 'knockdown'; tick: number; who: number }
  | { type: 'rocked'; tick: number; who: number }
  /** `who` covered up once too often: his arms are down for `guardOut` ticks. */
  | { type: 'guardBreak'; tick: number; who: number }
  | { type: 'grapple'; tick: number; who: number; move: number; from: number; to: number; outcome: 'start' | 'success' | 'fail' }
  /** The hips of `who` went back against a shot. `off` 0: in time; below 0 too soon, above 0 too late, by so many ticks. */
  | { type: 'sprawl'; tick: number; who: number; off: number }
  | { type: 'slam'; tick: number; who: number; power: number; x: number; z: number }
  | { type: 'sub'; tick: number; who: number; sub: number; stage: number; outcome: 'attempt' | 'advance' | 'escaped' | 'finish' }
  | { type: 'fence'; tick: number; who: number; power: number }
  | { type: 'ref'; tick: number; signal: number }
  | { type: 'bell'; tick: number; kind: 'start' | 'end' | 'tenSeconds' }
  | { type: 'finish'; tick: number; finish: number; winner: number };
export type Emit = (e: SimEvent) => void;
