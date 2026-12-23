/** Smaller screens: loading, settings, unsupported device; and the choices for a fight against the computer. */
import type { Screen } from '../../app/screen';
import type { Settings } from '../../app/settings';
import { button, h } from '../dom';
import { header, mat, pick } from '../parts';

export type Level = 0 | 1 | 2 | 3;
export interface CpuSetup { level: Level; rounds: 1 | 3 | 5; roundSeconds: number }
export const LEVELS: readonly (readonly [string, string])[] = [
  ['Sparring', 'Slow to react and slow to punish. Learn your timing.'],
  ['Regional', 'Has a game plan and leaves openings.'],
  ['Contender', 'Defends properly and takes what you give.'],
  ['Champion', 'Fights to win and makes you pay for habits.'],
];
/** How hard and how long, next to the fighters on one screen. */
export function cpuChoices(s: CpuSetup, change: (s: CpuSetup) => void): HTMLElement {
  const set = (p: Partial<CpuSetup>): void => { s = { ...s, ...p }; change(s); }, format = `${s.rounds}x${s.roundSeconds}`;
  const FORMATS = [['1x120', 'Quick'], ['3x120', '3 × 2 min'], ['3x300', '3 × 5 min'], ['5x300', '5 × 5 min']] as const;
  return h('div', { class: 'row choices' }, pick('How good the computer is', LEVELS.map((l, i) => [i as Level, l[0]] as const), s.level, (v) => set({ level: v })),
    pick('Length', FORMATS, format as (typeof FORMATS)[number][0], (v) => { const [r, t] = v.split('x').map(Number); set({ rounds: r as 1 | 3 | 5, roundSeconds: t }); }));
}

export interface LoadingScreen extends Screen { progress(p: number): void; fail(text: string, retry: () => void, back: () => void): void }
export function loadingScreen(title: string, lines: string[], keys?: HTMLElement): LoadingScreen {
  const bar = h('div', { class: 'pull' }), text = h('p', { role: 'status', style: 'margin-top:0.8rem' }, 'Getting both fighters ready');
  const box = h('div', {}, h('h1', {}, title), bar, text, h('div', { class: 'matchup', style: 'margin-top:1.4rem' }, lines.map((l) => h('p', {}, l))), keys);
  return {
    el: h('main', { class: 'screen loading' }, mat(), box),
    progress(p) { bar.style.setProperty('--len', String(Math.round(Math.max(0, Math.min(1, p)) * 100))); if (p >= 0.89) text.textContent = 'Setting up the cage'; },
    fail(t, retry, back) {
      box.replaceChildren(h('h1', {}, 'The fight could not load'), h('p', { class: 'alert', role: 'alert' }, t), h('div', { class: 'row', style: 'margin-top:1.2rem' }, button('Try again', retry, { class: 'main', data: { first: 1 } }), button('Back to menu', back)));
      box.querySelector('button')?.focus();
    },
  };
}

/** Esc normally leaves full screen; where the browser lets us keep it, it goes on meaning pause. */
async function goFull(): Promise<void> {
  await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  await (navigator as unknown as { keyboard?: { lock?(k: string[]): Promise<void> } }).keyboard?.lock?.(['Escape']).catch(() => {});
}
export function settingsScreen(s: Settings, change: (p: Partial<Settings>) => void, back: () => void, report: () => Promise<boolean>, memory?: { any(): boolean; clear(): void }): Screen {
  const copy = button('Copy graphics report', () => { void report().then((ok) => { copy.textContent = ok ? 'Copied. Paste it wherever you need it' : 'Could not copy'; }); }, { class: 'plain' });
  const slider = (name: string, v: number, f: (v: number) => void): HTMLElement => {
    const out = h('span', { class: 'num', style: 'width:3rem' }, String(Math.round(v * 100)));
    const i = h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(v * 100), 'aria-label': name });
    i.addEventListener('input', () => { out.textContent = i.value; f(Number(i.value) / 100); });
    return h('div', { class: 'row' }, i, out);
  };
  const qual = { auto: 'Finds out what your graphics card can do, and steps down by itself if it struggles.', lite: 'The least work for the card. No shadows.', low: 'For laptops without a graphics card.', medium: 'Shadows and more body detail.', high: 'For a dedicated graphics card.' };
  const about = h('p', { class: 'soft' }, qual[s.picture]), told = h('span', {}), known = 'It learns your habits and remembers them from fight to fight. Your corner tells you between rounds what it has noticed.', forgotten = button('Make it forget me', () => { memory!.clear(); forgotten.disabled = true; told.textContent = 'Forgotten. In the next fight you are a stranger to it.'; });
  forgotten.disabled = !memory?.any(); told.textContent = memory?.any() ? known : `${known} So far it knows nothing about you.`;
  return { el: h('main', { class: 'screen scroll' }, mat(), header('Settings', back),
    h('dl', { class: 'options' },
      h('dt', {}, 'Picture quality'), h('dd', { class: 'stack' }, pick('Picture quality', [['auto', 'Automatic'], ['lite', 'Lightest'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] as const, s.picture, (v) => { about.textContent = qual[v]; change({ picture: v }); }), h('div', { class: 'row about' }, about, copy)),
      document.fullscreenEnabled && [h('dt', {}, 'Screen'), h('dd', {}, pick('Screen', [['window', 'In the window'], ['full', 'Full screen']] as const, document.fullscreenElement ? 'full' : 'window', (v) => void (v === 'full' ? goFull() : document.exitFullscreen()).catch(() => {})))],
      h('dt', {}, 'Volume'), h('dd', {}, slider('Volume', s.master, (v) => change({ master: v }))),
      h('dt', {}, 'Crowd'), h('dd', {}, slider('Crowd', s.crowd, (v) => change({ crowd: v }))),
      h('dt', {}, 'Camera and menu motion'), h('dd', {}, pick('Camera and menu motion', [['system', 'Follow my device'], ['reduced', 'Reduced'], ['full', 'Full']] as const, s.motion, (v) => change({ motion: v }))),
      h('dt', {}, 'Blood'), h('dd', { class: 'stack' }, pick('Blood', [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'None']] as const, s.blood, (v) => change({ blood: v })), h('p', { class: 'soft' }, 'Bruises, swelling and cuts stay, because they tell you how a fighter is doing.')),
      h('dt', {}, 'Control hints in fights'), h('dd', {}, pick('Control hints in fights', [['all', 'Always'], ['grappling', 'Only when tied up'], ['off', 'Never']] as const, s.hints, (v) => change({ hints: v }))),
      h('dt', {}, 'Measurements'), h('dd', {}, pick('Measurements', [['metric', 'Centimetres and kilos'], ['imperial', 'Feet and pounds']] as const, s.units, (v) => change({ units: v }))),
      memory && [h('dt', {}, 'Computer opponent'), h('dd', { class: 'beside-it' }, forgotten, h('p', { class: 'soft', role: 'status' }, told))])) };
}
export function touchScreen(proceed: () => void): Screen {
  return { el: h('main', { class: 'screen', style: 'display:grid;align-content:center;gap:1.2rem' }, mat(), h('h1', { style: 'font-size:2.6rem' }, 'You need a keyboard or a gamepad'),
    h('p', { class: 'note' }, 'HEADKICKED uses fourteen buttons and a stick, and there is no touch version. Open this page on a computer, or connect a gamepad or keyboard to this device.'),
    h('div', {}, button('I have connected one', proceed, { class: 'main' }))) };
}
