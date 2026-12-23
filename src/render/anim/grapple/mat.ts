/**
 * Everything two men do on the canvas is a movement laid out beforehand (track.ts): out of one position into the next, up to hit and down again, deeper
 * into a hold and out of it. This file knows which movement belongs to what the simulation says, keeps them, and puts the bodies where the movement
 * has them, with what flesh adds on top. Hands and feet that hold the other man stay on him, whatever either of them does.
 */
import type { GrappleState } from '../../../shared/state';
import { type Vec, qcopy, qrot, qrotInv, v3, vadd, vcopy, vsub } from '../../core/q';
import type { FighterAnim } from '../fighter';
import { FL, Goals } from '../goals';
import { type Frame, type PairKeyGoals, mirrorKey } from '../pair';
import { edgeRef } from './mats';
import type { PairPose } from './poseSpec';
import { Loom, type Track, type TrackKey, Drift, asGoals, mirrorTrack, playTrack, pose } from './track';

/** Seconds in which a man lets go of whatever he was doing before a movement began. */ const LASTS = 0.4;
const A = v3(), ORIGIN: Frame = { x: 0, z: 0, yaw: 0 };
export class Mat {
  readonly loom: Loom; private readonly stills = new Map<PairPose, PairKeyGoals[]>(); private readonly tracks = new Map<string, Track>();
  /** The other man's bone in the frame of which a hand is held, and where in it. */ private readonly on = new Int16Array(8); private readonly spot: Vec[] = Array.from({ length: 8 }, () => v3());
  private readonly g: [Goals, Goals] = [new Goals(), new Goals()];
  constructor(private readonly f: readonly [FighterAnim, FighterAnim]) { this.loom = new Loom(f[0].rig, f[1].rig); }
  /** Two men lying still: the key, with nobody in anybody. Side 0. */
  private still(p: PairPose, top: number): PairKeyGoals { let c = this.stills.get(p); if (!c) this.stills.set(p, (c = [])); return (c[top] ??= this.loom.key(p, top)); }
  /** The movement through these poses, for side 0 or its mirror image. `id` names it. */
  private track(id: string, side: number, keys: () => TrackKey[], moments?: number): Track { const k = id + side; let t = this.tracks.get(k); if (t) return t; if (side) { t = mirrorTrack(this.track(id, 0, keys, moments), [this.f[0].rig, this.f[1].rig]); } else t = this.loom.make(keys(), moments); this.tracks.set(k, t); return t; }
  /** What the state says is being done, as a movement; null when it is not one of the canvas. */
  moving(g: GrappleState): { t: Track; id: string } | null {
    const r = g.entry === 1 ? null : edgeRef(g); if (!r) return null;
    return { id: `${r.id}/${g.side}`, t: this.track(r.id, g.side, () => { const k: TrackKey[] = [{ t: 0, key: this.still(r.from, r.top), f: ORIGIN }], other = (q: PairKeyGoals): PairKeyGoals => (r.toSide === 1 ? mirrorKey(q) : q); for (const q of r.keys) k.push({ t: q.t, key: other(this.still(q.pose, r.top)), f: ORIGIN }); if (r.to) k.push({ t: 1, key: other(this.still(r.to, r.toTop)), f: r.end }); return k; }) };
  }
  /** Through poses of one position, at these depths. */
  through(id: string, top: number, side: number, poses: readonly (readonly [number, PairPose])[], moments?: number): Track { return this.track(id, side, () => poses.map(([t, p]) => ({ t, key: this.still(p, top), f: ORIGIN })), moments); }
  private now = ''; private readonly drift = [new Drift(), new Drift()];
  /** They are not on the canvas now, or somebody else moves them. */ off(): void { this.now = ''; }
  /** Both men where the movement has them at p, as goals in the world. Then `place` after whatever else moves them. */
  lay(id: string, t: Track, p: number, fr: Frame, dt: number): void {
    const { f, on, spot } = this, G: [Goals, Goals] = [f[0].g, f[1].g], fresh = id !== this.now; if (fresh && this.now === '') for (let i = 0; i < 2; i++) asGoals(f[i].solver, this.g[i]); playTrack(t, p, fr, G); if (fresh) { this.now = id; for (let i = 0; i < 2; i++) this.drift[i].take(this.g[i], G[i]); } for (let i = 0; i < 2; i++) this.drift[i].give(G[i], dt, LASTS);
    for (let i = 0; i < 2; i++) { pose(f[i].solver, G[i]); this.g[i].copy(G[i]); }
    const m = Math.round(Math.max(0, Math.min(1, p / t.until)) * (t.g.length - 1)) * 8; for (let i = 0; i < 2; i++) { const o = f[1 - i].solver.pose; for (let l = 0; l < 4; l++) { const q = i * 4 + l, b = (on[q] = t.grip[m + q]); if (b < 0) continue; vsub(A, G[i].pos[l], o.P[b]); qrotInv(spot[q], o.W[b], A); } }
  }
  /** The bodies. `nudge`: a hand that lets go and takes hold again, a foot set anew. */
  place(nudge: readonly (readonly Vec[])[]): void {
    const { f, on, spot } = this; for (let i = 0; i < 2; i++) for (let l = 0; l < 4; l++) { const g = f[i].g; vadd(g.pos[l], g.pos[l], nudge[i][l]); if (l >= FL && g.pos[l][1] < 0.06) g.pos[l][1] = Math.min(0.06, this.g[i].pos[l][1]); }
    for (let i = 0; i < 2; i++) pose(f[i].solver, f[i].g);
    for (let n = 0; n < 2; n++) for (let i = 0; i < 2; i++) { const g = f[i].g, o = f[1 - i].solver.pose; let any = false; for (let l = 0; l < 4; l++) { const q = i * 4 + l, b = on[q]; if (b < 0) continue; any = true; qrot(A, o.W[b], spot[q]); vadd(g.pos[l], o.P[b], A); vadd(g.pos[l], g.pos[l], nudge[i][l]); } if (any) pose(f[i].solver, g); }
    // whatever comes after speaks of palms
    for (let i = 0; i < 2; i++) { const g = f[i].g, S = f[i].solver; for (let l = 0; l < 2; l++) { S.pose.point(A, S.rig.arm[l].end, S.rig.palmPoint[l]); vcopy(g.pos[l], A); qcopy(g.q[l], S.pose.W[S.rig.arm[l].end]); } }
  }
}
