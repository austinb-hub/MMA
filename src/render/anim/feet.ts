/**
 * Footwork. The sim moves a root; people move by taking steps. Each foot is nailed to the canvas by the ball
 * of the foot until the body has moved far enough that a trained fighter would step, then it travels to where
 * the stance will be when it lands. Leading foot first, never crossing, one at a time unless in a hurry.
 * Everything a planted foot does (heel rising, turning over on a punch) happens about the ball, so it cannot skate.
 */
import { type Quat, type Vec, q4, qeuler, qrot, sat, v3, vadd, vset } from '../core/q';
import type { Rig } from '../body/rig';

const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
export interface Foot {
  /** Ball of the foot on the canvas. */ x: number; z: number; yaw: number; y: number;
  down: boolean; t: number; dur: number; fx: number; fz: number; fyaw: number; gx: number; gz: number; gyaw: number; lift: number;
  heel: number;            // 0 flat .. 1 up on the toes, smoothed
  held: boolean;           // a kick, knee or check owns it
  /** Going to a spot of its own (stepping in behind a blow) rather than back to the stance. */ set: boolean;
  ankle: Vec; q: Quat; rest: number; since: number;
}
export interface StanceSpot { lead: number /* 0 left foot leads, 1 right */; fwdLead: number; fwdRear: number; side: number; toeLead: number; toeRear: number }
const OFF = v3();
export class Feet {
  readonly f: [Foot, Foot];
  /** 0..1 how much weight can sit on each foot, for the pelvis. */
  constructor(private readonly rig: Rig) {
    const mk = (): Foot => ({ x: 0, z: 0, yaw: 0, y: 0, down: true, t: 0, dur: 0.2, fx: 0, fz: 0, fyaw: 0, gx: 0, gz: 0, gyaw: 0, lift: 0.05, heel: 0, held: false, set: false, ankle: v3(), q: q4(), rest: 0, since: 9 }); this.f = [mk(), mk()];
  }
  /** Where foot i belongs for a root at (x,z,yaw). */
  /** When a pair pose owns the stance, its foot positions replace the stance: [x, z, yaw] per foot. */
  over: [number, number, number][] | null = null;
  private home(i: number, x: number, z: number, yaw: number, s: StanceSpot, o: Vec): number {
    if (this.over) { const q = this.over[i]; o[0] = q[0]; o[2] = q[1]; return q[2]; }
    const lead = i === s.lead, e = i ? -1 : 1, fw = lead ? s.fwdLead : s.fwdRear, side = s.side * e, sn = Math.sin(yaw), cs = Math.cos(yaw);
    o[0] = x + sn * fw + cs * side; o[2] = z + cs * fw - sn * side; return yaw + (lead ? s.toeLead : s.toeRear) * (s.lead ? -1 : 1);
  }
  snap(x: number, z: number, yaw: number, s: StanceSpot): void { for (let i = 0; i < 2; i++) { const f = this.f[i], w = this.home(i, x, z, yaw, s, OFF); f.x = OFF[0]; f.z = OFF[2]; f.yaw = w; f.down = true; f.held = false; f.y = 0; f.t = 0; f.since = 9; } }
  /** Let go of a foot (kick, knee, check) from wherever it is now, and later put it back down. */
  hold(i: number, on: boolean, ball?: Vec, yaw?: number): void {
    const f = this.f[i]; if (on) { f.held = true; f.set = false; f.down = false; if (ball) { f.x = ball[0]; f.y = Math.max(0, ball[1]); f.z = ball[2]; if (yaw !== undefined) f.yaw = yaw; } }
    else if (f.held) { f.held = false; f.down = false; f.t = 0; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.gx = NaN; f.dur = 0.13 + Math.min(0.12, f.y * 0.16); f.lift = f.y; }
  }
  /**
   * vx, vz, yawV: root velocity. hurry: 0 calm .. 1 burst. heavy: 0 fresh .. 1 dragging feet. lameL/R: 0..1 leg damage.
   * pivot[i]: extra yaw asked of a planted foot; heel[i]: heel lift asked for.
   */
  update(dt: number, x: number, z: number, yaw: number, vx: number, vz: number, yawV: number, s: StanceSpot, hurry: number, heavy: number, lame: readonly number[], heel: readonly number[], locked: boolean): void {
    const sp = Math.sqrt(vx * vx + vz * vz), k = this.rig.k;
    for (let i = 0; i < 2; i++) {
      const f = this.f[i]; f.since += dt; if (f.held || f.down) continue;
      f.t += dt; const u = sat(f.t / f.dur), left = Math.max(0, f.dur - f.t);
      // aim at the stance as it will be shortly after landing, so the foot is useful for the whole of its stance phase
      const ahead = left + Math.min(0.16, 0.09 + 0.05 * sp), gy = this.home(i, x + vx * ahead, z + vz * ahead, yaw + yawV * left, s, OFF);
      if (!f.set && (Number.isNaN(f.gx) || u < 0.65)) { f.gx = OFF[0]; f.gz = OFF[2]; f.gyaw = gy; }
      const e = u * u * (3 - 2 * u); f.x = f.fx + (f.gx - f.fx) * e; f.z = f.fz + (f.gz - f.fz) * e; f.yaw = f.fyaw + wrap(f.gyaw - f.fyaw) * e;
      f.y = f.lift > 0.12 ? f.lift * (1 - e) : Math.sin(Math.PI * u) * f.lift;
      if (u >= 1) { f.down = true; f.set = false; f.y = 0; f.t = 0; f.since = 0; }
    }
    // a body thrown forward drags the feet off the canvas whether they were ready or not
    if (!locked || hurry > 0.9) for (let i = 0; i < 2; i++) { const f = this.f[i]; if (!f.down || f.held) continue; this.home(i, x, z, yaw, s, OFF); if (Math.hypot(OFF[0] - f.x, OFF[2] - f.z) > 0.34 * k) this.lift(i, 0.13, 0.05 * k); }
    // who steps next
    if (!locked) {
      let best = -1, score = 0; const fast = sp > 0.9 || hurry > 0.5;
      for (let i = 0; i < 2; i++) {
        const f = this.f[i], o = this.f[1 - i]; if (!f.down || f.held || o.held) continue;
        if (!o.down && !(fast && o.t > o.dur * 0.55)) continue;
        const gy = this.home(i, x, z, yaw, s, OFF), ex = OFF[0] - f.x, ez = OFF[2] - f.z, err = Math.sqrt(ex * ex + ez * ez), ye = Math.abs(wrap(gy - f.yaw));
        const along = sp > 0.05 ? (ex * vx + ez * vz) / sp : 0;
        // the foot on the side we are travelling toward goes first
        const lead = sp > 0.15 ? Math.sign(((f.x - o.x) * vx + (f.z - o.z) * vz) / sp) * 0.05 : 0;
        const settle = f.since > 0.45 && sp < 0.12 ? 0.055 * k : 1e9;
        const need = Math.min(settle, (0.1 + 0.05 * Math.min(1, sp / 1.5)) * k) ;
        const sc = Math.max(err, along) / need + ye / 0.55 + lead * 6; if ((err > need || ye > 0.5) && sc > score) { score = sc; best = i; }
      }
      if (best >= 0) {
        this.lift(best, Math.max(0.115, 0.215 - 0.045 * Math.min(2, sp) - 0.04 * hurry + 0.05 * heavy) * (1 + 0.25 * lame[best]) * (0.92 + 0.08 * k) + (sp < 0.12 ? 0.05 : 0), (0.03 + 0.016 * Math.min(1.5, sp)) * k * (1 - 0.55 * heavy) * (1 - 0.4 * lame[best]));
      }
    }
    for (let i = 0; i < 2; i++) { const f = this.f[i], want = f.held ? 0.3 : f.down ? heel[i] : Math.max(0.35 * Math.sin(Math.PI * sat(f.t / f.dur)), heel[i] * 0.5); f.heel += (want - f.heel) * Math.min(1, dt * 22); this.place(i); }
  }
  /** Step to a chosen spot: the foot that carries a man into range as he strikes. Skims the canvas. */
  step(i: number, dx: number, dz: number, dur: number): void { const f = this.f[i]; if (f.held) return; /* already in the air: this is where it goes instead */ this.lift(i, dur, Math.max(f.y, 0.022 * this.rig.k)); f.set = true; f.gx = f.x + dx; f.gz = f.z + dz; f.gyaw = f.yaw; }
  private lift(i: number, dur: number, h: number): void { const f = this.f[i]; f.down = false; f.set = false; f.t = 0; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.gx = NaN; f.dur = dur; f.lift = h; }
  /** Ankle position and foot rotation from the ball, heel lift and pivot. */
  place(i: number, pivot = 0): void {
    const f = this.f[i], r = this.rig, a = r.leg[i].end * 3, t = r.id[i ? 'toeR' : 'toeL'] * 3, R = r.rest, ballY = R[t + 1];
    qeuler(f.q, f.yaw + pivot, f.heel * 0.95, 0); vset(OFF, R[a] - R[t], R[a + 1] - ballY, R[a + 2] - R[t + 2]); qrot(OFF, f.q, OFF);
    // keep the ball itself on the floor: it sits at its rest height above the sole
    vset(f.ankle, f.x, f.y + ballY, f.z); vadd(f.ankle, f.ankle, OFF);
  }
}
