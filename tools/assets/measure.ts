/** Numbers for judging animation without eyes. Shared by tools/assets/check.ts and tests/unit/render-anim.test.ts. */
import { A, CHANNELS, at, read } from '../../src/render/anim/anatomy';
import type { MatchAnim } from '../../src/render/anim/match';
import type { FighterAnim } from '../../src/render/anim/fighter';
import { closest, segSeg } from '../../src/render/anim/collide';
import { AHEAD } from '../../src/shared/lag';
import { len, q4, qlog, qrel, qrotInv, twistAngle, v3, vsub } from '../../src/render/core/q';
import type { CapsuleSet } from '../../src/render/anim/solver';

export interface Report {
  frames: number; /** worst slide of the ball of a planted foot in one tick, and mean speed while planted */ skateMax: number; skateSpeed: number;
  floor: number; own: number; opp: number; popTrunk: number; popArm: number; popLeg: number; popWhere: string; popArmAt: string; wrist: number; neck: number; spine: number; knee: number; weapon: number; floorAt: string; /** upper-arm roll, and how far behind the chest an elbow gets while above the shoulder */ roll: number; behind: number;
}
const DEG = 180 / Math.PI, hit = closest(), Q = q4(), V = v3(), U = v3();
const ANG = new Float64Array(CHANNELS);
export class Meter {
  r: Report = { frames: 0, skateMax: 0, skateSpeed: 0, floor: 0, own: 0, opp: 0, popTrunk: 0, popArm: 0, popLeg: 0, popWhere: '', popArmAt: '', wrist: 0, neck: 0, spine: 0, knee: 0, weapon: 0, floorAt: '', roll: 0, behind: 0 };
  private prev: { q: Float64Array; toe: number[][]; planted: boolean[] }[] = []; private skateSum = 0; private skateN = 0; ignoreLimb = -1;
  /** The picture is `AHEAD` ticks behind: which feet stood then. */ private readonly stood: boolean[][][] = [[], []]; skateAt = '';
  constructor(private readonly an: MatchAnim) {}
  /** Call after every tick. tag names the moment for the worst-offender report. striker: fighter whose striking limb may touch the opponent. */
  tick(tag: string, striker = -1, limb = ''): void {
    const R = this.r; R.frames++;
    for (let i = 0; i < 2; i++) {
      const f = this.an.f[i], p = f.pose, rig = p.rig, id = rig.id, toe = [p.P[id.toeL], p.P[id.toeR]].map((x) => [x[0], x[1], x[2]]), was = this.stood[i]; was.push([0, 1].map((s) => f.feet.f[s].down && !f.feet.f[s].held && f.grounded === false)); if (was.length > AHEAD + 1) was.shift(); const planted = was[0], old = this.prev[i], caps = this.an.caps(i);
      const L = new Float64Array(rig.n * 4); for (let b = 0; b < rig.n; b++) { const pa = rig.parent[b]; if (pa < 0) L.set(p.W[b], b * 4); else { qrel(Q, p.W[pa], p.W[b]); L.set(Q, b * 4); } }
      if (old) {
        for (let s = 0; s < 2; s++) if (planted[s] && old.planted[s]) { const d = Math.hypot(toe[s][0] - old.toe[s][0], toe[s][2] - old.toe[s][2]); this.skateSum += d; this.skateN++; if (d > R.skateMax) { R.skateMax = d; this.skateAt = `foot ${s} man ${i} ${tag}`; } }
        for (let b = 0; b < rig.n; b++) { const n = rig.names[b]; if (/^f\d|^eye|jaw|T[LR]$|delt|glute|toe/.test(n)) continue; const o = b * 4, d = Math.abs(L[o] * old.q[o] + L[o + 1] * old.q[o + 1] + L[o + 2] * old.q[o + 2] + L[o + 3] * old.q[o + 3]), a = 2 * Math.acos(Math.min(1, d)) * DEG, k = /arm|hand|clav/.test(n) ? 'popArm' : /thigh|shin|foot/.test(n) ? 'popLeg' : 'popTrunk'; if (a > R[k]) { R[k] = a; if (k === 'popArm') R.popArmAt = `${n} ${tag}`; else R.popWhere = `${n} ${tag}`; } }
      }
      this.prev[i] = { q: L, toe, planted };
      for (const c of caps.all) { if (/hand|foot/.test(c.name)) continue; const y = Math.min(c.a[1], c.b[1]) - c.r; if (-y > R.floor) { R.floor = -y; R.floorAt = `${c.name} ${tag}`; } }
      for (const n of ['footL', 'footR']) { const c = caps.by[n], y = Math.min(c.a[1], c.b[1]) - c.r; if (-y > R.floor) { R.floor = -y; R.floorAt = `${n} ${tag}`; } }
      const o = this.an.f[1 - i]; R.own = Math.max(R.own, pen(f.solver.caps, f.solver.caps, true, '')); R.opp = Math.max(R.opp, pen(f.solver.caps, o.solver.caps, false, i === striker ? limb : ''));
      read(f.solver, f.solver.an, ANG); for (let s = 0; s < 2; s++) { R.roll = Math.max(R.roll, Math.abs(ANG[at(A.ArmRoll, s)])); const u = p.W[id.upper]; vsub(V, p.P[rig.arm[s].end], p.P[rig.arm[s].root]); qrotInv(V, u, V); if (V[1] > 0.02) R.behind = Math.max(R.behind, -V[2]); }
      for (let s = 0; s < 2; s++) { const l = rig.arm[s]; qrel(Q, p.W[id[s ? 'farmTR' : 'farmTL']], p.W[l.end]); qlog(V, Q); R.wrist = Math.max(R.wrist, len(V) * DEG); vsub(V, p.P[rig.leg[s].end], p.P[rig.leg[s].mid]); vsub(U, p.P[rig.leg[s].mid], p.P[rig.leg[s].root]); }
      qrel(Q, p.W[id.upper], p.W[id.head]); qlog(V, Q); R.neck = Math.max(R.neck, len(V) * DEG); qrel(Q, p.W[id.hips], p.W[id.upper]); R.spine = Math.max(R.spine, Math.abs(twistAngle(Q, [0, 1, 0])) * DEG);
    }
    R.skateSpeed = this.skateN ? (this.skateSum / this.skateN) * 60 : 0;
  }
}
/** Deepest limb capsule inside a torso, metres (centre-line test, forearms and thighs beyond their attached third). */
function pen(a: CapsuleSet, b: CapsuleSet, self: boolean, skip: string): number {
  let m = 0; for (const c of [...a.legs, ...a.arms]) { if (skip && c.name === skip) continue; if (self && /thigh|uarm/.test(c.name)) continue; for (const t of b.torso) { if (t.name === 'neck' || (self && /shoulders/.test(t.name))) continue; segSeg(hit, c.a, c.b, t.a, t.b); const d = c.r + t.r - hit.d; if (d > m) m = d; } } return m;
}
export type Anim = FighterAnim;
