/**
 * The referee is a person in the cage: he has to walk to where he can see, keep out of the way, and get
 * there before he can stop anything. He affects the fight only through signals, stand-ups and the wave-off.
 */
import type { FighterState, MatchState } from '../../shared/state';
import { MatchPhase, Mode, Pos, RefSignal } from '../../shared/ids';
import { CAGE_APOTHEM, DT, secs } from '../../shared/constants';
import { TAU, angleDelta, approach, clamp, dcos, dsin, hypot2, yawTo } from '../../shared/math';
import { constrainToCage, fenceDistance } from '../cage';

export const isGround = (pos: number): boolean => pos >= Pos.FullGuard;
const WALL = 0.34;
/** Nearest he will stand to a fighter who is up / to the pile on the floor. */
const CLEAR_UP = 1.05, CLEAR_DOWN = 0.95;
const SPOTS = 16;
/** |cos| of the angle between the fighters' line and his preferred line of sight: about 50 degrees off it. */
const DIAGONAL = 0.64;

export function signal(s: MatchState, kind: RefSignal): void { s.ref.signal = kind; s.ref.t = 0; }

const middle = (s: MatchState): [number, number] => {
  const [a, b] = s.fighters;
  return s.grapple.pos ? [s.grapple.x, s.grapple.z] : [(a.x + b.x) / 2, (a.z + b.z) / 2];
};

/** On the canvas both players look from the side, one from each. He kneels down at the head or at the feet. */ const LENGTHWISE = 0.97;
/** How bad a viewing spot is. Lower is better. */
function cost(s: MatchState, x: number, z: number, angle: number, now: number): number {
  const [a, b] = s.fighters;
  const inside = fenceDistance(x, z).dist - WALL;
  const low = isGround(s.grapple.pos), axis = low ? s.grapple.yaw : yawTo(a.x, a.z, b.x, b.z), best = low ? LENGTHWISE : DIAGONAL;
  // End-on sees one man's back. Dead side-on is the best view in the house, which is why the cameras have it: each
  // player's is on a different side, so he works the diagonals, where he sees both faces and blocks neither lens.
  const endOn = Math.abs(dcos(angle - axis)), off = endOn > best ? (endOn - best) * 4.2 : (best - endOn) * 4.5;
  const near = Math.min(hypot2(x - a.x, z - a.z), hypot2(x - b.x, z - b.z));
  return (inside < 0 ? 6 - inside * 8 : 0) + off + Math.abs(angleDelta(now, angle)) * 0.42 + (near < 1.2 ? (1.2 - near) * 5 : 0);
}

function chooseSpot(s: MatchState, mx: number, mz: number, r: number): number {
  const ref = s.ref, now = yawTo(mx, mz, ref.x, ref.z);
  const at = (g: number): number => cost(s, mx + dsin(g) * r, mz + dcos(g) * r, g, now);
  let best = ref.goal, bestCost = at(ref.goal) - 0.35; // Changing his mind has to be worth the walk.
  for (let k = 0; k < SPOTS; k++) { const g = (k * TAU) / SPOTS, c = at(g); if (c < bestCost) { bestCost = c; best = g; } }
  return best;
}

function move(s: MatchState, tx: number, tz: number, top: number, accel: number, clear: number, rest = 0.12): void {
  const ref = s.ref, dx = tx - ref.x, dz = tz - ref.z, d = hypot2(dx, dz);
  // He stands and watches. Only when he would have to go some way for a better view does he set off, and then he goes all of it: a man who corrects every hand's breadth is never still.
  const rests = ref.vx * ref.vx + ref.vz * ref.vz < 0.0025 && d < rest, sp = d < 0.12 || rests ? 0 : Math.min(top, d * 2.6);
  ref.vx = approach(ref.vx, sp === 0 ? 0 : (dx / d) * sp, accel * DT);
  ref.vz = approach(ref.vz, sp === 0 ? 0 : (dz / d) * sp, accel * DT);
  ref.x += ref.vx * DT; ref.z += ref.vz * DT;
  // Fighters back into him all the time. He gives way, sliding along the fence if that is all there is.
  for (let n = 0; n < 4; n++) {
    let moved = false;
    for (const f of s.fighters) {
      let ox = ref.x - f.x, oz = ref.z - f.z; const od = hypot2(ox, oz);
      if (od >= clear) continue;
      if (od < 1e-4) { ox = 1; oz = 0; } else { ox /= od; oz /= od; }
      const push = clear - od, wall = fenceDistance(ref.x, ref.z).dist < WALL + 0.02;
      ref.x += (ox + (wall ? -oz * 1.2 : 0)) * push; ref.z += (oz + (wall ? ox * 1.2 : 0)) * push;
      moved = true;
    }
    constrainToCage(ref, WALL);
    if (!moved) break;
  }
}

export function stepReferee(s: MatchState): void {
  const ref = s.ref, [a, b] = s.fighters;
  ref.t++;
  const [mx, mz] = middle(s);
  const live = s.phase === MatchPhase.Fighting || s.phase === MatchPhase.Stopped;
  if (!live) {
    // In the middle while they are introduced, touch gloves, rest, and wait for the cards.
    const between = s.phase === MatchPhase.Decision;
    move(s, between ? 0 : s.phase === MatchPhase.Intro ? 0.98 : 1.15, 0, 1.3, 4, between ? 0.55 : 0.9);
    if (between) face(s, 6, 0, 0.06); else face(s, 0, 0, 0.2);
    return;
  }
  const down = isGround(s.grapple.pos) || a.mode === Mode.KnockedDown || b.mode === Mode.KnockedDown;
  const stopping = s.rules.stopIn > 0 || s.phase === MatchPhase.Stopped;
  if (stopping) {
    // Straight to the man who needs saving, not to a good view of him.
    const v = s.winner >= 0 ? s.fighters[1 - s.winner] : s.rules.worry[0] >= s.rules.worry[1] ? a : b;
    if (v.mode === Mode.Unconscious && v.fall.out && !s.grapple.pos) beside(s, v);
    else if (v.mode === Mode.Standing && !s.grapple.pos && s.phase === MatchPhase.Stopped) { // between the two of them, as soon as there is room
      const w = v === a ? b : a, l = Math.max(0.1, hypot2(w.x - v.x, w.z - v.z)); move(s, v.x + ((w.x - v.x) / l) * 0.88, v.z + ((w.z - v.z) / l) * 0.88, 3, 8, 0.62);
    } else move(s, v.x, v.z, v.mode === Mode.Standing ? 3.2 : 4.6, v.mode === Mode.Standing ? 8 : 16, 0.62); // nobody throws himself between two men on their feet
    face(s, v.x, v.z, 0.35);
    return;
  }
  const spread = hypot2(a.x - b.x, a.z - b.z) / 2;
  const r = down ? 1.8 : s.grapple.pos ? 1.9 : clamp(1.9 + spread * 0.45, 2.3, 2.9);
  // Re-reading the scene several times a second is as fast as a person does it.
  if (s.tick % 12 === 0) ref.goal = chooseSpot(s, mx, mz, r);
  // Walk around them, never through them.
  const now = yawTo(mx, mz, ref.x, ref.z), turn = angleDelta(now, ref.goal);
  const step = now + clamp(turn, -0.6, 0.6), rr = Math.abs(turn) > 0.6 ? Math.max(r, 1.8) : r;
  const crowd = Math.min(hypot2(ref.x - a.x, ref.z - a.z), hypot2(ref.x - b.x, ref.z - b.z));
  const worried = s.intelligentDefense; // the closer it is, the closer he stands
  move(s, mx + dsin(step) * rr, mz + dcos(step) * rr, crowd < 1.4 ? 3 : 1.35 + worried * 1.8, crowd < 1.4 ? 9 : 4, down ? CLEAR_DOWN : CLEAR_UP, crowd < 1.4 || worried > 0.3 ? 0.12 : 0.65);
  face(s, mx, mz, 0.16);
  if (ref.signal !== RefSignal.None && ref.signal !== RefSignal.Watching && ref.t > secs(1.4)) signal(s, down ? RefSignal.Watching : RefSignal.None);
  else if (ref.signal === RefSignal.None && down) signal(s, RefSignal.Watching);
  else if (ref.signal === RefSignal.Watching && !down) signal(s, RefSignal.None);
}
/** A man who was knocked out lies along the way he fell. The referee goes to his side, the one he comes from, and does not stand on him. */
function beside(s: MatchState, v: FighterState): void {
  const ref = s.ref, l = hypot2(v.fall.dx, v.fall.dz); if (l < 0.05) { move(s, v.x, v.z, 4.6, 16, 0.8); return; }
  const ux = v.fall.dx / l, uz = v.fall.dz / l, ox = ref.x - v.x, oz = ref.z - v.z, side = ox * uz - oz * ux < 0 ? -1 : 1, along = clamp(ox * ux + oz * uz, -0.25, 0.4);
  move(s, v.x + ux * along + uz * side * 0.98, v.z + uz * along - ux * side * 0.98, 4.6, 16, 0.62);
  const px = ref.x - v.x, pz = ref.z - v.z, off = Math.abs(px * uz - pz * ux), over = 0.74 - off; // his legs, or his head, come down where the referee is standing: he gets out of the way
  if (over > 0 && Math.abs(px * ux + pz * uz) < 1.05) { const d = Math.min(over, 3 * DT) * side; ref.x += uz * d; ref.z -= ux * d; constrainToCage(ref, WALL); }
}
function face(s: MatchState, x: number, z: number, rate: number): void {
  s.ref.yaw += clamp(angleDelta(s.ref.yaw, yawTo(s.ref.x, s.ref.z, x, z)), -rate, rate);
}
/** Test hook: is he anywhere he should not be? */
export const refereeOk = (s: MatchState): boolean => hypot2(s.ref.x, s.ref.z) < CAGE_APOTHEM * 1.09 && fenceDistance(s.ref.x, s.ref.z).dist > 0.2;
