/** Choosing: the two men stand on the mat, the lists lie beside them. Against the computer, in the gym, and online with whoever is on the other end. */
import type { Screen } from '../../app/screen';
import type { Own } from '../../app/stable';
import { ROSTER, WEIGHT_CLASSES, fightersIn } from '../../data/roster';
import { CLASS_ORDER } from '../../shared/custom';
import type { WeightClass } from '../../shared/ids';
import { button, h, redrawer, type Child } from '../dom';

export interface Side { /** Over the list. */ who: string; pick: number | null; /** This player chooses here. */ mine: boolean; /** Has said that he is ready. */ ready?: boolean; /** Two at one screen: the button by which he says so. */ press?: () => HTMLElement }
export interface Setting { label: string; options: readonly (readonly [number, string])[]; value: number; /** Width of one field, 0: as wide as its words. */ wide: number; change(v: number): void }
export interface SelectModel {
  weightClass: WeightClass; /** May be changed by this player. */ weights: boolean; /** Choosing somebody of one's own from another class changes it. */ follows?: boolean;
  /** Blue, red. Null: nobody is there yet, and the room's code is. */ sides: [Side | null, Side | null];
  own: readonly Own[]; settings: Setting[]; /** The settings are somebody else's to change. */ fixed?: boolean;
  /** What is written in the middle. Null: nothing to do there. */ go: { text: string; colour: 'red' | 'blue' | 'ink'; off?: boolean } | null;
  /** Two at one screen, before they have chosen what to play with: what stands in each corner, and a key that changes with it. */ join?: { key: string; card(i: 0 | 1): Child };
  room?: { code: string; url: string; busy: boolean }; name?: string;
}
export interface SelectActions { weight(w: WeightClass): void; choose(slot: 0 | 1, index: number): void; go(): void; back(): void; make?(): void; code?(c: string): void; name?(n: string): void }
export interface SelectScreen extends Screen { update(m: SelectModel): void }

/** One man's list. Rows stay the same elements while the choice moves, so the chosen one can open. */
function roll(slot: 0 | 1, act: SelectActions): { el: HTMLElement; draw(s: Side, m: SelectModel): void } {
  const head = h('h2', {}), men = h('div', { class: 'men', role: 'group' }), more = h('div', {}), el = h('section', { class: `roll ${slot ? 'red' : 'blue'}` }, head, men, more); let mine = false, listed = redrawer(), rows = new Map<number, HTMLElement>(), first = true, key = '';
  const draw = (s: Side, m: SelectModel): void => {
    head.textContent = s.who; men.setAttribute('aria-label', s.who); const own = new Map(m.own.map((o) => [o.index, o])); if (first && s.mine && s.pick !== null) { mine = own.has(s.pick); first = false; }
    if (key !== '' && key !== String(m.weightClass) && s.pick !== null) mine = own.has(s.pick); key = String(m.weightClass);
    const fits = (o: Own): boolean => !o.wrong && o.def.weightClass === m.weightClass, all = !s.mine ? (s.pick === null ? [] : [s.pick]) : mine ? [...m.own.filter(fits), ...m.own.filter((o) => !fits(o))].map((o) => o.index) : fightersIn(m.weightClass);
    if (s.press && s.pick !== null) mine = own.has(s.pick); // he goes through both lists with one button
    listed(JSON.stringify([!!s.press, !!s.press && !!s.ready, s.mine, m.follows, mine, m.weightClass, all.map((i) => ROSTER[i].id), m.own.map((o) => o.code)]), () => {
      const had = men.contains(document.activeElement); rows = new Map(all.map((i) => {
        const f = ROSTER[i], o = own.get(i), other = s.mine && o && !fits(o), no = other && (!!o.wrong || !m.follows), name = `${f.last || f.first}${o?.tag ?? ''}`, under = other ? (o.wrong ? 'Needs editing' : WEIGHT_CLASSES[f.weightClass].name) : f.style.archetype;
        const inner = [h('span', { class: name.length > 11 ? 'long' : '' }, name), h('small', {}, under)]; return [i, s.mine ? h('button', { type: 'button', class: `man ${other ? 'no' : ''}`, disabled: no, data: { out: no ? 1 : 0 }, 'aria-label': `${name}, ${under}`, on: { click: () => act.choose(slot, i) } }, inner) : h('div', { class: 'man' }, inner)];
      })); men.replaceChildren(...rows.values()); if (had) men.querySelector<HTMLElement>('button')?.focus();
      more.replaceChildren(...(s.press ? [h('p', { class: 'press2' }, s.press(), s.ready ? 'Change' : 'Ready')] : !s.mine ? [] : mine ? [button('All fighters', () => { mine = false; draw(s, last); men.querySelector<HTMLElement>('button')?.focus(); }, { class: 'man turn' })] : m.own.length ? [button('My fighters', () => { mine = true; draw(s, last); men.querySelector<HTMLElement>('button:not([disabled])')?.focus(); }, { class: 'man turn' })] : act.make ? [button('Create fighter', act.make, { class: 'man turn' })] : []));
    });
    last = m; for (const [i, e] of rows) { const on = i === s.pick; e.classList.toggle('on', on); if (s.mine) { e.setAttribute('aria-pressed', String(on)); (e as HTMLButtonElement).disabled = !!s.ready && !on || e.dataset.out === '1'; } }
    el.classList.toggle('ready', !!s.ready);
  };
  let last: SelectModel; return { el, draw: (s, m) => { last = m; draw(s, m); } };
}

export function selectScreen(first: SelectModel, act: SelectActions): SelectScreen {
  let m = first; const lists = [roll(0, act), roll(1, act)] as const, places = [h('div', { class: 'place blue' }), h('div', { class: 'place red' })], mid = h('div', { class: 'middle' }), row = h('div', { class: 'front' }), classes = h('nav', { class: 'weights', 'aria-label': 'Weight class' }), name = h('input', { class: 'yourname', maxlength: 18, autocomplete: 'nickname', spellcheck: 'false', placeholder: 'Your name', 'aria-label': 'Your name' });
  name.addEventListener('change', () => act.name?.(name.value.trim())); name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); name.blur(); } });
  // ---- the room's code, or somebody else's typed in its place
  let typing = false, moved = false; const shown = redrawer();
  const room = (slot: number): HTMLElement => {
    const r = m.room!; if (!typing) return h('section', { class: `roll room ${slot ? 'red' : 'blue'}` }, h('h2', {}, 'Room code'), h('p', { class: `roomcode ${r.busy ? 'busy' : ''}`, data: { url: r.url } }, r.code || '·····'), button('Enter a code', () => { typing = true; draw(); places[slot].querySelector('input')?.focus(); }, { class: 'line' }));
    const i = h('input', { class: 'code', id: 'code', maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Room code' }), go = (): void => { if (i.value.length === 5) act.code?.(i.value); else i.focus(); };
    i.addEventListener('input', () => { i.value = i.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); if (i.value.length === 5) go(); }); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    return h('section', { class: `roll room ${slot ? 'red' : 'blue'}` }, h('h2', {}, 'Enter a code'), i, button('Cancel', () => { typing = false; draw(); places[slot].querySelector<HTMLElement>('button')?.focus(); }, { class: 'line', data: { back: 1 } }));
  };
  const onClasses = redrawer(), onMid = redrawer(), onRow = redrawer(), keep = (box: HTMLElement, f: () => void): void => { const a = document.activeElement, k = box.contains(a) ? (a as HTMLElement).dataset.k : undefined; f(); if (k !== undefined) (box.querySelector<HTMLElement>(`[data-k="${k}"]:not([disabled])`) ?? box.querySelector<HTMLElement>('button:not([disabled])'))?.focus(); };
  const draw = (): void => {
    m.sides.forEach((s, i) => { if (s) { if (lists[i].el.parentElement !== places[i]) places[i].replaceChildren(lists[i].el); lists[i].draw(s, m); } });
    const cards = m.join; if (cards) { shown(`join${cards.key}`, () => ([0, 1] as const).forEach((i) => places[i].replaceChildren(h('section', { class: `roll seat ${i ? 'red' : 'blue'}` }, h('h2', {}, `Player ${i + 1}`), cards.card(i))))); }
    const none = cards ? -1 : m.sides.findIndex((s) => !s); if (!cards) shown(none < 0 || !m.room ? 'none' : `${none}${typing}${m.room.code}${m.room.busy}`, () => { if (none >= 0) places[none].replaceChildren(m.room ? room(none) : ''); else typing = false; });
    onClasses(JSON.stringify([m.weightClass, m.weights]), () => keep(classes, () => classes.replaceChildren(...CLASS_ORDER.map((c) => h('button', { type: 'button', data: { k: c }, 'aria-pressed': String(c === m.weightClass), disabled: !m.weights, on: { click: () => { if (c !== m.weightClass) act.weight(c); } } }, WEIGHT_CLASSES[c].name)))));
    onMid(JSON.stringify(m.go), () => { const g = m.go; keep(mid, () => mid.replaceChildren(...(g ? [h('button', { type: 'button', class: `go ${g.colour} ${g.text.length > 7 ? 'two' : ''}`, disabled: !!g.off, data: { k: 'go', first: 1 }, on: { click: act.go } }, g.text)] : []))); /* what he came for, unless he has gone somewhere himself */ if (g && !g.off && !moved && (document.activeElement === document.body || document.activeElement?.matches('.back'))) mid.querySelector('button')?.focus({ preventScroll: true }); });
    onRow(JSON.stringify([m.settings.map((s) => [s.label, s.value]), m.fixed]), () => keep(row, () => row.replaceChildren(...m.settings.map((s) => h('div', { class: 'set', role: 'group', 'aria-label': s.label }, h('span', {}, s.label), h('div', {}, s.options.map(([v, t]) => h('button', { type: 'button', style: s.wide ? `--w:${s.wide}px` : 'padding:0 30px', data: { k: `${s.label}${v}` }, 'aria-pressed': String(v === s.value), disabled: !!m.fixed, on: { click: () => s.change(v) } }, t))))))));
    if (m.name !== undefined && document.activeElement !== name) name.value = m.name;
  };
  draw();
  return { shot: 'face', update(n) { m = n; draw(); },
    // Enter on whoever is chosen already means: him.
    nav(n, repeat) { moved = true; const e = document.activeElement; if (n === 'confirm' && !repeat && e instanceof HTMLElement && e.matches('.man.on')) { act.go(); return true; }
      if (n !== 'tabPrev' && n !== 'tabNext') return false; if (m.weights && !(e instanceof HTMLInputElement)) { const k = CLASS_ORDER.length, i = CLASS_ORDER.indexOf(m.weightClass); act.weight(CLASS_ORDER[(i + (n === 'tabNext' ? 1 : -1) + k) % k]); } return true; },
    el: h('main', { class: 'screen select' }, h('header', { class: 'bar' }, button('Back', act.back, { class: 'back', data: { back: 1 } }), classes, act.name && name), h('div', { class: 'floor' }, places, mid, row)) };
}
