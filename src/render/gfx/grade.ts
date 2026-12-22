/**
 * The look of the picture: one tone curve for everything that is drawn, and what a lens does to the corners.
 *
 * The curve is applied inside each material, not in a pass of its own, so the picture keeps its multisampling and costs
 * nothing extra. A straight middle keeps skin of every tone in the relation the light gave it; ACES, used before, bent
 * light skin to white and pushed all of it to orange.
 */
import * as THREE from 'three';

const CURVE = /* glsl */`vec3 CustomToneMapping( vec3 color ) {
  color = max( color * toneMappingExposure, vec3( 0. ) );
  // bright colours bleed into each other, as on film and on a sensor, so a hot highlight goes white and not yellow
  color = mat3( .930, .035, .035, .040, .925, .035, .030, .045, .925 ) * color;
  // toe, straight line, shoulder (after Uchimura)
  const float P = 1., a = 1.05, m = .18, l = .24, c = 1.26; const float l0 = ( P - m ) * l / a, S0 = m + l0, S1 = m + a * l0, C2 = a * P / ( P - S1 ), CP = -C2 / P;
  vec3 w0 = 1. - smoothstep( 0., m, color ), w2 = step( m + l0, color ), w1 = 1. - w0 - w2;
  color = m * pow( color / m, vec3( c ) ) * w0 + ( m + a * ( color - m ) ) * w1 + ( P - ( P - S1 ) * exp( CP * ( color - S0 ) ) ) * w2;
  // cool in the shade, a little warm in the light
  float y = dot( color, vec3( .2126, .7152, .0722 ) ); color *= mix( vec3( .955, .99, 1.075 ), vec3( 1.012, 1., .978 ), smoothstep( .015, .42, y ) );
  return clamp( color, 0., 1. );
}`;
const SRC = THREE.ShaderChunk.tonemapping_pars_fragment, WAS = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
if (SRC.includes(WAS)) THREE.ShaderChunk.tonemapping_pars_fragment = SRC.replace(WAS, CURVE); else if (!SRC.includes('Uchimura')) throw new Error('grade: tonemapping_pars_fragment changed');
export function grade(r: THREE.WebGLRenderer): void { r.toneMapping = THREE.CustomToneMapping; r.toneMappingExposure = 1; }

/** Darker corners and a breath of grain, multiplied over the finished picture. Draws last. */
export class Lens {
  readonly mesh: THREE.Mesh; private readonly m: THREE.ShaderMaterial;
  constructor() {
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uT: { value: 0 }, uAspect: { value: 1.78 }, uDim: { value: 1 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = vec4(position.xy * 2., 0., 1.); }',
      fragmentShader: 'varying vec2 vU; uniform float uT, uAspect, uDim; void main(){ float r = length(vU * vec2(uAspect / 1.5, 1.)) * .68, v = 1. - .30 * smoothstep(.45, 1.35, r); float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588 * mod(uT, 64.), vec2(.06711056, .00583715)))); gl_FragColor = vec4(vec3((v + (g - .5) * .022) * uDim), 1.); }',
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1000;
  }
  /** `dim` 0..1: fades to and from black. */
  update(tick: number, aspect: number, dim: number): void { this.m.uniforms.uT.value = Math.floor(tick / 2.5); this.m.uniforms.uAspect.value = aspect; this.m.uniforms.uDim.value = dim; }
  dispose(): void { this.m.dispose(); this.mesh.geometry.dispose(); }
}
