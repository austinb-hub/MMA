/**
 * The light picture: the same bodies, poses, cage and crowd with the plainest light the card can do. For computers whose
 * graphics are weak, drawn by the processor, or have just given up on a richer picture.
 *
 * What it leaves out is what costs most to compile and to draw: physically based surfaces, pores, sweat and painted
 * wounds, cast shadows, the environment map, all lamps but two. A wound is a coloured patch instead of a painting.
 */
import * as THREE from 'three';

/** Set once per renderer, before anything is built. One page never shows two renderers of different kinds at a time. */
let lite = false;
export const setLite = (on: boolean): void => { lite = on; };
export const isLite = (): boolean => lite;

type Surface = THREE.MeshStandardMaterialParameters;
/** A lit surface for the current level. Shader patches written for the rich one also fit this one; chunks it does not have are left alone. */
export function surface(p: Surface): THREE.MeshStandardMaterial {
  if (!lite) return new THREE.MeshStandardMaterial(p);
  const { roughness: _r, metalness: _m, ...plain } = p;
  return new THREE.MeshLambertMaterial(plain) as unknown as THREE.MeshStandardMaterial;
}
/** Wounds as patches: where in the bind pose, how wide, and how red, dark and bloody. */
export const WOUNDS = 10;
export const LITE_SKIN = (s: string): string => s
  .replace('#include <common>', `#include <common>\nuniform sampler2D uMask; uniform vec4 uWound[${WOUNDS}]; uniform vec3 uWoundIs[${WOUNDS}]; varying vec3 vBind;`)
  .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
  float skinAo = texture2D(uMask, vMapUv).r; diffuseColor.rgb *= .35 + .65 * skinAo * skinAo;
  vec3 hurt = vec3(0.); for (int i = 0; i < ${WOUNDS}; i++) { vec3 d = vBind - uWound[i].xyz; hurt = max(hurt, uWoundIs[i] * clamp(1.35 - dot(d, d) * uWound[i].w, 0., 1.)); }
  diffuseColor.rgb *= mix(vec3(1.), vec3(1., .62, .58), hurt.x); diffuseColor.rgb *= mix(vec3(1.), vec3(.50, .30, .42), hurt.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .010, .010), hurt.z);`);
