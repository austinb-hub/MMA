/**
 * What the face does. Everything lasting is read from the fighter's condition; only blinking, the darting of the eyes
 * and the smoothing between expressions are remembered here. Runs after the body is posed, whoever posed it.
 */
import { ActionKind, HitResult, MatchPhase, Mode, Region, SubStage } from '../../shared/ids';
import type { MatchState } from '../../shared/state';
import { type Vec, clampN, norm, q4, qaxis, qconj, qeuler, qmul, qrot, sat, smooth, v3, vsub } from '../core/q';
import type { Pose } from './solver';

const A = v3(), Q = q4(), QE = q4();
export class Face {
  /** 0..1 each. lidL/lidR closed, brow down, lips back over the guard, pain, brows up, blowing out, jaw open. */
  lidL = 0.15; lidR = 0.15; brow = 0; lips = 0; pain = 0; raise = 0; blow = 0; jaw = 0; /** how far the mouth is open in the picture, with what a blow adds: the shape of the face opens it, the bone only swings it to the side */ gape = 0;
  private dx = 0; private dy = 0; private gx = 0; private gy = 0; private low = 0; private clock = 0;
  constructor(private readonly seed: number) {}
  /** The n-th number of a row that belongs to this man. Which one is due follows from the fight's clock, so he blinks and glances at the same moment on both screens. */
  private rnd(n: number, row: number): number { const x = Math.sin((this.seed + 1) * 127.1 + n * 311.7 + row * 74.7) * 43758.5453; return x - Math.floor(x); }

  /** `s` null: the referee, who only blinks and watches. */
  update(p: Pose, s: MatchState | null, i: number, dt: number, at: Vec, reactT: number, scale = 1): void {
    this.clock = s ? s.tick / 60 : this.clock + dt; const now = this.clock; const f = s?.fighters[i], a = f?.action, id = p.rig.id; let effort = 0, hurt = 0, tired = 0, dazed = 0, exhale = 0, open = 0; const out = f?.mode === Mode.Unconscious;
    if (s && f && a) {
      tired = sat((0.8 - f.stamina) / 0.6); dazed = out ? 0 : sat(f.body.stun * 1.3 + (f.body.stunTicks > 0 ? 0.35 : 0)); const wind = f.body.wind;
      if (a.kind === ActionKind.Strike) { const t = a.t - a.startup; effort = smooth(-a.startup, -2, t) * (1 - smooth(a.active + 2, a.active + 18, t)) * (0.45 + 0.55 * a.power); exhale = smooth(-3, 1, t) * (1 - smooth(4, 14, t)); }
      else if (a.kind === ActionKind.Shoot || a.kind === ActionKind.Sprawl) effort = 0.8; else if (a.kind === ActionKind.Burst) effort = 0.35;
      const g = s.grapple; if (g.pos !== 0) { const sub = g.sub.stage, caught = sub > SubStage.None && g.sub.attacker !== i, danger = caught ? 0.35 + 0.65 * g.sub.danger + 0.2 * (sub === SubStage.Finishing ? 1 : 0) : 0; effort = Math.max(effort, 0.25 + (g.move ? (g.mover === i ? 0.55 : 0.4) : 0), sub > SubStage.None ? (caught ? 0.8 : 0.5 + 0.4 * g.sub.tightness) : 0); hurt = Math.max(hurt, danger); }
      const r = f.react, soft = r.result === HitResult.Blocked ? 0.35 : r.result === HitResult.Partial ? 0.7 : 1, hold = r.region === Region.Body ? 70 : r.region === Region.Head ? 34 : 45; hurt = Math.max(hurt, Math.min(1, r.mag * soft * 1.1) * (1 - smooth(hold * 0.3, hold, reactT)) * smooth(-0.5, 2, reactT), f.mode === Mode.KnockedDown ? 0.35 : 0, a.kind === ActionKind.Stunned && a.dir < 0 ? 0.9 : 0);
      if (s.phase === MatchPhase.Stopped && s.winner === i) { effort = 0; exhale = 0; } // the winner is not straining any more
      // breathing through the mouth once the tank is low, in time with the chest
      const breath = Math.sin(f.breath * 6.283); open = 0.6 * Math.max(tired, wind * 0.9) * (0.5 + 0.5 * breath) + 0.4 * dazed + 0.25 * hurt + 0.12 * exhale; exhale = Math.max(exhale, Math.max(tired, wind) * 0.7 * Math.max(0, -breath));
      if (out) { effort = hurt = tired = exhale = 0; open = 0.75; } else if (f.mode === Mode.Walkout) { effort *= 0.3; }
    }
    const e = (c: number, to: number, r: number): number => c + (to - c) * (1 - Math.exp(-dt * r)), strain = effort * (1 - 0.6 * hurt);
    this.brow = e(this.brow, sat((f && !out ? (s!.phase === MatchPhase.Intro ? 0.62 : 0.24) : 0) + 0.8 * strain - 0.5 * dazed), 16); this.pain = e(this.pain, sat(0.95 * hurt + 0.3 * tired), hurt > this.pain ? 28 : 6); this.raise = e(this.raise, sat(0.75 * dazed - strain), 5);
    this.lips = e(this.lips, sat(0.5 * strain * (1 - exhale) + 0.35 * hurt) * scale, 18); this.blow = e(this.blow, exhale * 0.75 * scale * (1 - 0.7 * hurt), 20); this.jaw = e(this.jaw, sat(open), out ? 5 : 14);
    // a blow to the head throws the jaw: it drops open, swings to the far side and comes back
    let knock = 0, swing = 0; if (f && f.react.region === Region.Head && reactT >= 0 && reactT < 26 && f.react.mag > 0) { const r = f.react, m = Math.min(1.2, r.mag) * (r.result === HitResult.Blocked ? 0.25 : r.result === HitResult.Partial ? 0.6 : 1), c = Math.cos(f.yaw), n = Math.sin(f.yaw); knock = m * Math.exp(-reactT / 6) * Math.max(0, Math.sin(reactT * 0.62)) * 0.5; swing = m * (r.dx * c - r.dz * n) * Math.exp(-reactT / 6.5) * Math.sin(reactT * 0.75) * 0.19; }

    // blinks come every few seconds, more often when tired, and always when something lands on the head
    let shut = 0; { const every = 1.7, k = Math.floor(now / every), due = 0.62 + 0.3 * tired + (f && f.body.stun > 0.2 ? 0.2 : 0); if (this.rnd(k, 0) < due) { const at = 0.1 + (every - 0.7) * this.rnd(k, 1), one = (t: number): number => (t > 0 && t < 0.18 ? Math.sin(Math.PI * Math.pow(t / 0.18, 0.6)) : 0), t = now - k * every - at; shut = Math.max(one(t), this.rnd(k, 2) < 0.18 ? one(t - 0.27) : 0); } } if (f && !out && f.react.region === Region.Head && f.react.mag > 0) shut = Math.max(shut, smooth(-1, 1, reactT) * (1 - smooth(5, 13, reactT)) * Math.min(1, 0.5 + f.react.mag)); shut = Math.max(shut, smooth(0.55, 1, hurt) * 0.75);
    this.low = e(this.low, out ? 0.86 : 0.2 + 0.15 * tired + 0.3 * dazed + 0.16 * strain, out ? 6 : 7);

    // The eyes. A fighter looks at the chest and shoulders in front of him, glances at the hips and the face, and never quite holds still.
    { const k = Math.floor(now / 0.62 + 0.45 * this.rnd(Math.floor(now / 0.62), 3)), glance = this.rnd(k, 4); this.dx = (this.rnd(k, 5) - 0.5) * 0.09; this.dy = (glance < 0.2 ? 0.2 : glance < 0.75 ? 0.07 : 0) + (this.rnd(k, 6) - 0.5) * 0.05; }
    const W = p.W, head = W[id.head]; vsub(A, at, p.P[id.eyeL]); let x = 0, y = 0;
    if (norm(A) > 0.1 && !out) { qconj(Q, head); qrot(A, Q, A); const yaw = Math.atan2(A[0], A[2]), away = smooth(0.7, 1.5, Math.abs(yaw)); /* somebody behind his shoulder cannot be looked at: the eyes come back to the middle */ x = clampN(yaw, -0.5, 0.5) * (1 - away) + this.dx; y = clampN(-Math.asin(clampN(A[1], -1, 1)), -0.4, 0.3) * (1 - 0.6 * away) + this.dy; }
    if (dazed > 0) { const t = this.clock; x = x * (1 - 0.6 * dazed) + dazed * 0.22 * Math.sin(t * 1.7 + this.seed); y = y * (1 - 0.5 * dazed) + dazed * 0.1 * Math.sin(t * 1.1); } if (out) y = -0.3;
    const quick = 1 - Math.exp(-dt * (dazed > 0.3 ? 7 : 38)); this.gx += (x - this.gx) * quick; this.gy += (y - this.gy) * quick; qeuler(QE, clampN(this.gx, -0.55, 0.55), clampN(this.gy, -0.42, 0.34), 0); qmul(W[id.eyeL], head, QE); qmul(W[id.eyeR], head, QE);
    // the upper lid rides on the eyeball: it lifts when he looks up and drops when he looks down
    const lid = this.low + this.gy * 0.42; this.lidL = Math.max(shut, clampN(lid, 0.02, 1)); this.lidR = Math.max(shut, clampN(lid + 0.03 * dazed, 0.02, 1)); this.gape = Math.min(1, this.jaw + knock); qaxis(Q, 0, 1, 0, swing); qmul(W[id.jaw], head, Q);
  }
}
