/**
 * The submission contest, for someone who has never seen it. The attacker's square is his grip, the defender's ring is
 * the defence. The four movement keys stand round the pad where they move you, the ones to press now are lit, and one
 * line says what to do this instant. It changes the moment the answer changes.
 */
import type { MatchState } from '../shared/state';
import { Btn } from '../shared/input';
import { MatchPhase, SubStage } from '../shared/ids';
import type { InputManager } from '../input';
import { ST } from '../sim/grapple/subs';
import { h, live, styler, toggler } from './dom';
import { keyFor } from './hints';
import { cap } from './glyphs';
import { SUB_NAME } from './text';

type Say = 'reach' | 'early' | 'move' | 'hold' | 'squeeze' | 'squeezing' | 'cover' | 'centre' | 'now' | 'stay';
export interface SubAdvice { say: Say; /** Directions worth pressing, -1 | 0 | 1. */ mx: number; mz: number }
/** What a coach would shout at `me` right now. Pure, so it can be tested against the simulation. */
export function subAdvice(s: MatchState, me: number): SubAdvice {
  const q = s.grapple.sub, ex = q.ax - q.dx, ey = q.ay - q.dy, gap = Math.hypot(ex, ey), covered = gap < ST.cover, sg = (v: number, dead: number): number => (v > dead ? 1 : v < -dead ? -1 : 0);
  if (q.attacker === me) {
    if (q.stage === SubStage.Setup) return { say: 'reach', mx: 0, mz: 0 };
    if (covered) {
      // Away from the ring; from the middle, wherever there is most room.
      const ax = Math.abs(q.dx) >= Math.abs(q.dy) ? -(sg(q.dx, 0.05) || 1) : 0, az = ax ? 0 : -sg(q.dy, 0.05);
      return { say: 'move', mx: ax, mz: az };
    }
    // On its way across the middle a grip points nowhere: keep it going away from the ring, or it springs back into it.
    const far = Math.abs(ex) >= Math.abs(ey), mx = Math.abs(q.ax) > 0.4 || Math.abs(q.ay) > 0.4 ? sg(q.ax, 0.4) : far ? sg(ex, 0) : 0, mz = Math.abs(q.ax) > 0.4 || Math.abs(q.ay) > 0.4 ? sg(q.ay, 0.4) : far ? 0 : sg(ey, 0);
    return { say: q.still < ST.set ? 'hold' : (s.fighters[me].prevButtons & Btn.Sub) !== 0 ? 'squeezing' : 'squeeze', mx, mz };
  }
  if (q.stage === SubStage.Setup) return { say: q.cdD === 0 && q.t >= ST.tooEarly ? 'early' : 'stay', mx: 0, mz: 0 };
  const mx = sg(q.ax, 0.4), mz = sg(q.ay, 0.4);
  // The ring springs back to the middle by itself, so a grip in the middle is answered by letting go.
  return { say: !covered ? (mx || mz ? 'cover' : 'centre') : q.cdD === 0 ? 'now' : 'stay', mx, mz };
}

export function subPad(): { el: HTMLElement; update(s: MatchState, me: number, input: InputManager): void } {
  const atk = h('i', { class: 'atk' }), def = h('i', { class: 'def' }), tight = h('i'), esc = h('i'), tap = h('i');
  const title = h('h3', {}), who = h('p', { class: 'who' }), tell = h('p', { class: 'tell', role: 'status' }), more = h('p', { class: 'more' });
  const arrow = { up: h('kbd', { class: 'k up' }), down: h('kbd', { class: 'k down' }), left: h('kbd', { class: 'k left' }), right: h('kbd', { class: 'k right' }) };
  const gauge = (cls: string, name: string, bar: HTMLElement, post = ''): HTMLElement => h('div', { class: `gauge ${cls}` }, h('span', {}, name), h('div', { style: post }, bar));
  const lock = gauge('lock', 'Grip', tight, `--post:${ST.finishing * 100}%`), out = gauge('esc', 'Escape', esc), end = gauge('tap', 'Tap', tap);
  const el = h('section', { class: 'subpad', hidden: true }, h('header', {}, title, who), h('div', { class: 'ring' }, Object.values(arrow), h('div', { class: 'grid' }, atk, def)), tell, lock, end, out, more);
  const pos = (e: HTMLElement): [(v: string) => void, (v: string) => void] => [styler(e, 'left'), styler(e, 'top')];
  const [ax, ay] = pos(atk), [dx, dy] = pos(def), tw = styler(tight, 'width'), ew = styler(esc, 'width'), pw = styler(tap, 'width'), setTitle = live(title), setWho = live(who), danger = toggler(el, 'danger'), good = toggler(el, 'covered'), ending = toggler(el, 'ending');
  const lit = { up: toggler(arrow.up, 'lit'), down: toggler(arrow.down, 'lit'), left: toggler(arrow.left, 'lit'), right: toggler(arrow.right, 'lit') };
  let key = '', about = -1, shown = false, held = 0, last: Say | null = null;
  const pct = (v: number): string => `${(50 + Math.max(-1, Math.min(1, v)) * 42).toFixed(1)}%`;
  return { el, update(s, me, input) {
    const q = s.grapple.sub, on = q.id !== 0 && q.attacker >= 0 && s.phase === MatchPhase.Fighting;
    if (on !== shown) { shown = on; el.hidden = !on; }
    if (!on) { key = ''; last = null; return; }
    // The simulation keeps both sticks raw, so right is right for whoever is looking.
    ax(pct(q.ax)); ay(pct(q.ay)); dx(pct(q.dx)); dy(pct(q.dy));
    tw(`${Math.round(q.tightness * 100)}%`); ew(`${Math.round(Math.min(1, q.defense) * 100)}%`); pw(`${Math.round(q.danger * 100)}%`);
    danger(q.danger > 0.6); ending(q.stage === SubStage.Finishing || q.danger > 0.02); good(q.stage !== SubStage.Setup && Math.hypot(q.ax - q.dx, q.ay - q.dy) < ST.cover);
    // Another grip, or the other man's: what was said about the last one no longer counts.
    if (q.attacker * 64 + q.id !== about) { about = q.attacker * 64 + q.id; last = null; }
    const mine = q.attacker === me, name = SUB_NAME[q.id] ?? '', a = subAdvice(s, me);
    lit.up(a.mz < 0); lit.down(a.mz > 0); lit.left(a.mx < 0); lit.right(a.mx > 0);
    // Words change no faster than they can be read, except the two that are about timing.
    if (a.say !== last && (last === null || a.say === 'now' || last === 'now' || ++held > 12)) { last = a.say; held = 0; } else if (a.say === last) held = 0;
    const k = `${mine}${q.attacker}${q.id}${input.device}${input.version}${last}`;
    if (k === key) return; key = k;
    setTitle(name.replace(/^./, (c) => c.toUpperCase())); const [a1, d1] = q.attacker ? ['red', 'blue'] : ['blue', 'red']; setWho(mine ? `You have him: keep the ${a1} square away from the ${d1} ring` : `You are caught: move the ${d1} ring onto the ${a1} square`);
    atk.className = `atk ${q.attacker ? 'red' : 'blue'}`; def.className = `def ${q.attacker ? 'blue' : 'red'}`;
    const K = cap, sub = K(keyFor(input, 'sub')), burst = K(keyFor(input, 'burst')), guard = K(keyFor(input, 'guard'));
    const pad = input.device === 'gamepad'; arrow.up.textContent = pad ? '▲' : keyFor(input, 'up'); arrow.down.textContent = pad ? '▼' : keyFor(input, 'down'); arrow.left.textContent = pad ? '◀' : keyFor(input, 'left'); arrow.right.textContent = pad ? '▶' : keyFor(input, 'right');
    const words: Record<Say, (string | HTMLElement)[]> = {
      reach: ['Hold ', sub, ' while you work for the grip'], move: ['He has you covered. Move away'], hold: ['Good. Keep holding that way'], squeeze: ['Clear. Squeeze: hold ', sub], squeezing: ['Tightening. Keep ', sub, ' held'],
      early: ['Tap ', burst, ' now, before he locks it'], cover: ['Get your ring onto the square'], centre: ['Let go: the ring comes back to the middle'], now: ['Now! Tap ', burst], stay: q.stage === SubStage.Setup ? ['Hold ', guard, ' and fight his hands'] : ['Stay on it'],
    };
    tell.className = `tell ${last}`; tell.replaceChildren(...words[last!]);
    more.replaceChildren(...(mine ? [K(keyFor(input, 'disengage')), ' lets go'] : ['Hold ', K(keyFor(input, 'guard')), ' to defend harder']));
  } };
}
