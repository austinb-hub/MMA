/** Both fighters for one frame: interpolates the two sim states and runs whichever layer owns each body. No DOM, no WebGL. */
import type { MatchState } from '../../shared/state';
import { ActionKind } from '../../shared/ids';
import { type Vec, v3, vset } from '../core/q';
import type { Rig } from '../body/rig';
import type { ClipLibrary } from './clips';
import { FighterAnim, type FView, newView } from './fighter';
import type { Pose } from './solver';

const lerpA = (a: number, b: number, t: number): number => a + (b - a - 2 * Math.PI * Math.round((b - a) / (2 * Math.PI))) * t;
export function fillView(o: FView, p: MatchState, c: MatchState, i: number, al: number): FView {
  const a = p.fighters[i], b = c.fighters[i], cut = Math.hypot(b.x - a.x, b.z - a.z) > 0.5, k = cut ? 1 : al, L = (x: number, y: number): number => x + (y - x) * k;
  o.s = b; o.x = L(a.x, b.x); o.z = L(a.z, b.z); o.yaw = lerpA(a.yaw, b.yaw, k); o.vx = L(a.vx, b.vx); o.vz = L(a.vz, b.vz); o.hx = L(a.hx, b.hx); o.hy = L(a.hy, b.hy); o.hz = L(a.hz, b.hz);
  const same = a.action.kind === b.action.kind && a.action.strike === b.action.strike && b.action.t > a.action.t;
  o.t = same ? L(a.action.t, b.action.t) : Math.max(0, b.action.t - 1 + k); o.reactT = b.react.t > a.react.t ? L(a.react.t, b.react.t) : Math.max(0, b.react.t - 1 + k); o.modeT = b.modeT > a.modeT ? L(a.modeT, b.modeT) : b.modeT;
  o.tx = same ? L(a.action.tx, b.action.tx) : b.action.tx; o.ty = same ? L(a.action.ty, b.action.ty) : b.action.ty; o.tz = same ? L(a.action.tz, b.action.tz) : b.action.tz;
  o.breath = a.breath + (b.breath - a.breath - Math.round(b.breath - a.breath)) * k; o.tick = c.tick - 1 + k; return o;
}
export class MatchAnim {
  readonly f: [FighterAnim, FighterAnim]; readonly v: [FView, FView] = [newView(), newView()];
  private readonly head: [Vec, Vec] = [v3(), v3()]; private readonly lx = [0, 0]; private readonly lz = [0, 0]; private started = false;
  constructor(rigs: [Rig, Rig], readonly roster: [number, number], lib: ClipLibrary) { this.f = [new FighterAnim(rigs[0], roster[0], lib), new FighterAnim(rigs[1], roster[1], lib)]; }
  pose(i: number): Pose { return this.f[i].pose; }
  update(p: MatchState, c: MatchState, alpha: number, dt: number): void {
    for (let i = 0; i < 2; i++) fillView(this.v[i], p, c, i, alpha);
    const cut = [0, 1].map((i) => !this.started || Math.hypot(this.v[i].x - this.lx[i], this.v[i].z - this.lz[i]) > 0.5);
    for (let i = 0; i < 2; i++) { const f = this.f[i], w = this.v[i]; if (!this.started) vset(this.head[i], w.x, 1.6 * f.rig.k, w.z); else f.headCentre(this.head[i], f.pose); }
    for (let i = 0; i < 2; i++) { this.f[i].update(this.v[i], dt, this.started ? this.f[1 - i].solver.caps : undefined, this.head[1 - i], cut[i]); this.lx[i] = this.v[i].x; this.lz[i] = this.v[i].z; }
    this.started = true; void ActionKind;
  }
}
