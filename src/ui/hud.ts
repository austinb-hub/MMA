/** Everything drawn over the fight. Updated every frame, so nothing here writes to the page unless it changed. */
import type { MatchSession } from '../shared/session';
import type { MatchState, SimEvent } from '../shared/state';
import { MatchPhase, Mode, RefSignal, Stance, SubStage } from '../shared/ids';
import { secs } from '../shared/constants';
import { Btn } from '../shared/input';
import { ROSTER } from '../data/roster';
import { BREAK, DECISION, INTRO, READY_BUTTONS, introBeat, roundWork, totals } from '../sim/match';
import type { InputManager } from '../input';
import { h, live, styler, toggler } from './dom';
import { comboKeys, hintRows, keyFor, keys, type AvailableMove } from './hints';
import { conditionNote, silhouette } from './silhouette';
import { cornerAdvice } from './advice';
import { SUB_NAME, clockText, finishName, fullName, isDecision, lengthText, officialTime, reachText, weightText } from './text';
import { JUDGE_NAMES } from './officials';

export interface HudOptions { input: InputManager; units: 'metric' | 'imperial'; hints: boolean; moves: (s: MatchState, who: number) => AvailableMove[]; tags?: [string, string]; online: boolean; practice?: boolean }
const REF_SAYS: Partial<Record<RefSignal, string>> = {
  [RefSignal.Fight]: 'Fight', [RefSignal.Stop]: 'Stop', [RefSignal.StandUp]: 'Stand up', [RefSignal.Separate]: 'Break', [RefSignal.WaveOff]: 'It is over', [RefSignal.Work]: 'Work', [RefSignal.FightBack]: 'Show me something',
};

export class Hud {
  readonly el: HTMLElement;
  private readonly me: 0 | 1;
  private readonly sides: { stamina: (v: string) => void; ceiling: (v: string) => void; note: (t: string) => void; sil: ReturnType<typeof silhouette>; noteHeld: number }[] = [];
  private readonly clock: (t: string) => void; private readonly round: (t: string) => void; private readonly late: (on: boolean) => void;
  private readonly bugHidden: (on: boolean) => void;
  private readonly ref = h('p', { class: 'refsays', role: 'status' }); private refT = 0;
  private readonly hintBox = h('section', { class: 'hints', 'aria-label': 'Your options' }); private hintKey = ''; private hintWait = 0;
  private readonly third = h('section', { class: 'third' }); private thirdKey = '';
  private readonly panel = h('section', { class: 'breakpanel', hidden: true }); private panelKey = '';
  private readonly net = h('p', { class: 'net num' }); private readonly netText = live(this.net);
  private readonly link = h('section', { class: 'linkdown', role: 'alert', hidden: true }); private linkKey = '';
  private readonly prompt = h('p', { class: 'prompt' }); private promptKey = '';
  private readonly pad = subPad();

  constructor(private readonly session: MatchSession, private readonly o: HudOptions) {
    const me = (this.me = session.localIndex), order = [me, 1 - me];
    const clock = h('span', { class: 'clock num' }), round = h('span', { class: 'roundno' }), mid = h('div', { class: 'mid' }, clock, round);
    this.clock = live(clock); this.round = live(round); this.late = toggler(mid, 'late');
    const cards = order.map((i, k) => {
      const f = ROSTER[session.config.fighters[i]], fill = h('i'), cap = h('b'), note = h('p', { class: 'cond' }), sil = silhouette();
      this.sides[i] = { stamina: styler(fill, 'width'), ceiling: styler(cap, 'left'), note: live(note), sil, noteHeld: 0 };
      return h('div', { class: `man ${i ? 'red' : 'blue'} ${k ? 'right' : 'left'}` }, sil.el,
        h('div', { class: 'info' }, h('p', { class: 'name' }, f.last, this.o.tags && h('small', {}, this.o.tags[i])), h('div', { class: 'wind', role: 'img', 'aria-label': `${f.last} stamina` }, fill, cap), note));
    });
    const bug = h('div', { class: 'bug' }, cards[0], mid, cards[1]);
    this.bugHidden = toggler(bug, 'away');
    this.el = h('div', { class: 'hud' }, bug, this.ref, this.hintBox, this.pad.el, this.third, this.panel, this.prompt, this.net, this.link);
  }

  update(s: MatchState, events: SimEvent[], dt: number): void {
    const live_ = s.phase === MatchPhase.Fighting || s.phase === MatchPhase.Stopped;
    this.bugHidden(!(live_ || (s.phase === MatchPhase.Intro && s.phaseT > INTRO.marks)));
    this.clock(this.o.practice ? 'Gym' : clockText(s.clock)); this.round(this.o.practice ? 'No clock' : `Round ${s.round} of ${s.rounds}`);
    this.late(s.phase === MatchPhase.Fighting && !this.o.practice && s.clock <= secs(10));
    s.fighters.forEach((f, i) => {
      const u = this.sides[i];
      u.stamina(`${Math.round(f.stamina * 100)}%`); u.ceiling(`${Math.round(f.staminaMax * 100)}%`); u.sil.update(f);
      if ((u.noteHeld -= dt) <= 0) { u.note(conditionNote(f, f.stance === Stance.Orthodox)); u.noteHeld = 0.8; }
    });
    this.refSays(events, dt);
    this.hints(s, dt);
    this.pad.update(s, this.me, this.o.input);
    this.lowerThird(s);
    this.between(s);
    this.ready(s);
    this.connection();
  }

  private refSays(events: SimEvent[], dt: number): void {
    for (const e of events) if (e.type === 'ref') { const t = REF_SAYS[e.signal as RefSignal]; if (t) { this.ref.textContent = t; this.refT = 1.6; } }
      else if (e.type === 'bell' && e.kind === 'tenSeconds') { this.ref.textContent = 'Ten seconds'; this.refT = 1.6; }
    this.refT -= dt; this.ref.classList.toggle('on', this.refT > 0);
  }

  private hints(s: MatchState, dt: number): void {
    const f = s.fighters[this.me], on = this.o.hints && s.phase === MatchPhase.Fighting && f.mode === Mode.Grappling;
    if (!on) { if (this.hintKey) { this.hintKey = ''; this.hintBox.replaceChildren(); } return; }
    // Ten times a second is plenty, and lets the eye settle on a list.
    if ((this.hintWait -= dt) > 0) return; this.hintWait = 0.1;
    const rows = hintRows(s, this.me, this.o.moves(s, this.me)), dev = this.o.input.device;
    const key = `${dev}|${rows.map((r) => `${r.label}${Math.round(r.chance * 5)}${r.urgent}`).join('|')}`;
    if (key === this.hintKey) return; this.hintKey = key;
    this.hintBox.replaceChildren(...rows.map((r) => h('div', { class: `hint ${r.urgent ? 'urgent' : ''}` }, keys(comboKeys(this.o.input, r.bits, r.mx, r.mz)), h('span', {}, r.hold ? `Hold: ${r.label}` : r.label),
      h('span', { class: 'odds', title: 'Chance right now', style: `--p:${Math.round(r.chance * 100)}%` }))));
  }

  private setThird(key: string, side: '' | 'blue' | 'red' | 'wide', build: () => HTMLElement[]): void {
    if (key === this.thirdKey) return; this.thirdKey = key;
    this.third.className = `third ${key ? 'on' : ''} ${side}`; if (key) this.third.replaceChildren(...build());
  }
  private lowerThird(s: MatchState): void {
    const u = this.o.units;
    if (s.phase === MatchPhase.Intro) {
      const beat = introBeat(s.phaseT), i = beat === 'red' ? 1 : 0;
      if ((beat !== 'blue' && beat !== 'red') || s.phaseT % INTRO.red < 20) return this.setThird('', '', () => []);
      const d = s.fighters[i].def, f = ROSTER[d], p = f.physique;
      return this.setThird(`intro${i}`, i ? 'red' : 'blue', () => [
        h('p', { class: 'kicker' }, `${i ? 'Red' : 'Blue'} corner${this.o.tags ? `, fought by ${this.o.tags[i]}` : ''}`), h('h2', {}, h('small', {}, f.first), f.last),
        h('p', {}, `“${f.nickname}”, from ${f.from}`), h('p', { class: 'num' }, `${f.record.replace(/-/g, '–')}   ${lengthText(p.heightM, u)}   ${weightText(p.massKg, u)}   ${reachText(p.reachM, u)} reach`)]);
    }
    if (s.phase === MatchPhase.Stopped && s.phaseT > secs(2)) {
      const side = s.winner === 0 ? 'blue' : s.winner === 1 ? 'red' : 'wide';
      return this.setThird('finish', side, () => [h('p', { class: 'kicker' }, finishName(s.finish, s.finishStrike, s.finishSub)), h('h2', {}, s.winner < 0 ? 'No winner' : ROSTER[s.fighters[s.winner].def].last), h('p', { class: 'num' }, `Round ${s.round}, ${officialTime(s)}`)]);
    }
    if (s.phase === MatchPhase.Decision) {
      const shown = Math.min(3, Math.floor(s.phaseT / (DECISION.reveal / 4))), done = s.phaseT >= DECISION.reveal, cards = totals(s);
      return this.setThird(`cards${shown}${done}`, done && s.winner >= 0 ? (s.winner ? 'red' : 'blue') : 'wide', () => [
        h('p', { class: 'kicker' }, done ? (s.winner < 0 ? 'The judges could not split them' : finishName(s.finish)) : 'The judges have it'),
        done ? h('h2', {}, s.winner < 0 ? 'A draw' : ROSTER[s.fighters[s.winner].def].last) : h('h2', {}, 'Scorecards'),
        ...cards.slice(0, shown).map(([a, b], j) => h('p', { class: 'num cardline' }, h('span', {}, JUDGE_NAMES[j]), h('strong', {}, `${a}–${b}`)))]);
    }
    this.setThird('', '', () => []);
  }

  private between(s: MatchState): void {
    // Cleared as they walk out, so the start of the round is not hidden behind the last one's numbers.
    const key = s.phase === MatchPhase.RoundBreak && s.phaseT < BREAK.walkOut ? `b${s.round}` : '';
    if (key !== this.panelKey) {
      this.panelKey = key; this.panel.hidden = !key;
      if (key) {
        const [l, r] = [this.me, 1 - this.me] as const, a = roundWork(s, l), b = roundWork(s, r), t = (x: number): string => clockText(x);
        const row = (what: string, x: number, y: number, f: (v: number) => string = String): HTMLElement => h('tr', {}, h('td', { class: 'a num' }, h('span', { class: x > y ? 'lead' : '' }, f(x))), h('td', { class: 'm' }, what), h('td', { class: 'b num' }, h('span', { class: y > x ? 'lead' : '' }, f(y))));
        const left = h('strong', { class: 'num' }); this.breakClock = live(left);
        this.panel.replaceChildren(
          h('header', {}, h('h2', {}, `End of round ${s.round}`), h('p', {}, 'Next round in ', left)),
          h('table', { class: 'stats' }, h('caption', { class: 'sr' }, `Round ${s.round} statistics`), h('thead', {}, h('tr', {}, h('th', { style: 'text-align:left' }, ROSTER[s.fighters[l].def].last), h('th', {}), h('th', { style: 'text-align:right' }, ROSTER[s.fighters[r].def].last))), h('tbody', {},
            row('Significant strikes', a.sigLanded, b.sigLanded), row('Strikes thrown', a.thrown, b.thrown), row('Knockdowns', a.knockdowns, b.knockdowns), row('Takedowns', a.tdLanded, b.tdLanded), row('Control time', a.controlTicks, b.controlTicks, t))),
          h('div', { class: 'advice' }, h('h3', {}, 'Your corner'), cornerAdvice(s, this.me).map((x) => h('p', {}, x)), h('p', { class: 'soft' }, 'Hold ', h('kbd', {}, keyFor(this.o.input, 'disengage')), ' to have your corner stop the fight.')));
      }
    }
    if (key) this.breakClock(clockText(secs(60) - s.phaseT));
  }
  private breakClock: (t: string) => void = () => {};

  private ready(s: MatchState): void {
    const canSkip = (s.phase === MatchPhase.Intro && s.phaseT < INTRO.marks) || (s.phase === MatchPhase.RoundBreak && s.phaseT < BREAK.walkOut) || (s.phase === MatchPhase.Decision && s.phaseT < DECISION.reveal) || (s.phase === MatchPhase.Stopped && s.phaseT > secs(3));
    const mine = (s.readyMask >> this.me) & 1, theirs = (s.readyMask >> (1 - this.me)) & 1;
    const key = !canSkip || s.phaseT < secs(1.5) ? '' : `${mine}${theirs}${this.o.input.device}`;
    if (key === this.promptKey) return; this.promptKey = key;
    this.prompt.classList.toggle('on', key !== '');
    if (!key) return;
    const bit = READY_BUTTONS & Btn.LeadPunch, k = h('kbd', {}, comboKeys(this.o.input, bit)[0] ?? 'J');
    this.prompt.replaceChildren(...(mine ? [`Ready. Waiting for ${this.o.online ? 'your opponent' : 'the other corner'}`] : theirs && this.o.online ? ['Your opponent is ready. ', k, ' to skip ahead'] : [k, ' to skip ahead']));
  }

  private connection(): void {
    const st = this.session.status;
    if (!st.online) return;
    const bad = st.opponent !== 'ok' || st.self !== 'ok' || st.lossPct > 5 || st.rttMs > 180;
    this.netText(st.self === 'reconnecting' ? 'Reconnecting' : `${Math.round(st.rttMs / 10) * 10} ms${st.lossPct >= 2 ? `, ${Math.round(st.lossPct)}% lost` : ''}${bad && st.opponent === 'unstable' ? ', opponent unstable' : ''}`);
    this.net.classList.toggle('bad', bad);
    const n = Math.ceil(st.graceSeconds), c = Math.ceil(st.countdownSeconds ?? 0);
    const text = st.self === 'reconnecting' ? ['Your connection dropped', 'Trying to get back in. The fight is paused.'] : st.opponent === 'gone' ? ['Your opponent lost connection', `The fight is paused. They have ${n} seconds to come back, or you win.`]
      : st.phase === 'loading' ? ['Waiting for your opponent', 'They are still loading.'] : st.phase === 'countdown' && c > 0 && this.session.view().curr.tick > 0 ? ['Back on', `Resuming in ${c}`] : null;
    const key = text?.join() ?? '';
    if (key === this.linkKey) return; this.linkKey = key;
    this.link.hidden = !text; if (text) this.link.replaceChildren(h('h2', {}, text[0]), h('p', { class: 'num' }, text[1]));
  }
}

/**
 * The submission contest. The attacker's square and the defender's ring are different shapes as well as
 * different colours. Ring on square = the defence is working.
 */
function subPad(): { el: HTMLElement; update(s: MatchState, me: number, input: InputManager): void } {
  const atk = h('i', { class: 'atk' }), def = h('i', { class: 'def' }), tight = h('i'), esc = h('i');
  const title = h('h3', {}), stage = h('p', { class: 'soft' }), tell = h('p', { class: 'tell' });
  const el = h('section', { class: 'subpad', hidden: true }, h('header', {}, title, stage), h('div', { class: 'grid' }, atk, def), h('div', { class: 'gauge' }, h('span', {}, 'Lock'), h('div', {}, tight)), h('div', { class: 'gauge' }, h('span', {}, 'Escape'), h('div', { class: 'esc' }, esc)), tell);
  const pos = (e: HTMLElement): [(v: string) => void, (v: string) => void] => [styler(e, 'left'), styler(e, 'top')];
  const [ax, ay] = pos(atk), [dx, dy] = pos(def), tw = styler(tight, 'width'), ew = styler(esc, 'width'), setTitle = live(title), setStage = live(stage), danger = toggler(el, 'danger');
  let key = '', shown = false;
  const pct = (v: number): string => `${(50 + Math.max(-1, Math.min(1, v)) * 42).toFixed(1)}%`;
  return { el, update(s, me, input) {
    const q = s.grapple.sub, on = q.id !== 0 && q.attacker >= 0 && s.phase === MatchPhase.Fighting;
    if (on !== shown) { shown = on; el.hidden = !on; }
    if (!on) { key = ''; return; }
    // The simulation keeps both sticks raw, so right is right for whoever is looking.
    ax(pct(q.ax)); ay(pct(q.ay)); dx(pct(q.dx)); dy(pct(q.dy));
    tw(`${Math.round(q.tightness * 100)}%`); ew(`${Math.round(q.defense * 100)}%`); danger(q.danger > 0.6);
    setTitle((SUB_NAME[q.id] ?? '').replace(/^./, (c) => c.toUpperCase()));
    setStage(q.stage === SubStage.Setup ? 'Working for the grip' : q.stage === SubStage.Locked ? 'Locked in' : 'Finishing');
    const mine = q.attacker === me, k = `${mine}${q.attacker}${input.device}`;
    if (k === key) return; key = k;
    atk.className = `atk ${q.attacker ? 'red' : 'blue'}`; def.className = `def ${q.attacker ? 'blue' : 'red'}`;
    tell.replaceChildren(...(mine
      ? ['Hold a direction to take your square away from the ring, keep it there, and hold ', h('kbd', {}, keyFor(input, 'sub')), ' to squeeze.']
      : ['Put your ring over the square. When it covers, tap ', h('kbd', {}, keyFor(input, 'burst')), ' to break out.']));
  } };
}
/** For the results screen and tests. */
export const resultLine = (s: MatchState): string => `${s.winner < 0 ? 'Draw' : fullName(s.fighters[s.winner].def)}: ${finishName(s.finish, s.finishStrike, s.finishSub)}${isDecision(s.finish) ? '' : `, round ${s.round}, ${officialTime(s)}`}`;
