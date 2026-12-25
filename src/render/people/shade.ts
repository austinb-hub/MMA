/**
 * The surfaces of the package, moved by our bones.
 *
 * What a surface looks like and how light falls on it is the package's own, to the letter: `own_fragment` and `own_light` of every shader run here as they do in its `index.html`, under its
 * two lamps (light.ts). A fighter therefore looks in the cage as he does in the package. Two things are ours, because this game moves people differently:
 *   - the vertex half: people are posed by our rig (gfx/dqs.ts), pressed by whoever leans on them (flesh.ts) and swell (gfx/swell.ts);
 *   - where the lamps and their shadows come from: numbers of our own instead of lights of the scene, so that nothing else in the arena pays for them or is lit by them.
 *
 * This is done on the text of the shaders while the game loads, because the folder of the package is swapped whole. Every place that is replaced has to be there: a version that no longer has
 * it stops the load with the name of the place, and tests/unit/people.test.ts says so before anybody plays.
 */
import * as THREE from 'three';
import { BODY_PARS, SWELL_PARS } from './flesh';
import { DQ_PARS } from '../gfx/dqs';
import { LAMP_PARS, LAMPS } from './light';

export type Kind = 'skin' | 'cloth' | 'eyes' | 'gloves' | 'latex' | 'lashes' | 'teeth' | 'hair' | 'strands';
/** Which sort of surface each of his materials is. */
export const KIND: Readonly<Record<string, Kind>> = { skin: 'skin', cloth: 'cloth', eyes: 'eyes', gloves: 'gloves', latex: 'latex', lashes: 'lashes', teeth: 'teeth', knot: 'hair', mane: 'hair', strands: 'strands' };
export class Changed extends Error { override name = 'Changed'; }
const must = (s: string, from: string | RegExp, to: string, where: string): string => { const o = s.replace(from, () => to); if (o === s) throw new Changed(`people package: "${where}" is not where it was`); return o; };

// ------------------------------------------------------------------------------------------------ vertex
const MORPHS = (chunk: string): string => must(THREE.ShaderChunk[chunk as 'morphtarget_vertex'], /\* morphTargetInfluences\[ i \]/, '* shapeOf( i )', chunk);
/** `face`: his head, or the hair that lies on it. */
export function vertexOf(src: string, kind: Kind, face = false): string {
  let s = src; const strands = kind === 'strands', lumps = kind === 'skin' || face;
  s = must(s, '#include <common>', `#include <common>
uniform float uGrow; uniform vec2 uLids; uniform vec3 uSkull; uniform int uBlink;
${strands ? 'uniform mat4 uHang;' : `${DQ_PARS} ${BODY_PARS}${lumps || kind === 'lashes' ? SWELL_PARS : ''} varying vec3 vBind;`}
#ifdef USE_MORPHTARGETS
float shapeOf(int i);
#endif`, 'common');
  if (strands) return must(s, '#define MODELVIEW_MATRIX modelViewMatrix', '#define MODELVIEW_MATRIX (viewMatrix * uHang)', 'modelview of the strands');
  // lids close one by one, and shapes are in the size of the file while he stands at his own
  s = must(s, '#include <morphnormal_vertex>', MORPHS('morphnormal_vertex'), 'shapes of the normals'); s = must(s, '#include <morphtarget_vertex>', MORPHS('morphtarget_vertex').replace('getMorph( gl_VertexID, i, 0 ).xyz', 'uGrow * getMorph( gl_VertexID, i, 0 ).xyz'), 'shapes');
  s = must(s, 'void main() {', `#ifdef USE_MORPHTARGETS
float shapeOf(int i){ float w = morphTargetInfluences[i]; return i == uBlink ? mix(uLids.y, uLids.x, step(0., position.x)) : w; }
#endif
void main() {`, 'main of the vertex shader');
  if (kind === 'gloves') s = must(s, '#define BONE_INDICES uvec4(skinIndex)', '#define BONE_INDICES uvec4(vBind.x > 0. ? 40u : 0u)', 'which glove'); // his skeleton has the left hand behind the right one
  s = must(s, 'VERTEX = transformed; NORMAL = normalize(objectNormal); TANGENT = normalize(objectTangent);', `vBind = position; objectNormal = normalize(objectNormal);
	${lumps ? `transformed += ${face ? 'normalize(transformed - uSkull)' : 'objectNormal'} * aSwell.x * SWELL_MAX; objectNormal = normalize(objectNormal + aSwell.yzw * 2.);` : kind === 'lashes' ? 'transformed += aSwell.xyz * SWELL_MAX;' : ''}
	transformed = bodyShape(transformed, objectNormal);
	mat2x4 dqM = dqBlend(); transformed = lbPt(transformed) + dent(); objectNormal = dqRot(dqM[0], objectNormal); objectTangent = dqRot(dqM[0], objectTangent);
	VERTEX = transformed; NORMAL = normalize(objectNormal); TANGENT = normalize(objectTangent);`, 'where bones move a corner');
  s = s.replace('VERTEX += away;', 'VERTEX += away * uGrow;');
  // bones have put him where he is in the world: there is nothing left for a model matrix to do
  s = must(s, 'vec4 mvPosition = modelViewMatrix * vec4(VERTEX, 1.0);', 'vec4 mvPosition = viewMatrix * vec4(VERTEX, 1.0);', 'position in view'); return must(s, 'mat3 turn_ = mat3(modelViewMatrix);', 'mat3 turn_ = mat3(viewMatrix);', 'turn into view');
}

// ------------------------------------------------------------------------------------------------ fragment
export interface Extra { /** text put before main, and lines run between the surface and its light */ pars?: string; surface?: string }
/**
 * The same picture for less work. On Windows a surface is compiled by Direct3D, which took eleven seconds for one skin and drew it slowly, for three reasons that change nothing of what is seen:
 *   - one shader draws heads and bodies, men and women, and asks which it is at every point: here it is told once, so what the other needs is gone, pictures included;
 *   - its noise works out eight corners one after the other, each from scratch: here all eight at once, with the same sums in the same order;
 *   - a loop over the eight places of scars is written out eight times by the compiler, unless it cannot know that there are eight.
 */
export const FIXED = ['head', 'woman', 'hand', 'scanned_ears', 'painted_face'] as const;
/** On a body these are asked at every point after all: coaches have the only women's bodies, and they are not worth a surface of their own. */ const ASKED = new Set(['woman', 'scanned_ears', 'painted_face']);
/** Pictures only a head has. */ const FACIAL = ['map_paint', 'map_tone', 'map_ears'];
/** The package takes the picture of tattoos out of the shader of whoever has none: two surfaces to prepare instead of one, and a new one with the first tattoo in the creator. Here everybody can have one. */
const inked = (now: string, whole: string, head: boolean): string => { let s = whole; const gone = (n: string): void => { s = s.replace(new RegExp(`texture(Lod)?\\(${n},`, 'g'), 'none_('); }; if (!head) FACIAL.forEach(gone); for (const m of whole.matchAll(/texture(?:Lod)?\((\w+),/g)) if (m[1] !== 'map_ink' && !new RegExp(`texture(Lod)?\\(${m[1]},`).test(now)) gone(m[1]); return s; };
/** As many shapes as anybody's face has, and room to spare. */ export const SHAPES = 16;
/**
 * One program for one text. three.js makes another for every count of lamps and shapes and for whatever is see-through, none of which these surfaces care about; every one of them would be
 * prepared again for the referee, for a coach and for the creator. It asks a raw material for nothing but its text, and by the time the text is put together this is an ordinary one again.
 */
export function single<T extends THREE.Material>(m: T, key: string, shapes: boolean): T {
  Object.defineProperty(m, 'isRawShaderMaterial', { value: true }); const was = m.onBeforeCompile; m.customProgramCacheKey = () => `${key} ${shapes}`;
  m.onBeforeCompile = function (p, r) { const q = p as unknown as { isRawShaderMaterial: boolean; opaque: boolean; morphTargetsCount: number }; q.isRawShaderMaterial = false; q.opaque = true; if (shapes) q.morphTargetsCount = SHAPES; was.call(m, p, r); }; return m;
}
/** Its shapes, as many as everybody's: what a face does not have weighs nothing. */
export function shapesOf(o: THREE.Mesh): boolean { const l = o.morphTargetInfluences; if (!l?.length) return false; while (l.length < SHAPES) l.push(0); return true; }
const noise = (name: string): string => `float ${name}(vec3 p) {
	vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	vec3 a = fract(i * 0.3183099 + 0.1) * 17.0, b = fract((i + 1.0) * 0.3183099 + 0.1) * 17.0;
	vec4 x = vec4(a.x, b.x, a.x, b.x), y = vec4(a.y, a.y, b.y, b.y), xy = x * y, s = x + y, k = mix(fract(xy * a.z * (s + a.z)), fract(xy * b.z * (s + b.z)), f.z);
	vec2 r = mix(k.xy, k.zw, f.y); return mix(r.x, r.y, f.x);
}`;
export function quick(src: string, fixed: Readonly<Record<string, boolean>>): string {
  let s = src; for (const k in fixed) s = must(s, `uniform bool ${k};`, `const bool ${k} = ${fixed[k]};`, k);
  if (/fract\(p\.x \* p\.y \* p\.z \* \(p\.x \+ p\.y \+ p\.z\)\)/.test(s)) s = s.replace(/float (\w+)\(vec3 p\) \{\s*vec3 i = floor\(p\)[;,][^{}]*?return mix\(mix\(mix\((?:speck|hash)\(i\)[^{}]*\}/g, (_, name: string) => noise(name));
  return s.replaceAll('for (int i = 0; i < 8; i++) if (scar_near(p, i))', 'for (int i = 0; i < (dent_count < 0 ? 0 : 8); i++) if (scar_near(p, i))');
}
export function fragmentOf(src: string, kind: Kind, x: Extra = {}): string {
  let s = must(src, /#include <common>[\s\S]*?(?=vec4 none_\()/, `#include <common>\n${LAMP_PARS}\nuniform float uFade; ${kind === 'strands' ? '' : 'varying vec3 vBind;'} uniform vec2 uLids;\n`, 'head of the fragment shader');
  s = must(s, 'const float SPECULAR_AMOUNT = 0.0;', '#define SPECULAR_AMOUNT uLampHow.w', 'which of the two keys'); // 0 the friendly one of its creator, 1 the harder one it has for a cage
  // each eye has lids of its own here
  if (kind === 'skin' || kind === 'eyes') s = must(s, 'uniform float shut;', '#define shut (rp.x > 0. ? uLids.x : uLids.y)', 'lids');
  const lights = /#if NUM_SPOT_LIGHTS > 0\s+SpotLight lamp;[\s\S]*?#pragma unroll_loop_end\s+#endif/; if (!/ATTENUATION = 0\.68 \* seen_;/.test(s)) throw new Changed('people package: how strong its lamps are has changed (light.ts)');
  s = must(s, lights, LAMPS, 'the lamps'); s = must(s, 'gl_FragColor = vec4(ALBEDO * DIFFUSE_LIGHT + SPECULAR_LIGHT + EMISSION, ALPHA);', 'gl_FragColor = vec4(ALBEDO * DIFFUSE_LIGHT + SPECULAR_LIGHT + EMISSION, ALPHA * uFade);', 'the finished colour');
  if (x.surface) { s = must(s, 'void main() {', `${x.pars ?? ''}\nvoid main() {`, 'main'); s = must(s, /\n\town_fragment\(\);/, `\n\town_fragment();\n\t${x.surface}`, 'where a surface is finished'); } return s;
}
/** One of his materials on our bones. `u`: what everything on one person shares; his own uniforms stay his, so what his code sets later arrives here too. */
export function adopt(m: THREE.ShaderMaterial, u: Record<string, THREE.IUniform>, face: boolean, x: Extra, /** its mesh has shapes */ shapes: boolean, /** this shader as the package ships it */ whole = m.fragmentShader): THREE.ShaderMaterial {
  const kind = KIND[m.name]; if (!kind) throw new Changed(`people package: a new kind of material, "${m.name}"`);
  const fixed = kind === 'skin' ? Object.fromEntries(FIXED.filter((k) => m.uniforms.head.value || !ASKED.has(k)).map((k) => [k, !!m.uniforms[k].value])) : {};
  return single(new THREE.ShaderMaterial({ name: `people-${m.name}`, uniforms: { ...m.uniforms, ...u }, vertexShader: vertexOf(m.vertexShader, kind, face), fragmentShader: quick(fragmentOf(kind === 'skin' ? inked(m.fragmentShader, whole, !!m.uniforms.head.value) : m.fragmentShader, kind, x), fixed), side: m.side, transparent: m.transparent, depthWrite: m.depthWrite, forceSinglePass: true, toneMapped: false }), m.name, shapes);
}
