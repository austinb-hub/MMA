import type { Screen } from '../../app/screen';
import { ROSTER, WEIGHT_CLASSES, fightersIn } from '../../data/roster';
import { WeightClass } from '../../shared/ids';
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
  let builtFor: WeightClass | null = null;
  const top = h('div', { class: 'top' }), corners = h('div'), bar = h('div', { class: 'tiles', role: 'group', 'aria-label': 'Fighters' }), foot = h('div', { class: 'foot2 row' });
  root.append(mat(), stage, top, corners, h('div', { style: 'grid-row:3;z-index:2' }, bar, h('div', { class: 'under' }, more, foot)));

  const buildTiles = (): void => {
    tiles.clear();
    bar.replaceChildren(...fightersIn(model.weightClass).map((i) => {
      const f = ROSTER[i];
      const t = h('button', { type: 'button', class: 'tile', style: `--main:${f.look.shorts.main};--trim:${f.look.shorts.trim}`, 'aria-label': `${f.first} ${f.last}, ${f.style.archetype}`,
        on: {
          // Focus alone previews a fighter. Enter on him confirms; a mouse has the button for that, and people click twice.
          click: (e) => { if (model.active === null) return; if (model.picks[model.active] !== i) act.choose(i); else if (e.detail === 0) act.confirm(); },
          focus: () => { if (model.active !== null && model.picks[model.active] !== i) act.choose(i); },
        } },
        h('span', { class: 'trunks' }), h('span', { class: 'body' }, h('strong', {}, f.last), h('span', {}, f.style.archetype)), h('span', { class: 'marks' }));
      tiles.set(i, t); return t;
    }));
    builtFor = model.weightClass;
  };
  const onTop = redrawer(), onCorners = redrawer(), onTiles = redrawer(), onFoot = redrawer();
  const draw = (): void => {
    onTop(JSON.stringify([model.heading, model.weightClass, model.canChangeWeight, model.back]), () => {
      const wc = WEIGHT_CLASSES[model.weightClass];
      top.replaceChildren(h('div', { class: 'row', style: 'gap:1.5rem;align-items:baseline' }, button(model.back, act.back, { class: 'plain', data: { back: 1 } }), h('h1', {}, model.heading)),
        model.canChangeWeight
          ? pick('Weight class', WEIGHT_CLASSES.map((w) => [w.id, `${w.name}, ${w.limit}`] as const), model.weightClass, act.weight)
          : h('p', { style: 'font-weight:620' }, `${wc.name}, ${wc.limit}`));
    });
    onCorners(JSON.stringify([model.picks, model.empty]), () => corners.replaceChildren(cornerPanel('blue', model.picks[0], model.empty[0]), cornerPanel('red', model.picks[1], model.empty[1])));
    if (builtFor !== model.weightClass) buildTiles();
    onTiles(JSON.stringify([model.weightClass, model.picks, model.active, model.who]), () => {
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
    enter() { preview.attach(stage); draw(); const p = model.active === null ? null : model.picks[model.active]; (p === null ? undefined : tiles.get(p))?.focus({ preventScroll: true }); },
    update(m) {
      // Copied, because callers keep editing the object they pass in.
      const mine = (x: SelectModel): number | null => (x.active === null ? null : x.picks[x.active]), turn = m.active !== model.active || (mine(model) === null && mine(m) !== null); model = { ...m, picks: [...m.picks] }; draw();
      if (turn && m.active !== null) { const p = m.picks[m.active]; (p === null ? [...tiles.values()][0] : tiles.get(p))?.focus({ preventScroll: true }); }
    },
    nav(n) {
      if (n !== 'tabPrev' && n !== 'tabNext') return false;
      if (model.canChangeWeight) act.weight(model.weightClass === WeightClass.Lightweight ? WeightClass.Heavyweight : WeightClass.Lightweight);
      return true;
    },
    frame: (_n, dt) => preview.frame(dt),
    resize: () => preview.fit(),
  };
}
