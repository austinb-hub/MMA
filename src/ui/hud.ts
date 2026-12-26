/** Everything drawn over the fight. Updated every frame, so nothing here writes to the page unless it changed. */
import type { MatchSession } from '../shared/session';
import type { MatchState, SimEvent } from '../shared/state';
import { ActionKind, MatchPhase, Mode, RefSignal, Stance } from '../shared/ids';
import { secs } from '../shared/constants';
import { Btn } from '../shared/input';
import { ROSTER } from '../data/roster';
import { POSITIONS, breakIn } from '../sim/grapple';
import { BREAK, DECISION, GLOVE_BUTTONS, INTRO, READY, READY_BUTTONS, RULES, introBeat, roundWork, totals } from '../sim/match';
import type { Hands } from '../input';
import type { HintLevel } from '../app/settings';
import { h, live, styler, toggler } from './dom';
import { LONGEST, STRIKES, isFinisher, nameOf, seqLength } from '../sim/combat';
import { comboKeys, hintRows, keyFor, keys, standingRows, strikePad, type AvailableMove } from './hints';
import { cap } from './glyphs';
import { condition, conditionNote, type Condition, type Photograph } from './condition';
import { cornerAdvice } from './advice';
import { announce } from './announce';
import { padView } from './groundPad';
import { clockText, lengthText, reachText, weightText } from './text';
import { JUDGE_NAMES } from './officials';

export interface HudOptions { input: Hands; /** Another player at the same screen, with keys of his own. */ second?: Hands; /** What the corner has noticed about how the other man reads you. */ advice?: () => string | null; units: 'metric' | 'imperial'; /** Asked every time, so the pause menu takes effect at once. */ hints: () => HintLevel; moves: (s: MatchState, who: number) => AvailableMove[]; tags?: [string, string]; online: boolean; practice?: boolean; /** Asks the renderer for a picture of a fighter. */ photograph?: Photograph }
/** What he tells them in the middle, line by line (`RULES`). */
const THE_RULES = ['We went over the rules', 'Protect yourself at all times', 'Obey my commands', 'Touch gloves if you want'];
const REF_SAYS: Partial<Record<RefSignal, string>> = {
  [RefSignal.Fight]: 'Fight', [RefSignal.Stop]: 'Stop', [RefSignal.StandUp]: 'Stand up', [RefSignal.Separate]: 'Break', [RefSignal.WaveOff]: 'It is over', [RefSignal.Work]: 'Work', [RefSignal.FightBack]: 'Show me something',
};

/** Seconds of notice before the referee separates or stands up a stalled pair. */
const BREAK_WARNING = 8;

export class Hud {
  readonly el: HTMLElement;
  private readonly me: 0 | 1;
  private readonly sides: { stamina: (v: string) => void; lost: (v: string) => void; low: (on: boolean) => void; guard: (v: string) => void; thin: (on: boolean) => void; broken: (on: boolean) => void; note: (t: string) => void; soft: (on: boolean) => void; cond: Condition; noteAt: number }[] = [];
  private readonly clock: (t: string) => void; private readonly round: (t: string) => void; private readonly late: (on: boolean) => void;
  private readonly bugHidden: (on: boolean) => void;
  private readonly ref = h('p', { class: 'refsays', role: 'status' }); private refT = 0;
  private readonly again = h('p', { class: 'again' }, 'Replay'); /** The renderer is showing the finish again. */ readonly replay = toggler(this.again, 'on');
  private readonly soon = h('p', { class: 'soon num', role: 'status' }); private readonly soonText = live(this.soon); private readonly soonOn = toggler(this.soon, 'on');
  /** A list and a display for submissions for everybody who plays here: his own on his own side. */
  private readonly players: { who: 0 | 1; input: Hands; box: HTMLElement; key: string; wait: number; alarm: string; pad: ReturnType<typeof padView> }[];
  private readonly third = h('section', { class: 'third' }); private thirdKey = '';
  private readonly panel = h('section', { class: 'breakpanel', hidden: true }); private panelKey = '';
  private readonly fps = h('p', { class: 'num' }); private readonly fpsText = live(this.fps); private pictures = 0; private since = 0; private readonly net = h('p', { class: 'net num' }); private readonly netText = live(this.net);
  private readonly link = h('section', { class: 'linkdown', role: 'alert', hidden: true }); private linkKey = '';
  private readonly prompt = h('p', { class: 'prompt' }); private promptKey = '';

  constructor(private readonly session: MatchSession, private readonly o: HudOptions) {
    const me = (this.me = session.localIndex), order = [me, 1 - me];
    this.players = [o.input, ...(o.second ? [o.second] : [])].map((input, k) => ({ who: (k ? 1 - me : me) as 0 | 1, input, box: h('section', { class: `hints ${k ? 'other' : ''}`, 'aria-label': o.second ? `Player ${k + 1}, options` : 'Your options' }), key: '', wait: 0, alarm: '', pad: padView() }));
    const clock = h('span', { class: 'clock num' }), round = h('span', { class: 'roundno' }), mid = h('div', { class: 'mid' }, clock, round);
    this.clock = live(clock); this.round = live(round); this.late = toggler(mid, 'late');
    const cards = order.map((i, k) => {
      const f = ROSTER[session.config.fighters[i]], fill = h('i'), lost = h('b'), bar = h('div', { class: 'wind', role: 'img', 'aria-label': `${f.last} stamina` }, fill, lost), keep = h('i'), guard = h('div', { class: 'guardbar', role: 'img', 'aria-label': `${f.last} guard` }, keep), note = h('p', { class: 'cond' }), cond = condition(i as 0 | 1, this.o.photograph);
      this.sides[i] = { stamina: styler(fill, 'width'), lost: styler(lost, 'width'), low: toggler(bar, 'low'), guard: styler(keep, 'width'), thin: toggler(guard, 'thin'), broken: toggler(guard, 'broken'), note: live(note), soft: toggler(note, 'soft'), cond, noteAt: -1 };
      return h('div', { class: `man ${i ? 'red' : 'blue'} ${k ? 'right' : 'left'}` }, h('div', { class: 'figure' }, cond.el),
        h('div', { class: 'info' }, h('p', { class: 'name' }, f.last, this.o.tags && h('small', {}, this.o.tags[i])), bar, guard, note));
    });
    const bug = h('div', { class: 'bug' }, cards[0], mid, cards[1]);
    this.bugHidden = toggler(bug, 'away');
    this.el = h('div', { class: `hud ${o.second ? 'pair' : ''}` }, bug, this.ref, this.soon, this.again, this.players.map((p) => [p.box, p.pad.el]), this.third, this.panel, this.prompt, h('div', { class: 'speeds' }, this.fps, this.net), this.link);
  }

  update(s: MatchState, events: SimEvent[], dt: number): void {
    // Once the result is up it has the bottom of the picture to itself.
    const live_ = s.phase === MatchPhase.Fighting || (s.phase === MatchPhase.Stopped && s.phaseT <= secs(2));
    this.bugHidden(!(live_ || (s.phase === MatchPhase.Intro && s.phaseT > INTRO.marks) || (s.phase === MatchPhase.RoundBreak && s.phaseT > BREAK.cut)));
    const next = s.phase === MatchPhase.RoundBreak ? 1 : 0; // the bar comes in with the men, and it is already the next round's
    this.clock(this.o.practice ? 'Gym' : clockText(next ? s.rules.roundTicks : s.clock)); this.round(this.o.practice ? 'No clock' : `Round ${s.round + next} of ${s.rounds}`);
    this.late(s.phase === MatchPhase.Fighting && !this.o.practice && s.clock <= secs(10));
    // The bars run with the picture. Wounds and words wait for the server, so that nothing is shown and then taken back.
    const sure = this.session.view().conf ?? s;
    sure.fighters.forEach((c, i) => {
      const u = this.sides[i], f = s.fighters[i];
      const have = Math.round(f.stamina * 100);
      u.stamina(`${have}%`); u.lost(`${100 - Math.round(f.staminaMax * 100)}%`); u.low(f.stamina < 0.25); const open = f.guardOut > 0; u.guard(`${open ? 0 : Math.round((1 - f.guardWear) * 100)}%`); u.thin(!open && f.guardWear > 0.65); u.broken(open); u.cond.update(c, sure.tick, dt);
      // With nothing to report the line names the bar above it, which is how a newcomer learns what it is.
      // It changes on the beat of the fight's clock, so both players read the same words at the same moment.
      const beat = Math.floor(sure.tick / 48), n = beat === u.noteAt ? this.notes[i] : (this.notes[i] = conditionNote(c, c.stance === Stance.Orthodox)); u.noteAt = beat; const says = this.say[i]; this.moment(s, i); if (says.t > 0) says.t -= dt; const word = !open && says.t > 0 ? says.text : ''; u.note(open ? 'Guard broken' : word || n || `Stamina ${have}%`); u.soft(!open && !n && !word);
    });
    this.timing(events); this.refSays(s, events, dt);
    this.breakSoon(s);
    for (const p of this.players) { this.hints(p, s, dt); p.pad.update(s, p.who, p.input, this.o.hints() !== 'off' || !!this.o.practice); }
    this.lowerThird(s);
    this.between(s);
    this.ready(s);
    this.rate(); this.connection();
  }

  private readonly notes = ['', ''];
  /** What has just happened to each of them, for as long as it takes to read. */
  private readonly say = [{ text: '', t: 0 }, { text: '', t: 0 }];
  /** A combination while it grows, and the moment it falls apart: his to use, yours to learn from. */
  private moment(s: MatchState, i: number): void {
    const f = s.fighters[i], says = this.say[i], a = f.action;
    if (f.mode === Mode.Standing && f.offbeat > 0) { says.text = seqLength(a.seq) >= LONGEST ? 'Combination over' : 'Same side twice'; says.t = 0.5; }
    else if (a.kind === ActionKind.Strike && a.combo > 0 && f.mode === Mode.Standing) { says.text = isFinisher(a.strike) ? `${STRIKES[a.strike].name}!` : nameOf(a.seq) || `${a.combo + 1} hits`; says.t = isFinisher(a.strike) ? 1.4 : 0.7; }
  }
  private readonly timing = (events: SimEvent[]): void => { for (const e of events) if (e.type === 'sprawl' && (this.o.second || e.who === this.me)) { const says = this.say[e.who]; says.text = e.off === 0 ? 'Sprawl in time' : e.off < 0 ? 'Sprawl too early' : 'Sprawl too late'; says.t = 1.6; } };

  private refSays(s: MatchState, events: SimEvent[], dt: number): void {
    // Before a round his lines follow his own clock, so words, voice and hands go together whoever joined late.
    const r = s.ref, line = r.signal === RefSignal.Rules ? THE_RULES[RULES.filter((t) => r.t >= t).length - 1] : r.signal === RefSignal.Ready && r.t < READY.hand ? `${ROSTER[s.fighters[r.t >= READY.ask[1] ? 1 : 0].def].last}, you ready?` : '';
    if (line && s.phase !== MatchPhase.Fighting && !(r.signal === RefSignal.Rules && r.t > RULES[3] + secs(1.6))) { this.ref.textContent = line; this.refT = 0.25; }
    // Striking only: whoever is down is counted.
    const low = s.rules.striking && s.phase === MatchPhase.Fighting ? s.fighters.find((f) => f.mode === Mode.KnockedDown && f.modeT >= 60) : undefined; if (low) { this.ref.textContent = String(Math.floor(low.modeT / 60)); this.refT = 0.4; }
    for (const e of events) if (e.type === 'ref') { const t = REF_SAYS[e.signal as RefSignal]; if (t) { this.ref.textContent = t; this.refT = 1.6; } }
      else if (e.type === 'bell' && e.kind === 'tenSeconds') { this.ref.textContent = 'Ten seconds'; this.refT = 1.6; }
    this.refT -= dt; this.ref.classList.toggle('on', this.refT > 0);
  }

  /** The referee's patience is a rule of the game, so the last seconds of it are shown. A submission stops the count. */
  private breakSoon(s: MatchState): void {
    const t = s.phase === MatchPhase.Fighting && s.grapple.sub.id === 0 && !this.o.practice ? breakIn(s) : -1, on = t >= 0 && t <= secs(BREAK_WARNING);
    this.soonOn(on); if (!on) return;
    const n = Math.ceil(t / secs(1)), what = POSITIONS[s.grapple.pos].standing ? 'breaks the clinch' : 'stands you up';
    this.soonText(n > 0 ? `Referee ${what} in ${n}` : `Referee ${what} any moment`);
  }

  private hints(p: Hud['players'][number], s: MatchState, dt: number): void {
    // Two displays for a submission leave no room for two lists.
    const held = s.fighters[p.who].mode === Mode.Grappling, on = s.phase === MatchPhase.Fighting && !(this.o.second && s.grapple.sub.id !== 0) && (this.o.hints() === 'all' || (this.o.hints() === 'grappling' && held));
    if (!on) { if (p.key) { p.key = ''; p.box.replaceChildren(); } return; }
    // A few times a second is plenty, and lets the eye settle on a list. Danger does not wait.
    const rows = held ? [] : standingRows(s, p.who), four = held ? null : strikePad(s, p.who), alarm = four ? four.map((c) => c.state[1] + c.label).join() + rows.filter((r) => r.urgent || r.next || r.special).map((r) => r.label).join() : rows.some((r) => r.urgent) ? '!' : '';
    if ((p.wait -= dt) > 0 && alarm === p.alarm) return; p.wait = held ? 0.1 : 0.25; p.alarm = alarm;
    if (held && !(s.grapple.pos !== 0 && !POSITIONS[s.grapple.pos].standing)) rows.push(...hintRows(s, p.who, this.o.moves(s, p.who)));
    const dev = p.input.device, key = `${dev}${p.input.version}|${held}|${four?.map((c) => c.label + c.state) ?? ''}|${rows.map((r) => `${r.label}${Math.round(r.chance * 5)}${r.urgent}${r.later}${r.next}${r.special}`).join('|')}`;
    if (key === p.key) return; p.key = key;
    p.box.classList.toggle('standing', !held);
    // Kicks lie over punches on a keyboard and under them on a controller, so that is how they are shown.
    const order = dev === 'keyboard' ? [2, 3, 0, 1] : [0, 1, 2, 3];
    p.box.replaceChildren(...(four ? [h('div', { class: 'four' }, order.map((k) => h('div', { class: `cell ${four[k].state}` }, keys(comboKeys(p.input, four[k].bits)), h('span', {}, four[k].label))))] : []), ...rows.map((r) => h('div', { class: `hint ${r.urgent ? 'urgent' : ''} ${r.later ? 'later' : ''} ${r.next ? 'next' : ''} ${r.special ? 'special' : ''}` }, keys(comboKeys(p.input, r.bits, r.mx, r.mz)), h('span', {}, r.label, r.hold && h('small', {}, 'hold')),
        r.chance >= 0 && h('span', { class: 'odds', role: 'img', 'aria-label': `${Math.round(r.chance * 100)} percent`, style: `--p:${Math.round(r.chance * 100)}%` }))));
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
        h('p', {}, [f.nickname && `“${f.nickname}”`, f.from && `from ${f.from}`].filter(Boolean).join(', ')), h('p', { class: 'num' }, `${f.record ? `${f.record.replace(/-/g, '–')}   ` : ''}${lengthText(p.heightM, u)}   ${weightText(p.massKg, u)}   ${reachText(p.reachM, u)} reach`)]);
    }
    if (s.phase === MatchPhase.Stopped && s.phaseT > secs(2)) {
      const side = s.winner === 0 ? 'blue' : s.winner === 1 ? 'red' : 'wide', a = announce(s);
      return this.setThird('finish', side, () => [h('p', { class: 'kicker' }, a.how), h('h2', {}, a.name), h('p', { class: 'num' }, a.detail)]);
    }
    if (s.phase === MatchPhase.Decision) {
      const shown = Math.min(3, Math.floor(s.phaseT / (DECISION.reveal / 4))), done = s.phaseT >= DECISION.reveal, cards = totals(s), a = announce(s), [l, r] = [this.me, 1 - this.me] as const, who = (i: number): string => ROSTER[s.fighters[i].def].last;
      return this.setThird(`cards${shown}${done}`, done && s.winner >= 0 ? (s.winner ? 'red' : 'blue') : 'wide', () => done
        ? [h('p', { class: 'kicker' }, a.how), h('h2', {}, a.name), h('p', { class: 'num' }, a.detail)]
        : [h('p', { class: 'kicker' }, `After ${s.rounds === 1 ? 'one round' : `${['', '', 'two', 'three', 'four', 'five'][s.rounds]} rounds`} we go to the judges’ scorecards`),
          h('p', { class: 'cardline names' }, h('span', {}), h('strong', {}, who(l)), h('strong', {}, who(r))),
          ...cards.map((c, j) => h('p', { class: `num cardline ${j < shown ? '' : 'unread'}` }, h('span', {}, JUDGE_NAMES[j]), h('strong', {}, String(c[l])), h('strong', {}, String(c[r]))))]);
    }
    this.setThird('', '', () => []);
  }

  private between(s: MatchState): void {
    // Cleared as they walk out, so the start of the round is not hidden behind the last one's numbers.
    const key = s.phase === MatchPhase.RoundBreak && s.phaseT < BREAK.up ? `b${s.round}` : '';
    if (key !== this.panelKey) {
      this.panelKey = key; this.panel.hidden = !key;
      if (key) {
        const [l, r] = [this.me, 1 - this.me] as const, a = roundWork(s, l), b = roundWork(s, r), t = (x: number): string => clockText(x);
        const row = (what: string, x: number, y: number, f: (v: number) => string = String): HTMLElement => h('tr', {}, h('td', { class: 'a num' }, h('span', { class: x > y ? 'lead' : '' }, f(x))), h('td', { class: 'm' }, what), h('td', { class: 'b num' }, h('span', { class: y > x ? 'lead' : '' }, f(y))));
        const left = h('strong', { class: 'num' }); this.breakClock = live(left);
        this.panel.replaceChildren(
          h('header', {}, h('h2', {}, `End of round ${s.round}`), h('p', {}, 'Next round in ', left)),
          h('table', { class: 'stats' }, h('caption', { class: 'sr' }, `Round ${s.round} statistics`), h('thead', {}, h('tr', {}, h('th', { style: 'text-align:left' }, ROSTER[s.fighters[l].def].last), h('th', {}), h('th', { style: 'text-align:right' }, ROSTER[s.fighters[r].def].last))), h('tbody', {},
            row('Significant strikes', a.sigLanded, b.sigLanded), row('Strikes thrown', a.thrown, b.thrown), row('Knockdowns', a.knockdowns, b.knockdowns), s.rules.striking ? null : [row('Takedowns', a.tdLanded, b.tdLanded), row('Control time', a.controlTicks, b.controlTicks, t)])),
          h('div', { class: 'advice' }, this.o.second ? this.players.map((p) => { const say = cornerAdvice(s, p.who)[0]; return say && [h('h3', {}, this.o.tags?.[p.who] ?? ''), h('p', {}, say)]; }) : [h('h3', {}, 'Your corner'), [this.o.advice?.() ?? '', ...cornerAdvice(s, this.me)].filter(Boolean).slice(0, 2).map((x) => h('p', {}, x))],
            h('p', { class: 'soft' }, 'Hold ', this.players.map((p, i) => [i > 0 && ' or ', cap(keyFor(p.input, 'disengage'))]), ' to have your corner stop the fight.')));
      }
    }
    if (key) this.breakClock(clockText(BREAK.end - s.phaseT));
  }
  private breakClock: (t: string) => void = () => {};

  private ready(s: MatchState): void {
    const canSkip = (s.phase === MatchPhase.Intro && s.phaseT < INTRO.marks) || (s.phase === MatchPhase.RoundBreak && s.phaseT < BREAK.ask) || (s.phase === MatchPhase.Decision && s.phaseT < DECISION.reveal) || (s.phase === MatchPhase.Stopped && s.phaseT > secs(3));
    const mine = (s.readyMask >> this.me) & 1, theirs = (s.readyMask >> (1 - this.me)) & 1;
    const gloves = s.phase === MatchPhase.Intro && s.phaseT > 60 && s.phaseT < INTRO.fight - secs(0.5);
    const key = !gloves && (!canSkip || s.phaseT < secs(1.5)) ? '' : `${gloves}${canSkip}${mine}${theirs}${this.players.map((p) => `${p.input.device}${p.input.version}`)}`;
    if (key === this.promptKey) return; this.promptKey = key;
    this.prompt.classList.toggle('on', key !== '');
    if (!key) return;
const all = (bits: number, who = this.players): (HTMLElement | string | false)[] => who.flatMap((p, i) => [i > 0 && ' ', cap(comboKeys(p.input, bits)[0] ?? 'Not set')]);
    const hand = gloves ? [h('span', { class: 'gloves' }, all(GLOVE_BUTTONS & Btn.LeadPunch), ' hold to touch gloves, let go to pull away')] : [];
    const say = !canSkip ? [] : this.o.second ? (mine || theirs ? [`${this.o.tags?.[mine ? this.me : 1 - this.me] ?? ''} wants to skip. `, ...all(READY_BUTTONS, this.players.filter((p) => !((s.readyMask >> p.who) & 1))), ' to agree'] : [...all(READY_BUTTONS), ' to skip, if you both agree'])
      : mine ? [`You want to skip. Waiting for ${this.o.online ? 'your opponent' : 'the other corner'}`] : theirs && this.o.online ? ['Your opponent wants to skip. ', ...all(READY_BUTTONS), ' to agree'] : [...all(READY_BUTTONS), this.o.online ? ' to skip, if you both agree' : ' to skip'];
    this.prompt.replaceChildren(h('span', {}, hand, say));
  }

  /** Pictures a second, twice a second. */
  private rate(): void { const now = performance.now(), t = now - this.since; this.pictures++; if (t < 500) return; if (t < 2000) this.fpsText(`${Math.round((this.pictures * 1000) / t)} FPS`); this.pictures = 0; this.since = now; }
  private connection(): void {
    const st = this.session.status;
    if (!st.online) return;
    const bad = st.opponent !== 'ok' || st.self !== 'ok' || st.lossPct > 5 || st.rttMs > 180;
    // How fast the line is says nothing while nobody is at the other end of it, or before it has been measured.
    this.netText(st.self === 'reconnecting' ? 'Reconnecting' : st.opponent === 'gone' || st.rttMs <= 0 ? '' : `${Math.round(st.rttMs / 10) * 10} ms${st.lossPct >= 2 ? `, ${Math.round(st.lossPct)}% lost` : ''}${bad && st.opponent === 'unstable' ? ', opponent unstable' : ''}`);
    this.net.classList.toggle('bad', bad);
    const n = Math.ceil(st.graceSeconds), c = Math.ceil(st.countdownSeconds ?? 0);
    const text = st.self === 'reconnecting' ? ['Your connection dropped', 'Trying to get back in. The fight is paused.'] : st.opponent === 'gone' ? ['Your opponent lost connection', `The fight is paused. They have ${n} seconds to come back, or you win.`]
      : st.phase === 'loading' ? ['Waiting for your opponent', 'They are still loading.'] : st.phase === 'countdown' && c > 0 && this.session.view().curr.tick > 0 ? ['Back on', `Resuming in ${c}`] : null;
    const key = text?.join() ?? '';
    if (key === this.linkKey) return; this.linkKey = key;
    this.link.hidden = !text; if (text) this.link.replaceChildren(h('h2', {}, text[0]), h('p', { class: 'num' }, text[1]));
  }
}
