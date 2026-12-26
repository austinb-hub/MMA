/**
 * Footwork. The sim moves a root; people move by taking steps. Each foot is nailed to the canvas by the ball
 * of the foot until the body has moved far enough that a trained fighter would step, then it travels to where
 * the stance will be when it lands. Leading foot first, never crossing, one at a time unless in a hurry.
 * Everything a planted foot does (heel rising, turning over on a punch) happens about the ball, so it cannot skate.
 */
import { type Quat, type Vec, q4, qcopy, qeuler, qrot, qslerp, mix, sat, smooth, v3, vadd, vset } from '../core/q';
import type { Rig } from '../body/rig';

const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
export interface Foot {
  /** Ball of the foot on the canvas. */ x: number; z: number; yaw: number; y: number;
  down: boolean; t: number; dur: number; fx: number; fz: number; fyaw: number; gx: number; gz: number; gyaw: number; lift: number;
  heel: number;            // 0 flat .. 1 up on the toes, smoothed
  held: boolean;           // a kick, knee or check owns it
  /** Hung up once already in this step: it is not put off again. */ dropped: boolean; /** ticks it has been late for */ over: number;
  /** Going to a spot of its own (stepping in behind a blow) rather than back to the stance. */ set: boolean;
  ankle: Vec; q: Quat; rest: number; since: number;
  /** Coming back from a kick or a check: how the foot was turned and how fast it was going when it was let go. */ from: Quat; free: boolean; /** extra foot angle in a step: + heel up, - toes up */ pitch: number; /** 0 a walking step .. 1 a hop that lands on the ball */ crisp: number; vx: number; vy: number; vz: number;
}
export interface StanceSpot { lead: number /* 0 left foot leads, 1 right */; fwdLead: number; fwdRear: number; side: number; toeLead: number; toeRear: number }
const OFF = v3();
/**
 * When a man likes to step. A stepper that only waits until a foot is too far behind never forgets: two screens that once saw different
 * things (a late start, a lost tick, a wrong guess about the other player) stay half a stride apart for good. So everybody has a rhythm,
 * his own and never quite even, taken from the fight's clock: on the beat a step comes easily, off it only when it must. Whatever
 * happened before, both feet are in the same stride on every screen a beat or two later. First the foot on the side he travels to, then the other.
 */
export interface Cadence { /** ticks from one pair of steps to the next */ every: number; seed: number }
/** Ticks for which a beat stays open. */ const OPEN = 9;
const chance = (a: number, b: number): number => { let h = Math.imul(a ^ 0x5bd1e995, 0x9e3779b1) ^ Math.imul(b + 0x7f4a7c15, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
/** 0: the first foot may go, 1: the second, -1: neither has its turn. */
export const stepBeat = (c: Cadence, tick: number): number => {
  const n = Math.floor(tick / c.every), at = tick - n * c.every - Math.floor(chance(n, c.seed) * 3), half = Math.round(c.every / 2); return at >= 0 && at < OPEN ? 0 : at >= half && at < half + OPEN ? 1 : -1;
};
/**
 * How somebody walks at a given speed: one foot after the other, each in the air for a little less than half of the time, so that one is always under him.
 * Every step is as long as the way his body makes in one stride, and it lands as far in front of its place in the stance as it will be behind it when it
 * leaves again: that is what keeps a man over his feet. A foot that waits until the body has gone and then runs after it can never do that.
 */
const STRIDE = { base: 0.17, per: 0.235, most: 0.62, strollBase: 0.46, strollPer: 0.4, strollMost: 1.15 };
/**
 * How a fighter gets about, looked at frame by frame (Sandhagen teaching it, Adesanya and Whittaker doing it): he does not walk, one foot past the other, he pushes off
 * the far foot, the near one goes, the far one is brought after it at once, and then he is in his stance again and rides on it until the next push. So his feet are apart as
 * they always are but for the moment between the two, and the faster he goes the closer the two follow, until he is off the canvas for an instant with both.
 * `every`: seconds from push to push by speed; `air`: a foot's way through the air as a share of it; `lag`: how long after the first the second leaves, share of its time in the air, slow and fast.
 */
const GLIDE = { every: 0.49, per: 0.085, least: 0.33, air: 0.5, slow: 1.15, fast: 0.8, most: 0.6 };
/** Above this speed (m/s) he walks; below, he shifts a foot now and then. */ const WALKS = 0.22;
/** Seconds for the weight to go over before a foot is lifted from standing. */ const SHIFT = 0.1;
/** Share of a stride with both feet down, slow and fast. */ const BOTH = 0.3, BOTH_FAST = 0.1;
/** How far in front of where he is now a foot is sent (m): as far as he will be, but nobody keeps up a dash, and no leg reaches further. */ const reachOf = (far: number, k: number, stroll: number): number => { const c = (0.33 + 0.3 * stroll) * k; return far <= c ? far : c + 0.13 * k * Math.tanh((far - c) / (0.13 * k)); };
export class Feet {
  readonly f: [Foot, Foot]; private hurry = 0;
  /** Whose turn it is to step, -1 while he is not walking; which foot is on the side he travels to; how long both have been standing; for how long the foot in the air was sent. */ private next = -1; private first = 0; private wait = 0; private sent = 0; private readonly way = [0, 0];
  /** Somebody else places both feet (a sprawl): no walking. */ stays = false; /** He is walking: whoever wants a foot somewhere asks, and gets it when it is that foot's turn. */ get walking(): boolean { return this.next >= 0; } /** The foot on the side he travels to. */ get goesFirst(): number { return this.first; }
  /** For the body above: 0..1 how much he walks, which foot carries him (-1 right .. 1 left), length of a step in metres. */ walk = 0; side = 0; reach = 0; /** 0 every step on its own, flat .. 1 light, the feet close after each other */ glide = 0.6; /** He is hitting: one foot carries it, the other waits until the first is down. */ hits = false; private lag = 0; /** -1 right .. 1 left: the foot his weight has gone onto, or is going onto because the other one is about to be lifted. Standing, not walking. */ shift = 0; /** How high he lifts his feet, 1 ordinary. */ pick = 1; private due = -1; private dueT = 0;
  /** 0..1 how much weight can sit on each foot, for the pelvis. */
  constructor(private readonly rig: Rig) {
    const mk = (): Foot => ({ x: 0, z: 0, yaw: 0, y: 0, down: true, t: 0, dur: 0.2, fx: 0, fz: 0, fyaw: 0, gx: 0, gz: 0, gyaw: 0, lift: 0.05, heel: 0, held: false, dropped: false, over: 0, set: false, ankle: v3(), q: q4(), rest: 0, since: 9, from: q4(), free: false, pitch: 0, crisp: 0, vx: 0, vy: 0, vz: 0 }); this.f = [mk(), mk()];
  }
  /** Where foot i belongs for a root at (x,z,yaw). */
  /** When a pair pose owns the stance, its foot positions replace the stance: [x, z, yaw] per foot. */
  over: [number, number, number][] | null = null;
  private home(i: number, x: number, z: number, yaw: number, s: StanceSpot, o: Vec): number {
    if (this.over) { const q = this.over[i]; o[0] = q[0]; o[2] = q[1]; return q[2]; }
    const lead = i === s.lead, e = i ? -1 : 1, fw = lead ? s.fwdLead : s.fwdRear, side = s.side * e, sn = Math.sin(yaw), cs = Math.cos(yaw);
    o[0] = x + sn * fw + cs * side; o[2] = z + cs * fw - sn * side; return yaw + (lead ? s.toeLead : s.toeRear) * (s.lead ? -1 : 1);
  }
  /** The same, for whoever puts a foot there himself. */ spot(i: number, x: number, z: number, yaw: number, s: StanceSpot, o: Vec): number { return this.home(i, x, z, yaw, s, o); }
  /** Carried by a movement of the whole body (feats.ts): this is where the ball of the foot is, and how it is turned. */
  carry(i: number, x: number, y: number, z: number, yaw: number, dt: number): void { const f = this.f[i]; if (!f.held) { f.heel = Math.max(f.heel, 0.3); f.vx = f.vy = f.vz = 0; } else { f.vx = (x - f.x) / dt; f.vy = (y - f.y) / dt; f.vz = (z - f.z) / dt; } f.held = true; f.down = false; f.set = f.free = false; f.x = x; f.y = Math.max(0, y); f.z = z; f.yaw = yaw; f.pitch = 0; if (this.next === i) this.next = -1; }
  /** ...and here it comes down and stays. */
  put(i: number): void { const f = this.f[i]; f.held = f.set = f.free = false; f.down = true; f.y = 0; f.t = 0; f.since = 0; f.pitch = 0; f.vx = f.vy = f.vz = 0; this.next = -1; }
  snap(x: number, z: number, yaw: number, s: StanceSpot): void { for (let i = 0; i < 2; i++) { const f = this.f[i], w = this.home(i, x, z, yaw, s, OFF); f.x = OFF[0]; f.z = OFF[2]; f.yaw = w; f.down = true; f.held = false; f.y = 0; f.t = 0; f.since = 9; f.free = false; } }
  /** Let go of a foot (kick, knee, check) from wherever it is now, and later put it back down. `turn`: how it is turned; `down`: seconds it has to come home. */
  hold(i: number, on: boolean, ball?: Vec, yaw?: number, turn?: Quat, dt = 1 / 60, down = 0): void {
    const f = this.f[i]; if (on) { const was = f.held; f.held = true; f.set = false; f.down = false; f.free = false; if (ball) { const y = Math.max(0, ball[1]); if (was) { f.vx = (ball[0] - f.x) / dt; f.vy = (y - f.y) / dt; f.vz = (ball[2] - f.z) / dt; } else f.vx = f.vy = f.vz = 0; f.x = ball[0]; f.y = y; f.z = ball[2]; if (yaw !== undefined) f.yaw = yaw; } if (turn) qcopy(f.from, turn); }
    else if (f.held) { f.held = false; f.down = false; f.t = 0; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.gx = NaN; f.free = !!turn || f.y > 0.02; f.dur = Math.max(0.14 + Math.min(0.16, f.y * 0.22), down); f.lift = f.y; const l = Math.hypot(f.vx, f.vy, f.vz), m = l > 5 ? 5 / l : 1; f.vx *= m; f.vy *= m; f.vz *= m; }
  }
  /**
   * vx, vz, yawV: root velocity. hurry: 0 calm .. 1 burst. heavy: 0 fresh .. 1 dragging feet. lameL/R: 0..1 leg damage.
   * pivot[i]: extra yaw asked of a planted foot; heel[i]: heel lift asked for.
   */
  update(dt: number, x: number, z: number, yaw: number, vx: number, vz: number, yawV: number, s: StanceSpot, hurry: number, heavy: number, lame: readonly number[], heel: readonly number[], locked: boolean, /** 0 fighting .. 1 walking somewhere */ stroll = 0, /** `stepBeat` his cadence, or -2 for someone without one */ beat = -2, /** the fight's clock in ticks, for the stride */ clock = NaN): void {
    const sp = Math.sqrt(vx * vx + vz * vz), k = this.rig.k; this.hurry = sat(hurry * 1.4); const walks = !locked && !this.over && !this.stays && sp > (this.next >= 0 ? WALKS * 0.6 : WALKS) && !this.f[0].held && !this.f[1].held;
    this.walk += ((walks ? 1 : 0) - this.walk) * (1 - Math.exp(-dt * 10)); if (!walks) { const i = this.next, f = this.f[Math.max(0, i)], o = this.f[1 - Math.max(0, i)]; if (i >= 0 && i !== this.first && stroll < 0.5 && !this.hits && !locked && !this.over && !this.stays && f.down && !f.held && !o.held && (o.down || o.t > this.lag)) { /* he stops between the two: the other foot still comes after */ this.home(i, x + vx * 0.1, z + vz * 0.1, yaw, s, OFF); if (Math.hypot(OFF[0] - f.x, OFF[2] - f.z) > 0.04 * k) this.lift(i, 0.17, 0.03 * k * this.pick); } this.next = -1; } let len = 0, per = 0.5, air = 0.4;
    if (walks) {
      const slow = 1 / (1 + 0.25 * heavy); len = Math.min((STRIDE.base + STRIDE.per * sp) * slow + ((STRIDE.strollBase + STRIDE.strollPer * sp) - (STRIDE.base + STRIDE.per * sp)) * stroll, STRIDE.most + (STRIDE.strollMost - STRIDE.most) * stroll + 0.2 * sat((sp - 1.9) / 1.2) /* a dash */) * k;
      // feet one behind the other may come close but not pass each other
      this.home(0, 0, 0, yaw, s, OFF); const ax = OFF[0], az = OFF[2]; this.home(1, 0, 0, yaw, s, OFF); const bx = ax - OFF[0], bz = az - OFF[2], along = Math.abs(bx * vx + bz * vz) / sp, across = Math.abs(bx * vz - bz * vx) / sp; if (across < 0.2 * k * (1 - 0.8 * stroll)) len = Math.min(len, Math.max(0.16 * k, 2 * (along - 0.07 * k)));
      if (stroll < 0.5 && !this.hits) { per = Math.max(GLIDE.least, GLIDE.every - GLIDE.per * sp) * (1 + 0.18 * heavy) * (1.06 - 0.12 * this.glide); len = Math.min(sp * per, (GLIDE.most + 0.24 * sat((sp - 1.9) / 1.2)) * k); }
      per = len / sp; this.reach = len; const both = mix(BOTH + (BOTH_FAST - BOTH) * sat(sp / 1.4), 0.22, stroll); air = Math.max((per / 2) * (1 - both), 0.135 + 0.02 * sat(sp - 1.8)); /* a leg needs its time, however fast he goes */; if (stroll < 0.5 && !this.hits) { air = Math.min(0.21, Math.max(0.155, GLIDE.air * per)) * (1 + 0.1 * heavy); this.lag = Math.max(0.045, Math.min(per - air - 0.035, air * (GLIDE.slow + (GLIDE.fast + 0.35 * (0.65 - this.glide) + 0.25 * heavy - GLIDE.slow) * smooth(0.5, 1.5, sp)))); } else this.lag = 0
      if (this.next < 0 || this.way[0] * vx + this.way[1] * vz < 0.5 * sp) { // sets off, or turns about: the foot on the side he goes to
        const lead = (bx * vx + bz * vz) / sp; this.first = Math.abs(lead) < 0.04 * k ? s.lead : lead > 0 ? 0 : 1; const fa = this.f[this.first], fb = this.f[1 - this.first]; this.next = ((fa.x - fb.x) * vx + (fa.z - fb.z) * vz) / sp > along + (stroll < 0.5 ? 0.3 * k : 0.3 * len) ? 1 - this.first /* his legs are apart already: the other one comes up first */ : this.first; this.wait = 9; this.way[0] = vx / sp; this.way[1] = vz / sp;
        if (stroll > 0.5 && !fa.down || stroll < 0.5 && !fa.down && !fa.held && !fa.free) this.next = 1 - this.first; /* it is on its way already */
        else if ((stroll > 0.5 && across > along * 0.5 || stroll < 0.5 && !fb.free && fb.y < 0.06 * k && !fb.set) && !fb.down && !fb.held) { this.next = this.first; const far = Number.isNaN(fb.gx) ? 0 : Math.min(1, (0.1 * k) / Math.max(0.01, Math.hypot(fb.gx - fb.x, fb.gz - fb.z))); fb.gx = far ? fb.x + (fb.gx - fb.x) * far : fb.x; fb.gz = far ? fb.z + (fb.gz - fb.z) * far : fb.z; fb.gyaw = fb.yaw; fb.fx = fb.x; fb.fz = fb.z; fb.fyaw = fb.yaw; fb.t = 0; fb.dur = stroll > 0.5 ? 0.12 : 0.09; fb.lift = fb.y; fb.vx = fb.vy = fb.vz = 0; fb.set = fb.free = true; qcopy(fb.from, fb.q); } /* the wrong one is in the air: it comes down close to where it is, and the other sets off */ }
      else { const c = 1 - Math.exp(-dt * 8); this.way[0] += (vx / sp - this.way[0]) * c; this.way[1] += (vz / sp - this.way[1]) * c; }
    }
    for (let i = 0; i < 2; i++) {
      const f = this.f[i]; f.since += dt; if (f.held || f.down) continue;
      f.t += dt * (walks && !f.set && !f.free && this.sent > air ? this.sent / air : 1); /* he is getting faster: so is the step */ const u = sat(f.t / f.dur), left = Math.max(0, f.dur - f.t);
      // aim at the stance as it will be shortly after landing, so the foot is useful for the whole of its stance phase
      const ahead = left + Math.min(0.16, 0.09 + 0.05 * sp) * (1 + 0.8 * stroll), far = sp * ahead, lead = far > 1e-6 ? (0.26 * k * Math.tanh(far / (0.26 * k))) / sp : 0 /* nobody keeps up a dash: by the time the foot lands he has braked */, gy = this.home(i, x + vx * lead, z + vz * lead, yaw + yawV * left, s, OFF);
      if (walks && !f.set) { // where it belongs when it lands, and as far in front of that as he goes over it afterwards
        const on = Math.min((per - air + (i === this.first ? this.lag : -this.lag)) / 2 /* both are where they belong at the same moment: then he stands as he always stands */ - 0.008, (0.2 * k) / sp + 0.3 * stroll); const to = reachOf(sp * (left + on), k, stroll) / sp; this.home(i, x + vx * to, z + vz * to, yaw + yawV * left, s, OFF); if (stroll > 0.5) this.near(i, vx / sp, vz / sp, 0.56 * len + 0.08 * k); }
      else if (walks && !f.free) { // it has a place of its own to go to, but never one that he has left behind him by the time it lands
        this.home(i, x + vx * left, z + vz * left, yaw, s, OFF); const late = ((OFF[0] - f.gx) * vx + (OFF[2] - f.gz) * vz) / sp - 0.06 * k; if (late > 0) { f.gx += (vx / sp) * late; f.gz += (vz / sp) * late; } }
      if (!f.set) { if (Number.isNaN(f.gx)) { f.gx = OFF[0]; f.gz = OFF[2]; f.gyaw = gy; } else { const c = 1 - Math.exp(-dt * 24 * (1 - smooth(0.6, 1, u))); f.gx += (OFF[0] - f.gx) * c; f.gz += (OFF[2] - f.gz) * c; f.gyaw += wrap(gy - f.gyaw) * c; } }
      if (f.free) { // a kicked leg comes down with the swing it still has
        const e = u * u * (3 - 2 * u), c = u * (1 - u) * (1 - u) * f.dur; f.x = f.fx + (f.gx - f.fx) * e + f.vx * c; f.z = f.fz + (f.gz - f.fz) * e + f.vz * c; f.yaw = f.fyaw + wrap(f.gyaw - f.fyaw) * e; f.y = Math.max(0, f.lift * (1 - e) + f.vy * c + 0.03 * Math.sin(Math.PI * u) * k); f.pitch = 0;
      } else {
        // One step: the heel peels off while the ball still pushes, the foot swings through low, and it comes down heel first when it walks forward, on the ball when it goes back or sideways. No part of it starts or stops with a jolt.
        const h = sat((u - 0.05) / (0.88)), e = h * h * h * (10 - 15 * h + 6 * h * h), dx = f.gx - f.fx, dz = f.gz - f.fz, far = Math.sqrt(dx * dx + dz * dz), fwd = far > 0.02 ? ((dx * Math.sin(f.gyaw) + dz * Math.cos(f.gyaw)) / far) * sat(far / (0.16 * k)) : 0; f.x = f.fx + dx * e; f.z = f.fz + dz * e; f.yaw = f.fyaw + wrap(f.gyaw - f.fyaw) * e;
        const walk = sat((fwd - 0.35) / 0.4) * (1 - f.crisp), peel = smooth(0, 0.35, u) * (1 - smooth(0.35, 0.85, u)), strike = walk * smooth(0.3, 0.76, u) * (1 - smooth(0.76, 1, u)), a = Math.sin(Math.PI * sat(u / (0.8 + 0.2 * (1 - walk))));
        const time = sat((f.dur - 0.13) / 0.2), roll = (0.14 + 0.2 * stroll) * time * strike; f.pitch = (0.12 + 0.34 * time) * peel * (0.2 + 0.8 * stroll) /* a fighter's foot skims over the canvas, sole down: only somebody out for a walk rolls off his toes */ - roll; f.y = f.lift * a * a + 0.165 * k * Math.sin(roll); // a hurried step has no time to roll over the foot
      }
      if (u >= 1) { if (stroll > 0.5 && this.next === i) this.next = 1 - i; /* it went out of turn: now it is the other one's */ f.down = true; f.free = false; f.pitch = 0; f.set = false; f.y = 0; f.t = 0; f.since = 0; }
    }
    // a body thrown forward drags the feet off the canvas whether they were ready or not
    if (!locked || hurry > 0.9 || this.over /* tied up and driven he hops along on it */) for (let i = 0; i < 2; i++) { const f = this.f[i], o = this.f[1 - i]; if (!f.down || f.held || !this.over && !o.down && (walks || o.t < o.dur * 0.75) || walks && i !== this.next) continue; this.home(i, x, z, yaw, s, OFF); const hop = !!this.over && locked; const far = Math.hypot(OFF[0] - f.x, OFF[2] - f.z) / k; if (far > (hop ? 0.25 : walks ? 0.62 - 0.14 * stroll : 0.4)) this.sent = stroll > 0.5 ? 0 : this.sent, this.lift(i, hop ? 0.12 : Math.max(0.19, walks ? stroll * Math.min(0.46, 0.16 + 0.3 * far) : 0), (hop ? 0.02 : 0.045) * k); }
    // who steps next
    if (walks) {
      const i = this.next, f = this.f[i], o = this.f[1 - i], two = stroll < 0.5 && !this.hits, second = two && i !== this.first, on = Math.min((per - air + (two ? (second ? -this.lag : this.lag) : 0)) / 2 - 0.008, (0.2 * k) / sp + 0.3 * stroll); if (o.down && f.down) this.wait += dt; let late = 0; if (clock === clock) { late = ((clock / 60 / per) % 1) - (i === this.first ? 0 : two ? this.lag / per : 0.5); late -= Math.round(late); } // two screens that were half a stride apart: the one is a little quicker for a while, the other slower
      const goes = second ? (o.down ? this.wait > this.lag - air - dt : !this.hits && !o.held && (o.t > (this.lag - dt * 0.5) * (o.dur / air) || o.t > 0.03 && this.apart(o, f, vx / sp, vz / sp, yaw, s) > (0.32 - 0.04 * smooth(0.5, 1.4, sp) + 0.09 * (1 - this.glide)) * k /* as far as he spreads */)) : o.down && this.wait > Math.max(dt * 0.5 /* it has to be down for good */, (two ? per - air - this.lag : per / 2 - air) - dt) * (1 - Math.max(-0.6, Math.min(0.6, late * 4)));
      if (f.down && goes) { { const to = reachOf(sp * (air + on), k, stroll) / sp; this.home(i, x + vx * to, z + vz * to, yaw, s, OFF); if (stroll > 0.5) this.near(i, vx / sp, vz / sp, 0.56 * len + 0.08 * k); }
        if (Math.hypot(OFF[0] - f.x, OFF[2] - f.z) > 0.045 * k) { this.sent = air; const far = Math.hypot(OFF[0] - f.x, OFF[2] - f.z) / k; this.lift(i, Math.max(0.11, air, stroll * Math.min(0.46, 0.13 + 0.24 * far) /* a long first stride, as after turning round, takes the time a leg needs for it */) * (1 + 0.2 * lame[i]) * (1 - 0.08 * Math.max(-1, Math.min(1, late * 4))), (two ? 0.016 + 0.012 * Math.min(1.6, sp) /* they skim */ : 0.028 + 0.03 * Math.min(1.6, sp)) * k * this.pick * (1 - 0.5 * heavy) * (1 - 0.4 * lame[i])); } this.next = 1 - i; this.wait = 0; }
    } else if (locked) this.due = -1; else {
      let best = -1, score = 0, way = 0;
      for (let i = 0; i < 2; i++) {
        const f = this.f[i], o = this.f[1 - i]; if (!f.down || f.held || o.held) continue;
        if (!o.down && !(hurry > 0.9 && o.t > o.dur * 0.7)) continue; // one of them carries him
        const gy = this.home(i, x, z, yaw, s, OFF), ex = OFF[0] - f.x, ez = OFF[2] - f.z, err = Math.sqrt(ex * ex + ez * ez), ye = Math.abs(wrap(gy - f.yaw));
        const along = sp > 0.05 ? (ex * vx + ez * vz) / sp : 0;
        // the foot on the side we are travelling toward goes first
        const lead = sp > 0.15 ? Math.sign(((f.x - o.x) * vx + (f.z - o.z) * vz) / sp) * 0.05 : 0;
        const turn = beat >= 0 && (sp > 0.05 ? (f.x - o.x) * vx + (f.z - o.z) * vz >= 0 : i === s.lead) === (beat === 0), full = (0.1 + 0.05 * Math.min(1, sp / 1.5)) * k * (1 + 1.3 * stroll * Math.min(1, sp));
        const need = beat === -2 ? Math.min(f.since > 0.45 && sp < 0.12 ? 0.055 * k : 1e9, full) : turn ? Math.max(0.03 * k, full * 0.15) : full * 1.8;
        const sc = Math.max(err, along) / need + ye / 0.55 + lead * 6; if ((err > need || ye > 0.5) && sc > score) { score = sc; best = i; way = Math.max(err, along); }
      }
      // nobody lifts a foot he is standing on: the weight goes over to the other one first
      const calm = beat !== -2 && sp < 0.2 && hurry < 0.3 && stroll < 0.5 && !this.over && !(best >= 0 && way > 0.11 * k) /* that far off he has no time for it */; if (calm && this.due >= 0 && (this.f[this.due].held || !this.f[this.due].down || !this.f[1 - this.due].down)) this.due = -1; if (!calm) this.due = -1; if (this.due >= 0) best = this.due; if (best >= 0 && calm) { if (this.due !== best) { this.due = best; this.dueT = 0; } this.dueT += dt; if (this.dueT < SHIFT) best = -1; else { this.due = -1; const gy = this.home(best, x, z, yaw, s, OFF), f = this.f[best]; way = Math.hypot(OFF[0] - f.x, OFF[2] - f.z); if (way < 0.012 * k && Math.abs(wrap(gy - f.yaw)) < 0.1) best = -1; } }
      if (best >= 0) {
        this.lift(best, (Math.max(0.19, 0.33 - 0.04 * Math.min(2, sp) - 0.2 * Math.min(0.7, hurry) + 0.05 * heavy) + 0.2 * stroll * Math.min(1, sp * 1.5)) * (1 + 0.25 * lame[best]) * (0.92 + 0.08 * k) + (sp < 0.12 ? 0.03 : 0) + 0.5 * (Math.min(0.5, way) - 0.2) * (1 - Math.min(1, 1.7 * hurry)), (0.03 + 0.016 * Math.min(1.5, sp)) * k * this.pick * (1 - 0.55 * heavy) * (1 - 0.4 * lame[best]));
      }
    }
    { const w = (i: number): number => (this.f[i].down ? 1 : 0); this.side += (w(0) - w(1) - this.side) * (1 - Math.exp(-dt * 14)); }
    { const on = this.due >= 0 ? (this.due === 0 ? -1 : 1) : !this.f[0].down && this.f[1].down ? -1 : !this.f[1].down && this.f[0].down ? 1 : 0; this.shift += (on * (1 - this.walk) - this.shift) * (1 - Math.exp(-dt * (on ? 13 : 7))); }
    for (let i = 0; i < 2; i++) { const f = this.f[i], behind = walks && stroll > 0 ? -((f.x - x) * vx + (f.z - z) * vz) / sp / k : 0, want = f.held ? 0.3 : f.down ? Math.max(heel[i], 0.8 * stroll * smooth(0.06, 0.42, behind)) /* out for a walk his heel leaves the canvas as he goes over the foot: a flat one would pull his hips down */ : Math.max(heel[i] * (0.55 + 0.25 * f.crisp), Math.min(f.heel, 0.8 * stroll * (1 - smooth(0.12, 0.5, f.t / f.dur))) /* and stays up until the leg has swung in under him */); f.heel += (want - f.heel) * (1 - Math.exp(-dt * 22)); this.place(i); }
  }
  /** How much further than in his stance foot `a` is ahead of foot `b` the way he goes. */
  private apart(a: Foot, b: Foot, dx: number, dz: number, yaw: number, s: StanceSpot): number { const i = a === this.f[0] ? 0 : 1; this.home(i, 0, 0, yaw, s, OFF); const x = OFF[0], z = OFF[2]; this.home(1 - i, 0, 0, yaw, s, OFF); return (a.x - b.x) * dx + (a.z - b.z) * dz - (x - OFF[0]) * dx - (z - OFF[2]) * dz; }
  /** Out for a walk he sets no foot further in front of the one he stands on than his step is long: a late foot would else make a lunge of it. */
  private near(i: number, dx: number, dz: number, most: number): void { const o = this.f[1 - i]; if (!o.down) return; const over = (OFF[0] - o.x) * dx + (OFF[2] - o.z) * dz - most; if (over > 0) { OFF[0] -= dx * over; OFF[2] -= dz * over; } }
  /** The hip above this foot has no more room behind it: the foot cannot stay, whatever he is doing. */
  peel(i: number): void { const f = this.f[i], o = this.f[1 - i]; if (f.down && !f.held && !o.held && (o.down || o.t > o.dur * 0.6)) this.lift(i, 0.17 + 0.22 * Math.max(0, Math.hypot(o.x - f.x, o.z - f.z) / this.rig.k - 0.35) /* a leg left far behind has further to go */, 0.03 * this.rig.k); }
  /** A foot in the air is wanted on the canvas in `left` seconds. */
  quick(i: number, left: number, dt: number): void { const f = this.f[i], rest = f.dur - f.t; if (!f.down && !f.held && rest > left) f.t += dt * (rest / left - 1); }
  /** Step to a chosen spot: the foot that carries a man into range as he strikes. Skims the canvas. */
  step(i: number, dx: number, dz: number, dur: number): boolean { const f = this.f[i], o = this.f[1 - i]; if (f.held || f.down && !o.down && !o.held && o.t < o.dur * 0.8 /* somebody has to stand */) return false; /* already in the air: this is where it goes instead */ if (this.next === i) { this.next = 1 - i; this.wait = 0; } dur = Math.max(dur, f.down ? 0.07 : 0.14) /* no leg is quicker */; this.sent = dur; this.lift(i, dur, Math.max(f.y, 0.022 * this.rig.k)); f.set = true; f.gx = f.x + dx; f.gz = f.z + dz; f.gyaw = f.yaw; return true; }
  /** A kick takes the foot from under him: it is off at once with the speed of the blow (`v` m/s along x, z, and up), swings, and is put down again (dx, dz) from where it stood. */
  knock(i: number, dx: number, dz: number, vx: number, vz: number, up: number, dur: number): void { const f = this.f[i]; if (f.held) return; this.lift(i, dur, 0); f.set = true; f.gx = f.x + dx; f.gz = f.z + dz; f.gyaw = f.yaw; f.free = true; qcopy(f.from, f.q); f.vx = vx; f.vz = vz; f.vy = up; }
  /** The leg is not there yet: the foot is still on its way for a moment. False when it has had long enough: then it comes down where it is. */
  late(i: number): boolean { const f = this.f[i]; if (f.over > 1 || this.over) return false; f.over++; this.wait = 0; f.down = false; f.t = f.dur * 0.97; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.gx = f.x; f.gz = f.z; f.gyaw = f.yaw; f.set = true; f.free = false; f.lift = 0; return true; }
  /** Hung up on somebody else's leg and not where its step was to end: it comes down where it is. `ball`, `turn`: as it is drawn. */
  drop(i: number, ball: Vec, turn: Quat): void { const f = this.f[i], o = this.f[1 - i], y = Math.max(0, ball[1]); this.lift(i, Math.max(o.down || o.held ? 0.09 : 0.04 /* somebody has to stand */, Math.min(o.down ? 0.24 : 0.12, 0.06 + y * 0.5)), y); f.x = f.fx = f.gx = ball[0]; f.z = f.fz = f.gz = ball[2]; f.y = y; f.yaw = f.fyaw = f.gyaw = Math.atan2(2 * (turn[0] * turn[2] + turn[3] * turn[1]), 1 - 2 * (turn[0] * turn[0] + turn[1] * turn[1])); f.set = true; f.free = true; f.dropped = true; qcopy(f.from, turn); f.vx = f.vy = f.vz = 0; }
  private lift(i: number, dur: number, h: number): void { const f = this.f[i]; f.down = false; f.set = false; f.dropped = false; f.over = 0; f.t = 0; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.gx = NaN; f.dur = dur; f.lift = h; f.free = false; f.pitch = 0; f.crisp = this.hurry; }
  /** Ankle position and foot rotation from the ball, heel lift and pivot. */
  place(i: number, pivot = 0): void {
    const f = this.f[i], r = this.rig, a = r.leg[i].end * 3, t = r.id[i ? 'toeR' : 'toeL'] * 3, R = r.rest, ballY = R[t + 1];
    qeuler(f.q, f.yaw + pivot, f.heel * 0.95 * (f.pitch < 0 ? Math.max(0, 1 + f.pitch / 0.2) : 1) + f.pitch, 0); if (f.free) qslerp(f.q, f.from, f.q, smooth(0, 0.85, f.t / f.dur)); vset(OFF, R[a] - R[t], R[a + 1] - ballY, R[a + 2] - R[t + 2]); qrot(OFF, f.q, OFF);
    // keep the ball itself on the floor: it sits at its rest height above the sole
    vset(f.ankle, f.x, f.y + ballY, f.z); vadd(f.ankle, f.ankle, OFF);
  }
}
