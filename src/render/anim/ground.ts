/**
 * What carries a man about is the canvas under his feet, and it can only push so hard. The layers above say where a technique wants the
 * body; this says where a body of real mass is by now, when all it has is two legs: it sets off as the push builds up, it is still
 * under way when the blow lands, it goes on when nothing stops it, and it comes back because he brings it back.
 *
 * Kept as the difference between the two. A movement legs can make is made exactly, so walking is as quick as the simulation's.
 */
import { type Vec, clampN, v3, vcopy } from '../core/q';

export interface Push {
  /** Hardest sideways push, m/s2. Captured boxers: 3.8 one time in ten, 6.2 one in a hundred. */ most: number;
  /** The blow is on its way and he throws himself in behind it: nobody brakes before he lands. */ going: boolean; /** and it lands in so many seconds: he spreads the way he has to go over them, so that he arrives with the blow and not before it */ left: number;
  /** How far his hips still have to go for that, m, and which way: he knows it when he starts. */ far: number; way: Vec;
  /** Fastest he gets, m/s. */ top: number;
  /** Speed somebody else has given him (or taken from him) in this tick, m/s along x and z. */ hit: Vec;
}
export const newPush = (): Push => ({ most: 8, going: false, left: 0, far: 0, way: v3(), top: 2.6, hit: v3() });
/** How eagerly he closes a distance when he only brings himself back, and behind a blow, 1/s; and what he brakes with then, m/s2. */ const BACK = 5.5, IN = 16, SOFT = 3.6;
/** Up and down: he is let down no faster than he falls. */ const UP = 16, DOWN = 12;
/** Further from where he is wanted than this he never is, m: legs would not reach. */ const FAR = 0.28, FAR_Y = 0.07;

export class Ground {
  /** Where he is, seen from where he is wanted. */ readonly off = v3(); /** how he moves */ readonly v = v3(); private readonly was = v3(); private seen = 0;
  clear(): void { this.off.fill(0); this.v.fill(0); this.seen = 0; }
  step(want: Vec, dt: number, p: Push): void {
    const o = this.off, v = this.v; if (this.seen < 2) { for (let i = 0; i < 3; i++) v[i] = this.seen ? clampN((want[i] - this.was[i]) / dt, -2.5, 2.5) : 0; this.seen++; vcopy(this.was, want); return; }
    const wx = (want[0] - this.was[0]) / dt, wy = (want[1] - this.was[1]) / dt, wz = (want[2] - this.was[2]) / dt; vcopy(this.was, want);
    v[0] += p.hit[0]; v[2] += p.hit[2];
    const e = Math.hypot(o[0], o[2]), near = p.going ? Math.min(IN * e, (0.9 * e) / Math.max(0.02, p.left)) : Math.min(BACK * e, Math.sqrt(2 * SOFT * e)), q = e > 1e-6 ? near / e : 0; const own = p.going ? 0.3 : 1; let tx = wx * own - o[0] * q, tz = wz * own - o[2] * q; if (p.going && p.far > 0 && o[0] * p.way[0] + o[2] * p.way[2] < 0.05) { const at = tx * p.way[0] + tz * p.way[2], go = p.far / Math.max(0.03, p.left); if (go > at) { tx += p.way[0] * (go - at); tz += p.way[2] * (go - at); } } const f = Math.hypot(tx, tz); if (f > p.top) { tx *= p.top / f; tz *= p.top / f; } let ax = tx - v[0], az = tz - v[2]; const l = Math.hypot(ax, az), m = p.most * dt; if (l > m) { ax *= m / l; az *= m / l; } v[0] += ax; v[2] += az;
    v[1] += clampN(wy - o[1] * 12 - v[1], -DOWN * dt, UP * dt);
    o[0] += (v[0] - wx) * dt; o[1] += (v[1] - wy) * dt; o[2] += (v[2] - wz) * dt;
    const d = Math.hypot(o[0], o[2]); if (d > FAR) { const k = FAR / d; o[0] *= k; o[2] *= k; v[0] += (wx - v[0]) * 0.3; v[2] += (wz - v[2]) * 0.3; } if (Math.abs(o[1]) > FAR_Y) { o[1] = Math.sign(o[1]) * FAR_Y; v[1] += (wy - v[1]) * 0.3; }
  }
}
