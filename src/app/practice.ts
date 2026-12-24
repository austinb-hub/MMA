/** The gym: free practice with a partner who does what you ask, and lessons that teach the whole game. */
import type { InputFrame } from '../shared/input';
import { Btn, NEUTRAL_INPUT } from '../shared/input';
import type { MatchState } from '../shared/state';
import { MatchPhase, Pos } from '../shared/ids';
import { secs } from '../shared/constants';
import { ROSTER } from '../data/roster';
import { createCpu } from '../sim/ai';
import { POSITIONS } from '../sim/grapple';
import { createMatch, type MatchConfig } from '../sim';
import { button, h } from '../ui/dom';
import { header, mat, pick } from '../ui/parts';
import type { PracticeHost } from './app';
import { LocalSession } from './localSession';
import { LESSONS, runLesson } from './lessons';
import { heal, putInPosition, standApart } from './situations';

export type PartnerMode = 'still' | 'guard' | 'move' | 'jab' | 'spar';
const PARTNERS: readonly (readonly [PartnerMode, string])[] = [['still', 'Stands there'], ['guard', 'Covers up'], ['move', 'Moves around'], ['jab', 'Throws jabs'], ['spar', 'Spars']];
const STARTS: readonly (readonly [Pos, string])[] = [[Pos.None, 'On the feet'], [Pos.CollarTie, 'Collar tie'], [Pos.OverUnder, 'Over-under'], [Pos.FenceClinch, 'Clinch on the fence'], [Pos.FullGuard, 'Full guard'], [Pos.HalfGuard, 'Half guard'], [Pos.SideControl, 'Side control'], [Pos.Mount, 'Mount'], [Pos.BackControl, 'Back control'], [Pos.Turtle, 'Turtle']];

/** A partner who is not trying to win. */
export function partner(mode: PartnerMode, spar: (s: MatchState) => InputFrame): (s: MatchState) => InputFrame {
  return (s) => {
    const t = s.tick;
    switch (mode) {
      case 'guard': return { b: Btn.Guard, mx: 0, mz: 0 };
      case 'move': return { b: 0, mx: t % 300 < 90 ? -90 : t % 300 < 170 ? 90 : 0, mz: t % 420 < 210 ? 80 : -80 };
      case 'jab': return { b: t % 110 === 0 ? Btn.LeadPunch : 0, mx: t % 110 > 80 ? 70 : 0, mz: 0 };
      case 'spar': return spar(s);
      default: return NEUTRAL_INPUT;
    }
  };
}

export function openGym(host: PracticeHost): void {
  host.pick(() => host.title(), (f) => {
    let mode: PartnerMode = 'move', start: Pos = Pos.None, top: 0 | 1 = 0, still = 0;
    const config: MatchConfig = { seed: 11, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: 1, roundSeconds: 300 };
    let session: LocalSession;
    const reset = (): void => { const s = createMatch(config); if (start === Pos.None) standApart(s); else putInPosition(s, start, top); session.replace(s); };
    const make = (): LocalSession => {
      const cpu = createCpu(1, 1, 5);
      session = new LocalSession(config, {
        opponent: (s) => partner(mode, (x) => cpu.think(x))(s),
        afterTick: (s) => {
          s.clock = s.rules.roundTicks; s.grapple.stall = s.grapple.clinchT = 0; for (const f of s.fighters) f.taken = f.storm = f.beaten = 0;
          // Nobody finishes anybody in here. Give the moment a second to be seen, then go again.
          if (s.phase !== MatchPhase.Fighting) { if (s.phaseT > secs(2.5)) reset(); return; }
          still = s.fighters.every((x) => x.react.t > 240) ? still + 1 : 0;
          if (still === 60) heal(s);
        },
      });
      reset();
      return session;
    };
    void host.fight(f, make, (el) => {
      const box = h('section', { class: 'lesson gymbox' }, h('p', {}, 'Open gym. No clock, no judges. Press Esc to change your partner or the starting position.'));
      el.append(box); const t = window.setTimeout(() => box.remove(), 7000);
      return {
        dispose: () => clearTimeout(t),
        menu: [['Start again from here', reset]],
        settings: () => h('div', { class: 'stack' },
          h('p', { style: 'font-weight:620' }, 'Partner'), pick('Partner', PARTNERS, mode, (v) => { mode = v; }),
          h('p', { style: 'font-weight:620;margin-top:0.6rem' }, 'Start from'), h('div', { class: 'grid2' }, STARTS.map(([p, n]) => button(n, () => { start = p; reset(); }))),
          pick('Your place', [[0, 'You on top'], [1, 'You underneath']] as const, top, (v) => { top = v as 0 | 1; if (start !== Pos.None && !POSITIONS[start].neutral) reset(); })),
      };
    });
  });
}

const DONE = 'headkicked.lessons.v1';
const loadDone = (): string[] => { try { const v = JSON.parse(localStorage.getItem(DONE) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } };
const markDone = (id: string): void => { try { localStorage.setItem(DONE, JSON.stringify([...new Set([...loadDone(), id])])); } catch { /* Private mode: progress lasts for this visit. */ } };

export function openLessons(host: PracticeHost): void {
  const done = loadDone(), next = LESSONS.find((l) => !done.includes(l.id)) ?? LESSONS[0];
  const start = (i: number): void => {
    const l = LESSONS[i];
    void runLesson(host, l, {
      finished: () => markDone(l.id),
      next: LESSONS[i + 1] ? () => start(i + 1) : null, nextTitle: LESSONS[i + 1]?.title ?? '',
      list: () => openLessons(host),
    });
  };
  host.show({ el: h('main', { class: 'screen scroll' }, mat(), header('Learn to fight', () => host.title()),
    h('p', { class: 'note', style: 'margin-bottom:1.4rem' }, 'Six short sessions. Each one gives you a partner, a few things to do and the keys to do them with. Take them in order the first time.'),
    h('ol', { class: 'lessonlist' }, LESSONS.map((l, i) => h('li', {}, h('button', { type: 'button', class: 'btn lessonbtn', data: l === next ? { first: 1 } : {}, on: { click: () => start(i) } }, h('strong', {}, l.title), h('span', {}, l.about), h('em', {}, done.includes(l.id) ? 'Done' : '')))))) });
}
