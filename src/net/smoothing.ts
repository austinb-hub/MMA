/**
 * Hides the size of a correction without hiding its timing. When a rollback moves a fighter, the picture keeps
 * the old spot and glides to the new one; every clock in the state (action.t, grapple.mt, react.t...) stays exact,
 * so what the player sees starting has started.
 */
import type { MatchState } from '../shared/state';
import { wrapAngle } from '../shared/math';
import { createMatch, type MatchConfig } from '../sim';
import { copyState } from './fastState';

const ROOT_TAU_MS = 90;
const HEAD_TAU_MS = 45;
/**
 * Top speed of the glide, m/s. An opponent's dash that was not foreseen on a slow link leaves over a metre to make up; closing
 * that at the time constant alone starts at 14 m/s, which is a teleport with extra steps. A man can move at about this speed.
 */
const MAX_GLIDE = 4;
/** Larger than any honest prediction error: show the truth at once rather than slide a fighter across the cage. */
const MAX_ROOT = 2.2;
const MAX_YAW = 1.6;

interface Err { x: number; z: number; yaw: number; hx: number; hy: number; hz: number }
const zero = (): Err => ({ x: 0, z: 0, yaw: 0, hx: 0, hy: 0, hz: 0 });

export class Smoother {
  readonly prev: MatchState; readonly curr: MatchState;
  private err: [Err, Err] = [zero(), zero()];
  private frame = zero();
  private shown: [Err, Err] = [zero(), zero()];
  private shownFrame = zero();
  private shownPos = 0;
  /** Largest root error ever introduced, and a log of each, for tests and the net graph. */
  corrections: number[] = [];

  constructor(config: MatchConfig, s: MatchState) { this.prev = createMatch(config); this.curr = createMatch(config); copyState(s, this.prev); copyState(s, this.curr); }

  private static at(p: { x: number; z: number; yaw: number }, c: { x: number; z: number; yaw: number }, a: number, out: Err): void {
    out.x = p.x + (c.x - p.x) * a; out.z = p.z + (c.z - p.z) * a; out.yaw = p.yaw + wrapAngle(c.yaw - p.yaw) * a;
  }
  /** Remember where things are drawn, before a correction is applied. */
  before(prev: MatchState, curr: MatchState, a: number): void {
    this.shownPos = curr.grapple.pos;
    for (let i = 0; i < 2; i++) {
      const p = prev.fighters[i], c = curr.fighters[i], o = this.shown[i];
      Smoother.at(p, c, a, o); o.hx = p.hx + (c.hx - p.hx) * a; o.hy = p.hy + (c.hy - p.hy) * a; o.hz = p.hz + (c.hz - p.hz) * a;
    }
    Smoother.at(prev.grapple, curr.grapple, a, this.shownFrame);
  }
  /** Take up the difference after it. */
  after(prev: MatchState, curr: MatchState, a: number): void {
    const now = zero(); let worst = 0;
    for (let i = 0; i < 2; i++) {
      const p = prev.fighters[i], c = curr.fighters[i], o = this.shown[i], e = this.err[i];
      Smoother.at(p, c, a, now);
      const dx = o.x - now.x, dz = o.z - now.z;
      worst = Math.max(worst, Math.sqrt(dx * dx + dz * dz));
      e.x += dx; e.z += dz; e.yaw = wrapAngle(e.yaw + o.yaw - now.yaw);
      e.hx += o.hx - (p.hx + (c.hx - p.hx) * a); e.hy += o.hy - (p.hy + (c.hy - p.hy) * a); e.hz += o.hz - (p.hz + (c.hz - p.hz) * a);
      if (e.x * e.x + e.z * e.z > MAX_ROOT * MAX_ROOT) { e.x = 0; e.z = 0; }
      if (Math.abs(e.yaw) > MAX_YAW) e.yaw = 0;
    }
    // The grapple frame is meaningless while apart, so only carry an error between two grappling pictures.
    if (this.shownPos && curr.grapple.pos) {
      Smoother.at(prev.grapple, curr.grapple, a, now);
      const f = this.frame; f.x += this.shownFrame.x - now.x; f.z += this.shownFrame.z - now.z; f.yaw = wrapAngle(f.yaw + this.shownFrame.yaw - now.yaw);
      if (f.x * f.x + f.z * f.z > MAX_ROOT * MAX_ROOT) { f.x = 0; f.z = 0; }
      if (Math.abs(f.yaw) > MAX_YAW) f.yaw = 0;
    } else this.frame = zero();
    if (worst > 1e-6) { this.corrections.push(worst); if (this.corrections.length > 20000) this.corrections.splice(0, 10000); }
  }
  decay(dtMs: number): void {
    const r = Math.exp(-dtMs / ROOT_TAU_MS), h = Math.exp(-dtMs / HEAD_TAU_MS);
    for (const e of [this.err[0], this.err[1], this.frame]) {
      const m = Math.sqrt(e.x * e.x + e.z * e.z), k = m > 0 ? Math.max(r, 1 - (MAX_GLIDE * dtMs) / 1000 / m) : r;
      e.x *= k; e.z *= k; e.yaw *= r; e.hx *= h; e.hy *= h; e.hz *= h;
    }
  }
  /** Write the picture: true state plus what is left of the errors. */
  render(prev: MatchState, curr: MatchState): void {
    copyState(prev, this.prev); copyState(curr, this.curr);
    for (const s of [this.prev, this.curr]) {
      for (let i = 0; i < 2; i++) { const f = s.fighters[i], e = this.err[i]; f.x += e.x; f.z += e.z; f.yaw = wrapAngle(f.yaw + e.yaw); f.hx += e.hx; f.hy += e.hy; f.hz += e.hz; }
      // A strike's target point is on the opponent, so it moves with the opponent's correction.
      for (let i = 0; i < 2; i++) { const a = s.fighters[i].action, e = this.err[1 - i]; a.tx += e.x; a.tz += e.z; }
      if (s.grapple.pos) { s.grapple.x += this.frame.x; s.grapple.z += this.frame.z; s.grapple.yaw = wrapAngle(s.grapple.yaw + this.frame.yaw); }
    }
  }
}
