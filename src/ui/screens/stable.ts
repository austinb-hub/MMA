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
import { header, mat } from '../parts';
import { randomSpec } from '../creator/random';
import { lengthText, weighText } from '../text';

export interface StableActions { units: 'metric' | 'imperial'; edit(s: CustomSpec, n: number): void; fight(o: Own): void; back(): void }
/** The clipboard where there is one, else a box to copy from by hand. */
async function give(code: string, tell: (t: string) => void, box: HTMLInputElement): Promise<void> { try { await navigator.clipboard.writeText(code); box.hidden = true; tell('Code copied. Send it to a friend, or keep it as a backup.'); } catch { box.value = code; box.hidden = false; box.focus(); box.select(); tell('Copy the code below. Send it to a friend, or keep it as a backup.'); } }
const FULL = `You have ${OWN_MAX} fighters, and that is all there is room for. Delete one first.`, LOOSE = 'This browser does not let the game save anything. Copy the code of every fighter you want to keep before you close the page.';
const count = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;
const record = (r: string): string => { const [w, l, d] = r.split('-').map(Number); return w + l + d ? [count(w, 'win', 'wins'), count(l, 'loss', 'losses'), d ? count(d, 'draw', 'draws') : ''].filter(Boolean).join(', ') : 'No fights yet'; };
/** A way of fighting in the middle of a line. */
const low = (t: string): string => (t.startsWith('Muay') ? t : t[0].toLowerCase() + t.slice(1));

export function stableScreen(st: Stable, act: StableActions, notice = ''): Screen {
  const list = h('div', { class: 'cards3' }), line = h('p', { class: 'note', role: 'status' }, notice), manual = h('input', { class: 'input', readonly: true, hidden: true, 'aria-label': 'Fighter code' }), say = (t: string): void => { line.textContent = t; };
  const card = (o: Own): HTMLElement => {
    const f = o.def, name = `${f.first} ${f.last}${o.tag}`.trim(), foot = h('div', { class: 'row' }), act1 = (label: string, f_: () => void): HTMLButtonElement => button(label, f_, { class: 'plain', 'aria-label': `${label}: ${name}` });
    const usual = (): void => foot.replaceChildren(...(o.wrong ? [] : [act1('Fight', () => act.fight(o))]), act1('Edit', () => act.edit(o.spec, o.n)), ...(o.wrong && checkCustom(o.spec) === 'over-budget' ? [act1('Fix it for me', () => { st.save({ ...o.spec, ...spendFor(o.spec) }, o.n); draw(); to(o.n, 'Fight'); say(`${name} is within his skill points again and can fight.`); })] : []),
      act1('Copy', () => { const c = st.copy(o.n); if (!c) { say(FULL); return; } draw(); to(o.n, 'Copy'); say(`${c.def.first} ${c.def.last}${c.tag} is a copy of ${name}.`); }), act1('Share code', () => void give(o.code, say, manual)), act1('Delete', () => ask()));
    const ask = (): void => { const no = button('Keep', () => { usual(); foot.querySelector<HTMLElement>('button:last-child')?.focus(); }, { class: 'plain' }); foot.replaceChildren(h('strong', { class: 'ask' }, 'Delete him for good?'), button('Delete', () => { st.remove(o.n); draw(); say(`${name} is deleted.`); (list.querySelector<HTMLElement>('button') ?? list.parentElement?.querySelector<HTMLElement>('[data-first]'))?.focus(); }, { class: 'plain' }), no); no.focus(); }; usual();
    return h('article', { class: 'man', data: { n: o.n }, 'aria-label': name, style: `--main:${f.look.shorts.main};--trim:${f.look.shorts.trim}` }, h('span', { class: 'trunks' }), h('div', { class: 'txt' }, h('p', {}, `${f.first}${f.nickname ? ` “${f.nickname}”` : ''}` || '\u00a0'), h('strong', {}, f.last, o.tag), h('p', { class: 'soft' }, `${WEIGHT_CLASSES[f.weightClass].name}, ${lengthText(o.spec.height / 100, act.units)}, ${weighText(o.spec.weight, act.units)}`), h('p', { class: 'soft' }, `${f.style.archetype}. ${record(f.record)}`), o.wrong && h('p', { class: 'alert' }, o.wrong), foot));
  };
  /** The cards are made anew; whoever works them by keyboard stays on the button he pressed. */
  const to = (n: number, label: string): void => list.querySelector<HTMLElement>(`[data-n="${n}"] [aria-label^="${label}:"]`)?.focus();
  const draw = (): void => { list.replaceChildren(...(st.list.length ? st.list.map(card) : [h('p', { class: 'soft' }, 'No fighters yet. The ones you make are saved in this browser and stand next to the others whenever you choose a fighter.')])); };
  const fresh = (): void => { if (st.full) { say(FULL); return; } const s = freshSpec(); act.edit({ ...s, ...spendFor(s) }, -1); }, code = h('input', { class: 'input', placeholder: 'Code from a friend, starts with HK', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Paste a fighter code' });
  const take = (): void => {
    const s = decodeCustom(code.value), why = typeof s === 'string' ? s : checkCustom(s); if (why) { say(code.value.trim() ? CUSTOM_TEXT[why] : 'Paste a fighter code first. Codes begin with HK.'); code.focus(); return; }
    const old = st.byCode(encodeCustom(s as CustomSpec)); if (old) { say(`${old.def.first} ${old.def.last}${old.tag} is already here.`); code.value = ''; return; }
    const o = st.save(s as CustomSpec); if (!o) { say(FULL); return; } code.value = ''; draw(); say(`${o.def.first} ${o.def.last}${o.tag} is added to your fighters.`);
  }; code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); take(); } });
  draw(); if (!st.saved) say(LOOSE);
  return { el: h('main', { class: 'screen scroll stable' }, mat(), header('My fighters', act.back, 'Main menu'), h('div', { class: 'row begin' }, button('Make a new fighter', fresh, { class: 'main', data: { first: 1 } }), button('Random fighter', () => { if (st.full) { say(FULL); return; } act.edit(randomSpec(), -1); }), h('div', { class: 'codein' }, code, button('Add', take))), line, manual, list,
    h('h2', {}, 'Start from one of the game’s fighters'), h('div', { class: 'from' }, ROSTER.slice(0, PROS).map((f, i) => [f, i] as const).sort(([p], [q]) => CLASS_ORDER.indexOf(p.weightClass) - CLASS_ORDER.indexOf(q.weightClass)).map(([f, i]) => button([f.last, h('small', {}, `${WEIGHT_CLASSES[f.weightClass].name}, ${low(f.style.archetype)}`)], () => { if (st.full) { say(FULL); return; } act.edit({ ...presetOf(i), nick: f.nickname }, -1); })))) };
}
