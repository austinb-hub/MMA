/** The canvas is pale, lit hard from above and a step away: what it gives back fills the undersides of legs, arms, chin and trunk, most of all near the floor. */
export const GLOW = /* glsl */`
vec3 canvasGlow(vec3 n){ vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz; float h = max(0., cameraPosition.y - dot(up, vViewPosition)), d = .5 - .5 * dot(n, up); return vec3(1., .96, .91) * 1.45 * d * d * (.25 + .75 * exp(-h * 1.1)); }`;
