/**
 * Every surface a person can have, on meshes of nothing, so that the graphics card can begin with them before a single body has arrived. Preparing them is the longest wait there is, and they
 * do not depend on who wears them: the real ones are the same programs (`single` in shade.ts).
 */
import * as THREE from 'three';
import type { Kit } from '../../../vendor/mmanager-people/people.js';
import { TEAM_SHIRT } from './crewWear';
import { adopt, type Extra } from './shade';

/** name, what is set on it, whether its mesh has shapes */
const ALL: readonly (readonly [name: string, set: Record<string, unknown>, shapes: boolean, face?: boolean, x?: Extra])[] = [
  ['skin', { head: true, woman: false, scanned_ears: true, painted_face: false, hand: false }, true, true], ['skin', { head: false, hand: true }, true], ['skin', { head: true, woman: true, scanned_ears: false, painted_face: true, hand: false }, true, true],
  ['cloth', {}, true], ['cloth', {}, true, false, TEAM_SHIRT], ['gloves', {}, true], ['strands', {}, false], ['mane', {}, true, true], ['eyes', {}, true], ['teeth', {}, true], ['lashes', {}, true], ['latex', {}, true], ['knot', {}, false],
];
/** Pictures each head takes: the others are taken out of its text, as the package does. */
const MAN = ['map_h', 'map_paint', 'map_tone'], WOMAN = ['map_h', 'map_brow', 'beard_n', 'map_ears'], BODY = ['scalp_d', 'scalp_n', 'beard_n', 'map_ears', 'map_soft', 'map_face', 'map_brow', 'map_hairs'];
export function everySurface(kit: Kit): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group(), junk: { dispose(): void }[] = [], shaped = new THREE.BufferGeometry(), bare = new THREE.BufferGeometry(), none = new THREE.BufferAttribute(new Float32Array(9), 3); for (const g of [shaped, bare]) { g.setAttribute('position', none); junk.push(g); } shaped.morphAttributes = { position: [none], normal: [none] }; shaped.morphTargetsRelative = true;
  for (const [name, set, shapes, face = false, x = {}] of ALL) { const m = adopt(kit.material(name, set, name !== 'skin' ? [] : !set.head ? BODY : set.woman ? WOMAN : MAN), {}, face, x, shapes, kit.shaders[name].fragment); junk.push(m); group.add(new THREE.Mesh(shapes ? shaped : bare, m)); } return { group, dispose: () => { for (const j of junk) j.dispose(); } };
}
