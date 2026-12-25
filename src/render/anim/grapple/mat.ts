/**
 * Everything two men do on the canvas is a movement laid out beforehand (track.ts): out of one position into the next, up to hit and down again, deeper
 * into a hold and out of it. This file knows which movement belongs to what the simulation says, keeps them, and puts the bodies where the movement
 * has them, with what flesh adds on top. Hands and feet that hold the other man stay on him, whatever either of them does.
 */
import { type Quat, type Vec, cross, dot, len, norm, perp, q4, qaxis, qcopy, qrot, qrotInv, v3, vadd, vcopy, vmul, vset, vsub } from '../../core/q';
import type { FighterAnim } from '../fighter';
import { FL, Goals } from '../goals';
import type { Frame } from '../pair';
import type { Movement } from './mats';
import type { PoseStore } from './poseStore';
import { OWN, type Track, Drift, asGoals, playTrack, pose } from './track';

/** Seconds in which a man lets go of whatever he was doing before a movement began. */ const LASTS = 0.4;
/** Radians a second. */ const TURNS = 9;
const A = v3(), B = v3(), C = v3(), X = v3(), Q: Quat = q4();
export class Mat {
  /** The other man's bone in the frame of which a hand is held, and where in it. */ private readonly on = new Int16Array(8); private readonly spot: Vec[] = Array.from({ length: 8 }, () => v3());
  private readonly g: [Goals, Goals] = [new Goals(), new Goals()];
  constructor(private readonly f: readonly [FighterAnim, FighterAnim], private readonly store: PoseStore) {}
  /** A movement for the side the state is on. */ track(m: Movement, side: number): Track { return this.store.track(m, side); }
  private now = ''; private readonly drift = [new Drift(), new Drift()];
  /** They are not on the canvas now, or somebody else moves them. */ off(): void { this.now = ''; }
  /** Both men where the movement has them at p, as goals in the world. Then `place` after whatever else moves them. */
  lay(id: string, t: Track, p: number, fr: Frame, dt: number): void {
    const { f, on, spot } = this, G: [Goals, Goals] = [f[0].g, f[1].g], fresh = id !== this.now; if (fresh && this.now === '') for (let i = 0; i < 2; i++) { asGoals(f[i].solver, this.g[i]); for (let l = 0; l < 4; l++) vcopy(this.bent[i * 4 + l], this.g[i].pole[l]); } playTrack(t, p, fr, G); if (fresh) { this.now = id; for (const x of f) x.over = true; }
    for (let i = 0; i < 2; i++) { pose(f[i].solver, G[i]); this.g[i].copy(G[i]); }
    const m = Math.round(Math.max(0, Math.min(1, p / t.until)) * (t.n - 1)) * 8; for (let i = 0; i < 2; i++) { for (let l = 0; l < 4; l++) { const q = i * 4 + l, h = (on[q] = t.grip[m + q]), b = h < 0 ? h : h % OWN, o = f[h < OWN ? 1 - i : i].solver.pose; const was = this.slack[q]; was.fade = Math.exp(-dt / 0.08); if (fresh) { was.b = h; vset(was.rest, 0, 0, 0); } if (b < 0) continue; vsub(A, G[i].pos[l], o.P[b]); qrotInv(spot[q], o.W[b], A); } }
  }
  /** Which way each knee and elbow pointed a moment ago. */ private readonly bent: Vec[] = Array.from({ length: 8 }, () => v3());
  /** A knee or an elbow goes round its own leg or arm no faster than one can, whatever the movement says: pointing the other way takes it a while. */
  private swivel(i: number, G: Goals, dt: number): void {
    const S = this.f[i].solver, P = S.pose, most = TURNS * dt; for (let l = 0; l < 4; l++) {
      const d = l < 2 ? S.rig.arm[l] : S.rig.leg[l - 2], was = this.bent[i * 4 + l]; vsub(X, G.pos[l], P.P[d.root]); if (norm(X) < 0.05) continue; vcopy(A, G.pole[l]); const clear = perp(A, X); vcopy(B, was); const had = perp(B, X); if (had < 0.05) { if (clear > 0.05) vcopy(was, A); continue; }
      if (clear < 0.05) vcopy(A, B); else { cross(C, B, A); const a = Math.atan2(dot(C, X), dot(A, B)); if (Math.abs(a) > most) { qaxis(Q, X[0], X[1], X[2], Math.sign(a) * most); qrot(A, Q, B); } } vcopy(was, A); vcopy(G.pole[l], A);
    }
  }
  /** Per man: how far his hands are up in front of his face, how far his elbows are down at his ribs, how far his arms have been beaten away. 0..1, eased by the caller. */ readonly cover = [[0, 0, 0], [0, 0, 0]];
  /** Per man and hand: put to the canvas to catch the weight (struggle.ts), how far, and where. */ readonly post = Array.from({ length: 4 }, () => ({ w: 0, x: 0, z: 0, set: false }));
  /** Per limb: whom it held, how far that took it from where the movement has it, and what is left of that after it has let go or taken hold of something else. */ private readonly slack = Array.from({ length: 8 }, () => ({ b: -1, at: v3(), off: v3(), rest: v3(), fade: 0 }));
  /** This hand or foot holds nobody. */ free(i: number, l: number): boolean { return this.on[i * 4 + l] < 0; }
  private prop(i: number): void {
    const f = this.f[i], g = f.g, S = f.solver, k = S.rig.k; let any = false; for (let l = 0; l < 2; l++) { const o = this.post[i * 2 + l]; if (o.w < 0.01) continue; any = true; if (o.w > 0.2) this.on[i * 4 + l] = -1; const G = g.pos[l], up = Math.sin(Math.PI * o.w) * 0.05 * k; G[0] += (o.x - G[0]) * o.w; G[1] += (0.085 * k - G[1]) * o.w + up; G[2] += (o.z - G[2]) * o.w; }
    if (any) { pose(S, g); for (let l = 0; l < 2; l++) if (this.post[i * 2 + l].w > 0.01) S.able(l, g.q[l]); pose(S, g); }
  }
  /** Under fire he lets go of whatever he holds. */
  private shield(i: number): boolean {
    const [hi, low, open] = this.cover[i], w = Math.max(hi, low, open); if (w < 0.01) return false; const f = this.f[i], g = f.g, S = f.solver, P = S.pose, id = S.rig.id, k = S.rig.k, up = P.W[id.upper], sum = hi + low + open;
    for (let l = 0; l < 2; l++) {
      const e = l ? -1 : 1, sh = P.P[S.rig.arm[l].root], hd = P.P[id.head]; vset(A, 0, 0, 0); // where the wrist goes, by what he does most
      qrot(B, up, vset(B, e * 0.1 * k, 0.03 * k, 0.15 * k)); for (let q = 0; q < 3; q++) A[q] += (hd[q] + B[q]) * hi; qrot(B, up, vset(B, e * -0.03 * k, -0.2 * k, 0.26 * k)); for (let q = 0; q < 3; q++) A[q] += (sh[q] + B[q]) * low; qrot(B, up, vset(B, e * 0.34 * k, (l ? -0.02 : -0.14) * k, 0.12 * k)); for (let q = 0; q < 3; q++) A[q] += (sh[q] + B[q]) * open;
      for (let q = 0; q < 3; q++) g.pos[l][q] += (A[q] / sum - g.pos[l][q]) * w; if (g.pos[l][1] < 0.05) g.pos[l][1] = 0.05; qrot(B, up, vset(B, e * (0.3 + 0.5 * open), -1 + 0.6 * open, 0.35)); for (let q = 0; q < 3; q++) g.pole[l][q] += (B[q] - g.pole[l][q]) * w; if (w > 0.25) this.on[i * 4 + l] = -1;
    } pose(S, g); for (let l = 0; l < 2; l++) S.able(l, g.q[l]); pose(S, g); return true;
  }
  /** The bodies. `nudge`: a hand that lets go and takes hold again, a foot set anew. */
  place(nudge: readonly (readonly Vec[])[]): void {
    const { f, on, spot } = this; for (let i = 0; i < 2; i++) for (let l = 0; l < 4; l++) { const g = f[i].g; vadd(g.pos[l], g.pos[l], nudge[i][l]); if (l >= FL && g.pos[l][1] < 0.06) g.pos[l][1] = Math.min(0.06, this.g[i].pos[l][1]); }
    for (let i = 0; i < 2; i++) pose(f[i].solver, f[i].g);
    for (let n = 0; n < 2; n++) for (let i = 0; i < 2; i++) for (const own of [false, true]) { /* first what holds the other man, then the hand that closes on his own wrist */ const g = f[i].g, o = f[own ? i : 1 - i].solver.pose; let any = false; for (let l = 0; l < 4; l++) { const q = i * 4 + l, h = on[q], b = h < 0 ? h : h % OWN, G = g.pos[l], was = this.slack[q]; if (own !== h >= OWN) continue; if (!n) vcopy(was.at, G); if (b < 0) vcopy(A, was.at); else { qrot(A, o.W[b], spot[q]); vadd(A, A, o.P[b]); if (!own) vadd(A, A, nudge[i][l]); }
      if (n) { vsub(B, A, was.at); if (was.b !== h) { was.b = h; vsub(was.rest, was.off, B); if (len(was.rest) > 0.4) vset(was.rest, 0, 0, 0); } else vmul(was.rest, was.rest, was.fade); vadd(B, B, was.rest); vcopy(was.off, B); vadd(G, was.at, B); any = true; } else { vcopy(G, A); any ||= b >= 0; } } if (any) pose(f[i].solver, g); }
    for (let i = 0; i < 2; i++) { this.prop(i); this.shield(i); }
    for (let i = 0; i < 2; i++) this.palms(i);
  }
  /** Whatever comes after speaks of palms. */
  private palms(i: number): void { const g = this.f[i].g, S = this.f[i].solver; for (let l = 0; l < 2; l++) { S.pose.point(A, S.rig.arm[l].end, S.rig.palmPoint[l]); vcopy(g.pos[l], A); qcopy(g.q[l], S.pose.W[S.rig.arm[l].end]); } }
  /** He is not yet where the movement has him: what comes after goes on from where he is. */
  where(i: number): void { asGoals(this.f[i].solver, this.f[i].g); this.palms(i); this.f[i].solver.caps.update(); }
}
