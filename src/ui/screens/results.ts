import type { Screen } from '../../app/screen';
import type { MatchState } from '../../shared/state';
import { MAX_ROUNDS } from '../../shared/state';
import { Stance } from '../../shared/ids';
import { ROSTER } from '../../data/roster';
import { button, fitType, h, redrawer } from '../dom';
import { mat } from '../parts';
import { conditionNote, silhouette } from '../silhouette';
import { JUDGE_NAMES } from '../officials';
import { clockText, finishName, isDecision, officialTime } from '../text';

export interface ResultsActions { rematch(): void; select(): void; leave(): void }
export interface ResultsModel { rematch: string | null; status: string; score?: string }
export interface ResultsScreen extends Screen { update(m: ResultsModel): void }

/** The official result, how it was scored, and what actually happened in there. */
export function resultsScreen(s: MatchState, act: ResultsActions, first: ResultsModel, leaveLabel: string): ResultsScreen {
  const [a, b] = s.fighters, names = [ROSTER[a.def].last, ROSTER[b.def].last], side = s.winner === 0 ? 'blue' : s.winner === 1 ? 'red' : '';
  const line = isDecision(s.finish) ? finishName(s.finish) : `${finishName(s.finish, s.finishStrike, s.finishSub)}, round ${s.round}, ${officialTime(s)}`;
  const row = (what: string, x: number, y: number, f: (v: number) => string = String): HTMLElement =>
    h('tr', {}, h('td', { class: 'a num' }, h('span', { class: x > y ? 'lead' : '' }, f(x))), h('td', { class: 'm' }, what), h('td', { class: 'b num' }, h('span', { class: y > x ? 'lead' : '' }, f(y))));
  const p = a.stats, q = b.stats, pct = (st: typeof p): number => (st.thrown ? Math.round((100 * st.landed) / st.thrown) : 0);
  const stats = h('table', { class: 'stats' }, h('caption', { class: 'sr' }, 'Fight statistics'),
    h('thead', {}, h('tr', {}, h('th', { style: 'text-align:left' }, names[0]), h('th', {}), h('th', { style: 'text-align:right' }, names[1]))),
    h('tbody', {}, row('Knockdowns', p.knockdowns, q.knockdowns), row('Significant strikes', p.sigLanded, q.sigLanded), row('Total strikes landed', p.landed, q.landed), row('Accuracy', pct(p), pct(q), (v) => `${v}%`),
      row('To the head', p.headLanded, q.headLanded), row('To the body', p.bodyLanded, q.bodyLanded), row('To the legs', p.legLanded, q.legLanded),
      row('Takedowns', p.tdLanded, q.tdLanded), row('Submission attempts', p.subAttempts, q.subAttempts), row('Control time', p.controlTicks, q.controlTicks, clockText)));
  const played = Math.min(s.rounds, Array.from({ length: MAX_ROUNDS }, (_, r) => s.scoreA[r]).filter((v) => v > 0).length);
  const cards = played > 0 && h('section', { class: 'cards' }, h('h2', { style: 'font-size:1.4rem' }, isDecision(s.finish) ? 'Scorecards' : 'Scorecards when it was stopped'),
    JUDGE_NAMES.map((n, j) => {
      const get = (arr: number[]): number[] => Array.from({ length: played }, (_, r) => arr[j * MAX_ROUNDS + r]), x = get(s.scoreA), y = get(s.scoreB), sum = (v: number[]): number => v.reduce((m, k) => m + k, 0);
      return h('table', { class: 'num' }, h('thead', {}, h('tr', {}, h('th', {}, n), x.map((_, r) => h('th', {}, `R${r + 1}`)), h('th', {}, 'Total'))),
        h('tbody', {}, [x, y].map((v, i) => h('tr', {}, h('th', {}, names[i]), v.map((k) => h('td', {}, String(k))), h('td', { class: 't' }, String(sum(v)))))));
    }));
  // What it cost them, for as long as they want to look at it.
  const wear = h('section', { class: 'wear' }, s.fighters.map((f, i) => { const sil = silhouette(); sil.update(f); return h('figure', { class: i ? 'red' : 'blue' }, sil.el, h('figcaption', {}, h('strong', {}, names[i]), h('span', {}, conditionNote(f, f.stance === Stance.Orthodox) || 'Barely a mark'))); }));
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
    h('header', { class: `verdict ${side}` }, h('p', {}, s.winner < 0 ? line : `${ROSTER[s.fighters[s.winner].def].first}, by ${line.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase())}`), h('h1', { class: 'fit', data: { max: 7.4 } }, s.winner < 0 ? 'No winner' : names[s.winner])),
    stats, h('div', { class: 'aside' }, cards, wear), foot);
  return {
    el,
    enter() { fitType(el); void document.fonts.ready.then(() => fitType(el)); },
    resize: () => fitType(el),
    update: draw,
  };
}
