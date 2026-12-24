/**
 * A person of the package at the size the numbers say. The package has sliders for height, build, arms and legs, but a slider is a shape and not a promise: here his bones are set until he
 * stands exactly as tall as he is, his span is his reach, his hips are where his leg length puts them, and his skin encloses what he weighs in the cage. No DOM in here: page, tests and
 * probes build the same men.
 */
import * as THREE from 'three';
import type { Kit, Person } from '../../../vendor/mmanager-people/people.js';
import type { PersonData } from '../../../vendor/mmanager-people/looks.js';
import { fightKg, type CustomSpec } from '../../shared/custom';
import type { Fitted, Fitter } from './fit';
import { personOf } from './look';

/** Metres; `span`: finger tip to finger tip; `hip`: how far up him his hips are, as a share. Left out: as the package has him. */
export interface Size { height: number; span?: number; hip?: number; /** 1 is as the package has him */ hand?: number; foot?: number; neck?: number }
export interface Built { person: Person; fit: Fitted }
const P = (p: Person, n: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(p.bones[n].matrixWorld), far = (p: Person, a: string, b: string): number => P(p, a).distanceTo(P(p, b));
/** Sets the bones. Limbs grow along themselves; the rest is one scale. */
export function stretch(p: Person, F: Fitter, z: Size): void {
  const by = (names: readonly string[], k: number): void => { for (const n of names) for (const s of ['_l', '_r']) p.bones[n + s].position.multiplyScalar(k); };
  p.scene.scale.setScalar(1); p.scene.position.set(0, 0, 0); for (const e of ['_l', '_r']) { p.bones['hand' + e].scale.setScalar(z.hand ?? 1); p.bones['foot' + e].scale.setScalar(z.foot ?? 1); } p.bones.head.position.multiplyScalar(z.neck ?? 1); p.group.updateMatrixWorld(true); const [lo, hi] = F.ends(p), hip = P(p, 'thigh_l').y, ankle = P(p, 'foot_l').y, sole = ankle - lo, top = hi - hip; let leg = hip - ankle;
  if (z.hip) { const want = (z.hip * top) / (1 - z.hip) - sole, k = Math.max(0.8, Math.min(1.2, want / leg)); by(['thigh2', 'shin', 'shin2', 'foot'], k); leg *= k; } const tall = top + leg + sole;
  if (z.span) { const x = P(p, 'uarm_l').x, arm = far(p, 'uarm_l', 'farm_l') + far(p, 'farm_l', 'hand_l'), hand = far(p, 'hand_l', 'middle1_l') + far(p, 'middle1_l', 'middle3_l') + far(p, 'middle2_l', 'middle3_l') * 0.9, want = ((z.span / z.height) * tall) / 2 - x - hand; by(['uarm2', 'farm', 'farm2', 'hand'], Math.max(0.78, Math.min(1.3, want / arm))); }
  p.scene.scale.setScalar(z.height / tall); p.group.updateMatrixWorld(true); p.scene.position.y = sole * (z.height / tall) - P(p, 'foot_l').y; p.group.updateMatrixWorld(true);
}
const girths = new Map<string, number>();
/** What a fighter's numbers promise. (4.5 % more than the reach on paper: the tape measures a man who holds his arms straight out, bones run with a slight bend.) */
const sizeOf = (s: CustomSpec): Size => ({ height: s.height / 100, span: ((s.height + s.ape) / s.height + 0.045) * (s.height / 100), hip: 0.5348 + (s.legs / 1000 - 0.555) * 0.9, hand: 1 + s.hands / 1200, foot: 1 + s.feet / 1200, neck: 1 + s.necklen / 700 });
/** Somebody of the creator or the roster. */
export async function buildFighter(kit: Kit, F: Fitter, s: CustomSpec): Promise<Built> {
  const want = fightKg(s.weight), z = sizeOf(s), key = [s.height, s.ape, s.legs, s.weight, s.fat, s.cut, s.shoulders, s.chest, s.back, s.waist, s.hips, s.neck, s.necklen, s.hands, s.feet, s.traps, s.arms, s.forearms, s.thighs, s.calves].join(); let g = girths.get(key);
  if (g === undefined) {
    // how heavy he is at two settings, and then once or twice where it must lie in between; without hair, that takes no part in it
    const kg = async (x: number): Promise<number> => { const d = personOf(kit.looks, s, x); d.look.style = 0; d.look.beard = 0; const p = await kit.person(d); stretch(p, F, z); const w = F.weigh(p); p.dispose(); return w; }; let a = -1, b = 1, m = await kg(0), wa = 0, wb = 0; g = 0;
    if (Math.abs(m - want) > 0.3) { if (m > want) { b = 0; wb = m; wa = await kg(-1); } else { a = 0; wa = m; wb = await kg(1); } for (let n = 0; n < 4; n++) { g = Math.max(-1, Math.min(1, a + ((want - wa) / (wb - wa || 1)) * (b - a))); if (n === 3 || Math.abs(g) === 1) break; m = await kg(g); if (Math.abs(m - want) < 0.3) break; if (m > want) { b = g; wb = m; } else { a = g; wa = m; } } }
    if (girths.size > 300) girths.clear(); girths.set(key, g);
  }
  const person = await kit.person(personOf(kit.looks, s, g)); stretch(person, F, z); let fit = F.fit(person), pad = 0; const area = 1.35 * (z.height / 1.8) ** 2;
  for (let n = 0; n < 2 && Math.abs(fit.kg - want) > 0.6; n++) { pad = Math.max(-0.012, Math.min(0.012, pad + (want - fit.kg) / (1000 * area))); fit = F.fit(person, pad); } return { person, fit };
}
/** Referee and corner teams: as the package makes them, at their height. */
export async function buildCrew(kit: Kit, F: Fitter, d: PersonData, height: number): Promise<Built> { const person = await kit.person(d); stretch(person, F, { height }); return { person, fit: F.fit(person) }; }
