/** Smaller screens: settings, files that did not arrive, a device without keys. */
import type { Screen } from '../../app/screen';
import type { Settings } from '../../app/settings';
import { button, h } from '../dom';
import { page, pick } from '../parts';

export type Level = 0 | 1 | 2 | 3;
export interface CpuSetup { level: Level; rounds: 1 | 3 | 5; roundSeconds: number; striking: boolean }
export const LEVELS = ['Easy', 'Medium', 'Hard', 'Expert'] as const;

/** The ring on the mat fills while everything is fetched and made. What the menu lies on is under it already. */
export function loadingScreen(): Screen & { set(v: number): void } {
  const at = 'http://www.w3.org/2000/svg', s = document.createElementNS(at, 'svg'), c = document.createElementNS(at, 'circle'); for (const [k, v] of [['cx', 1200], ['cy', 480], ['r', 384], ['pathLength', 100], ['transform', 'rotate(-90 1200 480)']] as const) c.setAttribute(k, String(v)); s.setAttribute('viewBox', '0 0 2400 1080'); s.setAttribute('aria-hidden', 'true'); s.append(c);
  const el = h('main', { class: 'screen loading', role: 'progressbar', 'aria-label': 'Loading', 'aria-valuemin': 0, 'aria-valuemax': 100, tabindex: -1 }, h('div', { class: 'floor' })); el.firstElementChild!.append(s); let most = 0;
  const set = (v: number): void => { most = Math.max(most, Math.min(1, v)); c.style.strokeDashoffset = String(100 - most * 100); el.setAttribute('aria-valuenow', String(Math.round(most * 100))); }; set(0); return { shot: 'top', el, set };
}

/** Something went wrong, in a line, and the ways on. */
export const failScreen = (title: string, text: string, ...ways: [string, () => void][]): Screen => ({ shot: 'blue', el: page(title, ways[ways.length - 1][1], text && h('p', { class: 'alert', role: 'alert' }, text), h('div', { class: 'row ways' }, ways.map(([t, f], i) => button(t, f, i ? {} : { class: 'main', data: { first: 1 } })))) });

/** Esc normally leaves full screen; where the browser lets us keep it, it goes on meaning pause. */
async function goFull(): Promise<void> {
  await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  await (navigator as unknown as { keyboard?: { lock?(k: string[]): Promise<void> } }).keyboard?.lock?.(['Escape']).catch(() => {});
}
/** A phone, once: all of its screen, and lying on its side. Only a touch may ask for that. */
export async function wide(): Promise<void> { try { await goFull(); await (screen.orientation as unknown as { lock?(o: string): Promise<void> }).lock?.('landscape'); } catch { /* An iPhone does not let a page do it. */ } }
export function settingsScreen(s: Settings, change: (p: Partial<Settings>) => void, back: () => void, report: () => Promise<boolean>, memory?: { any(): boolean; clear(): void }): Screen {
  const copy = button('Copy', () => { void report().then((ok) => { copy.textContent = ok ? 'Copied' : 'Could not copy'; }); });
  const slider = (name: string, v: number, f: (v: number) => void): HTMLElement => {
    const out = h('span', { class: 'num', style: 'width:3rem' }, String(Math.round(v * 100)));
    const i = h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(v * 100), 'aria-label': name });
    i.addEventListener('input', () => { out.textContent = i.value; f(Number(i.value) / 100); });
    return h('div', { class: 'row' }, i, out);
  };
  const forgotten = button('Clear', () => { memory!.clear(); forgotten.disabled = true; forgotten.textContent = 'Cleared'; }); forgotten.disabled = !memory?.any();
  const line = (label: string, ...what: (HTMLElement | false)[]): HTMLElement[] => [h('dt', {}, label), h('dd', {}, what)], one = <T extends string>(label: string, all: readonly (readonly [T, string])[], v: T, f: (v: T) => void): HTMLElement[] => line(label, pick(label, all, v, f));
  return { shot: 'blue', el: page('Settings', back, h('dl', { class: 'options' },
    line('Picture', pick('Picture', [['auto', 'Automatic'], ['lite', 'Lightest'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] as const, s.picture, (v) => change({ picture: v }))),
    document.fullscreenEnabled && one('Screen', [['window', 'Window'], ['full', 'Full screen']] as const, document.fullscreenElement ? 'full' : 'window', (v) => void (v === 'full' ? goFull() : document.exitFullscreen()).catch(() => {})),
    line('Volume', slider('Volume', s.master, (v) => change({ master: v }))), line('Crowd', slider('Crowd', s.crowd, (v) => change({ crowd: v }))),
    one('Camera motion', [['system', 'System'], ['reduced', 'Reduced'], ['full', 'Full']] as const, s.motion, (v) => change({ motion: v })),
    one('Blood', [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']] as const, s.blood, (v) => change({ blood: v })),
    one('Control hints', [['all', 'Always'], ['grappling', 'Grappling'], ['off', 'Off']] as const, s.hints, (v) => change({ hints: v })),
    one('Units', [['metric', 'Metric'], ['imperial', 'Imperial']] as const, s.units, (v) => change({ units: v })),
    memory && line('CPU memory', forgotten), line('Graphics report', copy))) };
}
export const touchScreen = (proceed: () => void): Screen => ({ shot: 'blue', el: page('Connect a keyboard or controller', null, h('div', { class: 'row ways' }, button('Continue', proceed, { class: 'main' }))) });
