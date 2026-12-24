/** Everything about how skin takes light, shared by the fighters and the referee. */
import * as THREE from 'three';
import { FACE_RECT } from './skinPaint';
import { HELD_SHADOW } from './softShadow';
import { SWELL_MAX } from './swell';

/** Shape changes on top of the pose, in bind space: breath, working muscle, pressed flesh; for skin also expression and swelling. The beard uses the same. */
const BODY_PARS = /* glsl */`
uniform vec4 uBreath[2]; uniform vec4 uFlexAt[3]; uniform vec4 uFlex; uniform vec2 uFlexLeg; uniform vec4 uPress[10]; uniform vec4 uPressN[10]; uniform vec4 uHit, uWave;
/** A hard blow sends a wave out through whatever is soft there. uHit: where, and how high it stands now; uWave: 1 / reach squared, waves per metre, how far it has come. x height, yz slope along d. */
vec2 ripple(float q){ float e = uHit.w * exp(-q * q * uWave.x), a = q * uWave.y - uWave.z; return vec2(e * cos(a), -e * (uWave.y * sin(a) + 2. * q * uWave.x * cos(a))); }
vec3 hitNormal(vec3 p, vec3 n){ if (uHit.w < 1e-5) return n; vec3 d = p - uHit.xyz; float q = length(d) + 1e-4; if (q * q * uWave.x > 6.) return n; d /= q; return normalize(n - (d - n * dot(d, n)) * ripple(q).y); }
vec3 bodyShape(vec3 p, vec3 n){
  float side = step(0., p.x);
  for (int i = 0; i < 2; i++) { vec3 d = (p - uBreath[i].xyz) * vec3(.75, 1., 1.); p += n * uBreath[i].w * exp(-dot(d, d) * 55.); }
  vec3 m = vec3(abs(p.x), p.y, p.z), b = m - uFlexAt[0].xyz, t = m - uFlexAt[1].xyz, l = m - uFlexAt[2].xyz; // biceps, triceps, front of the thigh
  p += n * (mix(uFlex.y, uFlex.x, side) * exp(-dot(b, b) * uFlexAt[0].w) + mix(uFlex.w, uFlex.z, side) * exp(-dot(t, t) * uFlexAt[1].w) + mix(uFlexLeg.y, uFlexLeg.x, side) * exp(-dot(l * vec3(1., .6, 1.), l * vec3(1., .6, 1.)) * uFlexAt[2].w));
  for (int i = 0; i < 10; i++) { float k = uPressN[i].w; if (k <= 0.) break; vec3 d = p - uPress[i].xyz; float R = uPress[i].w, q = dot(d, d) / (R * R); if (q > 6.) continue; float e = exp(-q * 1.6), f = smoothstep(-.2, .5, dot(n, uPressN[i].xyz)); p -= uPressN[i].xyz * k * e * f; p += n * k * .55 * q * exp(-q * 1.15) * f; } // flesh gives way under a grip and stands up round it
  if (uHit.w > 1e-5) { float q = length(p - uHit.xyz); if (q * q * uWave.x < 6.) p += n * ripple(q).x; }
  return p;
}`;
/** Cloth and leather lie on the body and go where it goes. */
export const WORN_PARS = BODY_PARS;
export const SHAPE_PARS = BODY_PARS + /* glsl */`
attribute vec4 mLid, mBrow, mLip, mPain, mRaise, mBlow, aSwell; uniform vec4 uFace; uniform vec3 uMood;
vec3 skinShape(vec3 p, vec3 n){
  p += (mLid.xyz * mix(uFace.y, uFace.x, step(0., p.x)) + mBrow.xyz * uFace.z + mLip.xyz * uFace.w + mPain.xyz * uMood.x + mRaise.xyz * uMood.y + mBlow.xyz * uMood.z) * .025 + n * aSwell.x * ${SWELL_MAX.toFixed(3)};
  return bodyShape(p, n);
}
vec3 skinNormal(vec3 n){ return normalize(n + aSwell.yzw * 2.); }`;
/** The trunk only: with an arm up the folds of the armpit are drawn in and the lat stretches (tools/assets/bodies.py, `lifted`). */
export const LIFT_PARS = /* glsl */`
attribute vec4 mLift, mLiftN; uniform vec2 uLift;
vec3 liftShape(vec3 p){ return p + mLift.xyz * .13 * mix(uLift.y, uLift.x, step(0., p.x)); }
vec3 liftNormal(vec3 n, float x){ return normalize(n + mLiftN.xyz * 2. * mix(uLift.y, uLift.x, step(0., x))); }`;

/** Direct light on skin. Diffuse has a softened, reddened terminator; the highlight is two lobes, a broad one from the skin and a tight one from the film of oil and sweat on it. */
const LIGHT = /* glsl */`
  float rawNL = dot( geometryNormal, directLight.direction ), dotNL = saturate( rawNL );
  float faceNL = dot( skinN, directLight.direction ), shade = mix( 1., gShade, smoothstep( -.05, .30, faceNL ) ); gShade = 1.;
  vec3 scatter = uScatter; vec3 skinNL = clamp( ( rawNL + scatter ) / ( ( 1. + scatter ) * ( 1. + scatter ) ), 0., 1. );
  skinNL *= mix( vec3( shade ), pow( vec3( shade ), vec3( .72, 1.06, 1.12 ) ), .8 ); // the edge of a shadow glows a little, because light spreads under the skin`;
const LIGHTS = ((): string => {
  const src = THREE.ShaderChunk.lights_physical_pars_fragment, nl = /float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);/, out = /reflectedLight\.directDiffuse \+= irradiance \* diffuseBRDF/, spec = /reflectedLight\.directSpecular \+= irradiance \* specularBRDF \* material\.multiScatteringCompensation;/;
  if (!nl.test(src) || !out.test(src) || !spec.test(src)) throw new Error('skin shader: lights_physical_pars_fragment changed');
  return src.replace(nl, LIGHT).replace(out, 'reflectedLight.directDiffuse += skinNL * directLight.color * diffuseBRDF')
    .replace(spec, 'PhysicalMaterial film = material; film.roughness = max( .16, material.roughness * .52 ); reflectedLight.directSpecular += irradiance * shade * mix( specularBRDF, BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, film ), skinFilm ) * material.multiScatteringCompensation;');
})();

/** The canvas is pale, lit hard from above and a step away: what it gives back fills the undersides of legs, arms, chin and trunk, most of all near the floor. */
export const GLOW = /* glsl */`
vec3 canvasGlow(vec3 n){ vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz; float h = max(0., cameraPosition.y - dot(up, vViewPosition)), d = .5 - .5 * dot(n, up); return vec3(1., .92, .82) * 1.55 * d * d * (.25 + .75 * exp(-h * 1.1)); }`;

const R = FACE_RECT.map((v) => v.toFixed(3));
export const skinFragment = (dmg: boolean) => (s: string): string => s
  .replace('#include <common>', /* glsl */`#include <common>
uniform sampler2D uMask, uDetail, uRelief, uBeads; uniform float uSweat, uFlush, uRun; uniform vec3 uScatter, uTone; varying vec4 vTan; varying vec3 vBind; varying float vTense; ${GLOW}
vec4 skinMask; vec3 skinRel; vec3 skinN; float skinFilm = .3; vec4 dm = vec4(0.); vec2 dmSlope = vec2(0.); float gore = 0., open = 0., gShade = 1.;
${dmg ? `uniform sampler2D uFaceDmg, uBodyDmg;
vec4 dmgAt(vec2 uv){ vec2 q = (uv - vec2(${R[0]}, ${R[1]})) / vec2(${R[2]}, ${R[3]}); vec4 b = texture2D(uBodyDmg, uv), f = texture2D(uFaceDmg, q); vec2 e = step(vec2(.004), q) * step(q, vec2(.996)); return mix(b, f, e.x * e.y); }
float dmgH(vec4 d){ return smoothstep(.15, .9, d.b) * .45 - smoothstep(.72, .95, d.g) * .6; }` : ''}`)
  .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
  skinMask = texture2D(uMask, vMapUv); skinRel = texture2D(uRelief, vMapUv).xyz; float rep = abs(vTan.w); vec3 broad = texture2D(uDetail, vMapUv * rep * .11).xyz; float hot = broad.z;
  diffuseColor.rgb *= 1. - vec3(.05, .075, .085) * skinRel.b;
  diffuseColor.rgb *= mix(vec3(1.), vec3(1.02, .83, .80), uFlush * (.35 + .5 * skinMask.g + .5 * smoothstep(.35, .7, hot)) * (1. - skinMask.b)); // blood comes to the surface with work, in patches
  ${dmg ? /* glsl */`dm = dmgAt(vMapUv);
  if (dm.b + dm.g > .02) { vec2 e = fwidth(vMapUv) * .75 + vec2(.00022); float h0 = dmgH(dm); dmSlope = vec2(dmgH(dmgAt(vMapUv + vec2(e.x, 0.))) - h0, dmgH(dmgAt(vMapUv + vec2(0., e.y))) - h0) / (e * 950.); }
  // Haemoglobin takes green and blue out of whatever the skin gives back, so the same rule serves every tone.
  float bruise = min(dm.g, .7) / .7; diffuseColor.rgb *= mix(vec3(1.), uTone, dm.r); diffuseColor.rgb *= mix(vec3(1.), vec3(.47, .27, .40), min(1., bruise * 1.05));
  open = smoothstep(.76, .92, dm.g); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.20, .018, .016), open);
  float wetB = dm.a, thick = dm.b; gore = smoothstep(.12, .75, thick); vec3 through = diffuseColor.rgb * exp(-thick * vec3(1.1, 5.2, 4.9)), body = mix(vec3(.060, .014, .009), vec3(.135, .007, .007), wetB); // fresh blood is bright, dry blood brown
  diffuseColor.rgb = mix(through, body, smoothstep(.3, .95, thick) * .9);` : ''}
  diffuseColor.rgb *= 1. - .13 * uSweat * (1. - gore);`)
  .replace('#include <roughnessmap_fragment>', /* glsl */`
  vec3 dt = texture2D(uDetail, vMapUv * rep).xyz, dt2 = texture2D(uDetail, vMapUv * rep * 2.7 + .31).xyz, bd = texture2D(uBeads, vMapUv * rep * 1.5).xyz, rn = texture2D(uBeads, vec2((vBind.x + vBind.z * .8) * 4.2 + .02 * sin(vBind.y * 40.), vBind.y * .42 + uRun)).xyz;
  float oil = smoothstep(.45, .95, skinMask.g), bare = 1. - smoothstep(.05, .5, skinMask.b), wetness = uSweat * (.45 + .55 * skinMask.g) * (1. - .85 * gore), damp = smoothstep(.12, .55, uSweat) * bare * (1. - gore) * smoothstep(.25, .6, skinMask.g), bead = smoothstep(1. - .60 * uSweat, 1.02 - .45 * uSweat, bd.z) * damp, run = smoothstep(.98 - .50 * uSweat, 1.12 - .38 * uSweat, rn.z) * damp; // beads stand where he is oily; the heavy ones have run and left a wet track
  float roughnessFactor = mix(.60, .40, oil) + .16 * (.5 - dt.z) + .1 * (.5 - dt2.z) + .12 * skinMask.b; roughnessFactor = mix(roughnessFactor, .34 + .12 * (.5 - dt.z), wetness * .8); roughnessFactor = mix(roughnessFactor, .13, max(bead, run));
  skinFilm = mix(.10 + .34 * oil, .46, wetness); skinFilm = mix(skinFilm, .9, max(bead, run * .8));
  ${dmg ? 'roughnessFactor = mix(roughnessFactor, mix(.66, .2, wetB), gore); roughnessFactor = mix(roughnessFactor, .42, smoothstep(.70, .86, dm.g)); /* torn edges are ragged: a mirror there breaks up into bright crumbs */ skinFilm = mix(skinFilm, wetB * .9, gore); skinFilm *= 1. - .85 * smoothstep(.70, .86, dm.g);' : ''}`)
  .replace('#include <normal_fragment_maps>', /* glsl */`{
  skinN = normal; vec2 fw = fwidth(vMapUv) * rep; float px = max(fw.x, fw.y), near = 1. - smoothstep(.003, .013, px), near2 = 1. - smoothstep(.003, .013, px * 2.7);
  vec2 dn = (dt.xy - .5) * 1.35 * near + (dt2.xy - .5) * .9 * near2 + (broad.xy - .5) * .42 + (skinRel.xy - .502) * (1.05 + .85 * vTense); dn = mix(dn, dn * .35, gore * .8) - dmSlope * 1.1; dn += (bd.xy - .5) * 1.8 * bead * (1. - smoothstep(.004, .02, px));
  vec3 T = normalize(vTan.xyz - normal * dot(normal, vTan.xyz)), B = cross(normal, T) * sign(vTan.w); normal = normalize(normal + T * dn.x + B * dn.y); normal = normalize(normal + (viewMatrix * vec4(1., 0., .5, 0.)).xyz * (rn.x - .5) * .55 * run); }`)
  .replace('#include <aomap_fragment>', /* glsl */`float ao = skinMask.r, mouth = smoothstep(.0, .25, ao); vec3 aoTint = mix(vec3(ao * ao), vec3(1.), vec3(.26, .11, .09) * ao);
  reflectedLight.indirectDiffuse += canvasGlow( normal ) * BRDF_Lambert( material.diffuseColor );
  reflectedLight.indirectDiffuse *= aoTint; reflectedLight.indirectSpecular *= ao; reflectedLight.directDiffuse *= mix(vec3(1.), vec3(.74, .66, .64), (1. - smoothstep(.1, .75, ao))) * (.25 + .75 * mouth);
  reflectedLight.directSpecular *= mix(.55, 1., max(oil, uSweat)) * smoothstep(.1, .7, ao) * (1. - .9 * smoothstep(.05, .6, skinMask.b)); // no shine deep in a fold, on the scalp between hairs, or inside the mouth`)
  .replace('#include <shadowmap_pars_fragment>', HELD_SHADOW)
  .replace('#include <lights_physical_pars_fragment>', LIGHTS);

/** Tiling field of sweat: many tiny beads and a few large ones, round, because the pieces of the atlas lie in every direction. RG slope, B how early in the fight this one appears. */
export function beadTexture(): THREE.DataTexture {
  const S = 256, h = new Float32Array(S * S), when = new Float32Array(S * S), d = new Uint8Array(S * S * 4); let q = 777; const r = (): number => (q = (Math.imul(q, 1103515245) + 12345) >>> 0) / 4294967296, m = (a: number): number => ((a % S) + S) % S;
  for (let i = 0; i < 1500; i++) { const x = r() * S, y = r() * S, big = r(), R = 1.3 + 3.6 * big * big * big, w = 0.35 + 0.65 * r(); for (let b = -Math.ceil(R); b <= Math.ceil(R); b++) for (let a = -Math.ceil(R); a <= Math.ceil(R); a++) { const k = Math.hypot(a, b) / R; if (k >= 1) continue; const o = m(Math.round(y) + b) * S + m(Math.round(x) + a), v = Math.sqrt(1 - k * k) * R; if (v > h[o]) { h[o] = v; when[o] = w * (0.55 + 0.45 * Math.sqrt(1 - k)); } } }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = y * S + x, gx = h[y * S + m(x + 1)] - h[y * S + m(x - 1)], gy = h[m(y + 1) * S + x] - h[m(y - 1) * S + x]; d[o * 4] = Math.max(0, Math.min(255, 128 - gx * 34)); d[o * 4 + 1] = Math.max(0, Math.min(255, 128 - gy * 34)); d[o * 4 + 2] = when[o] * 255; d[o * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
