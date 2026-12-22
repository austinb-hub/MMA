/**
 * Bruises, reddening, cuts and blood, painted into one small texture per fighter from the per-Spot numbers in state.
 * Repainted only when the picture would change, so it costs nothing in most frames. Deterministic from state:
 * both players see the same face, and a rollback just repaints.
 */
import * as THREE from 'three';
import { Spot } from '../../shared/ids';
import type { FighterState } from '../../shared/state';
import type { RawBody } from '../body/rig';

const SIZE = 1024;
const rnd = (n: number): number => { let t = Math.imul(n + 0x9e3779b9, 0x85ebca6b); t ^= t >>> 13; t = Math.imul(t, 0xc2b2ae35); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
/** Radius of the blotch in metres. */
const RADIUS: Partial<Record<Spot, number>> = { [Spot.LeftEye]: 0.024, [Spot.RightEye]: 0.024, [Spot.Nose]: 0.016, [Spot.Mouth]: 0.018, [Spot.LeftCheek]: 0.026, [Spot.RightCheek]: 0.026, [Spot.Forehead]: 0.03, [Spot.LeftEar]: 0.028, [Spot.RightEar]: 0.028, [Spot.LeftThigh]: 0.085, [Spot.RightThigh]: 0.085, [Spot.LeftCalf]: 0.06, [Spot.RightCalf]: 0.06, [Spot.LeftForearm]: 0.05, [Spot.RightForearm]: 0.05 };
/** One painted texture may go to the card per frame, whoever painted it: each costs milliseconds. True = go ahead. */
let free = 0;
export const uploadSlot = (): boolean => { const t = performance.now(); if (t < free) return false; free = t + 20; return true; };
export class DamagePaint {
  readonly tex: THREE.CanvasTexture; private readonly c: CanvasRenderingContext2D; private key = '';
  constructor(private readonly body: RawBody, private readonly lum: number) {
    const cv = document.createElement('canvas'); cv.width = cv.height = SIZE; this.c = cv.getContext('2d')!; this.tex = new THREE.CanvasTexture(cv); this.tex.flipY = false; this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 2; this.tex.premultiplyAlpha = true;
  }
  dispose(): void { this.tex.dispose(); }
  /** Seconds until this texture may be sent to the card again. */ private wait = 0;
  update(f: FighterState, dt: number): void {
    this.wait -= dt; if (this.wait > 0) return;
    // steps of 1/14 are below what the eye picks up between frames
    let k = `${Math.round(f.body.bleed * 6)}`; for (let i = 0; i < Spot.COUNT; i++) k += `,${Math.round(f.cuts[i] * 14)}.${Math.round(f.bruises[i] * 14)}.${Math.round(f.swelling[i] * 7)}`;
    if (k === this.key || !uploadSlot()) return; this.key = k; this.wait = 0.25; const c = this.c; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < Spot.COUNT; i++) this.bruise(i, f.bruises[i], f.swelling[i]);
    for (let i = 0; i < Spot.COUNT; i++) if (f.cuts[i] > 0.02) this.cut(i, f.cuts[i], f.body.bleed);
    this.tex.needsUpdate = true;
  }
  /** Canvas transform so that (0,0) is the spot, +y runs down the skin and 1 unit is a millimetre. */
  private at(i: number): void { const s = this.body.spots[i], k = SIZE / 1000; this.c.setTransform(s.sd[0] * k, s.sd[1] * k, s.dn[0] * k, s.dn[1] * k, s.uv[0] * SIZE, s.uv[1] * SIZE); }
  private bruise(i: number, b: number, sw: number): void {
    if (b < 0.03) return; const c = this.c, r = (RADIUS[i as Spot] ?? 0.07) * 1000; this.at(i);
    // fresh redness spreads wide; deep damage goes purple in the middle, less visible on dark skin
    const dark = this.lum < 0.42; for (let n = 0; n < 11; n++) {
      const a = rnd(i * 31 + n) * 6.283, d = Math.sqrt(rnd(i * 57 + n * 3)) * r * 0.75, q = r * (0.45 + 0.6 * rnd(i * 13 + n * 7)), x = Math.cos(a) * d, y = Math.sin(a) * d, deep = Math.max(0, b - 0.35) * 1.5, g = c.createRadialGradient(x, y, 0, x, y, q), al = Math.min(0.2, (0.035 + 0.17 * b) * (dark ? 0.8 : 1));
      const col = n % 3 === 0 && deep > 0 ? (dark ? '38,10,20' : '92,30,64') : n % 4 === 1 && deep > 0.3 ? '110,40,45' : dark ? '96,20,16' : '196,46,40'; g.addColorStop(0, `rgba(${col},${al * (n % 3 === 0 ? 0.5 + deep : 1)})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(x - q, y - q, q * 2, q * 2);
    }
    if (sw > 0.25 && (i === Spot.LeftEye || i === Spot.RightEye)) { const g = c.createRadialGradient(0, 14, 2, 0, 14, 20); g.addColorStop(0, `rgba(60,18,48,${0.55 * sw})`); g.addColorStop(1, 'rgba(60,18,48,0)'); c.fillStyle = g; c.fillRect(-22, -8, 44, 44); }
  }
  private cut(i: number, k: number, bleed: number): void {
    const c = this.c, L = 5 + 17 * k, tilt = (rnd(i * 91) - 0.5) * 0.7; this.at(i); c.lineCap = 'round';
    if (i === Spot.Nose || i === Spot.Mouth) { this.drips(i, k, bleed, 0); return; }
    c.rotate(tilt); c.lineWidth = 2.6 + 2.4 * k; c.strokeStyle = 'rgba(120,22,20,.75)'; c.beginPath(); c.moveTo(-L / 2, 0); c.quadraticCurveTo(0, -2.5, L / 2, 0.5); c.stroke(); c.lineWidth = 0.9 + 1.7 * k; c.strokeStyle = 'rgba(46,3,5,.97)'; c.stroke(); c.rotate(-tilt); this.drips(i, k, bleed, L);
  }
  private drips(i: number, k: number, bleed: number, L: number): void {
    const c = this.c, amount = Math.min(1, 0.35 * k + 0.9 * bleed), n = 1 + Math.floor(amount * 6), face = i <= Spot.RightEar; if (!face && amount < 0.3) return;
    for (let d = 0; d < n; d++) {
      const s = rnd(i * 7 + d * 131), len = (face ? 26 : 14) * (0.4 + 1.6 * s) * amount, x0 = (s - 0.5) * L * 0.8 + (i === Spot.Nose ? (d % 2 ? 5 : -5) : 0), w = 0.9 + 1.9 * rnd(d * 17 + i) * amount; let x = x0, y = 0; c.strokeStyle = `rgba(${112 + 26 * s},8,10,${0.72 + 0.2 * amount})`; c.lineWidth = w; c.beginPath(); c.moveTo(x, y);
      for (let q = 0; q < 6; q++) { x += (rnd(d * 71 + q + i * 5) - 0.5) * 3.2; y += len / 6; c.lineTo(x, y); } c.stroke(); c.beginPath(); c.arc(x, y, w * 0.85, 0, 6.3); c.fillStyle = c.strokeStyle; c.fill();
    }
    // smeared by gloves and sweat
    const sm = Math.max(0, amount - 0.3) * 0.5; if (sm > 0) for (let d = 0; d < 7; d++) { const x = (rnd(i + d * 9) - 0.5) * 38, y = rnd(i * 3 + d * 5) * 34 - 4, q = 5 + 13 * rnd(d + i * 11), g = c.createRadialGradient(x, y, 0, x, y, q); g.addColorStop(0, `rgba(120,10,12,${sm})`); g.addColorStop(1, 'rgba(120,10,12,0)'); c.fillStyle = g; c.fillRect(x - q, y - q, q * 2, q * 2); }
  }
}
