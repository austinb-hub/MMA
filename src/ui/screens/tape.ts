import type { Screen } from '../../app/screen';
import { ROSTER, WEIGHT_CLASSES } from '../../data/roster';
import { Stance, WeightClass } from '../../shared/ids';
import type { FighterDef } from '../../shared/fighter';
import { button, fitType, h, redrawer } from '../dom';
import { mat } from '../parts';
import { ratings } from '../ratings';
import { lengthText, reachText, weightText } from '../text';
import type { PreviewHost } from '../previewHost';

export interface TapeModel {
  fighters: [number, number]; rounds: number; roundSeconds: number; units: 'metric' | 'imperial';
  confirm: string | null; status: string; back: string; tags?: [string, string];
}
export interface TapeScreen extends Screen { update(m: Partial<TapeModel>): void }

/** What the measurements mean once they are standing in front of each other. */
export function readMatchup(a: number, b: number, units: 'metric' | 'imperial'): string[] {
  const fa = ROSTER[a], fb = ROSTER[b], out: string[] = [];
  const reach = Math.round((fa.physique.reachM - fb.physique.reachM) * 100);
  const [long, short] = reach >= 0 ? [fa, fb] : [fb, fa];
  if (Math.abs(reach) >= 5) out.push(`${long.last} can touch from ${units === 'metric' ? `${Math.abs(reach)} cm` : `${Math.round(Math.abs(reach) / 2.54)} inches`} further out. ${short.last} has to get inside or get it to the floor.`);
  if (fa.stance !== fb.stance) { const s = fa.stance === Stance.Southpaw ? fa : fb, o = s === fa ? fb : fa; out.push(`${s.last} is a southpaw against ${o.last}'s orthodox stance: lead feet clash, and the rear hand and rear kick are open.`); }
  const ra = ratings(a), rb = ratings(b);
  const gap = (atk: string, def: string, x: typeof ra, y: typeof rb): number => x.find((r) => r.phase.id === atk)!.value - y.find((r) => r.phase.id === def)!.value;
  const lines: [number, string][] = [];
  for (const [f, o, x, y] of [[fa, fb, ra, rb], [fb, fa, rb, ra]] as [FighterDef, FighterDef, typeof ra, typeof rb][]) {
    lines.push([gap('wrestling', 'tdd', x, y), `${f.last}'s takedowns are ahead of ${o.last}'s defence.`]);
    lines.push([gap('hands', 'defence', x, y), `${f.last}'s hands should find ${o.last}.`]);
    lines.push([gap('subs', 'ground', x, y) * 0.8, `On the floor, ${o.last} has to respect ${f.last}'s submissions.`]);
    lines.push([gap('engine', 'engine', x, y) * 0.7, `The longer it goes, the more it suits ${f.last}.`]);
    lines.push([gap('clinch', 'clinch', x, y) * 0.7, `${f.last} wants the clinch more than ${o.last} does.`]);
  }
  lines.sort((p, q) => q[0] - p[0]);
  for (const [g, t] of lines) if (g > 8 && out.length < 3) out.push(t);
  return out.length ? out : ['Very little between them on paper.'];
}

export function tapeScreen(first: TapeModel, act: { confirm(): void; back(): void }, preview: PreviewHost): TapeScreen {
  let model = first;
  const stage = h('div', { class: 'stage' });
  const [a, b] = first.fighters.map((i) => ROSTER[i]), wc = WEIGHT_CLASSES[a.weightClass];
  const name = (f: FighterDef, tag?: string): HTMLElement => h('div', {}, h('small', {}, tag ? `${f.first} (${tag})` : f.first), h('h2', { class: 'fit', data: { max: 6.2 } }, f.last));
  // Bars start from a floor value so that real differences of a few centimetres can be seen.
  const measure = (what: string, x: number, y: number, floor: number, top: number, text: (v: number) => string): HTMLElement => {
    const len = (v: number): string => `--len:${Math.round(18 + 54 * ((v - floor) / (top - floor)))}`;
    return h('div', { class: 'measure' }, h('div', { class: 'side num' }, text(x), h('div', { class: 'pull', style: len(x) })), h('div', { class: 'what' }, what), h('div', { class: 'side num' }, text(y), h('div', { class: 'pull', style: len(y) })));
  };
  const words = (what: string, x: string, y: string): HTMLElement => h('div', { class: 'measure' }, h('div', { class: 'side words' }, x), h('div', { class: 'what' }, what), h('div', { class: 'side words' }, y));
  const p = a.physique, q = b.physique, u = model.units, stance = (f: FighterDef): string => (f.stance === Stance.Southpaw ? 'Southpaw' : 'Orthodox');
  const kg: [number, number] = a.weightClass === WeightClass.Heavyweight ? [95, 122] : [60, 74];
  const status = h('p', { role: 'status', style: 'font-weight:620' }), foot = h('div', { class: 'foot2' });
  const onFoot = redrawer();
  const drawFoot = (): void => onFoot(JSON.stringify([model.status, model.confirm, model.back]), () => {
    status.textContent = model.status;
    foot.replaceChildren(status, button(model.confirm ?? 'Waiting', act.confirm, { class: 'main', disabled: model.confirm === null, data: { first: 1, confirm: 1 } }), button(model.back, act.back, { class: 'plain', data: { back: 1 } }));
  });
  const el = h('main', { class: 'screen tape' }, mat(), h('div', { class: 'slab' }), h('div', { class: 'slab red' }), stage,
    h('div', { class: 'centre' },
      h('p', { class: 'bout' }, `${wc.name}, ${model.rounds} × ${model.roundSeconds >= 60 ? `${model.roundSeconds / 60} minutes` : `${model.roundSeconds} seconds`}`),
      h('div', { class: 'measures' },
        measure('Height', p.heightM, q.heightM, 1.6, 2.0, (v) => lengthText(v, u)), measure('Reach', p.reachM, q.reachM, 1.65, 2.12, (v) => reachText(v, u)),
        measure('Leg', p.legM, q.legM, 0.86, 1.15, (v) => reachText(v, u)), measure('Weight', p.massKg, q.massKg, kg[0], kg[1], (v) => weightText(v, u)),
        words('Stance', stance(a), stance(b)), words('Record', a.record.replace(/-/g, '–'), b.record.replace(/-/g, '–')), words('Base', a.style.archetype, b.style.archetype)),
      h('div', { class: 'matchup' }, readMatchup(first.fighters[0], first.fighters[1], u).map((t) => h('p', {}, t))),
      foot),
    h('header', { class: 'billing' }, name(a, first.tags?.[0]), name(b, first.tags?.[1])));
  drawFoot();
  return {
    el,
    enter() { fitType(el); void document.fonts.ready.then(() => fitType(el)); preview.attach(stage); preview.show(0, first.fighters[0]); preview.show(1, first.fighters[1]); },
    update(m) { model = { ...model, ...m }; const had = foot.contains(document.activeElement); drawFoot(); if (had) foot.querySelector<HTMLElement>('[data-confirm]:not([disabled])')?.focus(); },
    frame: (_n, dt) => preview.frame(dt),
    resize: () => { fitType(el); preview.fit(); },
  };
}
