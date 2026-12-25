/**
 * What a fight does to the skin of the package, and what the creator puts on it: our marks laid into his surface before it is lit. Channels as in gfx/skinPaint.ts: redness, depth of a
 * bruise (above 0.8 open), thickness of blood, how wet it is. `uInk`: ink, healed scars, freckles and moles, painted once (ink.ts).
 */
import type { Extra } from './shade';
export const FLUSH_PARS = /* glsl */`uniform float uFlush; uniform vec3 uTone;`;
const RELIEF = /* glsl */`{ vec3 rl = texture2D(uRelief, UV).xyz; vec2 k = (rl.xy - .502) * uCut * (1.35 + 1.1 * vTense) * (1. - finger.w); vec3 lean = normalize(TANGENT) * k.x + normalize(BINORMAL) * k.y; facing = normalize(facing + lean); slickN = normalize(slickN + lean); float deep = rl.z * uCut; ALBEDO *= 1. - vec3(.05, .075, .085) * deep; occ *= 1. - .30 * deep; aoT = mix(vec3(occ), vec3(1.), vec3(.26, .11, .09) * occ); }
`;
const marks = (relief: boolean): Extra => ({
  pars: /* glsl */`${FLUSH_PARS} uniform sampler2D uDmg, uInk${relief ? ', uRelief' : ''}; uniform float uCut; uniform vec3 uInkC; float dmgH(vec4 d){ return smoothstep(.15, .9, d.b) * .45 - smoothstep(.72, .95, d.g) * .6; }`,
  surface: /* glsl */`{
${relief ? RELIEF : ''}    vec3 mk = texture2D(uInk, UV).rgb; ALBEDO = mix(ALBEDO, uInkC * uInkC * .5 + ALBEDO * .16, mk.r); ALBEDO = mix(ALBEDO, ALBEDO * vec3(1.10, .92, .90) + vec3(.035, .026, .026), .72 * mk.g); ALBEDO *= 1. - .22 * mk.b * (1. - mk.g); // healed skin is paler, with a dark edge
    ALBEDO *= mix(vec3(1.), vec3(1.02, .83, .80), uFlush * (.45 + .6 * oil.x) * (1. - cover_)); // blood comes to the surface with work
    vec4 dm = texture2D(uDmg, UV); float bruise_ = min(dm.g, .7) / .7, open_ = smoothstep(.76, .92, dm.g), gore = smoothstep(.12, .75, dm.b); vec2 dn = vec2(0.);
    if (dm.b + dm.g > .02) { vec2 e = fwidth(UV) * .75 + vec2(.0004); float h0 = dmgH(dm); dn = vec2(dmgH(texture2D(uDmg, UV + vec2(e.x, 0.))) - h0, dmgH(texture2D(uDmg, UV + vec2(0., e.y))) - h0) / (e * 1400.); }
    // Haemoglobin takes green and blue out of whatever the skin gives back, so the same rule serves every tone.
    ALBEDO *= mix(vec3(1.), uTone, dm.r); ALBEDO *= mix(vec3(1.), vec3(.47, .27, .40), min(1., bruise_ * 1.05)); ALBEDO = mix(ALBEDO, vec3(.20, .018, .016), open_);
    vec3 through = ALBEDO * exp(-dm.b * vec3(1.1, 5.2, 4.9)), blood_ = mix(vec3(.060, .014, .009), vec3(.135, .007, .007), dm.a); ALBEDO = mix(through, blood_, smoothstep(.3, .95, dm.b) * .9); // fresh blood is bright, dry blood brown
    facing = normalize(facing - (normalize(TANGENT) * dn.x + normalize(BINORMAL) * dn.y) * 1.1); slickN = normalize(mix(slickN, facing, gore)); float torn = smoothstep(.70, .86, dm.g);
    rough = mix(rough, mix(.66, .24, dm.a), gore); filmRough = mix(filmRough, .2, gore); filmK = mix(filmK, dm.a * 1.1, gore) * (1. - .85 * torn); }`,});
/** On his body, and on his face. A graphics card takes 16 pictures at once and the face of the package brings 13 of them, so nothing is bound that it does not use (tests/e2e/units.mjs counts). */
export const SKIN_MARKS = marks(true), FACE_MARKS = marks(false);
