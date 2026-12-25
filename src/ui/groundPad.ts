/**
 * The canvas on screen: four moves round the weight. Always the same four places, so nothing has to be read twice. The dot is the weight of the two; push it to a move
 * and the move lights up. In a hold it is the same ring: in the middle he is caught, at the rim he is out. Everything comes from sim/grapple/pad.ts.
 */
import type { MatchState } from '../shared/state';
import { Btn } from '../shared/input';
import { MatchPhase, SubStage } from '../shared/ids';
import type { Hands } from '../input';
import { POSITIONS, availableMoves, groundPad, type GroundPad } from '../sim/grapple';
import { ST } from '../sim/grapple/subs';
import { SUB_NAME } from './text';
import { h, live, styler, toggler } from './dom';
import { keyFor, keys } from './hints';
import { cap } from './glyphs';

const PLACES = ['right', 'left', 'up', 'down'] as const; type Place = (typeof PLACES)[number];
/** Where a direction is on this player's screen. */
export const placeOf = (mx: number, mz: number, mirror = false): Place => { const x = mirror ? -mx : mx, z = mirror ? -mz : mz; return x > 0 ? 'right' : x < 0 ? 'left' : z > 0 ? 'down' : 'up'; };
/** While a hold is on with both still on their feet there is no pad: the ring alone. */
const ringOnly = (s: MatchState, me: number): GroundPad | null => { const g = s.grapple, u = g.sub; if (!u.id || !g.pos) return null; const k = g.top === me ? 1 : -1; return { moves: [], x: g.wx * k, z: g.wz * k, phase: u.attacker === me ? 'attack' : 'caught', doing: SUB_NAME[u.id] ?? '' }; };

export function padView(): { el: HTMLElement; /** False: nothing to show. */ update(s: MatchState, me: number, input: Hands, words: boolean): boolean } {
  const dot = h('i', { class: 'dot' }), ring = h('div', { class: 'ring' }, h('i', { class: 'core' }), dot), title = h('p', { class: 'title', role: 'status' }), foot = h('p', { class: 'foot' });
  const cell = Object.fromEntries(PLACES.map((p) => [p, h('div', { class: `go ${p}` })])) as unknown as Record<Place, HTMLElement>, grip = h('i'), out = h('i');
  const bars = h('div', { class: 'holdbars' }, h('div', { class: 'gauge lock' }, h('span', {}, 'Hold'), h('div', { style: `--post:${ST.finishing * 100}%` }, grip)), h('div', { class: 'gauge esc' }, h('span', {}, 'Escape'), h('div', {}, out)));
  const el = h('section', { class: 'groundpad', hidden: true }, title, h('div', { class: 'cross' }, cell.up, cell.left, ring, cell.right, cell.down), bars, foot);
  const x = styler(dot, 'left'), y = styler(dot, 'top'), gw = styler(grip, 'width'), ow = styler(out, 'width'), say = live(title), hot = toggler(el, 'tapping'), free = toggler(ring, 'out'), hold = toggler(el, 'inhold'), his = toggler(el, 'his'), bare = toggler(el, 'bare');
  const was: Record<Place, string> = { up: '', down: '', left: '', right: '' }; let shown = false, footKey = '';
  const at = (v: number): string => `${(50 + Math.max(-1, Math.min(1, v)) * 41).toFixed(1)}%`;
  return { el, update(s, me, input, words) {
    const pad = s.phase === MatchPhase.Fighting ? groundPad(s, me) ?? ringOnly(s, me) : null; if (!!pad !== shown) { shown = !!pad; el.hidden = !shown; } if (!pad) return false;
    const m = input.mirror ? -1 : 1, u = s.grapple.sub, held = pad.phase === 'attack' || pad.phase === 'caught', r = Math.hypot(pad.x, pad.z);
    x(at(pad.x * m)); y(at(pad.z * m)); hold(held); his(pad.phase === 'his'); hot(u.stage === SubStage.Finishing); free(held && r > ST.out); bare(!words); gw(`${Math.round(u.tightness * 100)}%`); ow(`${Math.round(Math.min(1, u.defense) * 100)}%`);
    say(held ? pad.doing : pad.phase === 'free' || !pad.doing ? POSITIONS[s.grapple.pos].name : pad.doing);
    const got = { up: false, down: false, left: false, right: false };
    for (const c of pad.moves) {
      const p = placeOf(c.mx, c.mz, input.mirror), sub = c.sub, blank = !c.label && !sub; got[p] = true;
      const key = blank ? 'x' : `${c.state}|${c.label}|${sub}|${input.device}${input.version}`; if (key === was[p]) continue; was[p] = key;
      cell[p].className = `go ${p} ${blank ? 'none' : c.state}`; if (blank) { cell[p].replaceChildren(); continue; }
      cell[p].replaceChildren(h('b', {}, cap(keyFor(input, p)), h('span', {}, c.label || '')), ...(sub ? [h('small', {}, cap(keyFor(input, 'sub')), sub)] : []));
    }
    for (const p of PLACES) if (!got[p] && was[p] !== 'x') { was[p] = 'x'; cell[p].className = `go ${p} none`; cell[p].replaceChildren(); }
    // The buttons that are not a direction, and only the ones that do something now.
    const moves = pad.phase === 'free' ? availableMoves(s, me) : [], up = moves.find((q) => q.b === Btn.Disengage), rows: [Parameters<typeof keyFor>[1], string][] =
      pad.phase === 'attack' ? [...(u.stage === SubStage.Setup ? [] : [['sub', 'Squeeze'] as [Parameters<typeof keyFor>[1], string]]), ['disengage', 'Let go']] : pad.phase === 'caught' ? (u.stage === SubStage.Setup ? [['burst', 'Rip free'], ['guard', 'Fight the hands']] : [['burst', 'Explode']])
        : pad.phase === 'free' ? [['grapple', 'Move'], ...(pad.moves.some((c) => c.sub) ? [['sub', 'Submission'] as [Parameters<typeof keyFor>[1], string]] : []), ['guard', 'Cover'], ...(up ? [['disengage', up.label] as [Parameters<typeof keyFor>[1], string]] : [])] : pad.phase === 'his' ? [['grapple', 'Go with it']] : [['grapple', 'Switch']];
    const k = rows.map((q) => q.join()).join('|') + input.device + input.version; if (k !== footKey) { footKey = k; foot.replaceChildren(...rows.map(([a, t]) => h('span', {}, keys([keyFor(input, a)]), t))); }
    return true;
  } };
}
