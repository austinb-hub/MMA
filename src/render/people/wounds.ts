/**
 * The marks of a fight in the package's own terms (`person.wounds`): cuts that bleed, bruises, grazes, and the other man's blood. Worked out from confirmed state and the night's record alone,
 * so two screens show the same. At most twelve: the package draws no more, and what matters most comes first.
 */
import * as THREE from 'three';
import { Spot } from '../../shared/ids';
import type { FighterState } from '../../shared/state';
import { BLOWS, type Body, FULL, Rub, Soil, blowCut, blowShape, blowSpot } from '../../sim/night/wear';
import type { Wound } from '../../../vendor/mmanager-people/people.js';
import type { Rig } from '../body/rig';
import type { Fitted } from './fit';

type At = [number, number, number];
/** The first spots are on the head. */ const HEAD = 9, MOST = 12;
/** A place on him as he is built, on the resting body the package counts on: the same numbers for everybody. */
export class Places {
  private readonly P: Float32Array; private readonly at: Float32Array;
  constructor(f: Fitted) {
    const s = f.layers.filter((l) => l.name === 'skin'), n = s.reduce((a, l) => a + l.pos.length, 0); this.P = new Float32Array(n); this.at = new Float32Array(n); let o = 0;
    for (const l of s) { const u = l.mesh.geometry.attributes.a_uv2 as THREE.BufferAttribute, c = l.mesh.geometry.attributes.a_color as THREE.BufferAttribute; this.P.set(l.pos, o); for (let i = 0; i < u.count; i++) { this.at[o + i * 3] = u.getX(i); this.at[o + i * 3 + 1] = u.getY(i); this.at[o + i * 3 + 2] = c.getX(i) * 0.9 - 0.3; } o += l.pos.length; }
  }
  of(x: number, y: number, z: number): At { const P = this.P; let best = 9, b = 0; for (let i = 0; i < P.length; i += 3) { const d = (P[i] - x) ** 2 + (P[i + 1] - y) ** 2 + (P[i + 2] - z) ** 2; if (d < best) { best = d; b = i; } } return [this.at[b], this.at[b + 1], this.at[b + 2]]; }
}
/** Where on the resting body things go that are not a blow: knees, elbows, back, brow; face, chest, back, arms, legs. */
const RUBBED: Record<number, readonly At[]> = { [Rub.Knees]: [[0.145, 0.53, 0.09], [-0.145, 0.53, 0.09]], [Rub.Elbows]: [[0.37, 1.21, -0.05]], [Rub.Back]: [[0.06, 1.30, -0.12]], [Rub.Brow]: [[-0.012, 1.715, 0.13]] };
const SOILED: readonly (readonly [Soil, At])[] = [[Soil.Face, [-0.03, 1.63, 0.13]], [Soil.Chest, [0.06, 1.32, 0.12]], [Soil.Back, [-0.05, 1.33, -0.12]], [Soil.Arms, [0.40, 1.18, 0.02]], [Soil.Shorts, [0.10, 0.88, 0.12]], [Soil.Legs, [0.15, 0.62, 0.10]]];
/** Blood from the nose comes out of it. */ const NOSTRIL: At = [0.0075, 1.6175, 0.1555];
const round = (v: number, by: number): number => Math.round(v * by) / by;

/** Remembers which wounds he has; `next` gives a new list when it is another one, else null. `blood` 0..1, the player's own choice. */
export class Marks {
  private key = ''; private readonly spots = new Map<number, At>();
  constructor(private readonly places: Places, private readonly rig: Rig, /** tells his marks from the other man's */ public id: number) {}
  /** Where a blow on this spot landed; `shape` 0..1023 tells one blow from the next. */
  at(spot: Spot, shape = 512): At {
    const k = spot * 1024 + shape, had = this.spots.get(k); if (had) return had; const s = this.rig.body.spots[spot], head = spot < HEAD, a = ((shape & 31) / 31 - 0.5) * (head ? 0.016 : 0.05), b = (((shape >> 5) & 31) / 31 - 0.5) * (head ? 0.012 : 0.06);
    // aside and down along the skin
    const n = s.n, dn = [0, -1, 0].map((v, c) => v + n[1] * n[c]), l = Math.hypot(...dn) || 1, d = dn.map((v) => v / l), sd = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]], up = spot === Spot.LeftEye || spot === Spot.RightEye ? 0.007 : 0 /* skin splits on the bone over the eye, not on the lid */;
    const at = this.places.of(s.p[0] + sd[0] * a + d[0] * b, s.p[1] + sd[1] * a + d[1] * b + up, s.p[2] + sd[2] * a + d[2] * b); this.spots.set(k, at); return at;
  }
  next(f: FighterState | null, tick: number, w: Body | null, blood: number): Wound[] | null {
    const o: { w: Wound; much: number }[] = [], put = (much: number, kind: Wound['kind'], at: At, bad: number, since: number, on: Wound['on'] = 'body'): void => { bad = round(Math.min(1, bad), 12); if (bad > 0) o.push({ w: { on, at, kind, bad, age: Math.max(0, (tick - since) / 60) }, much }); }; const OLD = -3600, bleeds = blood > 0.05;
    if (f) for (let s = 0; s < Spot.COUNT; s++) {
      const cut = f.cuts[s], bruise = f.bruises[s]; if (cut < 0.04 && bruise < 0.07) continue; let hard = -1, last = -1, opened = -1; if (w) for (let k = 0; k < BLOWS; k++) if (w.blow[k] && blowSpot(w.blow[k]) === s) { if (hard < 0 || w.blowForce[k] > w.blowForce[hard]) hard = k; if (last < 0 || w.blowTick[k] > w.blowTick[last]) last = k; if (blowCut(w.blow[k]) && (opened < 0 || w.blowTick[k] > w.blowTick[opened])) opened = k; }
      const shape = (k: number): number => (w && k >= 0 ? blowShape(w.blow[k]) : (s * 211 + this.id * 97) & 1023), when = (k: number): number => (w && k >= 0 ? w.blowTick[k] : OLD);
      if (cut >= 0.04) { if (s === Spot.Nose) put(2 + cut, bleeds ? 'cut' : 'bruise', NOSTRIL, 0.14 + 0.22 * cut, when(last)); else put(3 + cut, bleeds ? 'cut' : 'graze', this.at(s, shape(opened)), 0.22 + 0.7 * cut, when(opened)); }
      if (bruise >= 0.07) { put(1 + bruise, 'bruise', this.at(s, shape(hard)), Math.pow(bruise, 0.75) * 1.05, when(hard)); if (last >= 0 && last !== hard && bruise > 0.3) put(bruise * 0.8, 'bruise', this.at(s, shape(last)), bruise * 0.7, when(last)); }
    }
    if (w) {
      for (const r in RUBBED) { const v = w.rub[+r] / FULL; if (v > 0.25) for (const at of RUBBED[r]) put(0.5 * v, 'graze', at, v * 0.8, OLD); }
      if (bleeds) { for (const [k, at] of SOILED) { const v = w.soil[k] / FULL; if (v > 0.12) put(0.75 * v, 'stain', at, 0.25 + 0.75 * v, w.soilTick[k]); } for (const [k, on] of [[Soil.GloveL, 'glove_l'], [Soil.GloveR, 'glove_r']] as const) { const v = w.soil[k] / FULL; if (v > 0.08) put(0.9 + v, 'stain', [0, 0.078, 0.022], 0.35 + 0.65 * v, w.soilTick[k], on); } }
    }
    const list = o.sort((a, b) => b.much - a.much).slice(0, MOST).map((x) => x.w), key = list.map((x) => `${x.kind[0]}${x.on}${x.at}${x.bad}@${Math.round((tick - x.age * 60) / 60)}`).sort().join('|'); if (key === this.key) return null; this.key = key; return list;
  }
  reset(): void { this.key = ''; }
}
