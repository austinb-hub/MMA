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
import { GIRTHS } from '../../data/girths';
import { personOf } from './look';
import { now, spent } from '../gfx/clock';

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
/** Kilos a whole push takes off or adds, as a share of what he weighs. */ const LESS = 0.17, MORE = 0.32;
/** How far each body has to be pushed towards heavy (1) or slight (-1) to weigh what it should. Finding out means building him several times, so whoever is on the roster has it written down (data/girths.ts) and the rest is remembered. */
const girths = new Map<string, number>(GIRTHS); const NAMES = ['height', 'ape', 'legs', 'weight', 'fat', 'cut', 'shoulders', 'chest', 'back', 'waist', 'hips', 'neck', 'necklen', 'hands', 'feet', 'traps', 'arms', 'forearms', 'thighs', 'calves'] as const;
export const girthKey = (s: CustomSpec): string => NAMES.map((n) => s[n]).join();
/** For a page that wants to keep them between visits. */ export const known = { all: girths, /** called with every new one */ found: (_key: string, _girth: number): void => {} };
/** What a fighter's numbers promise. (4.5 % more than the reach on paper: the tape measures a man who holds his arms straight out, bones run with a slight bend.) */
const sizeOf = (s: CustomSpec): Size => ({ height: s.height / 100, span: ((s.height + s.ape) / s.height + 0.045) * (s.height / 100), hip: 0.5348 + (s.legs / 1000 - 0.555) * 0.9, hand: 1 + s.hands / 1200, foot: 1 + s.feet / 1200, neck: 1 + s.necklen / 700 });
/** Somebody of the creator or the roster. */
export async function buildFighter(kit: Kit, F: Fitter, s: CustomSpec): Promise<Built> {
  const t0 = now(), want = fightKg(s.weight), z = sizeOf(s), key = girthKey(s); let g = girths.get(key);
  if (g === undefined) {
    // how heavy he is as he comes, then where he must lie for what he should weigh: heavier or lighter bodies of one size run nearly along a line, so two or three looks are enough. Without hair, that takes no part in it
    const kg = async (x: number): Promise<number> => { const d = personOf(kit.looks, s, x); d.look.style = 0; d.look.beard = 0; const p = await kit.person(d); stretch(p, F, z); const w = F.weigh(p); p.dispose(); return w; }, hold = (x: number): number => Math.max(-1, Math.min(1, x)); let a = 0, wa = await kg(0), per = wa * (wa > want ? LESS : MORE); g = 0;
    for (let n = 0; n < 4 && Math.abs(wa - want) >= 0.3; n++) { const b = hold(a + (want - wa) / per); if (b === a) break; const wb = await kg(b); if (Math.abs(wb - wa) > 0.05) per = (wb - wa) / (b - a); a = b; wa = wb; } g = a;
    if (girths.size > 600) girths.clear(); girths.set(key, g); known.found(key, g);
  }
  spent('weighing', t0); const person = await kit.person(personOf(kit.looks, s, g)); stretch(person, F, z); let fit = F.fit(person), pad = 0; const area = 1.35 * (z.height / 1.8) ** 2;
  for (let n = 0; n < 2 && Math.abs(fit.kg - want) > 0.6; n++) { pad = Math.max(-0.012, Math.min(0.012, pad + (want - fit.kg) / (1000 * area))); fit = F.fit(person, pad); } return { person, fit };
}
/** Referee and corner teams: as the package makes them, at their height. */
export async function buildCrew(kit: Kit, F: Fitter, d: PersonData, height: number): Promise<Built> { const person = await kit.person(d); stretch(person, F, { height }); return { person, fit: F.fit(person) }; }
