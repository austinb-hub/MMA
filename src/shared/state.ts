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
}
/** Last blow received: drives reactions. Survives rollback because it is state. */
export interface HitReact {
  t: number;           // ticks since impact (counts up; large = inactive)
  dur: number;
  region: number; spot: number; strike: number; result: number;
  mag: number;         // 0..1.5 visual magnitude
  dx: number; dy: number; dz: number; // unit direction of force, world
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
  mt: number; mdur: number;   // ticks elapsed / total. A contested move may slow or reverse mt.
  contest: number;     // -1 defender winning .. +1 mover winning
  success: number;     // -1 undecided, 0 failing (mt runs back), 1 succeeding
  // --- control ---
  control: number;     // 0..1 how settled/heavy top is
  posture: number;     // -1 bottom broken down/flat .. +1 bottom has frames/posture (or top postured up)
  pressure: number;    // 0..1 top's weight on bottom
  fence: number;       // 0..1 against the fence
  stall: number;       // ticks without meaningful work; the referee reads this
  sub: SubState;
}
export interface RoundScore { a: number; b: number }
export interface RefState { x: number; z: number; yaw: number; signal: number; t: number }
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
}
export const MAX_ROUNDS = 5;
export const JUDGES = 3;

/** One-shot outputs of a tick. Never stored in state. Used for sound, blood, commentary, camera. */
export type SimEvent =
  | { type: 'strike'; tick: number; who: number; strike: StrikeId }
  | { type: 'contact'; tick: number; who: number; victim: number; strike: StrikeId; result: HitResult; region: Region; spot: Spot; power: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; cut: boolean }
  | { type: 'knockdown'; tick: number; who: number }
  | { type: 'rocked'; tick: number; who: number }
  | { type: 'grapple'; tick: number; who: number; move: number; from: number; to: number; outcome: 'start' | 'success' | 'fail' }
  | { type: 'slam'; tick: number; who: number; power: number; x: number; z: number }
  | { type: 'sub'; tick: number; who: number; sub: number; stage: number; outcome: 'attempt' | 'advance' | 'escaped' | 'finish' }
  | { type: 'fence'; tick: number; who: number; power: number }
  | { type: 'ref'; tick: number; signal: number }
  | { type: 'bell'; tick: number; kind: 'start' | 'end' | 'tenSeconds' }
  | { type: 'finish'; tick: number; finish: number; winner: number };
export type Emit = (e: SimEvent) => void;
