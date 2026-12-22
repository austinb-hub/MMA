/**
 * WHERE FLESH IS PRESSED. Every place where a body touches the other man, the canvas or the fence, as data for whoever draws
 * skin: a point on the skin, which way out is, how wide, how deep and how hard. Read from the finished bodies of this frame, so
 * it can never disagree with the picture, and from nothing else but them and the state, so both players get the same.
 *
 * The volumes are the rig's capsules. They are a little fuller than the skin at the waist and a little leaner at the thigh, so
 * treat `depth` as "about this much", and use `press` for how strongly to show it.
 */
import { CAGE_APOTHEM } from '../../../shared/constants';
import type { MatchState } from '../../../shared/state';
import { Pos } from '../../../shared/ids';
import { CAGE_NORMALS_X as NX, CAGE_NORMALS_Z as NZ } from '../../../sim/cage';
import { type Vec, dist, qrotInv, sat, smooth, v3, vcopy, vlerp, vmad, vmul, vset, vsub } from '../../core/q';
import { closest, segSeg } from '../collide';
import type { BodySolver } from '../solver';

export type ContactKind = 'body' | 'limb' | 'hand' | 'canvas' | 'fence';
export interface SkinContact {
  /** Whose skin is pressed in. */ body: 0 | 1;
  /** Rig bone the point rides on. */ bone: number;
  /** Point on the skin and outward normal, relative to that bone's joint in BIND axes: the convention of `rig.anchors[].off`. */ p: Vec; n: Vec;
  /** The same two in the world. */ at: Vec; nAt: Vec;
  /** Radius of the patch, metres. */ r: number;
  /** How far the volumes overlap, metres. 0 to 0.06 is ordinary. */ depth: number;
  /** 0 only just touching .. 1 all his weight on it. Eased over about a tenth of a second. */ press: number;
  /** What presses. */ by: ContactKind;
  /** The same for as long as the same two parts touch. */ id: number;
}
export const MAX_CONTACTS = 48;
/** Parts that press like a hand, like a limb, or like a trunk, and how much of a man's weight they usually carry. */
const kindOf = (n: string): ContactKind => (/^hand/.test(n) ? 'hand' : /^(farm|uarm|thigh|shin|foot)/.test(n) ? 'limb' : 'body');
const HIT = closest(), A = v3(), B = v3(), N = v3();
/** Volumes start pressing this far apart: skin is not a capsule. */ const TOUCH = 0.004;
/** Eased with this time constant, seconds: gone from memory well inside a quarter of a second. */ const EASE = 0.07;

interface Live { press: number; seen: number; c: SkinContact }
export class Contacts {
  /** Strongest first; only the first `count` are valid, and only until the next update. */ readonly list: SkinContact[] = []; count = 0;
  private readonly live = new Map<number, Live>(); private frame = 0; private readonly kinds: ContactKind[]; private k = 1;
  constructor(private readonly s: readonly [BodySolver, BodySolver]) { this.kinds = s[0].caps.all.map((c) => kindOf(c.name)); }
  clear(): void { this.live.clear(); this.count = 0; }

  update(m: MatchState, dt: number): void {
    this.frame++; this.k = 1 - Math.exp(-dt / EASE); const g = m.grapple, [P, Q] = this.s, held = g.pos !== Pos.None;
    // who bears down on whom, and how hard they are working at it
    const work = held ? 0.55 + 0.35 * Math.max(g.sub.id ? 0.4 + 0.6 * g.sub.tightness : 0, g.move ? 0.35 + 0.4 * Math.abs(g.contest) : 0, g.pressure) : 0.45;
    const a = P.caps.all, b = Q.caps.all, n = a.length;
    if (dist(P.pose.P[0], Q.pose.P[0]) < 2.4) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const p = a[i], q = b[j], R = p.r + q.r + TOUCH; if (Math.abs(p.a[1] + p.b[1] - q.a[1] - q.b[1]) > 1.7) continue;
      segSeg(HIT, p.a, p.b, q.a, q.b); const over = R - HIT.d; if (over <= 0) continue;
      const flat = p.r * q.r / (p.r + q.r), r = Math.min(0.14, Math.max(0.025, Math.sqrt(2 * flat * over) * 1.25)), press = work * smooth(0, 0.035, over);
      // the axes may cross: then "out" is still the way one lies on the other
      vcopy(N, HIT.n); vlerp(A, p.a, p.b, HIT.s); vmad(A, A, N, -p.r); vlerp(B, q.a, q.b, HIT.t); vmad(B, B, N, q.r);
      vmul(N, N, -1); this.put(0, i, 1 + j, A, N, r, over, press, this.kinds[j]); vmul(N, N, -1); this.put(1, j, 1 + i, B, N, r, over, press, this.kinds[i]);
    }
    for (let i = 0; i < 2; i++) this.ground(i as 0 | 1, held ? (i === g.top ? 0.6 : 0.65 + 0.35 * g.pressure) : 0.6);
    this.gather();
  }
  /** What the canvas and the fence push against. Feet that merely stand are left out: soles do not show. */
  private ground(i: 0 | 1, load: number): void {
    const all = this.s[i].caps.all; for (let c = 0; c < all.length; c++) {
      const q = all[c]; if (q.name.startsWith('foot')) continue; const ya = q.a[1], yb = q.b[1], y = Math.min(ya, yb), rad = yb < ya && q.name.startsWith('thigh') ? 0.058 : q.r /* a knee is no thicker than its bone */, over = rad + 0.012 - y;
      if (over > 0) { const t = Math.abs(ya - yb) < 1e-4 ? 0.5 : sat(ya < yb ? 0.5 - 6 * (yb - ya) : 0.5 + 6 * (ya - yb)); vlerp(A, q.a, q.b, t); A[1] -= rad; vset(N, 0, -1, 0); this.put(i, c, 90, A, N, Math.min(0.14, Math.max(0.03, rad * 0.95)), over, load * smooth(0, 0.02, over), 'canvas'); }
      const x = (q.a[0] + q.b[0]) / 2, z = (q.a[2] + q.b[2]) / 2; if (x * x + z * z < 16) continue;
      for (let k = 0; k < NX.length; k++) { const at = Math.max(q.a[0] * NX[k] + q.a[2] * NZ[k], q.b[0] * NX[k] + q.b[2] * NZ[k]), o = at + q.r + 0.015 - CAGE_APOTHEM; if (o <= 0) continue; const t = q.a[0] * NX[k] + q.a[2] * NZ[k] > at - 1e-6 ? 0 : 1; vlerp(A, q.a, q.b, t); vset(N, NX[k], 0, NZ[k]); vmad(A, A, N, q.r); this.put(i, c, 91 + k, A, N, q.r * 0.9, o, load * smooth(0, 0.04, o), 'fence'); }
    }
  }
  private put(body: 0 | 1, cap: number, other: number, at: Vec, n: Vec, r: number, depth: number, press: number, by: ContactKind): void {
    const id = (body * 32 + cap) * 128 + other; let l = this.live.get(id); if (!l) { l = { press: 0, seen: 0, c: { body, bone: 0, p: v3(), n: v3(), at: v3(), nAt: v3(), r: 0, depth: 0, press: 0, by, id } }; this.live.set(id, l); }
    const S = this.s[body], bone = S.rig.capsules[cap].bone, c = l.c, W = S.pose.W[bone]; l.seen = this.frame; l.press += (press - l.press) * this.k;
    c.bone = bone; vcopy(c.at, at); vcopy(c.nAt, n); vsub(c.p, at, S.pose.P[bone]); qrotInv(c.p, W, vcopy(B2, c.p)); qrotInv(c.n, W, n); c.r = r; c.depth = depth; c.press = l.press;
  }
  /** Let go of what no longer touches, and hand out the rest by weight. */
  private gather(): void {
    const L = this.list; L.length = 0; for (const [id, l] of this.live) { if (l.seen !== this.frame) { l.press -= l.press * this.k; l.c.press = l.press; l.c.depth *= 1 - this.k; if (l.press < 0.01) { this.live.delete(id); continue; } } L.push(l.c); }
    L.sort((x, y) => y.press * y.r - x.press * x.r || x.id - y.id); if (L.length > MAX_CONTACTS) L.length = MAX_CONTACTS; this.count = L.length;
  }
}
const B2 = v3();
