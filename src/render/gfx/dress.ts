/** Draws on somebody what the creator put on him, with this graphics card: tattoos, scars, and the print of his shorts. */
import type * as THREE from 'three';
import { draw } from '../people/ink';
import { loadStudio } from '../people/load';
import { reliefOf } from '../people/relief';
import type { FighterAssets } from './assets';
import { isLite } from './lite';
import { typeface } from './ownCloth';
export async function dressed(gl: THREE.WebGLRenderer, a: FighterAssets): Promise<FighterAssets> { const s = a.spec; if (!s) return a; const [b] = await Promise.all([loadStudio(), typeface(s)]), d = draw(gl, b.rack, b.ink, a.fit, s, a.person.head, isLite() ? 1024 : 2048); return { ...a, kitMap: d.kitMap, marks: { head: d.head, body: d.body, relief: isLite() ? null : reliefOf(gl, b.fitter, a.person, a.fit.layers.filter((l) => l.name === 'skin' && l.mesh !== a.person.head), b.relief, 2048) }, release: () => d.dispose() }; }
