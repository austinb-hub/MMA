/** Everybody made in this browser, and the ways to begin somebody new. */
import '../creator/creator.css';
import type { Screen } from '../../app/screen';
import type { Own, Stable } from '../../app/stable';
import { PROS, ROSTER, WEIGHT_CLASSES } from '../../data/roster';
import { presetOf } from '../../data/presets';
import { CLASS_ORDER, CUSTOM_TEXT, decodeCustom, freshSpec, type CustomSpec } from '../../shared/custom';
import { checkCustom, spendFor } from '../../shared/customBuild';
import { button, h } from '../dom';
import { header, mat } from '../parts';
import { randomSpec } from '../creator/random';
import { kgText } from '../creator/sections';

export interface StableActions { edit(s: CustomSpec, n: number): void; fight(o: Own): void; back(): void }
/** The clipboard where there is one, else a box to copy from by hand. */
async function give(code: string, tell: (t: string) => void, box: HTMLInputElement): Promise<void> { try { await navigator.clipboard.writeText(code); tell('Copied. Send it to a friend, or keep it somewhere safe.'); } catch { box.value = code; box.hidden = false; box.focus(); box.select(); tell('Copy the text below.'); } }
export function stableScreen(st: Stable, act: StableActions, notice = ''): Screen {
  const list = h('div', { class: 'cards3' }), line = h('p', { class: 'note', role: 'status' }, notice), manual = h('input', { class: 'input', readonly: true, hidden: true, 'aria-label': 'Fighter code' }), say = (t: string): void => { line.textContent = t; };
  const card = (o: Own): HTMLElement => {
    const f = o.def, foot = h('div', { class: 'row' }), usual = (): void => foot.replaceChildren(button('Change', () => act.edit(o.spec, o.n), { class: 'plain' }), ...(o.wrong ? [] : [button('Fight', () => act.fight(o), { class: 'plain' })]), button('Copy', () => { if (st.copy(o.n)) draw(); else say('There is no room for more. Delete somebody first.'); }, { class: 'plain' }), button('Get his code', () => void give(o.code, say, manual), { class: 'plain' }), button('Delete', () => { const no = button('Keep him', usual, { class: 'plain' }); foot.replaceChildren(h('strong', { style: 'font-size:0.95rem' }, `Delete ${f.last} for good?`), button('Delete', () => { st.remove(o.n); draw(); say(`${f.first} ${f.last} is gone.`); }, { class: 'plain' }), no); no.focus(); }, { class: 'plain' })); usual();
    return h('article', { class: 'man', style: `--main:${f.look.shorts.main};--trim:${f.look.shorts.trim}` }, h('span', { class: 'trunks' }), h('div', { class: 'txt' }, h('p', {}, `${f.first}${f.nickname ? ` “${f.nickname}”` : ''}`), h('strong', {}, f.last), h('p', { class: 'soft' }, `${WEIGHT_CLASSES[f.weightClass].name}, ${o.spec.height} cm, ${kgText(o.spec.weight)}`), h('p', { class: 'soft' }, f.style.archetype), o.wrong && h('p', { class: 'alert' }, `${o.wrong} Change him to use him.`), foot));
  };
  const draw = (): void => { list.replaceChildren(...(st.list.length ? st.list.map(card) : [h('p', { class: 'soft' }, 'Nobody yet. Whoever you make is kept in this browser and stands next to the others when you choose a fighter.')])); };
  const fresh = (): void => { const s = freshSpec(); act.edit({ ...s, ...spendFor(s) }, -1); }, code = h('input', { class: 'input', placeholder: 'HK…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Paste a fighter code' }), take = (): void => { const s = decodeCustom(code.value); const why = typeof s === 'string' ? s : checkCustom(s); if (why) { say(CUSTOM_TEXT[why]); code.focus(); return; } const o = st.save(s as CustomSpec); if (!o) { say('There is no room for more. Delete somebody first.'); return; } code.value = ''; draw(); say(`${o.def.first} ${o.def.last} has moved in.`); }; code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); take(); } });
  draw(); if (!st.saved) say('This browser does not let the game keep anything. Get his code before you close the page.');
  return { el: h('main', { class: 'screen scroll stable' }, mat(), header('My fighters', act.back, 'Main menu'), h('div', { class: 'row', style: 'margin-bottom:1.1rem' }, button('Make a new fighter', fresh, { class: 'main', data: { first: 1 } }), button('Surprise me', () => act.edit(randomSpec(), -1))), line, manual, list,
    h('h2', {}, 'Somebody sent you a fighter?'), h('div', { class: 'codein' }, code, button('Take him in', take)),
    h('h2', {}, 'Or start from one of the game’s own'), h('div', { class: 'from' }, ROSTER.slice(0, PROS).map((f, i) => [f, i] as const).sort(([p], [q]) => CLASS_ORDER.indexOf(p.weightClass) - CLASS_ORDER.indexOf(q.weightClass)).map(([f, i]) => button([f.last, h('small', {}, `${WEIGHT_CLASSES[f.weightClass].name}, ${f.style.archetype[0].toLowerCase()}${f.style.archetype.slice(1)}`)], () => act.edit({ ...presetOf(i), nick: f.nickname }, -1))))) };
}
