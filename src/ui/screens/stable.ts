/** Everybody made in this browser, and the ways to begin somebody new. */
import '../creator/creator.css';
import type { Screen } from '../../app/screen';
import type { Own, Stable } from '../../app/stable';
import { PROS, ROSTER, WEIGHT_CLASSES } from '../../data/roster';
import { presetOf } from '../../data/presets';
import { OWN_MAX } from '../../data/registry';
import { CLASS_ORDER, CUSTOM_TEXT, decodeCustom, encodeCustom, freshSpec, type CustomSpec } from '../../shared/custom';
import { checkCustom, spendFor } from '../../shared/customBuild';
import { button, h } from '../dom';
import { page } from '../parts';
import { randomSpec } from '../creator/random';
import { lengthText } from '../text';

export interface StableActions { units: 'metric' | 'imperial'; edit(s: CustomSpec, n: number): void; fight(o: Own): void; /** Shows him. */ look(o: Own): void; back(): void }
/** The clipboard where there is one, else a box to copy from by hand. */
async function give(code: string, tell: (t: string) => void, box: HTMLInputElement): Promise<void> { try { await navigator.clipboard.writeText(code); box.hidden = true; tell('Code copied'); } catch { box.value = code; box.hidden = false; box.focus(); box.select(); tell('Copy this code'); } }
const FULL = `${OWN_MAX} fighters is the limit. Delete one first.`, LOOSE = 'This browser does not save. Copy your fighters’ codes before you close the page.';
const record = (r: string): string => (/^0-0-0$/.test(r) ? '' : r.replace(/-/g, '–'));

export function stableScreen(st: Stable, act: StableActions, notice = ''): Screen {
  const list = h('div', { class: 'cards3' }), line = h('p', { class: 'note', role: 'status' }, notice), manual = h('input', { class: 'input', readonly: true, hidden: true, 'aria-label': 'Fighter code' }), say = (t: string): void => { line.textContent = t; };
  const card = (o: Own): HTMLElement => {
    const f = o.def, name = `${f.first} ${f.last}${o.tag}`.trim(), foot = h('div', { class: 'row' }), act1 = (label: string, f_: () => void): HTMLButtonElement => button(label, f_, { class: 'plain', 'aria-label': `${label}: ${name}` });
    const usual = (): void => foot.replaceChildren(...(o.wrong ? [] : [act1('Fight', () => act.fight(o))]), act1('Edit', () => act.edit(o.spec, o.n)), ...(o.wrong && checkCustom(o.spec) === 'over-budget' ? [act1('Fix points', () => { st.save({ ...o.spec, ...spendFor(o.spec) }, o.n); draw(); to(o.n, 'Fight');  })] : []),
      act1('Copy', () => { const c = st.copy(o.n); if (!c) { say(FULL); return; } draw(); to(o.n, 'Copy');  }), act1('Share code', () => void give(o.code, say, manual)), act1('Delete', () => ask()));
    const ask = (): void => { const no = button('Keep', () => { usual(); foot.querySelector<HTMLElement>('button:last-child')?.focus(); }, { class: 'plain' }); foot.replaceChildren(h('strong', { class: 'ask' }, 'Delete for good?'), button('Delete', () => { st.remove(o.n); draw(); (list.querySelector<HTMLElement>('button') ?? list.parentElement?.querySelector<HTMLElement>('[data-first]'))?.focus(); }, { class: 'plain' }), no); no.focus(); }; usual();
    return h('article', { class: 'man', data: { n: o.n }, 'aria-label': name, style: `--main:${f.look.shorts.main};--trim:${f.look.shorts.trim}` }, h('span', { class: 'trunks' }), h('div', { class: 'txt' }, h('strong', {}, `${f.first} ${f.last}`.trim(), o.tag), h('p', { class: 'num' }, record(f.record)), h('p', {}, f.style.archetype), h('p', {}, `${WEIGHT_CLASSES[f.weightClass].name}, ${lengthText(o.spec.height / 100, act.units)}`), o.wrong && h('p', { class: 'alert' }, o.wrong), foot));
  };
  /** The cards are made anew; whoever works them by keyboard stays on the button he pressed. */
  const to = (n: number, label: string): void => list.querySelector<HTMLElement>(`[data-n="${n}"] [aria-label^="${label}:"]`)?.focus();
  const draw = (): void => { list.replaceChildren(...(st.list.length ? st.list.map(card) : [])); };
  const fresh = (): void => { if (st.full) { say(FULL); return; } const s = freshSpec(); act.edit({ ...s, ...spendFor(s) }, -1); }, code = h('input', { class: 'input', placeholder: 'Fighter code', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Paste a fighter code' });
  const take = (): void => {
    const s = decodeCustom(code.value), why = typeof s === 'string' ? s : checkCustom(s); if (why) { say(code.value.trim() ? CUSTOM_TEXT[why] : 'Paste a fighter code'); code.focus(); return; }
    const old = st.byCode(encodeCustom(s as CustomSpec)); if (old) { say(`${old.def.last}${old.tag} is already here`); code.value = ''; return; }
    const o = st.save(s as CustomSpec); if (!o) { say(FULL); return; } code.value = ''; draw();
  }; code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); take(); } });
  draw(); if (!st.saved) say(LOOSE);
  const start = h('select', { class: 'input', 'aria-label': 'Start from' }, h('option', { value: '' }, 'Start from'), ROSTER.slice(0, PROS).map((f, i) => [f, i] as const).sort(([p], [q]) => CLASS_ORDER.indexOf(p.weightClass) - CLASS_ORDER.indexOf(q.weightClass)).map(([f, i]) => h('option', { value: i }, `${f.last}, ${WEIGHT_CLASSES[f.weightClass].name.toLowerCase()}`)));
  start.addEventListener('change', () => { const i = Number(start.value); if (start.value === '') return; if (st.full) { say(FULL); start.value = ''; return; } act.edit({ ...presetOf(i), nick: ROSTER[i].nickname }, -1); });
  const el = page('My fighters', act.back, h('div', { class: 'row begin' }, button('New fighter', fresh, { class: 'main', data: { first: 1 } }), button('Random', () => { if (st.full) { say(FULL); return; } act.edit(randomSpec(), -1); }), start, h('div', { class: 'codein' }, code, button('Add', take))), line, manual, list); el.classList.add('stable');
  // Whoever is pointed at stands in the cage.
  const seen = (e: Event): void => { const n = (e.target as HTMLElement).closest<HTMLElement>('.man')?.dataset.n, o = st.list.find((x) => String(x.n) === n); if (o) act.look(o); }; list.addEventListener('pointerover', seen); list.addEventListener('focusin', seen);
  return { shot: 'blue', el };
}
