/**
 * OWNER: Agent 1. Where everybody's body is. Hurt volumes and weapon paths, in world space, from flat state alone.
 * Scratch buffers are module-level and rewritten on every use: nothing here allocates during a tick, and nothing
 * survives between ticks (that would break rollback).
 */
import type { FighterState, MatchState } from '../../shared/state';
import type { FighterDef } from '../../shared/fighter';
import type { StrikeDef } from '../../shared/strike';
import { ActionKind, Limb, Mode, Stance, Weapon, Zone } from '../../shared/ids';
import { PI, dcos, dsin } from '../../shared/math';
import { ROSTER } from '../../data/roster';
import { isLegStrike } from './strikes';

export interface Vec3 { x: number; y: number; z: number }
export const vec3 = (): Vec3 => ({ x: 0, y: 0, z: 0 });

export const HEAD_R = 0.115;
/** Centre of the head above the canvas in the fighter's own stance, with hx = hy = hz = 0. The renderer must agree. */
export const neutralHeadY = (d: FighterDef): number => d.physique.heightM * 0.89 - d.style.crouch * 0.11 - d.style.stanceWidth * 0.03;
/** How far the head leads the hips in stance. */
export const neutralHeadForward = (d: FighterDef): number => 0.09 + 0.09 * d.style.crouch;
/** Range multiplier for this fighter's hands / legs against the 1.83 m reach, 0.99 m leg the strike table is written for. */
export const rangeScale = (d: FighterDef, leg: boolean): number => (leg ? 0.35 + (0.65 * d.physique.legM) / 0.99 : 0.35 + (0.65 * d.physique.reachM) / 1.83);
/** +1 when the limb is on the fighter's own right side, -1 left. */
export const limbSide = (f: FighterState, limb: number): number => {
  const rear = limb === Limb.RearHand || limb === Limb.RearLeg;
  return rear === (f.stance === Stance.Orthodox) ? 1 : -1;
};
export const isDown = (f: FighterState): boolean => f.mode === Mode.KnockedDown || f.mode === Mode.Unconscious || f.mode === Mode.Tapped;

const LEG_SIDE = 0.12;
const leadLegForward = (d: FighterDef): number => 0.12 + 0.1 * d.style.stanceWidth;
/** 0.55 on the knees .. 1 upright. */
const riseOf = (f: FighterState): number => (f.mode === Mode.GettingUp ? 0.55 + 0.45 * Math.min(1, f.modeT / 40) : 1);

/** 0 in his stance .. 1 behind a blow. A man on guard carries his trunk a hand's breadth behind his head and his feet; who strikes brings it over them. */
const into = (f: FighterState): number => { const a = f.action; if (a.kind !== ActionKind.Strike) return 0; const e = a.startup + a.active; return a.t < a.startup ? a.t / a.startup : a.t < e ? 1 : Math.max(0, 1 - (a.t - e) / Math.max(1, a.recovery)); };
/** How far the trunk is ahead of the middle of his stance, measured on the drawn bodies (tools/probe/hitbox.ts). */
const trunkForward = (f: FighterState): number => -0.08 + 0.095 * into(f);

/**
 * World-space centre of a victim's hurt volume for a zone, honouring stance, posture and head displacement.
 * Zone.Legs is the lead thigh (the one people kick). `heightFrac` picks a point lower down, e.g. the calf.
 */
export function strikePoint(s: MatchState, victim: number, zone: number, out: Vec3 = vec3(), heightFrac = 0): Vec3 {
  const f = s.fighters[victim], d = ROSTER[f.def], H = d.physique.heightM;
  const fx = dsin(f.yaw), fz = dcos(f.yaw), rx = -fz, rz = fx;
  let fwd: number, side: number;
  if (isDown(f)) {
    // On the back, feet toward the man who put them there.
    fwd = zone === Zone.Head ? -0.62 : zone === Zone.Body ? -0.22 : 0.4; side = 0;
    out.y = zone === Zone.Head ? 0.17 : zone === Zone.Body ? 0.16 : 0.22;
  } else if (zone === Zone.Head) {
    fwd = neutralHeadForward(d) + f.hz; side = f.hx; out.y = (neutralHeadY(d) + f.hy) * riseOf(f);
  } else if (zone === Zone.Body) {
    fwd = trunkForward(f) + f.hz * 0.35; side = f.hx * 0.4; out.y = (H * 0.635 - d.style.crouch * 0.05 + f.hy * 0.4) * riseOf(f);
  } else {
    fwd = leadLegForward(d); side = -limbSide(f, Limb.RearLeg) * LEG_SIDE; out.y = H * (heightFrac || 0.33);
  }
  out.x = f.x + fx * fwd + rx * side; out.z = f.z + fz * fwd + rz * side;
  return out;
}

// ------------------------------------------------------------------------------------------------ hurt volumes
/** Capsules: ax ay az bx by bz r, seven numbers each. */
export enum Vol { Head = 0, Torso = 1, Shoulders = 2, LeadThigh = 3, LeadShin = 4, RearThigh = 5, RearShin = 6, COUNT = 7 }
const vol = new Float64Array(Vol.COUNT * 7);
const setVol = (k: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number): void => {
  const i = k * 7; vol[i] = ax; vol[i + 1] = ay; vol[i + 2] = az; vol[i + 3] = bx; vol[i + 4] = by; vol[i + 5] = bz; vol[i + 6] = r;
};
/** Fill the scratch volumes for a fighter. */
export function buildVolumes(f: FighterState): void {
  const d = ROSTER[f.def], H = d.physique.heightM, bulk = 1 + 0.14 * Math.max(0, Math.min(1, (d.physique.massKg - 75) / 27));
  const fx = dsin(f.yaw), fz = dcos(f.yaw), rx = -fz, rz = fx;
  if (isDown(f)) {
    setVol(Vol.Head, f.x - fx * 0.62, 0.17, f.z - fz * 0.62, f.x - fx * 0.62, 0.17, f.z - fz * 0.62, HEAD_R * bulk);
    setVol(Vol.Torso, f.x - fx * 0.45, 0.16, f.z - fz * 0.45, f.x, 0.16, f.z, 0.17 * bulk);
    setVol(Vol.Shoulders, f.x - fx * 0.45 + rx * 0.15, 0.16, f.z - fz * 0.45 + rz * 0.15, f.x - fx * 0.45 - rx * 0.15, 0.16, f.z - fz * 0.45 - rz * 0.15, 0.08);
    for (let k = 0; k < 2; k++) {
      const o = k ? -LEG_SIDE : LEG_SIDE;
      setVol(Vol.LeadThigh + k * 2, f.x + rx * o, 0.15, f.z + rz * o, f.x + fx * 0.3 + rx * o, 0.38, f.z + fz * 0.3 + rz * o, 0.09 * bulk);
      setVol(Vol.LeadShin + k * 2, f.x + fx * 0.3 + rx * o, 0.38, f.z + fz * 0.3 + rz * o, f.x + fx * 0.55 + rx * o, 0.06, f.z + fz * 0.55 + rz * o, 0.06 * bulk);
    }
    return;
  }
  const rise = riseOf(f);
  const hy = (neutralHeadY(d) + f.hy) * rise, hf = neutralHeadForward(d) + f.hz;
  const hx = f.x + fx * hf + rx * f.hx, hz = f.z + fz * hf + rz * f.hx;
  setVol(Vol.Head, hx, hy + 0.02, hz, hx, hy - 0.03, hz, HEAD_R * (bulk > 1 ? 1.06 : 1));
  const tf = trunkForward(f), pf = tf - 0.03; const px = f.x + fx * pf, pz = f.z + fz * pf, py = (H * 0.52 + f.hy * 0.3) * rise;
  const nf = tf + 0.02 + f.hz * 0.6, ns = f.hx * 0.6, ny = (H * 0.78 - d.style.crouch * 0.07 + f.hy * 0.75) * rise;
  setVol(Vol.Torso, px, py, pz, f.x + fx * nf + rx * ns, ny - 0.05, f.z + fz * nf + rz * ns, 0.165 * bulk);
  const sw = 0.17 * bulk;
  setVol(Vol.Shoulders, f.x + fx * nf + rx * (ns + sw), ny, f.z + fz * nf + rz * (ns + sw), f.x + fx * nf + rx * (ns - sw), ny, f.z + fz * nf + rz * (ns - sw), 0.08);
  const ls = -limbSide(f, Limb.RearLeg), lf = leadLegForward(d), lift = f.action.kind === ActionKind.CheckKick ? 0.2 : 0;
  for (let k = 0; k < 2; k++) {
    // hip, knee, ankle: ahead of the middle of the stance and out to the side
    const g = k ? -ls : ls, up = k ? 0 : lift, hs = g * (k ? 0.06 : 0.12), ks = g * (k ? 0.185 : 0.13), as = g * (k ? 0.07 : 0.19);
    const hf_ = pf + (k ? -0.07 : 0.03), kf = k ? -0.17 + 0.12 * into(f) : lf * 0.9 + 0.03 + up * 0.2, af = k ? -0.38 + 0.08 * into(f) : lf * 0.8 + up * 0.2;
    const kx = f.x + fx * kf + rx * ks, kz = f.z + fz * kf + rz * ks, ky = H * (k ? 0.26 : 0.285) + up;
    setVol(Vol.LeadThigh + k * 2, f.x + fx * hf_ + rx * hs, py - 0.03, f.z + fz * hf_ + rz * hs, kx, ky, kz, 0.085 * bulk);
    setVol(Vol.LeadShin + k * 2, kx, ky, kz, f.x + fx * af + rx * as, 0.08 + up, f.z + fz * af + rz * as, (up > 0 ? 0.1 : 0.06) * bulk); // turned out, the shin covers the whole thigh
  }
}

// ------------------------------------------------------------------------------------------------ weapon paths
export const weaponRadius = (w: number): number => (w === Weapon.Fist ? 0.055 : w === Weapon.Elbow ? 0.05 : w === Weapon.Knee ? 0.075 : 0.065);
/** Where the arm or leg hinges from. */
export function weaponOrigin(f: FighterState, def: StrikeDef, out: Vec3): Vec3 {
  const d = ROSTER[f.def], H = d.physique.heightM, leg = isLegStrike(def), side = limbSide(f, def.limb) * (leg ? 0.1 : 0.17);
  const fx = dsin(f.yaw), fz = dcos(f.yaw), fwd = f.hz * 0.5 + 0.02;
  out.x = f.x + fx * fwd - fz * (side + f.hx * 0.4); out.z = f.z + fz * fwd + fx * (side + f.hx * 0.4);
  out.y = leg ? H * 0.5 : H * 0.79 - d.style.crouch * 0.08 + f.hy * 0.5;
  return out;
}
const org = vec3();
/**
 * Weapon position at path parameter u: 0 = leaving the shoulder/hip, 1 = on the target point, > 1 = follow-through.
 * Straights lerp; hooks and roundhouses bulge out to the limb's side and come back across the target;
 * uppercuts, knees and teeps arrive from underneath, which is what makes ducking into one a disaster.
 */
export function weaponPath(f: FighterState, def: StrikeDef, u: number, out: Vec3): Vec3 {
  const a = f.action; weaponOrigin(f, def, org);
  const lx = a.tx - org.x, lz = a.tz - org.z, L = Math.sqrt(lx * lx + lz * lz) || 1e-6;
  const nx = lx / L, nz = lz / L, side = limbSide(f, def.limb);
  let along: number, y: number;
  if (def.arcUp >= 0.3) {
    along = u < 1 ? 1 - (1 - u) * (1 - u) : 1;
    const y0 = Math.min(org.y, a.ty - def.arcUp);
    y = y0 + (a.ty - y0) * u * u;
  } else {
    along = u < 1 ? u : 1 + (u - 1) * 0.25;
    y = org.y + (a.ty - org.y) * Math.min(u, 1) - def.arcUp * dsin(PI * u);
  }
  // own right of travel direction (nx, nz) is (-nz, nx)
  const lat = side * def.arcSide * dsin(PI * u);
  out.x = org.x + nx * L * along - nz * lat; out.z = org.z + nz * L * along + nx * lat; out.y = y;
  return out;
}

/** Result of the last sweep: closest approach to a volume. */
export const sweep = { d: 0, s: 0, x: 0, y: 0, z: 0 };
/** Closest approach between segment p..q (weapon this tick) and volume k. Writes `sweep`; d is centre-line distance. */
export function sweepVolume(p: Vec3, q: Vec3, k: number): number {
  const i = k * 7;
  const cx = vol[i], cy = vol[i + 1], cz = vol[i + 2];
  const d1x = q.x - p.x, d1y = q.y - p.y, d1z = q.z - p.z, d2x = vol[i + 3] - cx, d2y = vol[i + 4] - cy, d2z = vol[i + 5] - cz;
  const rx = p.x - cx, ry = p.y - cy, rz = p.z - cz;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
  let s = 0, t = 0;
  if (a <= 1e-9) t = e > 1e-9 ? Math.min(1, Math.max(0, f / e)) : 0;
  else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= 1e-9) s = Math.min(1, Math.max(0, -c / a));
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
      s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    }
  }
  const px = p.x + d1x * s, py = p.y + d1y * s, pz = p.z + d1z * s;
  const ex = px - (cx + d2x * t), ey = py - (cy + d2y * t), ez = pz - (cz + d2z * t);
  sweep.d = Math.sqrt(ex * ex + ey * ey + ez * ez); sweep.s = s; sweep.x = px; sweep.y = py; sweep.z = pz;
  return sweep.d;
}
/** The middle of a volume. */
export const volCentre = (k: number, out: Vec3): void => { const i = k * 7; out.x = (vol[i] + vol[i + 3]) / 2; out.y = (vol[i + 1] + vol[i + 4]) / 2; out.z = (vol[i + 2] + vol[i + 5]) / 2; };
export const isLegVolume = (k: number): boolean => k >= Vol.LeadThigh;
export const volRadius = (k: number): number => vol[k * 7 + 6];
