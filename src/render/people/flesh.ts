import { SWELL_MAX } from '../gfx/swell';

/** Shape changes on top of the pose, in bind space: breath, working muscle, the fold of the groin, pressed flesh; for skin also expression and swelling. The beard uses the same. */
export const BODY_PARS = /* glsl */`
uniform vec4 uBreath[2]; uniform vec4 uFlexAt[3]; uniform vec4 uFlex; uniform vec2 uFlexLeg; uniform vec4 uHip; uniform vec4 uGroin; uniform vec4 uPress[10]; uniform vec4 uPressN[10];
vec3 bodyShape(vec3 p, vec3 n){
  float side = step(0., p.x);
  for (int i = 0; i < 2; i++) { vec3 d = (p - uBreath[i].xyz) * vec3(.75, 1., 1.); p += n * uBreath[i].w * exp(-dot(d, d) * 55.); }
  vec3 m = vec3(abs(p.x), p.y, p.z), b = m - uFlexAt[0].xyz, t = m - uFlexAt[1].xyz, l = m - uFlexAt[2].xyz; // biceps, triceps, front of the thigh
  p += n * (mix(uFlex.y, uFlex.x, side) * exp(-dot(b, b) * uFlexAt[0].w) + mix(uFlex.w, uFlex.z, side) * exp(-dot(t, t) * uFlexAt[1].w) + mix(uFlexLeg.y, uFlexLeg.x, side) * exp(-dot(l * vec3(1., .6, 1.), l * vec3(1., .6, 1.)) * uFlexAt[2].w));
  // a thigh that comes up presses the groin in: without it he would have a shelf there. uHip: his left hip joint, and how much longer the thigh is that the numbers are for
  // and his thigh settles round its bone: standing, the model carries two thirds of it in front, which on a raised leg stood out as a bulge under the shorts
  vec2 bent = mix(uGroin.yw, uGroin.xz, side); if (bent.y > 0.) { vec3 h = (vec3(abs(p.x), p.y, p.z) - uHip.xyz) * uHip.w; float y = (h.y + .05 - .5 * clamp(h.x, -.12, .1)) / .09, leg = smoothstep(.015, .06, abs(p.x)) * (1. - smoothstep(.13, .19, h.x));
    p.z -= (p.z - uHip.z) * bent.x * exp(-y * y) * smoothstep(0., .09, h.z) * leg + bent.y * (1. - smoothstep(-.16, 0., h.y)) * smoothstep(-.43, -.26, h.y) * leg * mix(.013, .029, smoothstep(-.05, .08, h.z)) / uHip.w;
    p.x -= (side * 2. - 1.) * bent.y * .02 * leg * smoothstep(-.02, .06, h.x) * (1. - smoothstep(-.06, .06, h.y)) * smoothstep(-.36, -.18, h.y) / uHip.w; }
  for (int i = 0; i < 10; i++) { float k = uPressN[i].w; if (k <= 0.) break; vec3 d = p - uPress[i].xyz; float R = uPress[i].w, q = dot(d, d) / (R * R); if (q > 6.) continue; float e = exp(-q * 1.6), f = smoothstep(-.2, .5, dot(n, uPressN[i].xyz)); p -= uPressN[i].xyz * k * e * f; p += n * k * .55 * q * exp(-q * 1.15) * f; } // flesh gives way under a grip and stands up round it
  return p;
}`;
/** Lumps (gfx/swell.ts): how far a corner stands out, and how its normal leans. */
export const SWELL_PARS = /* glsl */`
#define SWELL_MAX ${SWELL_MAX.toFixed(3)}
attribute vec4 aSwell;`;
