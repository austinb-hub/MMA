/**
 * A shadow edge without noise. three.js turns five samples by a different angle in every pixel, which reads as a dotted
 * pattern on anything smooth that lies in a wide penumbra: a flank, a back. Nine samples on a fixed grid, each already
 * blended by the card, cost about the same and give an even edge. For any material that is patched in onBeforeCompile.
 */
import * as THREE from 'three';

const CALL = /shadow = \(\s*texture\( shadowMap[\s\S]*?\) \* 0\.2;/;
const GRID = /* glsl */`{
  vec2 q = texelSize * max(1., shadowRadius * .62); float z = shadowCoord.z; vec2 c = shadowCoord.xy;
  shadow = texture(shadowMap, vec3(c, z)) * .25
    + (texture(shadowMap, vec3(c + vec2(q.x, 0.), z)) + texture(shadowMap, vec3(c - vec2(q.x, 0.), z)) + texture(shadowMap, vec3(c + vec2(0., q.y), z)) + texture(shadowMap, vec3(c - vec2(0., q.y), z))) * .125
    + (texture(shadowMap, vec3(c + q, z)) + texture(shadowMap, vec3(c - q, z)) + texture(shadowMap, vec3(c + vec2(q.x, -q.y), z)) + texture(shadowMap, vec3(c + vec2(-q.x, q.y), z))) * .0625;
}`;
const SRC = THREE.ShaderChunk.shadowmap_pars_fragment;
if (!CALL.test(SRC)) throw new Error('soft shadow: shadowmap_pars_fragment changed');
/** Replaces `#include <shadowmap_pars_fragment>`. */
export const SOFT_SHADOW = SRC.replace(CALL, GRID);
/**
 * The same, but the light keeps its colour and the shade is left in the global `gShade`, which the material declares and applies. Skin needs that:
 * light bleeds past the terminator there, and a surface that turns away from the lamp must not be darkened twice.
 */
export const HELD_SHADOW = SOFT_SHADOW.replace(/return mix\( 1\.0, shadow, shadowIntensity \);/, 'gShade = mix( 1.0, shadow, shadowIntensity ); return 1.0;');
if (!HELD_SHADOW.includes('gShade = mix(')) throw new Error('soft shadow: return of getShadow changed');
export const softShadow = (fragment: string): string => fragment.replace('#include <shadowmap_pars_fragment>', SOFT_SHADOW);
