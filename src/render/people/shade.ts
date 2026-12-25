/**
 * The surfaces of the package in the light of our arena.
 *
 * Every shader of the package has two halves: `own_fragment` works out what a surface is (its colour, which way it faces, how oily, wet or shiny it is, how hair lies), and `own_light`
 * paints that with a ramp of its own for two lamps that hang round the camera. The first half is kept to the letter. The second is taken out and the same surface is handed to the light
 * everything else in the picture stands in: key with its shadow, the lamps from behind, the hall, what the canvas throws back, one tone curve. The vertex half keeps everything but the bones:
 * people are posed by our rig (gfx/dqs.ts) and pressed by whoever leans on them.
 *
 * This is done on the text of the shaders while the game loads, because the folder of the package is swapped whole. Every place that is cut or replaced has to be there: a version that no
 * longer has it stops the load with the name of the place, and tests/unit/people.test.ts says so before anybody plays.
 */
import * as THREE from 'three';
import { GLOW } from './glow';
import { HELD_SHADOW } from '../gfx/softShadow';
import { BODY_PARS, SWELL_PARS } from './flesh';
import { DQ_PARS } from '../gfx/dqs';

export type Kind = 'skin' | 'cloth' | 'eyes' | 'gloves' | 'latex' | 'lashes' | 'teeth' | 'hair' | 'strands';
/** Which sort of surface each of his materials is. */
export const KIND: Readonly<Record<string, Kind>> = { skin: 'skin', cloth: 'cloth', eyes: 'eyes', gloves: 'gloves', latex: 'latex', lashes: 'lashes', teeth: 'teeth', knot: 'hair', mane: 'hair', strands: 'strands' };
export class Changed extends Error { override name = 'Changed'; }
const must = (s: string, from: string | RegExp, to: string, where: string): string => { const o = s.replace(from, () => to); if (o === s) throw new Changed(`people package: "${where}" is not where it was`); return o; };
/** Cuts a function out of a text, body and all. */
function cutOut(s: string, head: string): [string, string] { const a = s.indexOf(head); if (a < 0) throw new Changed(`people package: "${head}" is gone`); let i = s.indexOf('{', a), n = 0; for (; i < s.length; i++) { if (s[i] === '{') n++; else if (s[i] === '}' && !--n) break; } return [s.slice(0, a) + s.slice(i + 1), s.slice(a, i + 1)]; }

// ------------------------------------------------------------------------------------------------ vertex
const MORPHS = (chunk: string): string => must(THREE.ShaderChunk[chunk as 'morphtarget_vertex'], /\* morphTargetInfluences\[ i \]/, '* shapeOf( i )', chunk);
export function vertexOf(src: string, kind: Kind): string {
  let s = src; const strands = kind === 'strands', skin = kind === 'skin', head = src.includes('scalp_d');
  s = must(s, '#include <common>', `#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vViewPosition; uniform float uGrow; uniform vec2 uLids; uniform vec3 uSkull; uniform int uBlink;
${strands ? 'uniform mat4 uHang;' : `${DQ_PARS} ${BODY_PARS}${skin || head || kind === 'lashes' ? SWELL_PARS : ''} varying vec3 vBind; ${skin ? 'varying float vTense; uniform vec4 uTense, uCore;' : ''}`}
#ifdef USE_MORPHTARGETS
float shapeOf(int i);
#endif`, 'common');
  if (strands) { s = must(s, '#define MODELVIEW_MATRIX modelViewMatrix', '#define MODELVIEW_MATRIX (viewMatrix * uHang)', 'modelview of the strands'); return must(s, 'gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition; vViewPosition = -mvPosition.xyz;
	{ vec4 worldPosition = inverse(viewMatrix) * mvPosition; vec3 transformedNormal = normalize(g_normal);
	#include <shadowmap_vertex>
	}`, 'end of the strands'); }
  // lids close one by one, and shapes are in the size of the file while he stands at his own
  s = must(s, '#include <morphnormal_vertex>', MORPHS('morphnormal_vertex'), 'shapes of the normals'); s = must(s, '#include <morphtarget_vertex>', MORPHS('morphtarget_vertex').replace('getMorph( gl_VertexID, i, 0 ).xyz', 'uGrow * getMorph( gl_VertexID, i, 0 ).xyz'), 'shapes');
  s = must(s, 'void main() {', `#ifdef USE_MORPHTARGETS
float shapeOf(int i){ float w = morphTargetInfluences[i]; return i == uBlink ? mix(uLids.y, uLids.x, step(0., position.x)) : w; }
#endif
void main() {`, 'main of the vertex shader');
  s = must(s, 'VERTEX = transformed; NORMAL = normalize(objectNormal); TANGENT = normalize(objectTangent);', `vBind = position; ${skin ? '{ float l = step(0., position.x), arm = smoothstep(uCore.y - .02, uCore.y + .06, abs(position.x)), leg = smoothstep(uCore.z + .02, uCore.z - .10, position.y) * (1. - arm); vTense = mix(mix(uCore.x * (1. - smoothstep(uCore.w, uCore.w + .05, position.y)), mix(uTense.y, uTense.x, l), arm), mix(uTense.w, uTense.z, l), leg); }' : ''} objectNormal = normalize(objectNormal);
	${skin || head ? `transformed += ${head ? 'normalize(transformed - uSkull)' : 'objectNormal'} * aSwell.x * SWELL_MAX; objectNormal = normalize(objectNormal + aSwell.yzw * 2.);` : kind === 'lashes' ? 'transformed += aSwell.xyz * SWELL_MAX;' : ''}
	objectNormal = hitNormal(transformed, objectNormal); transformed = bodyShape(transformed, objectNormal);
	mat2x4 dqM = dqBlend(); transformed = lbPt(transformed) + dent(); objectNormal = dqRot(dqM[0], objectNormal); objectTangent = dqRot(dqM[0], objectTangent);
	VERTEX = transformed; NORMAL = normalize(objectNormal); TANGENT = normalize(objectTangent);`, 'where bones move a corner');
  s = s.replace('VERTEX += away;', 'VERTEX += away * uGrow;');
  // bones have put him where he is in the world: there is nothing left for a model matrix to do
  s = must(s, 'vec4 mvPosition = modelViewMatrix * vec4(VERTEX, 1.0);', 'vec4 worldPosition = vec4(VERTEX, 1.0), mvPosition = viewMatrix * worldPosition;', 'position in view'); s = must(s, 'mat3 turn_ = mat3(modelViewMatrix);', 'mat3 turn_ = mat3(viewMatrix);', 'turn into view');
  return must(s, 'gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition; vViewPosition = -mvPosition.xyz;
	{ vec3 transformedNormal = normalize(g_normal);
	#include <shadowmap_vertex>
	}`, 'end of the vertex shader');
}

// ------------------------------------------------------------------------------------------------ light
/** Direct light. The shade of the key is held back in `gShade` (softShadow.ts) so that light can bleed past its edge in skin, and is never counted twice. */
/** three.js looks up how a rough surface mirrors its surroundings in a small picture. Skin has none to spare (skin.ts): it is worked out instead (Karis, mobile). */
const noTable = (s: string): string => s.replace('uniform sampler2D dfgLUT;', 'vec2 dfgOf( const in vec2 q ) { vec4 r = q.x * vec4( - 1., - .0275, - .572, .022 ) + vec4( 1., .0425, 1.04, - .04 ); float a = min( r.x * r.x, exp2( - 9.28 * q.y ) ) * r.x + r.y; return vec2( - 1.04, 1.04 ) * a + r.zw; }').replace(/textureLod\( dfgLUT, (vec2\([^)]*\)), 0\.0 \)\.rg/g, 'dfgOf( $1 )');
const lightsOf = (kind: Kind): string => {
  const src = THREE.ShaderChunk.lights_physical_pars_fragment, held = 'float rawNL = dot( geometryNormal, directLight.direction ), shade = gShade; gShade = 1.; ';
  const nl = kind === 'skin' ? `${held}shade = mix( 1., shade, smoothstep( -.05, .30, dot( bareN, directLight.direction ) ) ); float dotNL = saturate( rawNL ); vec3 scatter = uScatter, skinNL = clamp( ( rawNL + scatter ) / ( ( 1. + scatter ) * ( 1. + scatter ) ), 0., 1. ); skinNL *= mix( vec3( shade ), pow( vec3( shade ), vec3( .72, 1.06, 1.12 ) ), .8 );`
    : kind === 'hair' || kind === 'strands' ? `${held}shade = mix( 1., shade, smoothstep( -.1, .25, rawNL ) ); float dotNL = saturate( ( rawNL + .35 ) / 1.35 ) * shade;` : `${held}shade = mix( 1., shade, smoothstep( -.02, .12, rawNL ) ); float dotNL = saturate( rawNL ) * shade;`;
  let s = must(src, /float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);/, nl, 'light: angle');
  if (kind === 'skin') { s = must(s, 'reflectedLight.directDiffuse += irradiance * diffuseBRDF', 'reflectedLight.directDiffuse += skinNL * directLight.color * diffuseBRDF', 'light: diffuse');
    s = must(s, 'reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;', `PhysicalMaterial film = material; film.roughness = filmRough; float wetNL = saturate( dot( slickN, directLight.direction ) ); reflectedLight.directSpecular += directLight.color * shade * ( dotNL * specularBRDF * greasy_ + wetNL * BRDF_GGX( directLight.direction, geometryViewDir, slickN, film ) * filmK );`, 'light: highlight'); }
  if (kind === 'hair' || kind === 'strands') s = must(s, 'reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;', `{ vec3 hv = normalize( directLight.direction + geometryViewDir ); if ( strand >= 0. ) { float th = dot( normalize( comb + geometryNormal * ( strand - .5 ) * .45 ), hv ), th2 = th + .16; reflectedLight.directSpecular += directLight.color * smoothstep( -.05, .35, rawNL ) * shade * ( .25 + strand ) * hairShine * ( ( vec3( .020 ) + material.diffuseColor * .35 ) * pow( max( 1. - th * th, 0. ), 36. ) + material.diffuseColor * .95 * pow( max( 1. - th2 * th2, 0. ), 12. ) ); } else reflectedLight.directSpecular += irradiance * min( specularBRDF, vec3( .4 ) ) * .35; }`, 'light: highlight');
  return s;
};
/** How his numbers for a surface become ours. Runs after `own_fragment`; may change ALBEDO and facing, and sets `rough`, `occ`. */
const SURFACE: Record<Kind, string> = {
  skin: 'float thin_ = head ? .55 : 1.; vec3 aoT = mix(vec3(occ), vec3(1.), (head ? vec3(.26, .11, .09) : vec3(.24, .16, .14)) * occ); rough = mix(.62, .46, oil.x); rough = mix(rough, .36, oil.y * .8); greasy_ = mix(.55, 1.15, oil.x); filmK = .10 * oil.x + 1.05 * oil.y; filmRough = mix(.34, .20, clamp(oil.y, 0., 1.)); slickN = normalize(slick); bareN = normalize(NORMAL); rough = mix(rough, .22, wet * .8); filmK += wet * .5;',
  cloth: 'rough = .82;', eyes: 'rough = .07; facing = normalize(NORMAL); EMISSION *= .30;', gloves: 'ALBEDO *= .55; rough = mix(.72, .42, clamp(shine.y, 0., 1.)); specK = .5 + .7 * shine.x;', latex: 'rough = .36;', lashes: 'rough = .9; specK = 0.;', teeth: 'rough = .30; specK = apartK;', hair: 'rough = .62;', strands: 'rough = .6;',
};
/** What he put into his colours so that they came out right under his own lamps is taken back: light is ours. */
const PIGMENT = 'vec3 skin_ink(vec3 c) { float l = dot(c, vec3(.35, .5, .15)); return mix(vec3(l), c, 1.16) * vec3(1., .985, .95) * mix(1.04, .52, smoothstep(.10, .60, l)); }'; // real pale skin throws back about half the light, not three quarters
const HAIRTONE = 'vec3 hair_ink(vec3 hair) { return hair * mix(1.0, .50, smoothstep(.05, .35, dot(hair, vec3(.33)))) + 0.004; }';

export interface Extra { /** text put before main, and lines run after the surface is known */ pars?: string; surface?: string }
export function fragmentOf(src: string, kind: Kind, x: Extra = {}): string {
  const from = src.indexOf('in vec3 g_vertex;'); if (from < 0) throw new Changed('people package: "in vec3 g_vertex" is gone'); let s = src.slice(from); const none = src.match(/vec4 none_\([^\n]*/)?.[0] ?? '';
  let main: string; [s] = cutOut(s, 'void own_light()'); [s, main] = cutOut(s, 'void main()'); if (!main.includes('own_fragment();')) throw new Changed('people package: main no longer calls own_fragment');
  if (s.includes('vec3 skin_ink(')) s = cutOut(s, 'vec3 skin_ink(')[0]; if (s.includes('vec3 hair_ink(')) s = cutOut(s, 'vec3 hair_ink(')[0];
  if (kind === 'skin') {
    s = must(s, '* mix(vec3(0.42, 0.24, 0.26), vec3(1.0), smoothstep(0.16, 0.50, nt.z))', '* 1.0', 'shade in the folds of the skin'); // it is shade, not pigment
    s = must(s, 'slick = normalize(facing +', 'cover_ = cover; occ = mix(.30, 1., smoothstep(.12, .62, nt.z)); if (!head) occ *= 1. - .35 * COLOR.g * defined_ * (1. - finger.w); { vec2 rl = (nt.xy * 2. - 1.) * (head ? .55 : 1.25 * definition) * (1. - lining) * (1. - ear.r); facing = normalize(facing + normalize(TANGENT) * rl.x + normalize(BINORMAL) * rl.y); }\n\tslick = normalize(facing +', 'relief of the skin');
    s = must(s, 'facing = normalize(mix(VIEW, facing, COLOR.a));', 'occ *= COLOR.a;', 'inside of the mouth'); s = must(s, 'uniform float shut;', '#define shut (rp.x > 0. ? uLids.x : uLids.y)', 'lids of the skin'); s = must(s, 'uniform float definition;', 'uniform float definition; varying float vTense;\n#define defined_ (definition * (head ? 1. : .80 + .55 * vTense))', 'how cut he is'); { const a = s.indexOf('void own_fragment()'); s = s.slice(0, a) + s.slice(a).replace(/\bdefinition\b/g, 'defined_'); }
  }
  if (kind === 'skin') { s = must(s, 'spots(rp, 0.0075, 0.0011, 0.35)', 'spots(rp, 0.0075, 0.0011, uSpots.x)', 'freckles'); s = must(s, 'spots(rp + 0.3, 0.045, 0.0017, 0.34)', 'spots(rp + 0.3, 0.045, 0.0017, uSpots.y)', 'moles'); s = must(s, 'uniform float body_hair;', 'uniform float body_hair; uniform vec2 uSpots;', 'body hair'); }
  if (kind === 'skin') s = must(s, 'vec3(0.66, 0.45, 0.43), smoothstep(0.05, 0.95, COLOR.g * defined_)', 'vec3(0.86, 0.785, 0.77), smoothstep(0.05, 0.95, COLOR.g * defined_)', 'red in the hollows between muscles');
  if (kind === 'skin') s = must(s, 'smoothstep(0.30, 0.42, fair)', 'smoothstep(0.06, 0.24, fair)', 'brows of fair hair');
  if (kind === 'cloth') s = must(s, '* vec3(1.75, 1.65, 1.6) + 0.004', '* 1.05 + 0.003', 'colour of cloth');
  if (kind === 'eyes') { s = must(s, 'uniform float shut;', '#define shut (rp.x > 0. ? uLids.x : uLids.y)', 'lids of the eyes'); s = must(s, '+ c * 0.10;', ';', 'eyes that glow'); }
  const apart = kind === 'teeth' ? 'apart' : '1.';
  return `#define STANDARD
#include <common>
#include <packing>
#include <dithering_pars_fragment>
varying vec3 vViewPosition; ${kind === 'strands' ? '' : 'varying vec3 vBind;'}
uniform vec2 uLids; uniform float uFade; uniform vec3 uScatter; uniform float uSweat; float occ = 1., cover_ = 0., gShade = 1., rough = .6, specK = 1., greasy_ = 1., filmK = 0., filmRough = .3, hairShine = 1.; vec3 slickN = vec3(0., 0., 1.), bareN = vec3(0., 0., 1.);
${none}
${s.replace('vec3 facing;', `vec3 facing; ${PIGMENT} ${HAIRTONE}`)}
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <lights_pars_begin>
${kind === 'skin' ? noTable(lightsOf(kind)) : lightsOf(kind)}
${HELD_SHADOW}
${GLOW}
${x.pars ?? ''}
void main() {
	VERTEX = g_vertex; VIEW = normalize(vViewPosition); FRAGCOORD = gl_FragCoord;
	NORMAL = normalize(g_normal) * (gl_FrontFacing ? 1.0 : -1.0); TANGENT = normalize(g_tangent); BINORMAL = normalize(g_binormal);
	UV = g_uv; UV2 = g_uv2; COLOR = g_color; ALBEDO = vec3(1.0); EMISSION = vec3(0.0); ALPHA = 1.0; ALPHA_SCISSOR_THRESHOLD = 0.0;
	own_fragment();
	#if ALPHA_SCISSOR
	if (ALPHA < ALPHA_SCISSOR_THRESHOLD) discard;
	#endif
	float apartK = ${apart};
	${SURFACE[kind]}
	${x.surface ?? ''}
	vec4 diffuseColor = vec4(max(ALBEDO, vec3(0.)), ALPHA); float roughnessFactor = rough, metalnessFactor = 0.; vec3 normal = normalize(facing), nonPerturbedNormal = NORMAL;
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	#include <lights_physical_fragment>
	${kind === 'skin' ? noTable(THREE.ShaderChunk.lights_fragment_begin) : '#include <lights_fragment_begin>'}
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	reflectedLight.indirectDiffuse += canvasGlow( normal ) * BRDF_Lambert( material.diffuseColor );
	${kind === 'skin' ? 'reflectedLight.indirectDiffuse *= aoT * mix(1., .82, head ? 0. : 0.); reflectedLight.indirectSpecular *= occ * mix(.55, 1., oil.x); reflectedLight.directDiffuse *= mix(vec3(.70, .60, .58), vec3(1.), smoothstep(.25, .8, occ)); reflectedLight.directSpecular *= smoothstep(.15, .7, occ);'
    : kind === 'hair' || kind === 'strands' ? 'reflectedLight.indirectSpecular *= .25;' : 'reflectedLight.directSpecular *= specK; reflectedLight.indirectSpecular *= specK;'}
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + EMISSION;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <dithering_fragment>
	gl_FragColor.a *= uFade;
}`;
}
let keys = 0; const seen = new Map<string, string>();
const keyOf = (text: string): string => { let k = seen.get(text); if (!k) seen.set(text, (k = `people-${keys++}`)); return k; };
/** One of his materials, made ours. `u`: what everything on one person shares; his own uniforms stay his, so what his code sets later arrives here too. */
export function adopt(m: THREE.ShaderMaterial, u: Record<string, THREE.IUniform>, x: Extra = {}): THREE.MeshStandardMaterial {
  const kind = KIND[m.name]; if (!kind) throw new Changed(`people package: a new kind of material, "${m.name}"`); const v = vertexOf(m.vertexShader, kind), f = fragmentOf(m.fragmentShader, kind, x);
  const o = new THREE.MeshStandardMaterial({ side: m.side, transparent: m.transparent, depthWrite: m.depthWrite, alphaToCoverage: m.alphaToCoverage, forceSinglePass: true, name: 'people-' + m.name });
  if (m.alphaToCoverage) Object.assign(o, { blending: m.blending, blendSrc: m.blendSrc, blendDst: m.blendDst, blendSrcAlpha: m.blendSrcAlpha, blendDstAlpha: m.blendDstAlpha });
  o.onBeforeCompile = (s) => { for (const k in m.uniforms) if (!(k in s.uniforms) || k === 'color') s.uniforms[k] = m.uniforms[k]; Object.assign(s.uniforms, u); s.vertexShader = v; s.fragmentShader = f; }; const key = keyOf(v + f); o.customProgramCacheKey = (): string => key; return o;
}
