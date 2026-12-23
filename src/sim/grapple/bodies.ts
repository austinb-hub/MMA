/** OWNER: Agent 2. Where the pair is: frame motion, cage, and both fighters' roots, all continuous from tick to tick. */
import type { GrappleState, MatchState } from '../../shared/state';
import { CAGE_APOTHEM, CAGE_SIDES, DT, FENCE_BODY_MARGIN } from '../../shared/constants';
import { Move, Pos as P } from '../../shared/ids';
import { TAU, angleDelta, approach, clamp, clamp01, dcos, dsin, lerp, smoothstep, wrapAngle } from '../../shared/math';
import { WEIGHT_CLASSES } from '../../data/roster';
import { CAGE_NORMALS_X as NX, CAGE_NORMALS_Z as NZ, constrainToCage } from '../cage';
import type { Edge, RootDef } from './graph';
import { POSITIONS, activeEdge, frameDelta } from './graph';

/** Fastest a body's root may travel (m/s) and turn (rad/s). Shots and throws are allowed to be quicker than a walk. */
export const ROOT_SPEED = 1.9, SHOT_SPEED = 3.4, ROOT_TURN = 9;

/** Value of `grapple.burst` while the referee is breaking them: they end further apart than when a man works himself free. */ export const BROKEN = 2;

export interface Frame { x: number; z: number; yaw: number }
const START: Frame = { x: 0, z: 0, yaw: 0 }, END: Frame = { x: 0, z: 0, yaw: 0 };
/** Frames at both ends of the current move. They ride along with g, which sits between them at p. Shared objects: copy to keep. */
export function moveFrames(s: MatchState): { start: Frame; end: Frame; p: number; entry: boolean } {
  const g = s.grapple, p = g.move === Move.None ? 0 : clamp01(g.mt / Math.max(1, g.mdur));
  START.x = END.x = g.x; START.z = END.z = g.z; START.yaw = END.yaw = g.yaw;
  if (g.move !== Move.None) {
    const e = activeEdge(g.pos, g.move, g.to, g.mover === g.top ? 0 : 1);
    if (e) framesFor(g, e, p);
  }
  return { start: START, end: END, p, entry: g.entry === 1 };
}
function framesFor(g: GrappleState, e: Edge, p: number): void {
  const d = frameDelta(e, g.mover === g.top ? 0 : 1, g.side, g.toSide);
  const y0 = g.yaw - d.yaw * p, sn = dsin(y0), cs = dcos(y0);
  const wx = d.x * cs + d.z * sn, wz = -d.x * sn + d.z * cs;
  START.yaw = y0; START.x = g.x - wx * p; START.z = g.z - wz * p;
  END.yaw = y0 + d.yaw; END.x = START.x + wx; END.z = START.z + wz;
}
/** Carry the frame along a move as its progress goes from p0 to p1 (either direction). Exactly reversible. */
export function advanceFrame(g: GrappleState, e: Edge, p0: number, p1: number): void {
  framesFor(g, e, p0);
  g.x = lerp(START.x, END.x, p1); g.z = lerp(START.z, END.z, p1);
  g.yaw = wrapAngle(START.yaw + (END.yaw - START.yaw) * p1);
}

const root = { x: 0, z: 0, yaw: 0 }, APART = { x: 0, z: 0, yaw: 0 };
function place(fr: Frame, r: RootDef, side: number, out: Frame): void {
  const sn = dsin(fr.yaw), cs = dcos(fr.yaw), x = side === 1 ? -r.x : r.x;
  out.x = fr.x + x * cs + r.z * sn; out.z = fr.z - x * sn + r.z * cs;
  out.yaw = wrapAngle(fr.yaw + (side === 1 ? -r.yaw : r.yaw));
}
const A: Frame = { x: 0, z: 0, yaw: 0 }, B: Frame = { x: 0, z: 0, yaw: 0 };
/** Where fighter `i` belongs this tick. */
export function rootTarget(g: GrappleState, i: number, e: Edge | null): Frame {
  const from = POSITIONS[g.pos], isTop = i === g.top;
  if (!e) { START.x = g.x; START.z = g.z; START.yaw = g.yaw; place(START, isTop ? from.top : from.bottom, g.side, root); return root; }
  const p = clamp01(g.mt / Math.max(1, g.mdur)), w = smoothstep(p);
  framesFor(g, e, p);
  place(START, isTop ? from.top : from.bottom, g.side, A);
  const to = POSITIONS[g.to], topAfter = i === g.toTop;
  if (g.entry === 1) { place(END, topAfter ? to.top : to.bottom, g.toSide, root); return root; }
  // Leaving: whoever stands where keeps their own end, so nobody walks through anybody.
  if (g.to === P.None) { const r = isTop ? to.top : to.bottom, k = g.burst === BROKEN ? 0.8 / 0.45 : 1; APART.x = r.x; APART.z = r.z * k; APART.yaw = r.yaw; place(END, APART, 0, B); }
  else place(END, topAfter ? to.top : to.bottom, g.toSide, B);
  let dx = B.x - A.x, dz = B.z - A.z;
  root.x = A.x + dx * w; root.z = A.z + dz * w;
  let turn = angleDelta(A.yaw, B.yaw);
  if (turn > 3.1 || turn < -3.1) turn = g.side === 1 ? -Math.abs(turn) : Math.abs(turn); // an about-turn: which way round is the side's choice
  root.yaw = wrapAngle(A.yaw + turn * w);
  if (e.arc > 0) {
    // Walk round, not through.
    const l = Math.sqrt(dx * dx + dz * dz);
    if (l > 0.2) { const b = 4 * w * (1 - w) * e.arc * (g.toSide === 1 ? -1 : 1); dx /= l; dz /= l; root.x += dz * b; root.z -= dx * b; }
  }
  return root;
}

/** Keep the whole pair inside the cage by easing the frame inward, never by a jump. Also measures how close the fence is. */
export function cageFrame(s: MatchState, e: Edge | null): void {
  const g = s.grapple, p = e ? clamp01(g.mt / Math.max(1, g.mdur)) : 0, a = POSITIONS[g.pos], b = e ? POSITIONS[g.to] : a;
  const f = lerp(a.reachF, b.reachF, p), r = lerp(a.reachB, b.reachB, p), sn = dsin(g.yaw), cs = dcos(g.yaw);
  const step = 1.6 * DT;
  let near = 1e9;
  for (let k = 0; k < CAGE_SIDES; k++) {
    const nx = NX[k], nz = NZ[k], along = nx * sn + nz * cs, at = nx * g.x + nz * g.z;
    const over = at + Math.max(along * f, -along * r, 0.42) - CAGE_APOTHEM;
    if (over > 0) { const m = Math.min(over, step); g.x -= nx * m; g.z -= nz * m; }
    if (CAGE_APOTHEM - at < near) near = CAGE_APOTHEM - at;
  }
  const fenceTo = e && g.to !== P.None ? g.to : g.pos;
  if (fenceTo === P.FenceClinch || fenceTo === P.SeatedFence) alignToFence(g, POSITIONS[fenceTo].reachF);
  g.fence = clamp01(a.standing ? 1 - (near - 0.5) / 0.9 : (2.0 - near) / 0.9);
}
/** Square up to the nearest panel and put the bottom fighter's back on it. */
function alignToFence(g: GrappleState, reach: number): void {
  let k0 = 0, best = -1e9;
  for (let k = 0; k < CAGE_SIDES; k++) { const at = NX[k] * g.x + NZ[k] * g.z; if (at > best) { best = at; k0 = k; } }
  const turn = angleDelta(g.yaw, (k0 * TAU) / CAGE_SIDES);
  g.yaw = wrapAngle(g.yaw + clamp(turn, -2.8 * DT, 2.8 * DT));
  const m = clamp(CAGE_APOTHEM - reach - best, -1.4 * DT, 1.4 * DT);
  g.x += NX[k0] * m; g.z += NZ[k0] * m;
}
/** Move both roots toward where the position puts them, no faster than a body can go. */
export function moveRoots(s: MatchState, e: Edge | null): void {
  const g = s.grapple, wc = WEIGHT_CLASSES[s.weightClass];
  const quick = e !== null && (e.takedown || e.move === Move.ShootDouble || e.move === Move.ShootSingle || e.move === Move.SprawlDefend);
  const max = (quick ? SHOT_SPEED : ROOT_SPEED * (0.4 + 0.6 * (wc.moveSpeed / 1.95))) * DT;
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i], t = rootTarget(g, i, e), x0 = f.x, z0 = f.z;
    let dx = t.x - f.x, dz = t.z - f.z;
    const l = Math.sqrt(dx * dx + dz * dz);
    if (l > max) { dx *= max / l; dz *= max / l; }
    f.x += dx; f.z += dz;
    constrainToCage(f, FENCE_BODY_MARGIN - 0.06);
    f.vx = (f.x - x0) / DT; f.vz = (f.z - z0) / DT;
    f.yaw = wrapAngle(f.yaw + clamp(angleDelta(f.yaw, t.yaw), -ROOT_TURN * DT, ROOT_TURN * DT));
  }
}
/**
 * Walking a tied-up opponent about: `push` and `turn` are the net of both sticks, -1..1. Two men are twice as much to get going, and
 * once they go they do not stop because somebody lets go of a stick: driving hard gathers speed, easing off gives it back slowly.
 */
export function driveFrame(s: MatchState, push: number, turn: number): void {
  const g = s.grapple, wc = WEIGHT_CLASSES[s.weightClass], want = push * wc.moveSpeed * 0.68, eases = want * g.driveV >= 0 && Math.abs(want) < Math.abs(g.driveV);
  g.driveV = approach(g.driveV, want, wc.accel * (eases ? 0.2 : 0.26 + 0.12 * Math.abs(push)) * DT);
  g.x += dsin(g.yaw) * g.driveV * DT; g.z += dcos(g.yaw) * g.driveV * DT;
  g.yaw = wrapAngle(g.yaw + turn * 1.1 * DT);
}
