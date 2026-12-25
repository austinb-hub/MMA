/** The pages of the creator: which control stands where, and what it says. */
import { LIMIT, RANGE, fatRange, fightKg, muscleOf, LEAN, weightRange, type CustomSpec, type Field } from '../../shared/custom';
import { EYES, LIKE, SKILLS, STYLES, bodyEffects, bodyPrice, budgetOf, costOf, skillsOf, spendFor, spentOf, type Skill } from '../../shared/customBuild';
import { BEARD_CUTS, HAIRCUTS, PART_NAMES } from '../../shared/customFace';
import { DESIGNS, INK_PLACES, SCAR_PLACES, SHORTS_DESIGNS } from '../../shared/customKit';
import { GUARDS } from '../../shared/customLooks';
import type { StudioFocus, StudioMove } from '../../shared/renderer';
import { button, h } from '../dom';
import { choice, colour, group, letters, select, slider, type Bench, type Control, type SliderOptions } from './controls';
import { settle, type Page } from './random';

export interface Section { id: string; name: string; focus: StudioFocus; relax: boolean; /** What "Shuffle" deals again here. */ page?: Page; build(b: Bench, look: (f: StudioFocus) => void, play: (m: StudioMove) => void): { el: HTMLElement[]; controls: Control[] } }
type Row = readonly [field: Field, name: string, ends?: readonly [string, string]];
const feet = (cm: number): string => { const i = Math.round(cm / 2.54); return `${Math.floor(i / 12)} ft ${i % 12}`; };
export const cmText = (cm: number): string => `${cm} cm, ${feet(cm)}`, inchText = (cm: number): string => `${cm} cm, ${Math.round(cm / 2.54)} in`, kgText = (w: number): string => `${(w / 10).toFixed(1)} kg, ${Math.round((w / 10) * 2.20462)} lb`;
const rows = (b: Bench, r: readonly Row[]): Control[] => r.map(([f, n, ends]) => slider(b, f, n, { ends }));
const tidy = (p: Partial<CustomSpec>, s: CustomSpec): Partial<CustomSpec> => { const o = settle({ ...s, ...p }); return { ...p, weight: o.weight, fat: o.fat }; };
/** Turns him to where a control can be seen working, whichever way it is used, and only when another one is taken up: turning him by hand in between stays possible. */
const show = (look: (f: StudioFocus) => void, views: readonly (readonly [Control, StudioFocus])[]): void => { let last: Control | null = null; for (const [c, f] of views) for (const e of ['pointerdown', 'input', 'change', 'click'] as const) c.el.addEventListener(e, () => { if (last !== c) { last = c; look(f); } }); };
/** A line of text that is worked out again with every change. */
const say = (b: Bench, f: (s: CustomSpec) => string, cls = 'soft'): Control => { const el = h('p', { class: cls }), sync = (): void => { const t = f(b.get()); if (el.textContent !== t) el.textContent = t; }; sync(); return { el, sync }; };
export const SKILL_NAMES: Record<Skill, [string, string]> = {
  handSpeed: ['Hand speed', 'How soon a punch is there'], handPower: ['Punching power', 'What it does when it lands'], accuracy: ['Accuracy', 'How often it lands flush'], kickSpeed: ['Kicking speed', 'How soon a kick is there'], kickPower: ['Kicking power', 'What it does to legs, ribs and heads'],
  headMovement: ['Head movement', 'Slips, ducks and rolls'], blocking: ['Blocking', 'How much gets through the guard'], footwork: ['Footwork', 'Speed and turning on his feet'], chin: ['Chin', 'What he can take to the head'], bodyToughness: ['Body toughness', 'What he can take to the ribs'], legToughness: ['Leg toughness', 'What he can take to the legs'],
  cardio: ['Cardio', 'What every action costs him'], recovery: ['Recovery', 'How fast he gets his breath and his head back'], strength: ['Strength', 'In every tie-up'], explosiveness: ['Explosiveness', 'Shots, bursts and scrambles'], balance: ['Balance', 'After a miss, a kick or a shove'],
  clinch: ['Clinch', 'Winning the grips'], takedowns: ['Takedowns', 'Putting people on the floor'], takedownDefense: ['Takedown defence', 'Staying up'], topControl: ['Top control', 'Keeping people under him'], gnp: ['Ground strikes', 'Hitting from on top'], guardWork: ['Guard', 'Being dangerous from underneath'], getUps: ['Getting up', 'Back to the feet'], submissions: ['Submissions', 'Finding the finish'], submissionDefense: ['Submission defence', 'Getting out of them'],
};
const SKILL_GROUPS: readonly (readonly [string, readonly Skill[]])[] = [['Striking', ['handSpeed', 'handPower', 'accuracy', 'kickSpeed', 'kickPower']], ['Defence', ['headMovement', 'blocking', 'footwork']], ['Toughness', ['chin', 'bodyToughness', 'legToughness']], ['Athletics', ['cardio', 'recovery', 'strength', 'explosiveness', 'balance']], ['Wrestling', ['clinch', 'takedowns', 'takedownDefense', 'topControl', 'gnp']], ['Ground', ['guardWork', 'getUps', 'submissions', 'submissionDefense']]];
const WAYS = ['The metronome', 'Bobbing and rolling', 'Low, hunting for a shot', 'Loose, long lead hand', 'Dead still, then a twitch', 'The march', 'A bit of everything', 'Flat feet, creeping'], ENTRANCES = LIKE.map((_, i) => `Entrance ${i + 1}`), COMBOS = ['Punches into low kicks', 'Hooks to body and head', 'Punches into shots', 'Teeps and clinch entries', 'One hard shot at a time', 'Kicks, elbows, knees', 'All of it, takedowns too', 'Overhands into the clinch'];
const CLOTH = [0x17181c, 0xf4efe6, 0xb3202a, 0x7a1420, 0xe8681a, 0xe8c23a, 0x0f5b41, 0x8fb339, 0x1d6f78, 0x2a66b8, 0x14315c, 0x5a2a6e, 0xd84f7a, 0x7b7f86], HAIRC = [0x0b0908, 0x1a120d, 0x2a1c12, 0x4a3018, 0x6b4a2a, 0x8a6a3c, 0xb8985c, 0xe0cfa0, 0x7a3a1a, 0xa8481c, 0x6d6d6d, 0xc9c9c4, 0x2456a8, 0x1f7a4a, 0xa02060];

export const SECTIONS: readonly Section[] = [
  { id: 'size', name: 'Size', focus: 'body', relax: true, page: 'size', build(b) {
    const fatNow = (s: CustomSpec): [number, number] => fatRange(s.height, s.weight), muscle = (s: CustomSpec): number => Math.round(Math.max(0, Math.min(1, muscleOf(s))) * 100);
    const c = [
      slider(b, 'height', 'Height', { big: true, text: cmText, put: (height, s) => tidy({ height }, s) }),
      slider(b, 'ape', 'Reach', { big: true, value: (s) => s.height + s.ape, min: RANGE.height[0] + RANGE.ape[0], max: RANGE.height[1] + RANGE.ape[1], text: inchText, span: (s) => [s.height + RANGE.ape[0], s.height + RANGE.ape[1]], put: (v, s) => ({ ape: v - s.height }), reset: 182 }),
      slider(b, 'weight', 'Weight', { big: true, text: kgText, span: (s) => weightRange(s.height), put: (v, s) => { let weight = v; for (const l of Object.values(LIMIT)) if (Math.abs(v - l) <= 3 && Math.abs(s.weight - l) > 3) weight = l; /* catches him on the way there, and lets him go on from there */ return tidy({ weight }, s); } }),
    ], parts = [
      slider(b, 'fat', 'Muscle', { value: muscle, min: 0, max: 100, text: (v) => (v < 20 ? 'slight' : v < 40 ? 'athletic' : v < 60 ? 'strong' : v < 80 ? 'very strong' : 'massive'), ends: ['less', 'more'], span: (s) => { const [lo, hi] = fatNow(s); return [muscle({ ...s, fat: hi }), muscle({ ...s, fat: lo })]; }, put: (v, s) => { const lean = LEAN[0] + (v / 100) * (LEAN[1] - LEAN[0]), [lo, hi] = fatNow(s); return { fat: Math.max(lo, Math.min(hi, Math.round(100 - (lean * s.height * s.height) / (fightKg(s.weight) * 100)))) }; }, reset: 50 }),
      slider(b, 'fat', 'Body fat', { text: (v) => `${v} %`, ends: ['lean', 'soft'], span: fatNow, put: (v, s) => { const [lo, hi] = fatNow(s); return { fat: Math.max(lo, Math.min(hi, v)) }; } }),
      slider(b, 'legs', 'Leg length', { text: (v) => `${(v / 10).toFixed(1)} % of height`, ends: ['short', 'long'] }),
    ], does = say(b, (s) => { const e = Object.entries(bodyEffects(s)).sort((x, y) => y[1] - x[1]), t = (k: [string, number]): string => `${SKILL_NAMES[k[0] as Skill][0].toLowerCase()} ${k[1] > 0 ? '+' : '−'}${Math.abs(k[1])}`, up = e.filter((x) => x[1] > 0).slice(0, 5).map(t), down = e.filter((x) => x[1] < 0).reverse().slice(0, 5).map(t), p = bodyPrice(s); return [...up, ...down, p ? `skill points ${p > 0 ? '−' : '+'}${Math.abs(p)}` : ''].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()); }, 'effects');
    return { el: [h('div', {}, c.map((x) => x.el)), group('Muscle and fat', parts).el, does.el], controls: [...c, ...parts, does] };
  } },
  { id: 'build', name: 'Build', focus: 'body', relax: true, page: 'build', build(b, look) {
    const g = [group('Trunk', rows(b, [['shoulders', 'Shoulders', ['narrow', 'broad']], ['chest', 'Chest', ['flat', 'deep']], ['back', 'Back', ['narrow', 'wide']], ['waist', 'Waist', ['slim', 'thick']], ['hips', 'Hips and seat', ['narrow', 'wide']], ['cut', 'Definition', ['smooth', 'cut']]])), group('Neck', rows(b, [['neck', 'Neck', ['thin', 'thick']], ['necklen', 'Neck length', ['short', 'long']], ['traps', 'Trapezius', ['flat', 'high']]])), group('Arms', rows(b, [['arms', 'Upper arms', ['thin', 'thick']], ['forearms', 'Forearms', ['thin', 'thick']], ['hands', 'Hands', ['small', 'big']]])), group('Legs', rows(b, [['thighs', 'Thighs', ['thin', 'thick']], ['calves', 'Calves', ['thin', 'thick']], ['feet', 'Feet', ['small', 'big']]]))];
    const seen: readonly StudioFocus[] = ['torso', 'torso', 'arms', 'legs']; show(look, g.flatMap((x, i) => x.controls.map((c, k) => [c, i === 0 && k === 4 ? 'body' : seen[i]] as const))); return { el: g.map((x) => x.el), controls: g.flatMap((x) => x.controls) };
  } },
  { id: 'face', name: 'Face', focus: 'face', relax: true, page: 'face', build(b, look) {
    /** One part of a face: which, and how strongly. */
    const part = (f: keyof typeof PART_NAMES, name: string): Control[] => [choice(b, f, name, PART_NAMES[f]), slider(b, `${f}k` as Field, 'How strongly')];
    const g = [group('Origin and age', [...rows(b, [['euro', 'European'], ['afro', 'African'], ['asia', 'Asian']]), slider(b, 'age', 'Age', { text: (v) => `${v}` })]),
      group('Character', rows(b, [['fsquare', 'Square'], ['flong', 'Long'], ['fround', 'Round'], ['fbrow', 'Heavy brow'], ['fnose', 'Big nose'], ['fbroken', 'Broken nose'], ['flips', 'Full lips'], ['jawfull', 'Corner of the jaw']])),
      group('Own features', rows(b, [['own0', 'First'], ['own1', 'Second'], ['own2', 'Third'], ['own3', 'Fourth']])),
      group('Nose', part('pnose', 'Shape'), false), group('Mouth', part('pmouth', 'Shape'), false), group('Eyes', part('peye', 'Shape'), false), group('Brow', part('pbrow', 'Shape'), false),
      group('Ears', [choice(b, 'pear', 'Shape', PART_NAMES.pear), ...rows(b, [['pearout', 'Stand out'], ['pearsw', 'Cauliflower ears']])], false)];
    // what sticks out is seen from the side, everything else from the front
    const side = new Set<Field>(['fnose', 'jawfull', 'pearsw']); show(look, g.flatMap((x, i) => x.controls.map((c) => [c, side.has(c.field!) || i === 7 ? 'profile' : 'face'] as const))); return { el: g.map((x) => x.el), controls: g.flatMap((x) => x.controls) };
  } },
  { id: 'hair', name: 'Hair and eyes', focus: 'face', relax: true, page: 'hair', build(b) { const pc = (v: number): string => `${v} %`, c = [choice(b, 'cut2', 'Hair', HAIRCUTS), slider(b, 'hairline', 'Hairline', { ends: ['low', 'high'] }), choice(b, 'beardcut', 'Beard', BEARD_CUTS), slider(b, 'beardk', 'Beard growth', { ends: ['none', 'full'], text: pc }), colour(b, 'hairc', 'Colour of both', HAIRC), slider(b, 'browk', 'Eyebrows', { ends: ['thin', 'thick'], text: pc }), choice(b, 'eyes', 'Eyes', EYES.map((e) => e[0]))]; return { el: c.map((x) => x.el), controls: c }; } },
  { id: 'skin', name: 'Skin', focus: 'torso', relax: true, page: 'skin', build(b, look) {
    const c = [slider(b, 'tone', 'Tone', { ends: ['fair', 'dark'], text: (v) => String(v) }), slider(b, 'warmth', 'Warmth', { ends: ['rosy', 'golden'] }), slider(b, 'hairy', 'Body hair'), slider(b, 'skinseed', 'Skin detail')], g = group('Scars', SCAR_PLACES.map(([f, n]) => slider(b, f, n, { ends: ['none', 'clear'] })));
    c[0].el.classList.add('tone'); show(look, [...c.map((x) => [x, 'torso'] as const), ...g.controls.map((x) => [x, 'face'] as const)]); return { el: [...c.map((x) => x.el), g.el], controls: [...c, ...g.controls] };
  } },
  { id: 'ink', name: 'Tattoos', focus: 'torso', relax: true, page: 'ink', build(b, look) {
    const of = (...f: string[]): Control[] => INK_PLACES.filter((p) => f.some((x) => p[0].startsWith(`ink_${x}`))).map(([f, n, fits]) => select(b, f, n, [0, ...fits].map((d) => [d, DESIGNS[d]] as const)));
    const g = [['Arms', of('arm', 'forearm'), 'arms'], ['Chest and belly', of('chest', 'belly'), 'torso'], ['Ribs', of('ribs'), 'arms'], ['Back', of('shoulders', 'back'), 'back'], ['Neck', of('neck'), 'profile'], ['Legs', of('thigh', 'calf'), 'legs']] as const, old = slider(b, 'inkold', 'Age of the ink', { ends: ['fresh', 'faded'] }), all = g.map(([t, c]) => group(t, [...c]));
    show(look, g.flatMap(([, c, f]) => c.map((x) => [x, f] as const))); return { el: [...all.map((x) => x.el), old.el], controls: [...all.flatMap((x) => x.controls), old] };
  } },
  { id: 'gear', name: 'Gear', focus: 'shorts', relax: true, page: 'gear', build(b, look) {
    const g = [group('Shorts', [choice(b, 'design', 'Pattern', SHORTS_DESIGNS), colour(b, 'main', 'Main colour', CLOTH), colour(b, 'trim', 'Trim', CLOTH), letters(b, 'band', 'Waistband'), letters(b, 'legl', 'Left leg'), letters(b, 'legr', 'Right leg')]), group('Gloves', [colour(b, 'gloves', 'Leather', CLOTH), colour(b, 'glovet', 'Tape', CLOTH)]), group('Mouthguard', [choice(b, 'guard', 'Colour', GUARDS.map((x) => x[0]))])];
    show(look, g.flatMap((x, i) => x.controls.map((c) => [c, (['shorts', 'hands', 'face'] as const)[i]] as const))); return { el: [...g.map((x) => x.el)], controls: g.flatMap((x) => x.controls) };
  } },
  { id: 'style', name: 'Style', focus: 'body', relax: false, page: 'style', build(b, _l, play) {
    const ways = choice(b, 'arch', 'Style', STYLES.map((x) => x.name), (v) => { const x = STYLES[v], s = { ...b.get(), arch: v, ...x.s }; return { ...x.s, moves: x.like, manner: x.like, stage: x.like, ...spendFor(s, x) }; });
    const g = [group('Stance', [choice(b, 'stance', 'Stance', ['Orthodox', 'Southpaw']), ...rows(b, [['width', 'Width', ['narrow', 'wide']], ['crouch', 'Crouch', ['upright', 'low']], ['blade', 'Turned', ['square', 'side-on']], ['guardh', 'Hands', ['low', 'high']], ['lead', 'Lead hand', ['close', 'long']], ['bounce', 'Bounce', ['flat', 'always']]]), slider(b, 'rhythm', 'Rhythm', { ends: ['slow', 'quick'], text: (v) => `${v} %` })]), group('Habits', [choice(b, 'manner', 'Between blows', WAYS), choice(b, 'stage', 'Entrance', ENTRANCES)]), group('As CPU', [choice(b, 'moves', 'Favourite combinations', COMBOS), ...rows(b, [['aggression', 'Comes forward', ['waits', 'always']], ['counter', 'Counters', ['seldom', 'lives on it']], ['kickb', 'Kicks', ['seldom', 'often']], ['clinchb', 'Ties up', ['avoids', 'looks for it']], ['takedownb', 'Shoots', ['never', 'often']], ['subb', 'Hunts submissions', ['never', 'always']], ['swagger', 'Shows off', ['all business', 'showman']]])])];
    g[1].el.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.choice')?.getAttribute('aria-label')?.startsWith('Entrance')) play('intro'); }); return { el: [ways.el, ...g.map((x) => x.el)], controls: [ways, ...g.flatMap((x) => x.controls)] };
  } },
  { id: 'skills', name: 'Skills', focus: 'body', relax: false, build(b) {
    const bar = h('div', { class: 'purse' }), head: Control = { el: bar, sync: () => { const s = b.get(), have = budgetOf(s), left = have - spentOf(s); bar.replaceChildren(h('strong', { class: left < 0 ? 'short' : '' }, left < 0 ? `${-left} points too many` : `${left} point${left === 1 ? '' : 's'} left`), h('span', { class: 'soft' }, `of ${have}`), h('i', { style: `--v:${Math.min(100, (100 * spentOf(s)) / have).toFixed(1)}%`, class: left < 0 ? 'short' : '' })); } };
    const skill = (k: Skill): Control => { const plus = h('em', {}), c = slider(b, k, SKILL_NAMES[k][0], { put: (v, s) => { const free = budgetOf(s) - spentOf(s) + costOf(k, s[k]); while (v > s[k] && costOf(k, v) > free) v--; return { [k]: v } as Partial<CustomSpec>; } } satisfies SliderOptions), out = c.el.querySelector('output')!; out.before(plus); return { el: c.el, sync: () => { c.sync(); const s = b.get(), e = bodyEffects(s)[k] ?? 0, a = skillsOf(s)[k]; plus.textContent = `${costOf(k, s[k])} points${e ? `, body ${e > 0 ? '+' : '−'}${Math.abs(e)}` : ''}`; out.textContent = String(a); } }; };
    const g = SKILL_GROUPS.map(([t, ks]) => group(t, ks.map(skill))), spend = button('Auto spend', () => b.set(spendFor(b.get()) as Partial<CustomSpec>, 'spend')); head.sync(); g.forEach((x) => x.controls.forEach((c) => c.sync()));
    return { el: [head.el, h('div', { class: 'row' }, spend), ...g.map((x) => x.el)], controls: [head, ...g.flatMap((x) => x.controls)] };
  } },
];

