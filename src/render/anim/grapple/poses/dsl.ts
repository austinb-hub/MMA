/** OWNER: Agent 2. Short names for writing PairPoses. Conventions: poseSpec.ts and the top of sim/grapple/graph.ts. */
import type { AnchorName, BodyPose, Grip, LimbGoal, PairPose, Target, V3 } from '../poseSpec';

export const opp = (a: AnchorName, x = 0, y = 0, z = 0): Target => (x || y || z ? { on: `opp.${a}`, off: [x, y, z] } : { on: `opp.${a}` });
export const own = (a: AnchorName, x = 0, y = 0, z = 0): Target => (x || y || z ? { on: `own.${a}`, off: [x, y, z] } : { on: `own.${a}` });
/** One limb: where, which way the elbow/knee points, grip, palm or toe direction. */
export const L = (at: Target, pole?: V3, grip?: Grip, dir?: V3): LimbGoal => {
  const g: LimbGoal = { at }; if (pole) g.pole = pole; if (grip) g.grip = grip; if (dir) g.dir = dir; return g;
};
export interface BodyArgs {
  /** pelvis: position, facing, spine direction */ p: [V3, V3, V3];
  /** chest: facing, spine direction */ c: [V3, V3];
  look: V3; hu?: V3;
  hL: LimbGoal; hR: LimbGoal; fL: LimbGoal; fR: LimbGoal;
}
export const body = (a: BodyArgs): BodyPose => ({
  pelvis: { at: a.p[0], fwd: a.p[1], up: a.p[2] }, chest: { fwd: a.c[0], up: a.c[1] }, head: a.hu ? { look: a.look, up: a.hu } : { look: a.look },
  handL: a.hL, handR: a.hR, footL: a.fL, footR: a.fR,
});
export type Edit = Partial<BodyArgs>;
/** A changed copy of a body: only what is given changes. */
export const edit = (b: BodyPose, e: Edit): BodyPose => ({
  pelvis: e.p ? { at: e.p[0], fwd: e.p[1], up: e.p[2] } : b.pelvis, chest: e.c ? { fwd: e.c[0], up: e.c[1] } : b.chest,
  head: e.look ? (e.hu ? { look: e.look, up: e.hu } : { look: e.look }) : b.head,
  handL: e.hL ?? b.handL, handR: e.hR ?? b.handR, footL: e.fL ?? b.footL, footR: e.fR ?? b.footR,
});
export const pair = (top: BodyPose, bottom: BodyPose): PairPose => ({ top, bottom });
export const tweak = (p: PairPose, top: Edit, bottom: Edit = {}): PairPose => ({ top: edit(p.top, top), bottom: edit(p.bottom, bottom) });

const mapT = (t: Target, f: (v: V3) => V3): Target => (Array.isArray(t) ? f(t) : t);
const mapL = (l: LimbGoal, f: (v: V3) => V3, d: (v: V3) => V3): LimbGoal => { const o: LimbGoal = { at: mapT(l.at, f) }; if (l.pole) o.pole = d(l.pole); if (l.grip) o.grip = l.grip; if (l.dir) o.dir = d(l.dir); return o; };
/** Rigidly move a body: turn by yaw (+ = +Z toward +X), then shift. Grips on bodies stay grips. */
export function move(b: BodyPose, yaw: number, dx = 0, dy = 0, dz = 0): BodyPose {
  const s = Math.sin(yaw), c = Math.cos(yaw), d = (v: V3): V3 => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c], f = (v: V3): V3 => { const q = d(v); return [q[0] + dx, q[1] + dy, q[2] + dz]; };
  return {
    pelvis: { at: f(b.pelvis.at), fwd: d(b.pelvis.fwd), up: d(b.pelvis.up) }, chest: { fwd: d(b.chest.fwd), up: d(b.chest.up) }, head: b.head.up ? { look: d(b.head.look), up: d(b.head.up) } : { look: d(b.head.look) },
    handL: mapL(b.handL, f, d), handR: mapL(b.handR, f, d), footL: mapL(b.footL, f, d), footR: mapL(b.footR, f, d),
  };
}
/** The same posture seen from the other side of a symmetrical position. */
export const spin = (b: BodyPose): BodyPose => move(b, Math.PI);
export const shift = (p: PairPose, dx: number, dy: number, dz: number): PairPose => ({ top: move(p.top, 0, dx, dy, dz), bottom: move(p.bottom, 0, dx, dy, dz) });
export const turn = (p: PairPose, yaw: number, dx = 0, dz = 0): PairPose => ({ top: move(p.top, yaw, dx, 0, dz), bottom: move(p.bottom, yaw, dx, 0, dz) });
/** Swap who is called top. */
export const flip = (p: PairPose): PairPose => ({ top: p.bottom, bottom: p.top });
