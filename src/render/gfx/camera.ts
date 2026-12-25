/**
 * The operator. Keeps both men in the part of the picture the graphics leave free, with the local fighter on the left.
 * Framing is solved, not guessed: the bodies' real joints are projected and the nearest camera that holds them all
 * inside the free area is computed exactly. Springs then make it move like something with weight.
 */
import * as THREE from 'three';
import type { Pose } from '../anim/solver';
import { type CameraMode, type MenuShot, SAFE_AREA } from '../../shared/renderer';
import { MENU_SHOTS, shotDistance } from '../../shared/menuShots';
import type { MatchState } from '../../shared/state';
import { MatchPhase } from '../../shared/ids';
import { DECISION, INTRO, introBeat } from '../../sim/match/timing';

export interface Subject {
  x: number; z: number; /** highest point of the body */ top: number; yaw: number; /** hips to head on the canvas plane, metres */ sx: number; sz: number;
  /** x, y, z, radius of everything that must stay in the picture. The first `core` of them set the framing; the rest (hands, a kicking leg) only push it when they would leave. */
  pts: Float64Array; n: number; core: number;
}
export const subject = (): Subject => ({ x: 0, z: 0, top: 1.8, yaw: 0, sx: 0, sz: 0, pts: new Float64Array(16 * 4), n: 0, core: 0 });
/** Free part of the picture as fractions of its size, measured in from each edge. */
export interface Frame { l: number; r: number; t: number; b: number }
/** What must stay in the picture: the frame of the body first, then the limbs it may throw out. Radii in metres. */
const CORE: [string, number][] = [['hips', 0.16], ['upper', 0.16], ['shinL', 0.08], ['shinR', 0.08]], REACH: [string, number][] = [['footL', 0.1], ['footR', 0.1], ['toeL', 0.09], ['toeR', 0.09], ['handL', 0.09], ['handR', 0.09], ['farmL', 0.07], ['farmR', 0.07]];
export function outline(s: Subject, p: Pose, x: number, z: number): void {
  const id = p.rig.id; let n = 0; const add = (a: ArrayLike<number>, r: number, up = 0): void => { const o = n++ * 4; s.pts[o] = a[0]; s.pts[o + 1] = a[1] + up; s.pts[o + 2] = a[2]; s.pts[o + 3] = r; };
  // a man on his feet is framed for his full height, so the picture does not bob every time he ducks
  const up = p.P[id.hips][1] > 0.62 * p.rig.k; add(p.P[id.head], 0.15, 0.08); if (up) { add([x, p.rig.height - 0.1, z], 0.12); add([x, 0.05, z], 0.14); }
  for (const [b, r] of CORE) add(p.P[id[b]], r); if (!up) for (const [b, r] of REACH) add(p.P[id[b]], r); s.core = n; if (up) for (const [b, r] of REACH) add(p.P[id[b]], r); s.n = n;
}
/** A shot that is placed rather than solved: what it looks at, from which way and how far. Follows from the fight's clock alone, so it is the same on both screens. */
interface Shot { /** A change of name is a cut. */ id: string; /** The man it is about, if one. */ who?: number; x: number; y: number; z: number; /** Look direction. */ yaw: number; /** Height of the lens. */ high: number; d: number; fov: number; soft: number; open?: boolean; /** House lights as this camera is exposed for them. */ bright?: number; dim?: number; /** A cut, also where pictures otherwise flow into each other. */ hard?: boolean; /** How far a hand-held camera wanders, metres. */ hand?: number }
/** Where a camera is, told the way it moves: what it looks at, from which way, how far. `side`: how far to the right of the middle that stands, shares of half the picture. */
interface Seen { x: number; y: number; z: number; yaw: number; pitch: number; d: number; fov: number; soft: number; side: number }
const seen = (): Seen => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, d: 1, fov: 30, soft: 0.0085, side: 0 });
/** Seconds a move takes: from menu to menu, into the introduction, from one man to the other, and in to the middle. */
const MOVE = { menu: 1.15, hero: 2.5, next: 2.1, centre: 2.4 } as const;
const smooth = (a: number, b: number, t: number): number => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); }, mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Seconds into the introduction: red listens, blue listens, back to all three. */ const TALK = [INTRO.rules / 60 + 0.9, INTRO.rules / 60 + 2.2, INTRO.touch / 60 - 0.1] as const;
/** Seconds into the break at which each picture of the running order begins. From above while they walk to their corners, in once they sit. `own`: the corner of whoever sits at this screen. */
const BREAK_ORDER: [number, 'own' | 'ownFace' | 'ownPair' | 'other' | 'otherFace' | 'otherPair' | 'house' | 'board' | 'crowd' | 'upOther' | 'rise' | 'ref'][] = [[1.5, 'house'], [5.2, 'own'], [8.3, 'ownFace'], [10.6, 'otherPair'], [13.6, 'otherFace'], [15.8, 'ownPair'], [18.6, 'own'], [20.7, 'crowd'], [22.2, 'rise'], [25.4, 'upOther'], [27.15, 'ref']]; // while the house is on, the corner goes; then he gets up, on his own
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));

export class Operator {
  readonly cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 90); mode: CameraMode = 'broadcast'; reduced = false;
  /** Look direction in the shared yaw convention, for the input layer. */ yaw = Math.PI / 2;
  /** True for the one frame after a cut: whatever eases with the picture should jump with it. */ cutNow = true;
  /** The camera stands in the hall and shows all of it. */ open = false; /** Below 1 the picture fades to black. */ dim = 1; /** Exposure of the hall in this shot. */ bright = 1; /** How far out of focus the hall is, share of the picture height. */ soft = 0.0085;
  /** The one man this shot is about, or -1. */ who = -1; /** It is about the referee. */ get onRef(): boolean { return this.shotId.startsWith('break') && this.who < 0 && !this.open; }
  private vYaw = 0; private readonly at = new THREE.Vector3(0, 1, 0); private readonly vAt = new THREE.Vector3(); private readonly want = new THREE.Vector3(); private readonly was = new THREE.Vector3(); private readonly flow = new THREE.Vector3();
  private d = 6; private vd = 0; private pitch = 0.13; private shot = Math.PI / 2; private t = 0; private kick = 0; private first = true; private replayYaw = 0; private modeT = 0; private lastBeat = '';
  private readonly R = new THREE.Vector3(); private readonly U = new THREE.Vector3(); private readonly F = new THREE.Vector3(); private readonly M = new THREE.Matrix4();
  /** Seconds this player's man has been on the wrong side, and since a tie-up ended (counting down). */ private wrong = 0; private wasTied = 0; private settled = 0; private fitD = 6; private readonly fitAt = new THREE.Vector3();

  /** Which showing of the finish is on, -1 for none. */ take = -1; private shotId = '';
  /** Which menu it stands behind, or null. */ menu: MenuShot | null = null;
  /** What was last shown, and the move that is on: from there to wherever the picture should be now, however that moves meanwhile. Before a fight begins nothing cuts. */
  private readonly now = seen(); private readonly from = seen(); private moveT = 1; private moveD = 0; private turn = 0; private any = false;
  private move(seconds: number): void { if (!this.any) return; Object.assign(this.from, this.now); this.moveT = 0; this.moveD = this.reduced ? 0.01 : seconds; this.turn = NaN; }
  /** Points the lens, on its way there if a move is on. */
  private point(x: number, y: number, z: number, yaw: number, pitch: number, d: number, fov: number, soft: number, side: number, dt: number): void {
    const n = this.now, a = this.from; Object.assign(n, { x, y, z, yaw, pitch, d, fov, soft, side });
    if (this.moveT < this.moveD) {
      this.moveT += dt; const t = Math.min(1, this.moveT / this.moveD), u = t * t * t * (10 - 15 * t + 6 * t * t); let turn = wrap(yaw - a.yaw); if (Number.isNaN(this.turn)) this.turn = turn; turn += 2 * Math.PI * Math.round((this.turn - turn) / (2 * Math.PI)); this.turn = turn; // the same way round all the time, also when the target wanders past the far side
      const over = Math.max(0, Math.abs(turn) - 1.9) * 0.75 * Math.sin(Math.PI * u) ** 2; // half way round the cage goes over their heads and not through them
      n.x = mix(a.x, x, u); n.y = mix(a.y, y, u); n.z = mix(a.z, z, u); n.yaw = a.yaw + turn * u; n.pitch = Math.min(1.5692, mix(a.pitch, pitch, u) + over); n.d = Math.exp(mix(Math.log(a.d), Math.log(d), u)) * (1 + 0.18 * over); n.fov = mix(a.fov, fov, u); n.soft = mix(a.soft, soft, u); n.side = mix(a.side, side, u);
    }
    this.any = true; const cam = this.cam; this.basis(n.yaw, n.pitch); cam.fov = n.fov; cam.position.set(n.x, n.y, n.z).addScaledVector(this.F, -n.d); this.M.makeBasis(this.R, this.U, this.want.copy(this.F).negate()); cam.quaternion.setFromRotationMatrix(this.M); this.soft = n.soft;
    cam.updateProjectionMatrix(); if (n.side) { cam.projectionMatrix.elements[8] = -n.side; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); } cam.updateMatrixWorld();
  }
  show(m: MenuShot | null): void { if (m === this.menu) return; if (m) { this.move(MOVE.menu); this.first = true; } this.menu = m; }
  /** Straight to it. */ jump(): void { this.moveT = this.moveD; }
  set(mode: CameraMode): void { if (mode === this.mode) return; this.mode = mode; this.modeT = 0; this.first = true; }
  shake(p: number): void { this.kick = Math.min(1, this.kick + p); }
  /** Something heavy has happened over there: the operator goes with it a little, the way it went, and settles. Metres a second in the cage. A jolt has a direction; only trembling has none, and trembling looks cheap. */
  bump(x: number, y: number, z: number): void { const g = this.give; g.x += x; g.y += y; g.z += z; if (g.lengthSq() > 1) g.normalize(); }
  private readonly give = new THREE.Vector3(); private readonly gone = new THREE.Vector3();
  cut(): void { this.first = true; }

  private basis(yaw: number, pitch: number): void { const s = Math.sin(yaw), c = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch); this.F.set(s * cp, -sp, c * cp); this.R.set(-c, 0, s); this.U.set(s * sp, cp, c * sp); }
  /**
   * The nearest camera, looking along the current basis, that holds every point inside `f`. A point is inside when
   * -left*(z+d) <= x-cx <= right*(z+d), which is linear in the centre and the distance, so both have closed forms.
   * With `d` given the distance is kept if it can be and only the centre moves, by as little as possible.
   */
  private fit(S: [Subject, Subject], all: boolean, f: Frame, fov: number, min: number, max: number, keep: { at: THREE.Vector3; d: number } | null): void {
    const th = Math.tan((fov * Math.PI) / 360), tw = th * this.cam.aspect, L = tw * (1 - 2 * f.l), Rr = tw * (1 - 2 * f.r), T = th * (1 - 2 * f.t), B = th * (1 - 2 * f.b), o = keep ? keep.at : this.want.set((S[0].x + S[1].x) / 2, 0.9, (S[0].z + S[1].z) / 2), R = this.R, U = this.U, F = this.F;
    let xa = -1e9, xb = 1e9, ya = -1e9, yb = 1e9;
    for (const s of S) for (let i = 0; i < (all ? s.n : s.core); i++) {
      const X = s.pts[i * 4] - o.x, Y = s.pts[i * 4 + 1] - o.y, Z = s.pts[i * 4 + 2] - o.z, q = s.pts[i * 4 + 3], x = X * R.x + Z * R.z, y = X * U.x + Y * U.y + Z * U.z, z = X * F.x + Y * F.y + Z * F.z;
      xa = Math.max(xa, x + q - Rr * z); xb = Math.min(xb, x - q + L * z); ya = Math.max(ya, y + q - T * z); yb = Math.min(yb, y - q + B * z);
    }
    let d = Math.max((xa - xb) / (L + Rr), (ya - yb) / (T + B)); d = keep ? Math.max(d, keep.d) : clamp(d, min, max);
    // what is left over is shared out evenly when framing, and left alone when only correcting
    const x0 = xa - Rr * d, x1 = xb + L * d, y0 = ya - T * d, y1 = yb + B * d, cx = keep && x0 <= x1 ? clamp(0, x0, x1) : (x0 + x1) / 2, cy = keep && y0 <= y1 ? clamp(0, y0, y1) : (y0 + y1) / 2;
    this.fitD = d; this.fitAt.copy(o).addScaledVector(R, cx).addScaledVector(U, cy);
  }

  /** The running order outside the rounds: introductions, corners, the winner. Null when the broadcast camera has the picture. */
  private script(S: [Subject, Subject], local: 0 | 1, st: MatchState, t: number): Shot | null {
    const hall = 0.0085, man = (i: number, id: string, turn: number, d: number, y: number, high: number, fov: number, soft = hall): Shot => { const s = S[i]; return { id, who: i, x: s.x, y, z: s.z, yaw: s.yaw + Math.PI + turn, high, d, fov, soft, hand: 0.012 }; };
    if (st.phase === MatchPhase.Intro) {
      const beat = introBeat(st.phaseT); if (beat === 'centre') { // while he tells them the rules: the one listening, over the shoulder of the other
        const n = t < TALK[1] ? 1 : 0; if (t < TALK[0] || t >= TALK[2] || Math.hypot(S[0].x - S[1].x, S[0].z - S[1].z) > 1.7) return null; const a = S[n], b = S[1 - n], u = (t - TALK[1 - n]) / 1.6, w = (n ? 1 : -1) * (local ? -1 : 1); return { id: `talk${n}`, who: n, hard: true, x: a.x, y: a.top - 0.2, z: a.z, yaw: Math.atan2(a.x - b.x, a.z - b.z) - (0.33 - 0.04 * u) * w, high: a.top - 0.14, d: mix(2.15, 2.0, u), fov: 21, soft: 0.0125, hand: 0.012 }; }
      if (beat !== 'blue' && beat !== 'red') return null; const i = beat === 'blue' ? 0 : 1, q = t - (i ? INTRO.red : INTRO.blue) / 60, side = (i ? 1 : -1) * (local ? -1 : 1), k = S[i].top / 2;
      // They stand face to face in the middle, as the menu had them. Round to the front of the one, along the line between them to the other, all from the side this player will see the fight from. Only a page that opens in the middle of it starts at the roof.
      const end = (i ? INTRO.centre - INTRO.red : INTRO.red) / 60; if (!i && q < 1.6 && (!this.any || this.shotId === 'crane')) { const u = smooth(-0.6, 2.3, q); return { id: 'crane', x: 0, y: 0.4, z: 0, yaw: 1.38 + 0.24 * u, high: mix(11.2, 8.2, u), d: mix(21.5, 16.5, u), fov: 40, soft: 0.0012, open: true, dim: smooth(0, 0.7, q) }; }
      const u = smooth(0.4, end, q); return man(i, `hero${i}`, (1.0 - 0.14 * u) * side, mix(3.9, 3.4, u), mix(1.42, 1.5, u) * k, 1.12 * k, 27);
    }
    if (st.phase === MatchPhase.RoundBreak && this.mode === 'corner') {
      let n = 0; while (n + 1 < BREAK_ORDER.length && t >= BREAK_ORDER[n + 1][0]) n++; const [from, what] = BREAK_ORDER[n], q = t - from, id = `break${n}`; if (what === 'crowd') return { ...this.people(q, 1), id };
      if (what === 'house') { const u = q / 3.9; return { id, x: 0, y: 0.6, z: 0, yaw: -1.1 + 0.05 * u, high: 9.5, d: 19, fov: 38, soft: 0.0014, open: true }; }
      if (what === 'board') { const a = (Math.PI / 4) * 0.98; return { id, x: Math.sin(a) * 19, y: mix(6.4, 9.1, smooth(0, 2.6, q)), z: Math.cos(a) * 19, yaw: a, high: 1.7, d: 18, fov: 32, soft: 0.0016, open: true, hand: 0.02 }; }
      if (what === 'ref') { const r = st.ref, u = smooth(0, 1.6, q); return { id, x: r.x, y: 1.34, z: r.z, yaw: r.yaw + Math.PI + 0.10 - 0.16 * u, high: 1.34, d: mix(2.75, 2.45, u), fov: 30, soft: 0.008, hand: 0.014 }; } // "You ready? You ready?"
      if (what === 'rise') { const s = S[local], w = local ? -1 : 1, u = smooth(0.3, 3.1, q), k = s.pts.length ? s.top : 1.8; return { id, who: local, x: s.x, y: k - 0.52, z: s.z, yaw: (local ? Math.PI : 0) + Math.PI + (0.52 - 0.34 * u) * w, high: mix(1.02, 1.3, u), d: mix(2.7, 3.15, u), fov: 30, soft: 0.008, hand: 0.014 }; } // the picture goes up with him
      if (what === 'upOther') { const i = 1 - local, w = i ? -1 : 1, u = smooth(0, 2.4, q), k = S[i].top / 2; return man(i, id, (0.44 - 0.3 * u) * w, mix(3.7, 3.3, u), 1.27 * k, 1.02 * k, 28); } // on their feet, getting loose, from below
      // The corner. `out` looks from the middle of the cage at the man on his stool; the coach kneels to his left, the cutman stands at his right.
      const i = what.startsWith('other') ? 1 - local : local, s = S[i], out = Math.atan2(s.x, s.z), u = Math.min(1, q / 5), sn = Math.sin(out), cs = Math.cos(out), head = s.pts.length ? s.pts[1] : 1.3;
      if (what.endsWith('Face')) return { id, who: i, x: s.x, y: head - 0.1, z: s.z, yaw: out - 0.1 + 0.05 * u, high: head + 0.02, d: mix(1.75, 1.62, u), fov: 21, soft: 0.0125, hand: 0.012 };
      if (what.endsWith('Pair')) return { id, who: i, x: s.x - sn * 0.42, y: head - 0.17, z: s.z - cs * 0.42, yaw: out + 1.28 - 0.1 * u, high: head - 0.02, d: mix(2.7, 2.5, u), fov: 24, soft: 0.0105, hand: 0.014 }; // the two of them talking, from beside
      return { id, who: i, x: s.x - sn * 0.2, y: 0.98, z: s.z - cs * 0.2, yaw: out + 0.12 - 0.2 * u, high: 1.42, d: mix(3.7, 3.3, u), fov: 28, soft: 0.0085, hand: 0.014 };
    }
    if (this.mode === 'winner' && st.phase === MatchPhase.Decision) {
      // Three men in a row, seen from where the referee looks, so nobody has his back to the house. Then in on the raised hand.
      const [p, q] = S, r = st.ref, told = st.winner >= 0 && t > DECISION.reveal / 60 + 0.9, u = told ? smooth(0, 4, t - DECISION.reveal / 60 - 0.9) : smooth(0, 7, t), w = told ? S[st.winner] : null, mx = (p.x + q.x + r.x) / 3, mz = (p.z + q.z + r.z) / 3, k = w ? 0.55 : 0, front = Math.PI / 2; /* the side they line up for (staging.ts) */
      return { id: told ? 'raised' : 'verdict', x: mx + (w ? (w.x - mx) * k : 0), y: told ? 1.5 : 1.12, z: mz + (w ? (w.z - mz) * k : 0), yaw: front + Math.PI, high: told ? 1.18 : 1.3, d: told ? mix(4.2, 3.7, u) : mix(5.0, 4.2, u), fov: 28, soft: 0.0075, hand: 0.018 };
    }
    if (this.mode === 'winner' && st.winner >= 0) {
      const s = S[st.winner], q = t - 6.5, u = smooth(0, 3, q), up = Math.max(0.55, s.top - 0.46), toRef = wrap(Math.atan2(st.ref.x - s.x, st.ref.z - s.z) - s.yaw), away = Math.abs(toRef) < 1.6 && toRef !== 0 ? Math.sign(toRef) : st.winner ? -1 : 1; // from the side the referee is not on
      return { id: 'winner', who: st.winner, x: s.x, y: up, z: s.z, yaw: s.yaw + Math.PI - (0.62 - 0.2 * u) * away, high: Math.max(0.7, up - 0.22), d: mix(4.5, 3.9, u), fov: 28, soft: 0.0095, hand: 0.02 };
    }
    return null;
  }
  /** Along the front rows, from just inside the barrier. */
  private people(q: number, n: number): Shot { const a = [5.44, 3.08][n] + q * 0.018; return { id: 'people', x: Math.sin(a) * 21, y: 1.5, z: Math.cos(a) * 21, yaw: a, high: 1.9, d: 14, fov: 27, soft: 0.0036, open: true, bright: 2.1, hand: 0.03 }; }
  private place(h: Shot, dt: number, t: number, flows: boolean): void {
    const change = this.first || h.id !== this.shotId, moves = flows && this.any && change && !h.hard; if (moves) this.move(h.id === 'hero1' ? MOVE.next : MOVE.hero); const cut = change, e = 1 - Math.exp(-dt * 6), at = this.want.set(h.x, h.y, h.z); this.shotId = h.id; this.close = !!h.hard; if (cut) this.at.copy(at); else this.at.lerp(at, e);
    const j = this.reduced ? 0 : (h.hand ?? 0) / h.d, w = (f: number, p: number): number => Math.sin(t * f + p) * 0.6 + Math.sin(t * f * 2.17 + p * 1.7) * 0.3 + Math.sin(t * f * 4.9 + p * 2.9) * 0.1;
    this.point(this.at.x, this.at.y, this.at.z, h.yaw + j * w(1.1, 1), Math.atan2(h.high - this.at.y, h.d) + j * w(1.4, 4), Math.hypot(h.d, h.high - this.at.y), h.fov, h.soft, this.lean, dt);
    this.open = !!h.open; this.who = h.who ?? -1; this.dim = h.dim ?? 1; this.bright = h.bright ?? 1; this.cutNow = cut && !moves; this.first = false; this.yaw = this.now.yaw;
  }

  private close = false; private lens = 30; /** The last picture belonged to a menu. */ private left = false;
  private behind(k: MenuShot, dt: number): void { const m = MENU_SHOTS[k], was = this.any; this.point(m.x, m.y, m.z, m.yaw, m.pitch, shotDistance(m, this.cam.aspect), m.fov, m.soft, m.side, dt); this.open = false; this.who = -1; this.dim = this.bright = 1; this.shotId = ''; this.yaw = m.yaw; this.vYaw = 0; this.left = true; this.cutNow = !was; this.first = true; }
  /** 0..1: the picture stands beside a page of text (results), the man it is about right of the middle. Eased. */ aside = 0; private lean = 0;
  /** `part`: how far the picture is into the present tick, 0..1. */
  update(dt: number, S: [Subject, Subject], local: 0 | 1, st: MatchState, ground: number, part = 1): void {
    this.t += dt; this.modeT += dt; if (dt > 0.35 && st.phase !== MatchPhase.Intro) this.first = true; /* so long without a picture is a cut: easing on from an old one would show the wrong side for many pictures */ dt = Math.min(dt, 0.3); if (this.menu) { this.behind(this.menu, dt); return; } this.lean += (this.aside * 0.6 - this.lean) * (1 - Math.exp(-dt * 3.2)); const flows = st.phase === MatchPhase.Intro || this.left || this.aside > 0, clock = (st.phaseT - 1 + part) / 60, placed = this.mode === 'overhead' ? null : this.script(S, local, st, clock);
    if (placed) { this.place(placed, dt, clock, flows); return; } if (this.shotId) { this.shotId = ''; this.first = true; } this.open = false; this.who = -1; this.dim = this.bright = 1; this.soft = 0.0085;
    const a = S[local], b = S[1 - local], cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, dx = b.x - a.x, dz = b.z - a.z, sep = Math.hypot(dx, dz), cam = this.cam, top = Math.max(a.top, b.top), n = Math.max(1, Math.ceil(dt * 60 - 0.01)), h = dt / n;
    // Side-on to the pair. In a clinch or on the floor side-on stops meaning much, so the angle is held more loosely,
    // and it never whips round to the far side because two men rolled over.
    const tied = st.grapple.pos !== 0, long = Math.hypot(a.sx, a.sz) > Math.hypot(b.sx, b.sz) ? a : b; let goal = sep > 0.25 ? Math.atan2(dz, -dx) : this.yaw;
    // on the floor the longest body lies across the picture, seen from whichever side we are already on
    // One of them down and the other on his feet is not that: this player's keys still work from the left, so the line between the men counts, as when both stand.
    if (tied && ground > 0.5 && Math.hypot(long.sx, long.sz) > 0.3) { // Forward on the stick is to the right of the picture, whoever is on top: he pushes the way he sees it go.
      const w = st.grapple.top === local ? st.grapple.yaw : st.grapple.yaw + Math.PI; goal = Math.atan2(long.sz, -long.sx); if (st.grapple.pos !== 0 ? -Math.cos(goal) * Math.sin(w) + Math.sin(goal) * Math.cos(w) < 0 : Math.abs(wrap(goal - this.yaw)) > Math.PI / 2) goal += Math.PI; }
    // They have run past each other, or came up from the floor the other way round: a swing through half the hall would take two seconds, so the picture cuts to the other side as soon as nobody is in the middle of a blow.
    const line = Math.atan2(dz, -dx), swapped = !tied && st.phase === MatchPhase.Fighting && sep > 0.45 && Math.abs(wrap(line - this.yaw)) > 1.75, busy = st.fighters.some((f) => f.action.strike !== 0 && f.action.phase !== 0); this.wrong = swapped ? this.wrong + dt : 0; if (this.wrong > (this.wasTied > 0 ? 0 : busy ? 0.5 : 0.18)) { this.first = true; this.wrong = 0; } this.wasTied = tied ? 0.3 : Math.max(0, this.wasTied - dt);
    if (this.first) { this.yaw = goal; this.vYaw = 0; } const most = tied ? (ground > 0.5 ? 1.6 : 0.8) : 1.7; // nobody's keys depend on the angle while they are tied up, so the operator walks round them and does not run
    for (let i = 0; i < n; i++) {
      const err = wrap(goal - this.yaw), dead = tied && ground > 0.5 ? 0.45 : sep < 0.75 ? 0.75 : 0.2, push = Math.abs(err) > dead ? err - Math.sign(err) * dead : 0;
      this.vYaw = clamp(this.vYaw + (push * (tied ? 5 : 9) - 5.2 * this.vYaw) * h, -most, most); this.yaw = wrap(this.yaw + this.vYaw * h);
    }

    let yaw = this.yaw, pitch = 0.125 + 0.27 * ground, fov = 30, min = 4.4 - 0.9 * ground, solve = true, x = cx, z = cz, ty = 1, d = 5;
    const top0 = SAFE_AREA.top, bot = SAFE_AREA.bottom, free: Frame = { l: 0.06, r: 0.06, t: top0 + 0.01, b: bot + 0.02 }, side = Math.min(SAFE_AREA.side / cam.aspect, Math.max(0.06, (1 - 1.05 / cam.aspect) / 2)); // a narrow window has no room to spare for the panels
    if (st.grapple.pos !== 0) free.l = free.r = side;
    const level = (H: number, y: number): void => { pitch = Math.atan2(H - y, d); d = Math.hypot(d, H - y); ty = y; solve = false; };
    if (st.phase === MatchPhase.Intro) {
      const beat = introBeat(st.phaseT); if (beat !== this.lastBeat && beat === 'centre') this.first = true; this.lastBeat = beat;
      if ((beat === 'touch' || beat === 'centre') && sep < 2.3) { fov = 28; const talk = smooth(INTRO.rules / 60 - 0.4, INTRO.rules / 60 + 1.4, clock); d = mix(3.4, 2.75, talk); level(1.62, top * mix(0.72, 0.8, talk)); } // tight on the gloves, wide again as they walk back to their marks
    } else if (this.mode === 'overhead') { pitch = Math.PI / 2; min = 6; fov = 36; }
    else if (this.mode === 'replay') {
      // Two angles nobody had live: low from behind one shoulder, then close from the other side. Taken from the men, not from this player's camera, so both players see the same.
      if (this.first) { const p = S[0], q = S[1], ex = q.x - p.x, ez = q.z - p.z; this.replayYaw = (Math.hypot(ex, ez) > 0.25 ? Math.atan2(ez, -ex) : st.grapple.yaw + 1.57) + (this.take === 1 ? -0.72 : 0.86); this.modeT = 0; }
      yaw = this.replayYaw + this.modeT * (this.take === 1 ? -0.05 : 0.09); pitch = (this.take === 1 ? 0.10 : 0.02) + 0.16 * ground; fov = this.take === 1 ? 26 : 32; min = this.take === 1 ? 3 : 3.6; this.soft = 0.0105;
    } else if (st.phase === MatchPhase.Stopped) min -= 0.8 * smooth(0.3, 1.8, clock);
    // once they have settled on the floor the operator comes down to them
    if (ground > 0.5 && st.phase === MatchPhase.Fighting) this.settled = Math.min(1, this.settled + dt / 7); else this.settled = Math.max(0, this.settled - dt / 1.5); pitch -= 0.13 * this.settled * ground * this.settled;
    if (this.first) { this.pitch = pitch; this.lens = fov; this.shot = yaw; }
    const e = (r: number): number => 1 - Math.exp(-dt * r); this.pitch += (pitch - this.pitch) * e(2.4); this.lens += (fov - this.lens) * e(2); this.shot = yaw;
    this.basis(this.shot, this.pitch);
    if (solve) { this.fit(S, false, free, this.lens, min, 11, null); this.want.copy(this.fitAt); d = this.fitD; } else this.want.set(x, ty, z);
    if (this.first) { this.at.copy(this.want); this.vAt.set(0, 0, 0); this.was.copy(this.want); this.flow.set(0, 0, 0); this.d = d; this.vd = 0; }
    // The spring is told how fast the action is moving, so in a steady chase it keeps up instead of trailing by its own lag.
    this.R.subVectors(this.want, this.was).multiplyScalar(1 / Math.max(dt, 1e-3)).clampLength(0, 3); this.flow.lerp(this.R, e(9)); this.was.copy(this.want);
    const w = 5.2; for (let i = 0; i < n; i++) {
      for (const k of ['x', 'y', 'z'] as const) { const q = k === 'y' ? 3.6 : w; this.vAt[k] += (q * q * (this.want[k] - this.at[k]) + 2 * q * (this.flow[k] - this.vAt[k])) * h; this.at[k] += this.vAt[k] * h; }
      const q = d > this.d ? 5 : 3; this.vd += (q * q * (d - this.d) - 2 * q * this.vd) * h; this.d += this.vd * h;
    }
    if (solve) {
      // A limb near the edge draws the picture after it; nothing is ever allowed under the graphics or off the side.
      this.basis(this.shot, this.pitch); const soft: Frame = { l: 0.03, r: 0.03, t: top0 * 0.7, b: bot + 0.01 }, hard: Frame = { l: 0.004, r: 0.004, t: top0 * 0.35, b: bot };
      this.fit(S, true, soft, this.lens, 0, 0, { at: this.at, d: this.d }); this.at.lerp(this.fitAt, e(8)); // recentre only: zooming out for every kick would leave the picture wide for good
      this.fit(S, true, hard, this.lens, 0, 0, { at: this.at, d: this.d }); this.at.copy(this.fitAt); this.d = this.fitD;
    }
    { const W = 12, q = Math.max(1, Math.ceil(dt * 120)), e2 = dt / q; for (let i = 0; i < q; i++) for (const k of ['x', 'y', 'z'] as const) { this.give[k] += (-W * W * this.gone[k] - 0.9 * W * this.give[k]) * e2; this.gone[k] += this.give[k] * e2; } if (this.first || this.reduced) { this.give.set(0, 0, 0); this.gone.set(0, 0, 0); } }
    // hands on the camera: slow drift, a nudge on a big shot
    this.kick *= Math.exp(-dt * 7); const j = this.reduced ? 0 : 1, nz = (f: number, p: number): number => Math.sin(this.t * f + p) * 0.6 + Math.sin(this.t * f * 2.17 + p * 1.7) * 0.4, far = 1 / Math.max(3, this.d);
    const moves = this.first && flows && this.any && !this.close; this.close = false; if (moves) this.move(st.phaseT < INTRO.marks && st.phase === MatchPhase.Intro ? MOVE.centre : 1.6); this.left = false; if (this.first && !moves) this.jump();
    this.point(this.at.x + this.gone.x, this.at.y + this.gone.y, this.at.z + this.gone.z, this.shot + (0.011 * nz(0.7, 3) + this.kick * 0.03 * Math.sin(this.t * 71)) * far * j, this.pitch + (0.01 * nz(1.1, 5) + this.kick * 0.026 * Math.sin(this.t * 83 + 1)) * far * j, this.d, this.lens, this.soft, this.lean, dt);
    this.cutNow = this.first && !moves; this.first = false;
  }
}
