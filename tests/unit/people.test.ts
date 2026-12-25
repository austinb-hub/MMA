/** The people package against what we rely on: its shaders where we take hold of them, its choices against ours, its marks and dents. After an update of vendor/mmanager-people this file speaks first. */
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { presetOf } from '../../src/data/presets';
import { CREDITS } from '../../src/data/credits';
import { decodeCustom, encodeCustom, freshSpec, type CustomSpec } from '../../src/shared/custom';
import { BEARD_CUTS, HAIRCUTS, PART_NAMES } from '../../src/shared/customFace';
import { DESIGNS, INK_PLACES, SCAR_PLACES, SHORTS_DESIGNS, shortsText } from '../../src/shared/customKit';
import { nodeFitter, nodePeople, PEOPLE } from '../../src/render/people/node';
import { FIXED, KIND, adopt, quick } from '../../src/render/people/shade';
import { buildFighter } from '../../src/render/people/build';
import { Places } from '../../src/render/people/wounds';
import { personOf } from '../../src/render/people/look';

it('every surface of the package can be taken over, and its light stays its own', async () => {
  const k = await nodePeople(); expect(Object.keys(k.shaders).sort()).toEqual(Object.keys(KIND).sort());
  for (const n of Object.keys(k.shaders)) { const m = adopt(k.material(n), {}, n === 'mane'); expect(m.fragmentShader, n).toContain('void own_light()'); expect(m.fragmentShader, n).toContain('uLampAt'); expect(m.fragmentShader, n).not.toContain('NUM_SPOT_LIGHTS'); expect(m.vertexShader, n).not.toContain('modelViewMatrix *');
    // his surfaces to the letter, apart from the lids
    const body = (s: string): string => s.slice(s.indexOf('void own_fragment()'), s.indexOf('void main()')); expect(body(m.fragmentShader), n).toBe(body(k.shaders[n].fragment)); const light = (s: string): string => s.slice(s.indexOf('void own_light()'), s.indexOf('vec3 skin_ink') > 0 ? s.indexOf('vec3 skin_ink') : s.indexOf('void own_fragment()')); expect(light(m.fragmentShader), n).toBe(light(k.shaders[n].fragment)); }
});
it('what makes a surface quick on Windows still finds its places', async () => {
  const k = await nodePeople(); for (const n of Object.keys(k.shaders)) { const was = k.shaders[n].fragment, now = quick(was, {}), corners = (s: string): number => [...s.matchAll(/(?:speck|hash)\(i \+ vec3\(1, ?1, ?1\)\)/g)].length; expect(corners(now), n).toBe(0); expect(now.split('vec4 x = vec4(a.x').length - 1, n).toBe(corners(was)); expect(now, n).not.toContain('i < 8; i++) if (scar'); }
  const skin = adopt(k.material('skin', { head: true }), {}, false).fragmentShader; for (const f of FIXED) expect(skin).toMatch(new RegExp(`const bool ${f} = (true|false);`));
});
it('no surface asks for more pictures than a graphics card can hold', async () => { // the two shadows of the lamps come on top of what a material brings
  const k = await nodePeople(), p = await k.person(k.looks.finish({ ...k.looks.plain('man'), look: { ...k.looks.plain('man').look, ink_neck_l: 11, beard: 1, scar_brow_l: 1 } })); const seen = new Set<THREE.ShaderMaterial>(); p.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial; if (m) seen.add(m); });
  for (const m of seen) { const f = adopt(m, {}, false).fragmentShader, names = [...f.matchAll(/uniform (?:highp )?sampler2D(?:Shadow)? ([^;]+);/g)].flatMap((x) => x[1].split(',').map((q) => q.trim())), rest = f.replace(/uniform [^;]+;/g, ''), used = names.filter((n) => new RegExp(`\\b${n}\\b`).test(rest)); expect(used.length, `${m.name}: ${used.join()}`).toBeLessThanOrEqual(16); } p.dispose();
});
it('what can be chosen is what the package has', async () => {
  const { looks } = await nodePeople(), o = Object.fromEntries(looks.options('man').map((x) => [x.id, x]));
  for (const [f, , fits] of INK_PLACES) { expect(o[f].values.map((v) => v.value), f).toEqual([0, ...fits]); for (const v of o[f].values) expect(DESIGNS[v.value], f).toBe(v.name); } expect(looks.options('man').filter((x) => x.id.startsWith('ink_') && x.id !== 'ink_old').length).toBe(INK_PLACES.length);
  expect(looks.options('man').filter((x) => x.id.startsWith('scar_')).map((x) => [x.id, x.name])).toEqual(SCAR_PLACES.map((x) => [...x])); expect(o.design.values.length).toBe(SHORTS_DESIGNS.length); expect(o.style.values.map((v) => v.name)).toEqual([...HAIRCUTS]); expect(o.beard_cut.values.map((v) => v.name)).toEqual([...BEARD_CUTS]);
  for (const [k, id] of [['pnose', 'part.nose'], ['pmouth', 'part.mouth'], ['peye', 'part.eye'], ['pbrow', 'part.brow'], ['pear', 'part.ear']] as const) expect(o[id].values.map((v) => v.name)).toEqual(PART_NAMES[k].slice(1));
  for (const t of ['O\'Neill', 'Müller-Łódź', 'x  y!#7', 'Дмитрий 李', 'averyveryverylongname indeed']) expect(looks.clean(shortsText(t)), t).toBe(shortsText(t));
});
it('a fighter of the time before keeps his tattoos, scars and shorts as near as there is', async () => {
  const old = (o: Partial<CustomSpec>): CustomSpec => decodeCustom(V2(o)) as CustomSpec, s = old({ scars: 0b10010001, t1: 10, t1at: 8, t2: 2, t2at: 2, print: 2, last: 'Silva', pattern: 3 }); expect(s.scar_brow_l).toBeGreaterThan(50); expect(s.scar_nose).toBeGreaterThan(50); expect(s.scar_forehead).toBeGreaterThan(50); expect(s.scar_lip).toBe(0); expect(DESIGNS[s.ink_back]).toBe('Wings'); expect(DESIGNS[s.ink_forearm_l]).toBe('Blade band'); expect(s.band).toBe('SILVA'); expect(s.design).toBe(3); expect(old({ pattern: 0, main: 0x112233 }).trim).toBe(0x112233);
  expect(decodeCustom(encodeCustom(s))).toEqual(s); const { looks } = await nodePeople(), p = personOf(looks, s); expect(looks.name(p, 'band')).toBe('SILVA'); expect(p.look.ink_back).toBe(7); expect(looks.finish(p)).toEqual(p);
});
it('a place on his skin is a place on the resting body, and a dent there goes in and comes back', async () => {
  const k = await nodePeople(), { person, fit } = await buildFighter(k, nodeFitter(), presetOf(0)), nose = fit.rig.body.spots[2].p, at = new Places(fit).of(nose[0], nose[1], nose[2]); expect(Math.hypot(at[0], at[1] - 1.638, at[2] - 0.165)).toBeLessThan(0.02);
  const d = person.dent({ place: at, way: [0, 0, -1], force: 1 }); expect(d).not.toBeNull(); person.nextBlink = 1e9; person.mixer = { update: () => undefined }; person.update(0.03); expect(person._pressed[0].dent_count.value).toBe(1); person.update(0.6); expect(person._pressed[0].dent_count.value).toBe(0);
  person.wounds = [{ on: 'body', at, kind: 'cut', bad: 0.6, age: 3 }]; expect(person.wounds).toHaveLength(1); person.dispose();
});
it('everybody the package names is on the Credits screen', () => { const c = readFileSync(`${PEOPLE}../CREDITS.md`, 'utf8'), all = CREDITS.map((x) => `${x.name} ${x.by} ${x.licence} ${x.url ?? ''}`).join('\n'); for (const n of ['HUTUBS', 'Open Motion Data Project', 'mocap.cs.cmu.edu', 'ICT-FaceKit', 'Archivo', 'three.js', 'MakeHuman', 'Human Base Meshes']) { expect(c).toContain(n); expect(all).toContain(n); } expect((c.match(/^- \*\*/gm) ?? []).length, 'somebody new has to be named').toBe(6); });
it('nothing of the old people is left', () => { const all = readdirSync('public/assets', { recursive: true }) as string[]; expect(all.filter((f) => /creator|bodies|skin\/|\.hkz/.test(f))).toEqual([]); });

/** A code as version 2 of the format wrote it. */
import { RANGE, seal } from '../../src/shared/custom';
function V2(o: Partial<CustomSpec>): string { const s = { ...freshSpec(), ...o } as Record<string, number | string>, b: number[] = [2]; for (const f of Object.keys(RANGE)) { if (f === INK_PLACES[0][0]) break; const [lo, hi] = RANGE[f as 'height'], n = hi - lo, w = n < 0x100 ? 1 : n < 0x10000 ? 2 : 3, v = (s[f] as number) - lo; for (let i = w - 1; i >= 0; i--) b.push((v >> (8 * i)) & 255); } for (const t of ['first', 'last', 'nick', 'from']) { const u = [...new TextEncoder().encode(s[t] as string)]; b.push(u.length, ...u); } return seal(b); }
