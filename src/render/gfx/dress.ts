/** Paints a fighter somebody made with this graphics card. The game's own come with finished pictures and pass through. */
import type * as THREE from 'three';
import type { FighterAssets } from './assets';
export const dressed = async (gl: THREE.WebGLRenderer, a: FighterAssets): Promise<FighterAssets> => (a.spec ? (await import('./own')).dress(gl, a) : a);
