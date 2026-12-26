/**
 * OWNER: Agent 1. Feet, hips and head: locomotion, turning, posture, balance. Velocities are real: nothing here sets a
 * position directly except separation and the cage.
 */
import { OUT_TICKS } from './impact';
import { LAND_TICKS, landsAway } from './falling';
import type { InputFrame } from '../../shared/input';
import { Btn } from '../../shared/input';
import type { Emit, FighterState, MatchState } from '../../shared/state';
import { ActionKind, Guard, HeadMove, HitResult, Mode, Phase, Zone } from '../../shared/ids';
import { CAGE_APOTHEM, CAGE_SIDES, DT, FENCE_BODY_MARGIN } from '../../shared/constants';
import { angleDelta, approach, clamp, clamp01, dcos, dsin, wrapAngle, yawTo } from '../../shared/math';
import { ROSTER, WEIGHT_CLASSES } from '../../data/roster';
import { CAGE_NORMALS_X, CAGE_NORMALS_Z, constrainToCage } from '../cage';
import { STRIKES, isLegStrike } from './strikes';
import { isDown, limbSide, rangeScale } from './body';
import { fatigueOf, legDamage, mobility, skill, spendStamina } from './condition';
import { massOf, push, stepPush, stopPush } from './weight';

export const BURST_TICKS = 19, BURST_DRIVE = 10;
/** action.dir of a Burst with no direction: a hard feint on the spot. */
export const FEINT_DIR = 9;
/** Bodies cannot stand closer than this, middle to middle: a hip's width behind each man's forward knee and folded arms. Closer than that is a clinch. */
export const MIN_SEPARATION = 0.76;
/** Closing faster than this, m/s, is running into somebody; slower is leaning on him, and then the heavier one simply walks the other back. */ const BUMP = 1;
/**
 * What a distance in the pocket is worth to a blow. The ranges of the strikes were balanced when two men could stand 62 cm apart; the last
 * hand's width before they touch smothers now what it smothered then.
 */
export const pocket = (dist: number): number => (dist >= 0.9 ? dist : 0.9 - (0.9 - dist) * 2);

/** Metres of canvas behind the fence margin; how close his back is to the mesh. */
export function fenceGap(f: FighterState): number {
  let d = 1e9;
  for (let k = 0; k < CAGE_SIDES; k++) { const g = CAGE_APOTHEM - FENCE_BODY_MARGIN - (f.x * CAGE_NORMALS_X[k] + f.z * CAGE_NORMALS_Z[k]); if (g < d) d = g; }
  return d;
}
/** Ticks into startup at which a strike stops following its target. After this, moving off the line beats it. */
export const lockTick = (startup: number): number => Math.round(startup * 0.6);

export function stepMovement(s: MatchState, who: number, inp: InputFrame): void {
  const f = s.fighters[who], o = s.fighters[1 - who], a = f.action, def = ROSTER[f.def], at = def.attr, wc = WEIGHT_CLASSES[s.weightClass];
  const dx = o.x - f.x, dz = o.z - f.z, dist = Math.sqrt(dx * dx + dz * dz);
  const mob = mobility(f), foot = skill(at.footwork);

  // --- facing: hips have to be turned, and a man mid-swing cannot turn them
  let maxTurn = (3.1 + 1.3 * foot) * WEIGHT_CLASSES[s.weightClass].turn * (0.45 + 0.55 * mob), turnAcc = 42;
  if (f.mode !== Mode.Standing) maxTurn = f.mode === Mode.GettingUp ? 1.2 : 0.7;
  else if (a.kind === ActionKind.Strike) {
    if (a.phase === Phase.Recovery) { maxTurn *= 1 - 0.75 * STRIKES[a.strike].commit; turnAcc = 26 * (1 - 0.6 * STRIKES[a.strike].commit); }
    else if (a.t >= lockTick(a.startup)) maxTurn = 0.6;
    else maxTurn *= 0.7;
  } else if (a.kind === ActionKind.Stunned || a.kind === ActionKind.Stumble) maxTurn *= 0.45;
  else if (a.kind === ActionKind.HitReact) maxTurn *= 0.65;
  const err = angleDelta(f.yaw, yawTo(f.x, f.z, o.x, o.z));
  f.yawV = approach(f.yawV, clamp(err * 11, -maxTurn, maxTurn), turnAcc * DT);
  f.yaw = wrapAngle(f.yaw + f.yawV * DT);

  // --- feet
  let mx = inp.mx / 127, mz = inp.mz / 127;
  const ml = Math.sqrt(mx * mx + mz * mz); if (ml > 1) { mx /= ml; mz /= ml; }
  const top = wc.moveSpeed * (1 + 0.14 * foot) * mob;
  let vf = mx * (mx >= 0 ? 1 : 0.72) * top, vr = mz * 0.7 * top, acc = wc.accel * (0.85 + 0.3 * clamp01(foot)) * (0.6 + 0.4 * mob), planted = 1;
  if (f.mode === Mode.KnockedDown) planted = 0.14;
  else if (f.mode === Mode.GettingUp) planted = 0.12;
  else if (f.mode !== Mode.Standing) planted = 0;
  else {
    if (f.guard !== Guard.None) planted *= 0.84;
    if (f.headMove !== HeadMove.None) planted *= 0.55;
    planted *= 0.65 + 0.35 * f.balance;
    switch (a.kind) {
      case ActionKind.Strike: {
        const d = STRIKES[a.strike];
        if (a.phase === Phase.Recovery) planted *= 0.35 + 0.35 * (1 - d.commit);
        else {
          planted *= (1 - d.commit) * 0.5;
          // The step goes in only as far as it is useful, and leaning back on the stick shortens it.
          const want = Math.max(d.bestRange * 0.97 * rangeScale(def, isLegStrike(d)), d.airborne ? 0.86 : 0); // who has left his feet does not run through him
          if (a.t < a.startup && dist > want && !isDown(o)) { vf = vf * planted + (d.step * (1 + 0.45 * Math.max(0, mx)) * (1 + 0.7 * Math.min(0, mx))) / (a.startup * DT); vr *= planted; planted = 1; acc *= 2.4; if (d.airborne) vf = Math.min(vf, Math.max(0.3, (dist - want) / ((a.startup - a.t + 1) * DT))); /* he carries himself through the air at one speed and is there when it lands, not before */ }
          else if (a.t < a.startup && isDown(o) && dist > (isLegStrike(d) ? 0.75 : 0.2)) { vf = 1.1; vr = 0; planted = 1; acc *= 2; }
        }
        break;
      }
      case ActionKind.Burst:
        if (a.dir === FEINT_DIR) planted *= 0.5;
        else if (a.t <= BURST_DRIVE) {
          const v = wc.moveSpeed * (1.75 + 0.8 * at.explosiveness * 0.01) * mob, c = dcos(a.dir), sn = dsin(a.dir);
          vf = v * c * (c < 0 ? 0.86 : 1); vr = v * sn * 0.86; acc = wc.accel * 4.2; planted = 1;
        } else planted *= 0.5;
        break;
      case ActionKind.Shoot: if (a.t <= a.startup) { vf = 1.5 * wc.moveSpeed; vr = 0; planted = 1; acc *= 2.5; } else planted = 0.1; break;
      case ActionKind.TieUp: planted *= 0.8; break;
      case ActionKind.HitReact: planted *= 0.4; acc *= 0.42; break; // knocked off his feet's plan: what pushed him has to be walked off, he cannot simply stop
      case ActionKind.Stunned: planted *= 0.35; acc *= 0.5; break;
      case ActionKind.Stumble: {
        // Running after his own balance: carried the way the blow sent him, the stick only bends it.
        const v = 1.5 * wc.moveSpeed * 0.6 * Math.max(0, 1 - a.t / Math.max(1, a.recovery));
        vf = v * dcos(a.dir) + vf * 0.25; vr = v * dsin(a.dir) + vr * 0.25; planted = 1; acc *= 0.9; break;
      }
      case ActionKind.Sprawl: if (a.t <= a.startup + 2) { vf = -0.7 * wc.moveSpeed; vr = 0; planted = 1; acc *= 2; } else planted *= 0.12; break;
      case ActionKind.CheckKick: planted *= 0.08; break;
      case ActionKind.SwitchStance: planted *= 0.45; break;
      case ActionKind.Parry: planted *= 0.6; break;
    }
  }
  vf *= planted; vr *= planted;
  const fx = dsin(f.yaw), fz = dcos(f.yaw);
  const tx = fx * vf - fz * vr, tz = fz * vf + fx * vr;
  // His own legs, and on top of them what the last blow is still doing with him.
  let ox = f.vx - f.kx, oz = f.vz - f.kz; stepPush(f, f.mode === Mode.Standing);
  const ex = tx - ox, ez = tz - oz, el = Math.sqrt(ex * ex + ez * ez);
  // Stopping is easier than starting: the brakes are just a stiff leg.
  const step = acc * (tx * tx + tz * tz < ox * ox + oz * oz ? 1.25 : 1) * DT;
  if (el <= step) { ox = tx; oz = tz; } else { ox += (ex / el) * step; oz += (ez / el) * step; }
  f.vx = ox + f.kx; f.vz = oz + f.kz;
  f.x += f.vx * DT; f.z += f.vz * DT;
  if (f.mode === Mode.Unconscious && f.modeT < LAND_TICKS && f.fall.out) { const d = landsAway(f.fall) / LAND_TICKS; f.x += f.fall.dx * d; f.z += f.fall.dz * d; } // he does not fall on the spot: the referee has to find him where he lies
  if (vf > 0.2 && f.mode === Mode.Standing) f.stats.aggression += vf * DT * 0.35;

  // --- weight and balance
  let w = clamp(vf * 0.18, -0.35, 0.3), rate = 3.2;
  if (a.kind === ActionKind.Strike && a.phase !== Phase.Recovery) { w = STRIKES[a.strike].weight; rate = 9; }
  else if (a.kind === ActionKind.CheckKick) w = -0.8;
  else if (f.headMove === HeadMove.Pull) w = -0.7;
  else if (f.hx !== 0) w = clamp(w + f.hx * 1.4 * -limbSide(f, 1), -1, 1);
  f.weight = approach(f.weight, w, rate * DT);
  f.balance = Math.min(1, f.balance + DT * (0.5 + 0.35 * at.balance * 0.01) * (0.5 + 0.5 * mob));
}

export function separate(s: MatchState, emit: Emit): void {
  const p = s.fighters[0], q = s.fighters[1];
  const dx = q.x - p.x, dz = q.z - p.z, d = Math.sqrt(dx * dx + dz * dz);
  const min = isDown(p) || isDown(q) ? 0.1 : MIN_SEPARATION, was = [p.x, p.z, q.x, q.z];
  if (d < min) {
    // The heavier, better-planted man gives less ground.
    const wp = ROSTER[p.def].physique.massKg * (0.4 + 0.6 * p.balance), wq = ROSTER[q.def].physique.massKg * (0.4 + 0.6 * q.balance), over = min - d, sp = wq / (wp + wq);
    const nx = d > 1e-6 ? dx / d : dsin(p.yaw), nz = d > 1e-6 ? dz / d : dcos(p.yaw);
    p.x -= nx * over * sp; p.z -= nz * over * sp; q.x += nx * over * (1 - sp); q.z += nz * over * (1 - sp);
    const rel = (q.vx - p.vx) * nx + (q.vz - p.vz) * nz;
    stopPush(p, nx, nz); stopPush(q, -nx, -nz);
    // Two men who run into each other are both knocked back, the lighter one further.
    if (rel < -BUMP) { const ns = (massOf(p) * massOf(q)) / (massOf(p) + massOf(q)) * (-rel - BUMP) * 0.55; push(p, -nx, -nz, ns); push(q, nx, nz, ns); }
    if (rel < 0) { p.vx += nx * rel * sp; p.vz += nz * rel * sp; q.vx -= nx * rel * (1 - sp); q.vz -= nz * rel * (1 - sp); }
  }
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i], hit = constrainToCage(f);
    if (hit > 0) for (let k = 0; k < CAGE_SIDES; k++) if (f.x * CAGE_NORMALS_X[k] + f.z * CAGE_NORMALS_Z[k] > CAGE_APOTHEM - FENCE_BODY_MARGIN - 1e-4) stopPush(f, CAGE_NORMALS_X[k], CAGE_NORMALS_Z[k]);
    if (hit > 0.9) emit({ type: 'fence', tick: s.tick, who: i, power: clamp01((hit - 0.6) / 3) });
  }
  // The fence does not give: whatever it handed back to the man against it, the other one has to make room for.
  const ex = q.x - p.x, ez = q.z - p.z, e = Math.sqrt(ex * ex + ez * ez);
  if (e < min && e > 1e-6) {
    const pf = fenceGap(p) < fenceGap(q), m = pf ? q : p, k = ((min - e) / e) * (pf ? 1 : -1);
    m.x += ex * k; m.z += ez * k; constrainToCage(m);
  }
  // Whom he shoves along in front of him as he jumps or turns, he does not aim behind.
  if (d < min) for (let i = 0; i < 2; i++) { const a = s.fighters[i].action, o = s.fighters[1 - i], c = STRIKES[a.strike]; if (a.kind === ActionKind.Strike && a.resolved < 0 && (c.airborne || c.spinning)) { a.tx += o.x - was[2 - 2 * i]; a.tz += o.z - was[3 - 2 * i]; } }
}

// ------------------------------------------------------------------------------------------------ head movement
const HOLD_MAX = 30;
/** Start or continue a slip, pull, duck or roll, and move hx/hy/hz. Also carries the head movement built into strikes. */
export function stepPosture(s: MatchState, who: number, inp: InputFrame): void {
  const f = s.fighters[who], a = f.action, def = ROSTER[f.def], at = def.attr;
  const held = (inp.b & Btn.Head) !== 0, fresh = held && (f.prevButtons & Btn.Head) === 0;
  const free = f.mode === Mode.Standing && (a.kind === ActionKind.None || a.kind === ActionKind.Burst || a.kind === ActionKind.Parry || (a.kind === ActionKind.Strike && a.phase === Phase.Recovery && a.t > a.startup + a.active + a.recovery * 0.4));
  if (fresh && free) {
    const mx = inp.mx / 127, mz = inp.mz / 127;
    if (mx > 0.35 && Math.abs(mz) > 0.35) f.headMove = mz < 0 ? HeadMove.RollLeft : HeadMove.RollRight;
    else if (Math.abs(mz) > 0.35 && Math.abs(mz) >= -mx) f.headMove = mz < 0 ? HeadMove.SlipLeft : HeadMove.SlipRight;
    else if (mx < -0.35) f.headMove = HeadMove.Pull;
    else f.headMove = HeadMove.Duck;
    f.headT = 0;
    spendStamina(s, who, f.headMove >= HeadMove.Duck ? 0.01 : 0.0065);
    f.evade = clamp01(f.evade + 0.24);
  } else if (f.headMove !== HeadMove.None) {
    f.headT++;
    if (f.headT > HOLD_MAX || (!held && f.headT > OUT_TICKS[f.headMove]) || f.mode !== Mode.Standing) { f.headMove = HeadMove.None; f.headT = 0; }
  }
  let tx = 0, ty = 0, tz = 0, speed = 0.036;
  if (f.headMove !== HeadMove.None) {
    // Overdo it and the movement gets small, slow and easy to time.
    const amp = (0.84 + 0.26 * at.headMovement * 0.01) * (1 - 0.45 * Math.max(0, f.evade - 0.3)) * (1 - 0.25 * fatigueOf(f)) * (1 - 0.18 * f.body.trauma) * (f.body.stunTicks > 0 ? 0.6 : 1);
    switch (f.headMove) {
      case HeadMove.SlipLeft: tx = -0.29; ty = -0.07; break;
      case HeadMove.SlipRight: tx = 0.29; ty = -0.07; break;
      case HeadMove.Pull: tz = -0.29 * (fenceGap(f) < 0.3 ? 0.3 : 1); ty = -0.04; break;
      case HeadMove.Duck: ty = -0.35; tz = 0.07; break;
      case HeadMove.RollLeft: tx = -0.23; ty = -0.29; tz = 0.05; break;
      case HeadMove.RollRight: tx = 0.23; ty = -0.29; tz = 0.05; break;
    }
    tx *= amp; ty *= amp; tz *= amp;
    // Muscles load before a head moves: up to speed over three ticks, and braked at the end below.
    speed = (Math.sqrt(tx * tx + ty * ty + tz * tz) / (OUT_TICKS[f.headMove] - 2)) * Math.min(1, (f.headT + 1) / 3) * (0.82 + 0.36 * at.headMovement * 0.01) * (1 - 0.3 * Math.max(0, f.evade - 0.5));
  } else if (f.mode === Mode.Standing) {
    if (a.kind === ActionKind.Strike && a.phase !== Phase.Recovery) {
      // Good technique takes the head somewhere: off the line on power punches, down with body shots, away on kicks.
      const d = STRIKES[a.strike], side = limbSide(f, d.limb);
      if (isDown(s.fighters[1 - who]) && !isLegStrike(d)) { ty = -0.7; tz = 0.25; speed = 0.05; } // hands go down to a man on the canvas; who kicks him stays up
      else if (isLegStrike(d)) { tz = d.zone === Zone.Head ? -0.17 : -0.07; ty = d.zone === Zone.Head ? -0.05 : 0; }
      else { tx = -side * 0.13 * d.commit; tz = 0.05; ty = d.zone === Zone.Body ? -0.24 : -0.05 * d.commit; speed = 0.03; }
    } else if (a.kind === ActionKind.Strike && (a.resolved === HitResult.Miss || a.resolved === HitResult.Slipped) && !isLegStrike(STRIKES[a.strike]) && STRIKES[a.strike].commit > 0.3) {
      // He put himself behind a hand that nothing stopped: head and shoulders go on over his front knee, and have to be fetched back.
      const c = clamp01((STRIKES[a.strike].commit - 0.2) / 0.35), u = (a.t - a.startup - a.active) / Math.max(1, a.recovery), w = c * clamp01((0.75 - u) / 0.4); tz = 0.27 * w; ty = -0.17 * w; speed = u < 0.3 ? 0.03 : 0.014;
    } else if (a.kind === ActionKind.Sprawl) { if (a.t < a.startup + a.active) { ty = -0.42; tz = 0.1; } speed = 0.055; }
    else if (a.kind === ActionKind.Shoot) { ty = -0.5; tz = 0.2; speed = 0.07; }
    else if (a.kind === ActionKind.Stunned && a.dir < 0) { ty = -0.3; tz = 0.14; speed = 0.03; } // folded over a body shot
    else if (f.body.stunTicks > 0) { // nobody home: the head wanders
      tx = 0.05 * dsin(f.modeT * 0.11); ty = -0.05; tz = 0.03 * dsin(f.modeT * 0.17); speed = 0.01;
    } else if (f.guard === Guard.High) { ty = -0.035; speed = 0.012; }
    else if (f.guard === Guard.Low) { ty = -0.07; speed = 0.015; }
  }
  const ex = tx - f.hx, ey = ty - f.hy, ez = tz - f.hz, l = Math.sqrt(ex * ex + ey * ey + ez * ez);
  if (l > 0.02) speed = Math.min(speed, Math.max(0.012, l * 0.45));
  if (l <= speed) { f.hx = tx; f.hy = ty; f.hz = tz; } else { f.hx += (ex / l) * speed; f.hy += (ey / l) * speed; f.hz += (ez / l) * speed; }
}

/** A damaged lead leg makes a man want the other one in front. */
export const wantsStanceChange = (f: FighterState): boolean => legDamage(f, true) > 0.55 && legDamage(f, true) - legDamage(f, false) > 0.25;
