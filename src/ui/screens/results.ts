import type { Screen } from '../../app/screen';
import type { FighterState, MatchState } from '../../shared/state';
import { MAX_ROUNDS } from '../../shared/state';
import { Stance } from '../../shared/ids';
import { ROSTER } from '../../data/roster';
import { button, fitType, h, redrawer } from '../dom';
import { mat } from '../parts';
import { condition, conditionNote, type Photograph } from '../condition';
import { JUDGE_NAMES } from '../officials';
import { clockText, isDecision } from '../text';
import { announce } from '../announce';

export interface ResultsActions { rematch(): void; select(): void; leave(): void }
export interface ResultsModel { rematch: string | null; status: string; score?: string }
export interface ResultsScreen extends Screen { update(m: ResultsModel): void }

const calm = (f: FighterState): FighterState => (f.react.t < 60 ? { ...f, react: { ...f.react, t: 9999 } } : f);
/** The official result, how it was scored, and what actually happened in there. */
export function resultsScreen(s: MatchState, act: ResultsActions, first: ResultsModel, leaveLabel: string, photograph?: Photograph): ResultsScreen {
  const [a, b] = s.fighters, names = [ROSTER[a.def].last, ROSTER[b.def].last], side = s.winner === 0 ? 'blue' : s.winner === 1 ? 'red' : '';
  const said = announce(s);
  const row = (what: string, x: number, y: number, f: (v: number) => string = String): HTMLElement =>
    h('tr', {}, h('td', { class: 'a num' }, h('span', { class: x > y ? 'lead' : '' }, f(x))), h('td', { class: 'm' }, what), h('td', { class: 'b num' }, h('span', { class: y > x ? 'lead' : '' }, f(y))));
  const p = a.stats, q = b.stats, pct = (st: typeof p): number => (st.thrown ? Math.round((100 * st.landed) / st.thrown) : 0);
  const stats = h('table', { class: 'stats' }, h('caption', { class: 'sr' }, 'Fight statistics'),
    h('thead', {}, h('tr', {}, h('th', { style: 'text-align:left' }, names[0]), h('th', {}), h('th', { style: 'text-align:right' }, names[1]))),
    h('tbody', {}, row('Knockdowns', p.knockdowns, q.knockdowns), row('Significant strikes', p.sigLanded, q.sigLanded), row('Total strikes landed', p.landed, q.landed), row('Accuracy', pct(p), pct(q), (v) => `${v}%`),
      row('To the head', p.headLanded, q.headLanded), row('To the body', p.bodyLanded, q.bodyLanded), row('To the legs', p.legLanded, q.legLanded),
      row('Takedowns', p.tdLanded, q.tdLanded), row('Submission attempts', p.subAttempts, q.subAttempts), row('Control time', p.controlTicks, q.controlTicks, clockText)));
  const played = Math.min(s.rounds, Array.from({ length: MAX_ROUNDS }, (_, r) => s.scoreA[r]).filter((v) => v > 0).length);
  // One card, the way a commission prints it: a line per judge, winner's side of each round marked.
  const cell = (x: number, y: number): HTMLElement[] => [h('span', { class: x > y ? 'lead' : '' }, String(x)), h('span', {}, '–'), h('span', { class: y > x ? 'lead' : '' }, String(y))];
  const cards = played > 0 && h('section', { class: 'cards' }, h('h2', { style: 'font-size:1.4rem' }, isDecision(s.finish) ? 'Scorecards' : 'Scorecards when it was stopped'),
    h('table', { class: 'num' }, h('thead', {}, h('tr', {}, h('th', {}, `${names[0]} – ${names[1]}`), Array.from({ length: played }, (_, r) => h('th', {}, `R${r + 1}`)), h('th', {}, 'Total'))),
      h('tbody', {}, JUDGE_NAMES.map((n, j) => {
        const get = (arr: number[]): number[] => Array.from({ length: played }, (_, r) => arr[j * MAX_ROUNDS + r]), x = get(s.scoreA), y = get(s.scoreB), sum = (v: number[]): number => v.reduce((m, k) => m + k, 0);
        return h('tr', {}, h('th', {}, n), x.map((v, r) => h('td', {}, cell(v, y[r]))), h('td', { class: 't' }, cell(sum(x), sum(y))));
      }))));
  // What it cost them, for as long as they want to look at it.
  const looks = ([0, 1] as const).map((i) => condition(i, photograph)), wear = h('section', { class: 'wear' }, s.fighters.map((f, i) => { const c = looks[i]; return h('figure', { class: i ? 'red' : 'blue' }, photograph && c.el, h('figcaption', {}, h('strong', {}, names[i]), h('span', {}, conditionNote(f, f.stance === Stance.Orthodox) || 'Barely a mark'))); }));
  const foot = h('div', { class: 'foot' });
  const onFoot = redrawer();
  const draw = (m: ResultsModel): void => onFoot(JSON.stringify(m), () => {
    const had = foot.contains(document.activeElement);
    foot.replaceChildren(h('div', { class: 'row' }, button(m.rematch ?? 'Waiting for your opponent', act.rematch, { class: 'main', disabled: m.rematch === null, data: { first: 1, rematch: 1 } }), button('Change fighters', act.select), button(leaveLabel, act.leave, { class: 'plain', data: { back: 1 } })),
      h('p', { role: 'status', style: 'text-align:right' }, m.status, m.score && h('strong', { class: 'num', style: 'display:block;font-size:1.3rem' }, m.score)));
    if (had) foot.querySelector<HTMLElement>('button:not([disabled])')?.focus();
  });
  draw(first);
  const el = h('main', { class: 'screen scroll results' }, mat(),
    h('header', { class: `verdict ${side}` }, h('p', { class: 'how' }, said.how), h('h1', { class: 'fit', data: { max: 6.2 } }, said.name), h('p', { class: 'num' }, said.detail)),
    stats, h('div', { class: 'aside' }, cards, wear), foot);
  return {
    el,
    enter() { fitType(el); void document.fonts.ready.then(() => fitType(el)); },
    // A second or two of pictures, then nothing moves any more.
    frame: (_n, dt) => { if (photograph) looks.forEach((c, i) => c.update(s.fighters[i], calm(s.fighters[i]), s.tick, dt)); },
    resize: () => fitType(el),
    update: draw,
  };
}
