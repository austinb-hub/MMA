/** The cloth that is ours: shorts with their patterns, prints and names, knee and ankle supports. Laid over the people of the package by garment.ts. */
import * as THREE from 'three';
import { FOLD_TILE } from '../gfx/folds';
import { isLite, surface } from '../gfx/lite';
import { type Uniforms, patch } from '../gfx/dqs';
import { softShadow } from '../gfx/softShadow';
import { BODY_PARS } from './flesh';
import { GLOW } from './glow';

/** Loose cloth: hangs under a raised thigh, lies on top of it, and trails a moving leg. Needs the skinning functions, so it comes after them. */
export const CLOTH = /* glsl */`
uniform vec3 uSway[2]; float clothPull = 0.;
vec3 clothShape(vec3 p, vec3 n, float loose){
  p = bodyShape(p, n); if (loose <= .01) return p; mat2x4 q = dqBlend(); vec3 wn = dqRot(q[0], n), axis = dqRot(q[0], vec3(0., -1., 0.)); float level = 1. - smoothstep(.25, .97, -axis.y);
  clothPull = clamp(level + length(mix(uSway[1], uSway[0], step(0., p.x))) * 22., 0., 1.); vec3 w = mix(uSway[1], uSway[0], step(0., p.x)) * loose * loose + vec3(0., -1., 0.) * loose * level * (.017 * smoothstep(.45, -.6, wn.y) + .003); return p + dqRot(vec4(-q[0].xyz, q[0].w), w);
}`;
/** Relief from the alpha of the kit texture, 4 mm full scale. */
const RELIEF = /* glsl */`{ vec2 sx = dFdx(vMapUv), sy = dFdy(vMapUv); if (abs(sx.x) + abs(sy.x) + abs(sx.y) + abs(sy.y) < .02) { float h0 = texture2D(map, vMapUv).a; vec2 dh = vec2(texture2D(map, vMapUv + sx).a - h0, texture2D(map, vMapUv + sy).a - h0) * .004 * step(vKit.z, .5); if (vKit.y < .1 && vKit.w > .5 && vKit.z < .5) { vec2 gr = (texture2D(uDetail, vMapUv * vec2(26., 13.) + .3).xy - .5) * .35; normal = normalize(normal + vec3(gr, 0.)); } // leather
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1) * faceDirection; normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); } }`;
/**
 * Folds (folds.ts) laid on from the front and from the side, whichever the cloth faces. On the referee, whose clothes carry no print, they
 * are all there is: long ones hang from the chest, short ones stack up over the shoes and in the bend of the arm. On shorts they come and
 * go with the leg inside (`vSlack`). `foldDip` is how deep a point lies between two of them.
 */
const FOLDS = /* glsl */`{
  float loose = REF > .5 ? step(.7, vKit.y) * step(vKit.z, .5) : vSlack; if (loose > .01) {
    vec3 bn = normalize(vBN); float side = smoothstep(.35, .75, abs(bn.x)); vec2 fa = vec2(vAt.x, vAt.y) / FOLD_M, fb = vec2(vAt.z + .17, vAt.y) / FOLD_M; float low = REF > .5 ? smoothstep(.52, .30, vAt.y) : 0.; if (low > 0.) { fa = mix(fa, fa.yx * vec2(1.7, 1.2) , step(.5, low)); fb = mix(fb, fb.yx * vec2(1.7, 1.2), step(.5, low)); }
    vec4 A = texture2D(uFolds, fa), B = texture2D(uFolds, fb), F = mix(A, B, side); vec2 g = (F.xy - .5) * 2.; if (low >= .5) g = g.yx; g *= loose * (REF > .5 ? 1.35 : 1.5);
    vec3 along = normalize((viewMatrix * vec4(1., 0., 0., 0.)).xyz + 1e-4), up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz, T = normalize(cross(up, normal) + 1e-4); normal = normalize(normal - faceDirection * (T * g.x * (side > .5 ? sign(bn.x) * -1. : sign(bn.z + 1e-4)) + up * g.y)); foldDip = loose * (1. - smoothstep(.05, .55, F.z)); } }`;
/** Blood lying on cloth, leather and tape. Shared by kit and referee. `uKitBlood`: left glove, right glove, shorts front, shorts back; `uKitWet` the same. */
export const BLOOD_ON = /* glsl */`
float kn3(vec3 p){ return texture2D(uDetail, p.xy * 2.1 + p.z).z * .5 + texture2D(uDetail, p.zy * 5.3 + p.x * 1.7).z * .3 + texture2D(uDetail, p.xz * 11. + p.y).z * .2; }
float stainOf(float a, float n){ n = (n - .5) * 2.4 + .5; return a <= .004 ? 0. : smoothstep(1.02 - .55 * a, 1.45 - .5 * a, n) * (.34 + .36 * a); } // in patches, and never the whole garment: after three rounds one can still see what colour it was`;
const PART = 'float part = floor(mat2p.w * 5.1 + .01); if (mat2p.z < .5) transformed = clothShape(transformed, bindN, (mat2p.w * 255. - part * 50.) / 40.);';
/** How a shadow of it is cast. */ export const KIT_DEPTH = { pars: BODY_PARS, bind: PART, more: CLOTH + 'attribute vec4 mat2p;' };
export function kitMaterial(map: THREE.Texture, u: Uniforms, fighter = true): THREE.MeshStandardMaterial {
  const m = surface({ map: map, roughness: 1, metalness: 0, side: THREE.DoubleSide, forceSinglePass: true });
    patch(m, u, { pars: BODY_PARS, normal: 'bindN = hitNormal(position, bindN); objectNormal = bindN;', more: CLOTH + 'attribute vec4 mat2p; varying vec4 vKit; varying vec3 vAt; varying vec3 vBN; varying float vSlack;', bind: 'vAt = transformed; vBN = bindN; float part = floor(mat2p.w * 5.1 + .01); if (mat2p.z < .5) transformed = clothShape(transformed, bindN, (mat2p.w * 255. - part * 50.) / 40.); vKit = vec4(mat2p.xyz, part); vSlack = part == 3. && mat2p.z < .5 ? clamp((mat2p.w * 255. - part * 50.) / 30. + .12, 0., 1.) * (.55 + .6 * clothPull) : 0.;' }, (s) => softShadow(s).replace('#include <opaque_fragment>', 'diffuseColor.a = 1.; // (the picture of the cloth keeps its height there)\n#include <opaque_fragment>')
      .replace('#include <common>', '#include <common>\nvarying float vSlack; uniform sampler2D uFolds; float foldDip = 0.; varying vec4 vKit; varying vec3 vAt; varying vec3 vBN; uniform vec3 uCorner; uniform sampler2D uDetail; uniform float uSweat, uGuard, uWaist; uniform vec4 uKitBlood, uKitWet; float kStain = 0., kWet = 0.;' + (isLite() ? '' : GLOW) + BLOOD_ON)
      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        if (vMapUv.x > .656 && vMapUv.y > .052 && vMapUv.y < .18 && vKit.y < .01) diffuseColor.rgb = uCorner;
        { float w = vKit.w, a = 0.; if (w < .5) { a = 0.; } else if (w < 1.5) { a = uKitBlood.x; kWet = uKitWet.x; } else if (w < 2.5) { a = uKitBlood.y; kWet = uKitWet.y; } else if (w < 3.5) { float f = smoothstep(-.2, .2, vBN.z); a = mix(uKitBlood.w, uKitBlood.z, f); kWet = mix(uKitWet.w, uKitWet.z, f); }
          if (w > .5 && w < 2.5) a *= .55 + .45 * smoothstep(.2, .9, fract(vMapUv.y * 2.)); // most of it is on the knuckles
          kStain = stainOf(a, kn3(vAt * 3.)); vec3 soaked = mix(vec3(.085, .014, .010), vec3(.19, .010, .010), kWet); diffuseColor.rgb = mix(diffuseColor.rgb * exp(-kStain * vec3(.8, 3.2, 3.)), soaked, kStain * (vKit.y > .1 ? .72 : .8)); }
        if (vKit.z > .5) { float g = uGuard * smoothstep(.35, .75, kn3(vAt * 9.) + uGuard * .35); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .012, .012), g * .85); } // blood runs in between the teeth and the guard`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (isLite() ? '' : RELIEF + FOLDS.replaceAll('REF', fighter ? '0.' : '1.').replaceAll('FOLD_M', FOLD_TILE.toFixed(2))))
      .replace('#include <roughnessmap_fragment>', 'float weave = texture2D(uDetail, vMapUv * vec2(60., 30.)).z, grain = texture2D(uDetail, vMapUv * vec2(26., 13.) + .3).z; float roughnessFactor = clamp(vKit.x + .18 * (weave - .5) + .22 * (grain - .5) * step(vKit.y, .1) - .12 * uSweat * vKit.y, .1, 1.); diffuseColor.rgb *= mix(1., .82 + .3 * weave, vKit.y); { float soak = uSweat * vKit.y * step(2.5, vKit.w); if (soak > .01) { float at = texture2D(uDetail, vAt.xy * .55 + vAt.z * .3).z * .5 + texture2D(uDetail, vAt.zy * 1.3).z * .3 + .1 + .5 * smoothstep(-.10, .06, vAt.y - uWaist); diffuseColor.rgb *= 1. - .42 * smoothstep(1.05 - .9 * soak, 1.35 - .8 * soak, at); } } /* sweat runs down into the waistband and spreads from there */ roughnessFactor = mix(roughnessFactor, mix(.75, .22, kWet), kStain * (vKit.y > .1 ? .5 : .9));')
      .replace('#include <aomap_fragment>', isLite() ? '#include <aomap_fragment>' : 'reflectedLight.indirectDiffuse += canvasGlow( normal ) * BRDF_Lambert( material.diffuseColor ) * (1. - .9 * vKit.z); reflectedLight.indirectDiffuse *= 1. - .5 * foldDip; reflectedLight.directDiffuse *= 1. - .22 * foldDip;')
      .replace('#include <opaque_fragment>', `float fuzz = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.) * vKit.y; outgoingLight += diffuseColor.rgb * fuzz * ${fighter ? '.30' : '.10'} * reflectedLight.directDiffuse; outgoingLight *= 1. - .90 * vKit.z; /* teeth and guard sit in the shade of the lips */ 
#include <opaque_fragment>`), fighter ? 'dq-kit' : 'dq-kit-ref');
  return m;
}
