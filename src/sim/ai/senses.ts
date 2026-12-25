/**
 * What the CPU can perceive. It feels its own body now, but sees the opponent late, exactly as a person does.
 * Everything the brain knows about the other fighter comes from `Senses.seen`; nothing reads his live state.
 */
import type { MatchState } from '../../shared/state';
import { DT } from '../../shared/constants';

export interface Sight {
  tick: number;
  x: number; z: number; vx: number; vz: number; yaw: number; stance: number;
  mode: number; modeT: number; kind: number; strike: number; phase: number; t: number; startup: number; resolved: number; dir: number;
  guard: number; headMove: number; hy: number; hurt: number; tired: number; /** 1: his guard is broken, his arms are down */ open: number; /** 0, 0.5 or 1: how battered his guard looks */ worn: number; legs: number; body: number;
  // the clinch and the floor
  pos: number; move: number; mover: number; mt: number; mdur: number; sub: number; subStage: number; ax: number; ay: number; dx: number; dy: number; /** where the weight of the two lies, seen by the man on top */ wx: number; wz: number;
}
const DEPTH = 48;

/** Seeded randomness of its own, so the CPU never disturbs the fight's dice. */
export class Dice {
  constructor(private a: number) {}
  next(): number { this.a = (this.a + 0x6d2b79f5) >>> 0; let t = Math.imul(this.a ^ (this.a >>> 15), this.a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(lo: number, hi: number): number { return lo + (hi - lo) * this.next(); }
  chance(p: number): boolean { return this.next() < p; }
  /** Index by weight. */
  pick(w: readonly number[]): number { let sum = 0; for (const v of w) sum += v > 0 ? v : 0; let r = this.next() * sum; for (let i = 0; i < w.length; i++) { r -= w[i] > 0 ? w[i] : 0; if (r < 0) return i; } return w.length - 1; }
}

export class Senses {
  private ring: Sight[] = [];
  private n = 0;
  constructor(private readonly who: 0 | 1, public delay: number) {}

  look(s: MatchState): Sight {
    const o = s.fighters[1 - this.who], a = o.action, g = s.grapple, u = g.sub, b = o.body;
    this.ring[this.n % DEPTH] = {
      tick: s.tick, x: o.x, z: o.z, vx: o.vx, vz: o.vz, yaw: o.yaw, stance: o.stance, mode: o.mode, modeT: o.modeT,
      kind: a.kind, strike: a.strike, phase: a.phase, t: a.t, startup: a.startup, resolved: a.resolved, dir: a.dir, guard: o.guard, headMove: o.headMove, hy: o.hy,
      // Coarse on purpose: you can see that a man is hurt or blowing, not read a number off him.
      hurt: b.stunTicks > 0 || b.stun > 0.5 ? 1 : 0, tired: b.wind > 0.7 ? 1 : b.wind > 0.45 ? 0.5 : 0, open: o.guardOut > 0 ? 1 : 0, worn: o.guardWear > 0.6 ? 1 : o.guardWear > 0.3 ? 0.5 : 0, legs: Math.max(b.leftLeg, b.rightLeg) > 0.5 ? 1 : 0, body: b.body > 0.45 ? 1 : 0,
      pos: g.pos, move: g.move, mover: g.mover, mt: g.mt, mdur: g.mdur, sub: u.id, subStage: u.stage, ax: u.ax, ay: u.ay, dx: u.dx, dy: u.dy, wx: g.wx, wz: g.wz,
    };
    this.n++;
    return this.ago(this.delay);
  }
  ago(ticks: number): Sight { const k = Math.min(Math.max(0, Math.round(ticks)), this.n - 1, DEPTH - 1); return this.ring[(this.n - 1 - k) % DEPTH]; }
  /** Where he should be by now if he kept going the way he was. */
  static project(v: Sight, now: number): { x: number; z: number } { const k = Math.min(12, now - v.tick) * DT * 0.8; return { x: v.x + v.vx * k, z: v.z + v.vz * k }; }
}
