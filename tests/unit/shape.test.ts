/** Bodies made from sliders, above all where the sliders end: whoever can be made has to stand, bend and fight like the eight. */
import { expect, it } from 'vitest';
import { CLASS_ORDER, RANGE, encodeCustom, fatRange, fightKg, freshSpec, weightRange, type CustomSpec, type Field } from '../../src/shared/custom';
import { buildDef, checkCustom, spendFor } from '../../src/shared/customBuild';
import { DRAFT, putFighter } from '../../src/data/registry';
import { ROSTER } from '../../src/data/roster';
import { codeOf, presetOf } from '../../src/data/presets';
import { gunzipJs } from '../../src/render/gfx/unpack';
import { ASSETS, loadRaw, nodeClips, nodeReady, nodeRig } from '../../src/render/body/loadNode';
import { buildFighter } from '../../src/render/people/build';
import { nodeFitter, nodePeople } from '../../src/render/people/node';
import { MatchAnim } from '../../src/render/anim/match';
import { Anatomy, CHANNELS, bounds, nameOf, read } from '../../src/render/anim/anatomy';
import { cloneState } from '../../src/shared/stateCodec';
import { createMatch, stepMatch } from '../../src/sim';
import { masher } from '../../tools/probe/masher';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const man = (o: Partial<CustomSpec>): CustomSpec => { const s = { ...freshSpec(), ...o }, [a, b] = weightRange(s.height); s.weight = Math.max(a, Math.min(b, s.weight)); const [lo, hi] = fatRange(s.height, s.weight); s.fat = Math.max(lo, Math.min(hi, s.fat)); return s; };
const all = (v: number): Partial<CustomSpec> => Object.fromEntries(body.map((f) => [f, v < 0 ? RANGE[f][0] : RANGE[f][1]])), body: readonly Field[] = ['shoulders', 'chest', 'back', 'waist', 'hips', 'neck', 'necklen', 'traps', 'arms', 'forearms', 'thighs', 'calves', 'hands', 'feet'];
const corners: [string, CustomSpec][] = [];
for (const height of [RANGE.height[0], 184, RANGE.height[1]]) for (const weight of [0, 9999]) for (const fat of [0, 99]) for (const [ape, legs] of [[RANGE.ape[0], RANGE.legs[0]], [RANGE.ape[1], RANGE.legs[1]], [RANGE.ape[1], RANGE.legs[0]]]) corners.push([`${height} cm ${weight ? 'heaviest' : 'lightest'} ${fat ? 'softest' : 'leanest'} ${ape} ${legs}`, man({ height, weight, fat, ape, legs })]);
for (const height of [RANGE.height[0], RANGE.height[1]]) for (const weight of [0, 9999]) for (const v of [-1, 1]) corners.push([`${height} cm ${weight ? 'heaviest' : 'lightest'}, every slider ${v < 0 ? 'left' : 'right'}`, man({ height, weight, fat: v < 0 ? 0 : 99, ...all(v) })]);
// against each other: broad above and thin below, and the other way round
for (const f of [1, -1]) corners.push([`mixed ${f}`, man({ height: 180, weight: 850, fat: 12, ...Object.fromEntries(body.map((k, i) => [k, i % 2 ? 100 * f : -100 * f])) })]);

it('stands on the floor, is as tall, as long and as heavy as his numbers say, with every joint where it belongs', async () => {
  const kit = await nodePeople(), F = nodeFitter(), raw = loadRaw(), id = Object.fromEntries(raw.bones.map((b, i) => [b.name, i])), wrong: string[] = [], say = (c: boolean, who: string, what: string): void => { if (!c) wrong.push(`${who}: ${what}`); };
  for (const [who, s] of corners) {
    const { fit: b, person } = await buildFighter(kit, F, s); person.dispose(); const J = b.body.joints, y = (n: string): number => J[id[n]][1], far = (a: string, c: string): number => Math.hypot(...J[id[a]].map((v, i) => v - J[id[c]][i])); let lo = 9, hi = -9, bad = 0; for (let i = 0; i < b.pos.length; i++) { if (!Number.isFinite(b.pos[i]) || !Number.isFinite(b.nor[i])) bad++; if (i % 3 === 1) { lo = Math.min(lo, b.pos[i]); hi = Math.max(hi, b.pos[i]); } }
    say(bad === 0, who, `${bad} numbers that are none`); say(Math.abs(lo) < 0.002, who, `soles at ${lo.toFixed(3)}`); say(Math.abs(hi - lo - s.height / 100) < 0.004, who, `${(hi - lo).toFixed(3)} m tall`); say(Math.abs(b.kg / fightKg(s.weight) - 1) < (who.includes('every') || who.includes('mixed') ? 0.2 : 0.07), who, `${b.kg.toFixed(0)} kg for ${fightKg(s.weight).toFixed(0)}`);
    for (const q of 'LR') { say(y('foot' + q) < y('shin' + q) - 0.2 && y('shin' + q) < y('thigh' + q) - 0.2 && y('thigh' + q) < y('uarm' + q) - 0.3 && y('uarm' + q) < y('head'), who, 'joints out of order'); say(far('uarm' + q, 'farm' + q) > 0.115 * (hi - lo) && far('farm' + q, 'hand' + q) > 0.1 * (hi - lo) && far('uarm' + q, 'farm' + q) / far('farm' + q, 'hand' + q) < 1.5, who, `arms ${far('uarm' + q, 'farm' + q).toFixed(3)} ${far('farm' + q, 'hand' + q).toFixed(3)}`); }
    say(Math.abs((y('thighL')) / (hi - lo) - (0.5348 + (s.legs / 1000 - 0.555) * 0.9)) < 0.012, who, `hips at ${(y('thighL') / (hi - lo)).toFixed(3)}`);
    for (const c of b.body.capsules) say(c.every((v) => typeof v === 'string' || Number.isFinite(v)) && (c[8] as number) > 0.018 && (c[8] as number) < 0.24, who, `${c[0]} is ${(c[8] as number * 1000).toFixed(0)} mm thick`);
    for (const p of b.body.spots) say([...p.p, ...p.n, ...p.uv].every(Number.isFinite), who, 'a place for damage is nowhere');
  }
  expect(wrong).toEqual([]);
}, 240000);

it('longer arms are longer, longer legs lift the hips, more weight is more girth, and nothing else moves with them', async () => {
  const at = async (o: Partial<CustomSpec>): Promise<ReturnType<typeof nodeRig>> => { putFighter(DRAFT, buildDef(man({ weight: 800, ...o }))); await nodeReady(codeOf(DRAFT)); return nodeRig(DRAFT); }, base = await at({}), long = await at({ ape: 14 }), legs = await at({ legs: 580 }), heavy = await at({ weight: 1000 }), r = (g: typeof base, n: string): number => g.capsules.find((c) => c.name.toLowerCase().includes(n))!.r;
  expect(long.armLen - base.armLen).toBeGreaterThan(0.035); expect(long.armLen - base.armLen).toBeLessThan(0.06); expect(Math.abs(long.legLen - base.legLen)).toBeLessThan(0.006);
  expect(legs.legLen).toBeGreaterThan(base.legLen + 0.02); expect(Math.abs(heavy.height - base.height)).toBeLessThan(0.004); expect(r(heavy, 'thigh')).toBeGreaterThan(r(base, 'thigh') * 1.04);
});

it('the most extreme men who may fight keep their joints in range while both press everything', async () => {
  const pairs: [Partial<CustomSpec>, Partial<CustomSpec>][] = [[{ height: 163, ape: -6, legs: 525, weight: 703, fat: 8, ...Object.fromEntries(body.map((f) => [f, 60])) }, { height: 188, ape: 14, legs: 585, weight: 700, fat: 8, ...Object.fromEntries(body.map((f) => [f, -60])) }], [{ height: 176, ape: 0, legs: 525, weight: 1080, fat: 34, waist: 100 }, { height: 208, ape: 10, legs: 585, weight: 1202, fat: 10, arms: 100, shoulders: 100 }]];
  const v = new Float64Array(CHANNELS), lo = new Float64Array(CHANNELS), hi = new Float64Array(CHANNELS); let men = 0, out = 0, worst = 0, where = '';
  for (const [n, pair] of pairs.entries()) {
    const F = pair.map((o, i) => { const s = man(o), d = { ...s, ...spendFor(s) }; expect(checkCustom(d)).toBeNull(); putFighter(DRAFT + 1 + i, buildDef(d)); return DRAFT + 1 + i; }) as [number, number]; expect(ROSTER[F[0]].weightClass).toBe(ROSTER[F[1]].weightClass);
    for (const f of F) await nodeReady(codeOf(f)); const s = createMatch({ seed: 60 + n, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), who = [masher(5 + n), masher(81 + n)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips()), books = an.f.map((f) => new Anatomy(f.rig));
    for (let t = 0; t < 1200; t++) { const p = cloneState(s); stepMatch(s, [who[0](), who[1]()]); an.update(p, s, 1, 1 / 60); for (let i = 0; i < 2; i++) { const f = an.f[i]; men++; read(f.solver, books[i], v); bounds(v, f.grounded ? 1 : 0, lo, hi); let bad = false; for (let c = 0; c < CHANNELS; c++) { const x = Math.max(v[c] - hi[c], lo[c] - v[c]); if (!Number.isFinite(v[c])) { worst = 999; where = `${nameOf(c)} is no number`; } if (x > 0.5) bad = true; if (x > worst) { worst = x; where = `${nameOf(c)} tick ${s.tick} of pair ${n}`; } } if (bad) out++; } }
  }
  expect(out / men, where).toBeLessThan(0.0045); /* 19 or 20 ticks of 4800, nearly all a wrist under 3 degrees over, hitting a man on all fours */ expect(worst, where).toBeLessThan(8);
}, 60000);

it('all twenty of the game come out of the workshop as big as they are', () => { // (at their full size in the fight as well: the first of these tests weighs the ends)
  for (let i = 0; i < 20; i++) { const s = presetOf(i), p = ROSTER[i].physique, g = nodeRig(i); expect(encodeCustom(s)).toBe(codeOf(i)); expect(g.height).toBeCloseTo(p.heightM, 2); expect(CLASS_ORDER).toContain(ROSTER[i].weightClass); }
}, 30000);

it('a browser that cannot unpack by itself gets the same bytes', () => { for (const f of ['kit.hkz']) { const want = gunzipSync(readFileSync(`${ASSETS}creator/${f}`)), got = Buffer.from(gunzipJs(new Uint8Array(readFileSync(`${ASSETS}creator/${f}`)))); expect(got.equals(want)).toBe(true); } });
