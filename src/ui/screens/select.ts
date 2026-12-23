import type { Screen } from '../../app/screen';
import { ROSTER, WEIGHT_CLASSES, fightersIn } from '../../data/roster';
import type { Own } from '../../app/stable';
import { CLASS_ORDER } from '../../shared/custom';
import type { WeightClass } from '../../shared/ids';
import { button, h, redrawer } from '../dom';
import { cornerPanel, mat, pick } from '../parts';
import type { PreviewHost } from '../previewHost';

export interface SelectModel {
  weightClass: WeightClass;
  /** Roster index per corner, null while undecided. */
  picks: [number | null, number | null];
  /** Which corner this player is choosing for right now; null when waiting for the other player. */
  active: 0 | 1 | null;
  /** Name shown on tiles for each side. */
  who: [string, string];
  /** What an empty corner says. */
  empty: [string, string];
  heading: string;
  canChangeWeight: boolean;
  /** Fighters made in this browser. Whoever does not make this weight is shown all the same, with the reason. */
  own?: readonly Own[];
  /** Label of the confirm button; null disables it. */
  confirm: string | null;
  status?: string;
  back: string;
}
export interface SelectActions { weight(w: WeightClass): void; choose(index: number): void; confirm(): void; back(): void }

export interface SelectScreen extends Screen { update(m: SelectModel): void }
/** `more`: other things to decide on the same screen. */
export function selectScreen(first: SelectModel, act: SelectActions, preview: PreviewHost, more?: HTMLElement): SelectScreen {
  let model = { ...first };
  const stage = h('div', { class: 'stage' }), root = h('main', { class: 'screen select' });
  const tiles = new Map<number, HTMLButtonElement>();
  let builtFor = ''; const roll = (): string => JSON.stringify([model.weightClass, model.own?.map((o) => o.code)]);
  const top = h('div', { class: 'top' }), corners = h('div'), strip = h('div', { class: 'strip' }), bar = h('div', { class: 'tiles', role: 'group', 'aria-label': 'Fighters' }), foot = h('div', { class: 'foot2 row' });
  root.append(mat(), stage, top, corners, h('div', { style: 'grid-row:3;z-index:2' }, strip, h('div', { class: 'under' }, more, foot)));

  const buildTiles = (): void => {
    tiles.clear();
    const own = model.own ?? [], tag = new Map(own.map((o) => [o.index, o.tag])), out = new Map(own.filter((o) => o.wrong !== null || o.def.weightClass !== model.weightClass).map((o) => [o.index, o.wrong ? 'Has to be changed first' : `Fights at ${WEIGHT_CLASSES[o.def.weightClass].name.toLowerCase()}`])), /* his own come first: behind the four of the game they would be off the screen */ men = [...own.filter((o) => !out.has(o.index)).map((o) => o.index), ...fightersIn(model.weightClass), ...out.keys()];
    const alike = (f: { last: string }): boolean => men.filter((i) => ROSTER[i].last === f.last).length > 1; // brothers: with the first letter of the other name
    bar.classList.toggle('many', men.length > 4); bar.scrollLeft = 0; bar.replaceChildren(...men.map((i) => {
      const f = ROSTER[i], no = out.get(i);
      const t = h('button', { type: 'button', class: `tile ${no ? 'out' : ''}`, disabled: !!no, title: no ? `${no}. This is ${WEIGHT_CLASSES[model.weightClass].name.toLowerCase()}.` : undefined, style: `--main:${f.look.shorts.main};--trim:${f.look.shorts.trim}`, 'aria-label': `${f.first} ${f.last}${tag.get(i) ?? ''}, ${no ?? f.style.archetype}`,
        on: {
          // Focus alone previews a fighter. Enter on him confirms; a mouse has the button for that, and people click twice.
          click: (e) => { if (model.active === null) return; if (model.picks[model.active] !== i) act.choose(i); else if (e.detail === 0) act.confirm(); },
          focus: () => { if (model.active !== null && model.picks[model.active] !== i) act.choose(i); },
        } },
        h('span', { class: 'trunks' }), h('span', { class: 'body' }, h('strong', {}, alike(f) && f.first ? `${[...f.first][0]}. ` : '', f.last, tag.get(i)), h('span', {}, no ?? f.style.archetype)), h('span', { class: 'marks' }));
      if (!no) tiles.set(i, t); return t;
    }));
    builtFor = roll(); requestAnimationFrame(edges);
  };
  // More fighters than fit: the ends fade out and carry an arrow, a wheel moves the row, and nobody is left half cut off.
  const step = (d: number): void => { bar.scrollBy({ left: d * Math.max(200, bar.clientWidth * 0.8), behavior: document.documentElement.classList.contains('calm') ? 'auto' : 'smooth' }); }, arrow = (d: -1 | 1): HTMLButtonElement => h('button', { type: 'button', class: `slip ${d < 0 ? 'back' : 'on'}`, tabindex: -1, 'aria-hidden': 'true', title: 'More fighters', hidden: true, on: { click: () => step(d) } }, d < 0 ? '‹' : '›'), back = arrow(-1), on = arrow(1);
  const edges = (): void => { back.hidden = bar.scrollLeft < 4; on.hidden = bar.scrollLeft > bar.scrollWidth - bar.clientWidth - 4; };
  bar.addEventListener('scroll', edges, { passive: true }); bar.addEventListener('wheel', (e) => { if (bar.scrollWidth <= bar.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; e.preventDefault(); bar.scrollLeft += e.deltaY; }, { passive: false }); strip.append(bar, back, on);
  const show = (i: number): void => tiles.get(i)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  const onTop = redrawer(), onCorners = redrawer(), onTiles = redrawer(), onFoot = redrawer();
  const draw = (): void => {
    onTop(JSON.stringify([model.heading, model.weightClass, model.canChangeWeight, model.back]), () => {
      const wc = WEIGHT_CLASSES[model.weightClass];
      top.replaceChildren(h('div', { class: 'row', style: 'gap:1.5rem;align-items:baseline' }, button(model.back, act.back, { class: 'plain', data: { back: 1 } }), h('h1', {}, model.heading)),
        model.canChangeWeight
          ? pick('Weight class', CLASS_ORDER.map((c) => [c, WEIGHT_CLASSES[c].name] as const), model.weightClass, act.weight)
          : h('p', { style: 'font-weight:620' }, `${wc.name}, ${wc.limit}`));
    });
    const tagOf = (i: number | null): string => model.own?.find((o) => o.index === i)?.tag ?? ''; onCorners(JSON.stringify([model.picks, model.empty, model.own?.map((o) => o.code)]), () => corners.replaceChildren(cornerPanel('blue', model.picks[0], model.empty[0], tagOf(model.picks[0])), cornerPanel('red', model.picks[1], model.empty[1], tagOf(model.picks[1]))));
    if (builtFor !== roll()) buildTiles();
    onTiles(JSON.stringify([builtFor, model.picks, model.active, model.who]), () => {
      for (const [i, t] of tiles) {
        t.querySelector('.marks')!.replaceChildren(...([0, 1] as const).filter((c) => model.picks[c] === i).map((c) => h('em', { class: c ? 'red' : 'blue' }, model.who[c])));
        t.setAttribute('aria-pressed', String(model.active !== null && model.picks[model.active] === i));
        t.disabled = model.active === null;
      }
    });
    onFoot(JSON.stringify([model.status, model.confirm]), () => {
      const had = foot.contains(document.activeElement);
      foot.replaceChildren(h('p', { class: 'soft', role: 'status' }, model.status ?? ''), button(model.confirm ?? 'Waiting', act.confirm, { class: 'main', disabled: model.confirm === null, data: { confirm: 1 } }));
      if (had || model.active === null) foot.querySelector<HTMLElement>('button')?.focus();
    });
    preview.show(0, model.picks[0]); preview.show(1, model.picks[1]);
  };
  return {
    el: root,
    enter() { preview.attach(stage); draw(); const p = model.active === null ? null : model.picks[model.active]; (p === null ? undefined : tiles.get(p))?.focus({ preventScroll: true }); if (p !== null) show(p); },
    update(m) {
      // Copied, because callers keep editing the object they pass in.
      const mine = (x: SelectModel): number | null => (x.active === null ? null : x.picks[x.active]), turn = m.active !== model.active || (mine(model) === null && mine(m) !== null); model = { ...m, picks: [...m.picks] }; draw();
      if (turn && m.active !== null) { const p = m.picks[m.active]; (p === null ? [...tiles.values()][0] : tiles.get(p))?.focus({ preventScroll: true }); if (p !== null) show(p); }
    },
    nav(n) {
      if (n !== 'tabPrev' && n !== 'tabNext') return false;
      if (model.canChangeWeight) act.weight(CLASS_ORDER[(CLASS_ORDER.indexOf(model.weightClass) + (n === 'tabNext' ? 1 : CLASS_ORDER.length - 1)) % CLASS_ORDER.length]);
      return true;
    },
    frame: (_n, dt) => preview.frame(dt),
    resize: () => { preview.fit(); edges(); },
  };
}
