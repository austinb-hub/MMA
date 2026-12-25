/** Making a fighter: him in the middle of the room, the controls beside him, and at the bottom what he weighs and whether he is allowed. */
import '../creator/creator.css';
import type { Screen } from '../../app/screen';
import { WEIGHT_CLASSES } from '../../data/roster';
import { DRAFT, putFighter } from '../../data/registry';
import { CLASS_ORDER, CUSTOM_TEXT, LIMIT, LONGEST, RANGE, SEWN, TEXTS, classOf, cleanText, encodeCustom, leftOut, type CustomSpec, type Text } from '../../shared/custom';
import { SKILLS, buildDef, checkCustom, spendFor, spentOf, budgetOf } from '../../shared/customBuild';
import type { StudioFocus, StudioMove, StudioView } from '../../shared/renderer';
import { button, h } from '../dom';
import { rulers } from '../parts';
import type { Bench, Control } from '../creator/controls';
import { PAGES, randomSpec, settle, shuffle } from '../creator/random';
import { SECTIONS, cmText, inchText, kgText } from '../creator/sections';

export interface CreatorActions { /** His picture, on the canvas under the page. */ studio(): Promise<StudioView>; /** Least time between two pictures, ms: tests run without a graphics card. */ gap: number; /** False: there was no room for him, and he exists nowhere but here. */ save(s: CustomSpec): boolean; /** To the card, with him as he was saved last. */ fight(): void; back(): void }
const FOCI: readonly (readonly [StudioFocus, string])[] = [['body', 'Full body'], ['face', 'Face'], ['profile', 'Profile'], ['torso', 'Chest'], ['back', 'Rear'], ['legs', 'Legs']], MOVES: readonly (readonly [StudioMove, string])[] = [['combo', 'Combination'], ['uppercut', 'Uppercut'], ['lowkick', 'Low kick'], ['headkick', 'Head kick'], ['knee', 'Knee'], ['teep', 'Teep'], ['guard', 'Cover up'], ['move', 'Circle'], ['intro', 'Entrance'], ['win', 'Victory']];
const FIELD_NAME: Partial<Record<Text, string>> = { first: 'First name', last: 'Last name', nick: 'Nickname', from: 'From' };
/** Where the pointer of the class ruler stands: every class gets the same width, or lightweight to middleweight would be a hand's breadth. */
function onRuler(w: number): number { let from = RANGE.weight[0]; for (let i = 0; i < CLASS_ORDER.length; i++) { const to = LIMIT[CLASS_ORDER[i]]; if (w <= to) return ((i + (w - from) / (to - from)) / CLASS_ORDER.length) * 100; from = to; } return 100; }

/** What his points depend on. As long as he has not spent any himself, they are spent again for the new body: nobody wants to be told off for making a man two centimetres taller. */
const BODY = ['height', 'ape', 'weight'] as const, untouched = (s: CustomSpec): boolean => { const o = spendFor(s); return SKILLS.every((k) => o[k] === s[k]); };
const PAGE_FIELDS = PAGES as unknown as Record<string, readonly string[]>;

export function creatorScreen(first: CustomSpec, isNew: boolean, act: CreatorActions): Screen {
  let s: CustomSpec = { ...first }, saved = encodeCustom(first), at = 0, lastKey = '', lastAt = 0, view: StudioView | null = null, over = false, page = 0; const past: CustomSpec[] = [], ahead: CustomSpec[] = [];
  const stage = h('div', { class: 'studio', role: 'img', 'aria-label': 'Your fighter' }), bar = h('div', { class: 'pull' }), wait = h('div', { class: 'wait', role: 'status' }, bar), panel = h('div', { class: 'panel', role: 'tabpanel' }), title = h('h1', {}), verdict = h('p', { class: 'verdictline', role: 'status' });
  let controls: Control[] = [], owed = 0, lastDraw = -1e9;
  const set = (p: Partial<CustomSpec>, key: string): void => {
    const n = { ...s, ...p }; if (BODY.some((k) => n[k] !== s[k]) && untouched(s)) Object.assign(n, spendFor(n)); if ((Object.keys(p) as (keyof CustomSpec)[]).every((k) => n[k] === s[k])) return; const now = performance.now(); if (key !== lastKey || now - lastAt > 900) { past.push(s); if (past.length > 200) past.shift(); } lastKey = key; lastAt = now; ahead.length = 0; s = n; changed();
  };
  const bench: Bench = { get: () => s, set };
  const jump = (to: CustomSpec): void => { past.push(s); ahead.length = 0; lastKey = ''; s = { ...to }; changed(); };
  // ---- the tape: what he is on the scales, always in sight
  const pointer = h('b', {}), ruler = h('div', { class: 'classes', 'aria-hidden': 'true' }, CLASS_ORDER.map((c) => h('span', {}, WEIGHT_CLASSES[c].name)), pointer), numbers = h('p', { class: 'num weigh' }), undo = button('Undo', () => { const p = past.pop(); if (!p) return; ahead.push(s); s = p; lastKey = ''; changed(); }, { class: 'plain' }), redo = button('Redo', () => { const p = ahead.pop(); if (!p) return; past.push(s); s = p; lastKey = ''; changed(); }, { class: 'plain' }), keep = (): boolean => { if (!act.save(s)) return false; saved = encodeCustom(s); isNew = false; go.hidden = false; return true; }, save = button('Save', keep, { class: 'main' }), go = button('Fight', () => act.fight(), { hidden: isNew }), card = h('div', { class: 'sheetcard' });
  let drawn = 0;
  const changed = (): void => {
    for (const c of controls) c.sync(); if (!drawn) drawn = requestAnimationFrame(() => { drawn = 0; view?.show(s); });
    const c = classOf(s), wc = WEIGHT_CLASSES[c], wrong = checkCustom(s); title.textContent = `${s.first} ${s.last}`.trim() || 'No name'; numbers.textContent = `${cmText(s.height)}   reach ${inchText(s.height + s.ape)}   ${kgText(s.weight)}`; pointer.style.left = `${onRuler(s.weight).toFixed(1)}%`; [...ruler.children].forEach((e, i) => e.classList.toggle('on', CLASS_ORDER[i] === c));
    // A button that has nothing left to do cannot keep the focus: it goes to its neighbour instead of nowhere.
    const on = document.activeElement; undo.disabled = !past.length; redo.disabled = !ahead.length; if ((on === undo || on === redo) && (on as HTMLButtonElement).disabled) (on === undo && !redo.disabled ? redo : on === redo && !undo.disabled ? undo : tabs[at + 1]).focus();
    save.disabled = wrong !== null; go.hidden = isNew || wrong !== null || encodeCustom(s) !== saved; verdict.classList.toggle('bad', wrong !== null); const over = spentOf(s) - budgetOf(s), extra = wrong === 'over-budget' ? button('Auto spend', () => set(spendFor(s) as Partial<CustomSpec>, 'even'), { class: 'plain' }) : null; verdict.replaceChildren(wrong === 'over-budget' ? `${over} skill point${over === 1 ? '' : 's'} too many` : wrong ? CUSTOM_TEXT[wrong] : over < -8 ? `${wc.name}, ${-over} skill points left` : wc.name, ...(extra ? [' ', extra] : []));
    putFighter(DRAFT, buildDef(s)); if (page === SECTIONS.length) card.replaceChildren(rulers(DRAFT));
  };
  // ---- pages
  const tabs = [h('button', { type: 'button', role: 'tab', class: 'tab', on: { click: () => open(-1) } }, 'Name'), ...SECTIONS.map((x, i) => h('button', { type: 'button', role: 'tab', class: 'tab', data: i ? {} : { first: 1 }, on: { click: () => open(i) } }, x.name))], more = h('div', { class: 'row pagefoot' });
  const nameCard = (): HTMLElement[] => {
    const RULE = '', rule = h('p', { class: 'soft', role: 'status' }, RULE);
    const fields = TEXTS.filter((k) => !SEWN.includes(k)).map((k) => { const i = h('input', { class: 'input', id: `n-${k}`, maxlength: LONGEST[k], autocomplete: 'off', spellcheck: 'false', value: s[k] }); const typed = (): void => { const raw = i.value, t = cleanText(raw, k); if (t !== raw) { const c = cleanText(raw.slice(0, i.selectionStart ?? raw.length), k).length, gone = leftOut(raw); i.value = t; i.setSelectionRange(c, c); rule.textContent = gone ? 'Latin letters only' : RULE; } set({ [k]: t.trim() } as Partial<CustomSpec>, k); };
      // A letter that is still being put together (Vietnamese, Korean, a Mac's held key) is left alone until it is done.
      i.addEventListener('input', (e) => { if (!(e as InputEvent).isComposing) typed(); }); i.addEventListener('compositionend', typed); i.addEventListener('focus', () => { rule.textContent = RULE; }); controls.push({ el: i, sync: () => { if (document.activeElement !== i && i.value !== s[k]) i.value = s[k]; } }); return h('div', { class: 'field' }, h('label', { for: `n-${k}` }, FIELD_NAME[k]!), i); });
    return [...fields, rule, card];
  };
  const look = (f: StudioFocus): void => { view?.focus(f); mark(f); };
  const open = (i: number): void => {
    at = i; page = i < 0 ? SECTIONS.length : i; tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i + 1)); t.classList.toggle('on', k === i + 1); }); controls = []; panel.scrollTop = 0;
    if (i < 0) { panel.replaceChildren(...nameCard()); more.replaceChildren(); view?.relax(true); look('body'); } else { const x = SECTIONS[i], p = x.build(bench, look, (m) => view?.play(m)); controls = p.controls; panel.replaceChildren(...p.el); more.replaceChildren(...(x.page ? [button(`Random ${x.name.toLowerCase()}`, () => jump(shuffle(s, x.page!)), { class: 'plain' }), button('Reset this page', () => { const o = { ...s }, was = first as unknown as Record<string, number>; for (const k of Object.keys(RANGE)) if (pageHas(x.id, k)) (o as unknown as Record<string, number>)[k] = was[k]; if (x.id === 'gear') for (const k of SEWN) o[k] = first[k]; jump(settle(o)); }, { class: 'plain' })] : [])); view?.relax(x.relax); look(x.focus); }
    changed();
  };
  const pageHas = (id: string, k: string): boolean => (PAGE_FIELDS[id] ?? []).includes(k);
  // ---- views and moves under his feet
  const eyes = FOCI.map(([f, n]) => button(n, () => look(f), { data: { f } })), mark = (f: StudioFocus): void => eyes.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === f))), moves = MOVES.map(([m, n]) => button(n, () => { if (m !== 'intro' && m !== 'win') look('body'); view?.play(m); }));
  // ---- leaving with something unsaved
  const ask = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Not saved', hidden: true }); const dirty = (): boolean => encodeCustom(s) !== saved || (isNew && past.length > 0), behind = (on: boolean): void => { for (const e of el.children) if (e !== ask) (e as HTMLElement).inert = on; }; const leave = (): void => { if (!dirty()) { act.back(); return; } const stay = button('Keep editing', () => { ask.hidden = true; behind(false); el.querySelector<HTMLElement>('[data-back]')?.focus(); }, { class: 'main', data: { back: 1 } }); ask.replaceChildren(h('div', { class: 'box' }, h('h1', {}, 'Not saved'), h('div', { class: 'stack' }, stay, ...(checkCustom(s) ? [] : [button('Save and leave', () => { if (keep()) act.back(); else stay.click(); })]), button('Leave without saving', act.back)))); ask.hidden = false; behind(true); stay.focus(); };
  const el = h('main', { class: 'screen creator' }, stage, wait, h('header', { class: 'bar ctop' }, button('Back', leave, { class: 'back', data: { back: 1 } }), title, h('div', { class: 'row' }, undo, redo, button('Random', () => { const n = randomSpec(Math.random, classOf(s)); jump({ ...n, first: s.first === 'New' ? n.first : s.first, last: s.last === 'Fighter' ? n.last : s.last, nick: s.nick || n.nick, from: s.from || n.from }); }, { class: 'plain' }), go, save)),
    h('nav', { class: 'tabs', role: 'tablist', 'aria-label': 'What to change' }, tabs), h('section', { class: 'bench' }, panel, more), h('div', { class: 'under3d' }, h('div', { class: 'pick', role: 'group', 'aria-label': 'Look at' }, eyes), h('div', { class: 'moves', role: 'group', 'aria-label': 'Show me' }, moves)), h('footer', { class: 'scales' }, h('div', {}, numbers, verdict), ruler), ask);
  // ---- the usual keys, and a word before the tab is closed over somebody unsaved
  el.addEventListener('keydown', (e) => { if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.target as HTMLElement).matches('.input') || !ask.hidden) return; const k = e.key.toLowerCase(), b = k === 'z' ? (e.shiftKey ? redo : undo) : k === 'y' ? redo : k === 's' ? save : null; if (!b) return; e.preventDefault(); if (!b.disabled) b.click(); });
  const closing = (e: BeforeUnloadEvent): void => { if (dirty()) e.preventDefault(); }; addEventListener('beforeunload', closing);
  // ---- turning and coming closer
  let held: number | null = null, hx = 0, hy = 0; stage.addEventListener('pointerdown', (e) => { held = e.pointerId; hx = e.clientX; hy = e.clientY; stage.setPointerCapture(e.pointerId); }); stage.addEventListener('pointermove', (e) => { if (held !== e.pointerId) return; view?.turn((e.clientX - hx) * 0.0085, (e.clientY - hy) * 0.005); hx = e.clientX; hy = e.clientY; }); const drop = (): void => { held = null; }; stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);
  stage.addEventListener('wheel', (e) => { e.preventDefault(); const r = stage.getBoundingClientRect(), f = Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0035); view?.zoom(f, f < 1 ? 0.9 * (0.5 - (e.clientY - r.top) / r.height) : 0); }, { passive: false }); stage.addEventListener('dblclick', () => look('body'));
  // A picture can be lost: the driver stops, a file does not arrive. It comes back by itself, and only after that is somebody asked.
  let tries = 0, failed = false; const fit = (): void => { const r = stage.getBoundingClientRect(); if (view && r.width > 0) view.place(r.left, r.top, r.width, r.height); };
  const begin = (): void => { failed = false; wait.hidden = false; wait.replaceChildren(bar); act.studio().then((v) => { if (over) return; view = v; v.fail = fail; fit(); v.relax(SECTIONS[Math.max(0, at)].relax); v.focus('body'); v.show(s); el.classList.add('drawn'); }, fail); };
  const fail = (e: unknown): void => { if (over) return; console.warn('creator picture', e); view = null; el.classList.remove('drawn'); if (++tries < 4) { setTimeout(() => { if (!over) begin(); }, 900 * tries); return; } failed = true; wait.hidden = false; wait.replaceChildren('No picture', button('Try again', () => { tries = 0; begin(); })); };
  return {
    el,
    enter() { open(0); begin(); }, lost: () => fail('the driver stopped the picture'),
    frame: (n, dt) => { if (!view) return; owed += dt; if (n - lastDraw < act.gap) return; lastDraw = n; view.frame(owed); owed = 0; stage.classList.toggle('working', view.working); if (!wait.hidden && !failed) { bar.style.setProperty('--len', String(Math.round(Math.min(1, view.progress) * 100))); if (view.ready && !view.working) { wait.hidden = true; stage.classList.add('there'); tries = 0; } } },
    nav(n) { if (n !== 'tabPrev' && n !== 'tabNext') return false; const k = (at + 1 + (n === 'tabNext' ? 1 : -1) + tabs.length) % tabs.length; open(k - 1); tabs[k].focus(); return true; },
    turn(dx) { view?.turn(dx, 0); },
    resize: fit, dispose() { removeEventListener('beforeunload', closing); over = true; cancelAnimationFrame(drawn); view = null; },
  } as Screen & { lost(): void };
}
