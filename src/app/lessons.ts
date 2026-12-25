/** Six lessons. Each step names one thing, shows the keys for it, sets the scene and watches for it to happen. */
import type { InputFrame } from '../shared/input';
import { Btn, NEUTRAL_INPUT } from '../shared/input';
import type { MatchState, SimEvent } from '../shared/state';
import { ActionKind, HitResult, MatchPhase, Mode, Move, Pos, Region, StrikeId as S, Sub } from '../shared/ids';
import { secs } from '../shared/constants';
import { ROSTER } from '../data/roster';
import { createMatch, type MatchConfig } from '../sim';
import { POSITIONS } from '../sim/grapple';
import { button, h } from '../ui/dom';
import { comboKeys, keys } from '../ui/hints';
import type { InputManager } from '../input';
import type { PracticeHost } from './app';
import { LocalSession } from './localSession';
import { heal, putInPosition, putInSub, standApart } from './situations';

/** You are always fighter 0, in the blue corner. */
interface Step {
  say: string;
  /** Btn bits and direction to show as keys. */
  keys?: [number, number?, number?][];
  scene?: (s: MatchState) => void;
  partner?: (s: MatchState) => InputFrame;
  /** Seen in the events of this tick or in the state after it. `n` counts what `tally` has seen this step. */
  done: (s: MatchState, e: SimEvent[], memo: { n: number; t: number }) => boolean;
  /** What to say when the keys were right and something else came out. Empty when there is nothing to put right. */
  wrong?: (s: MatchState, e: SimEvent[]) => string;
}
export interface Lesson { id: string; title: string; about: string; fighters: [number, number]; steps: Step[] }

const { LeadPunch: LP, RearPunch: RP, LeadKick: LK, RearKick: RK, Body: B, Mod: M, Power: P, Guard: G, Head: H, Grapple: GR, Sub: SU, Burst: X, Disengage: D } = Btn;
const still = (): InputFrame => NEUTRAL_INPUT;
const tap = (b: number, every: number, mx = 0) => (s: MatchState): InputFrame => ({ b: s.phaseT % every === 0 ? b : 0, mx, mz: 0 });
const landed = (e: SimEvent[], id: S | null): boolean => e.some((x) => x.type === 'contact' && x.who === 0 && (id === null || x.strike === id) && (x.result === HitResult.Clean || x.result === HitResult.Partial || x.result === HitResult.Blocked));
const count = (m: { n: number }, hit: boolean, want: number): boolean => { if (hit) m.n++; return m.n >= want; };
const close = (z: number) => (s: MatchState): void => standApart(s, z);
/** Walks you down, then throws: enough warning to learn the timing. */
const thrower = (b: number, every: number) => (s: MatchState): InputFrame => {
  const [me, him] = s.fighters, d = Math.hypot(me.x - him.x, me.z - him.z), k = s.phaseT % every;
  return { b: k === 0 && d < 1.7 ? b : 0, mx: d > 1.25 ? 90 : d < 1.05 ? -60 : 0, mz: 0 };
};
const apart = (s: MatchState): number => Math.hypot(s.fighters[0].x - s.fighters[1].x, s.fighters[0].z - s.fighters[1].z);
const threw = (e: SimEvent[], ...ids: S[]): boolean => e.some((x) => x.type === 'strike' && x.who === 0 && ids.includes(x.strike));
const metHis = (e: SimEvent[], r: HitResult[]): boolean => e.some((x) => x.type === 'contact' && x.who === 1 && r.includes(x.result));
const moved = (e: SimEvent[], who: number, move?: Move): boolean => e.some((x) => x.type === 'grapple' && x.who === who && x.outcome === 'success' && (move === undefined || x.move === move));

/** He pressed something that does not follow, and stands there for a moment without a punch. */
const offRhythm = (s: MatchState): string => (s.fighters[0].offbeat > 0 ? 'Same side twice, so it broke your rhythm. Wait for your hands to come back, then start again from the first key.' : '');
export const LESSONS: readonly Lesson[] = [
  { id: 'striking', title: 'Hands and feet', about: 'Straight punches, hooks, kicks, and why distance decides which one you get.', fighters: [0, 1], steps: [
    { say: 'Walk him down. Moving toward him is always toward him, wherever he is.', keys: [[0, 1]], partner: still, scene: close(2.2), done: (s) => Math.hypot(s.fighters[0].x - s.fighters[1].x, s.fighters[0].z - s.fighters[1].z) < 1.35 },
    { say: 'Land three jabs. It is the fastest thing you have and it costs almost nothing.', keys: [[LP]], partner: still, done: (_s, e, m) => count(m, landed(e, S.Jab), 3) },
    { say: 'Jab, then cross. Press the second as the first lands and the hips carry it.', keys: [[LP], [RP]], partner: still, done: (s, e) => landed(e, S.Cross) && s.fighters[0].action.combo > 0 },
    { say: 'Left, right, left. Change sides every time and it keeps flowing. The third one turns into a hook by itself.', keys: [[LP], [RP], [LP]], partner: still, wrong: offRhythm, done: (s, e) => (landed(e, S.LeadHook) || landed(e, S.LeadElbow)) && s.fighters[0].action.combo > 1 },
    { say: 'Hands or feet, it does not matter: left, right, left, and a kick from the right. Four is the most you get in one go.', keys: [[LP], [RP], [LP], [RK]], partner: still, wrong: offRhythm, done: (s, e) => (landed(e, S.RearLowKick) || landed(e, S.CalfKick)) && s.fighters[0].action.combo > 2 },
    { say: 'From the third one on, hold commit for a special finish. Jab, cross, then commit and the lead punch: a gazelle hook. Every button has its own.', keys: [[LP], [RP], [P | LP]], partner: still, wrong: offRhythm, done: (_s, e) => landed(e, S.GazelleHook) },
    { say: 'Bend the arm for a hook. Up close the same keys give you an elbow.', keys: [[M | LP]], partner: still, done: (_s, e) => landed(e, S.LeadHook) || landed(e, S.LeadElbow) },
    { say: 'Go to the body. It empties his lungs and takes his legs in the later rounds.', keys: [[B | RP]], partner: still, done: (_s, e, m) => count(m, e.some((x) => x.type === 'contact' && x.who === 0 && x.region === Region.Body), 2) },
    { say: 'Kick the leg. Two or three are nothing. Ten are a problem.', keys: [[RK]], partner: still, done: (_s, e, m) => count(m, landed(e, S.RearLowKick) || landed(e, S.CalfKick), 2) },
    { say: 'A straight front kick keeps him where you want him. Throw it from a step away.', keys: [[M | RK]], partner: (s) => { const d = apart(s); return { b: 0, mx: d > 1.45 ? 70 : d < 1.25 ? -90 : 0, mz: 0 }; }, scene: close(1), wrong: (_s, e) => (threw(e, S.RearKnee, S.LeadKnee) ? 'Too close: the same keys gave you a knee. Step back and try again.' : ''), done: (_s, e) => landed(e, S.RearTeep) || landed(e, S.LeadTeep) },
    { say: 'Now commit. Held on a kick it goes to the head. Miss it and you will feel it.', keys: [[P | RK]], wrong: (_s, e) => (threw(e, S.RearLowKick, S.CalfKick) ? 'That one went low. Hold the first key before you kick, and keep it down.' : ''), partner: still, scene: close(0.7), done: (_s, e) => landed(e, S.RearHeadKick) },
  ] },
  { id: 'defence', title: 'Not getting hit', about: 'Guard, parries, slips and checks. Everything here is about when.', fighters: [0, 1], steps: [
    { say: 'Hold your guard up and let three punches hit your arms. The thin bar by your name is your guard: at zero it breaks, and it fills again when you let go.', keys: [[G]], partner: thrower(RP, 90), scene: close(0.8), done: (_s, e, m) => count(m, metHis(e, [HitResult.Blocked, HitResult.Parried]), 3) },
    { say: 'Do not hold it this time. Tap guard just as the jab arrives and you knock it aside.', keys: [[G]], partner: thrower(LP, 100), scene: close(0.8), done: (_s, e) => metHis(e, [HitResult.Parried]) },
    { say: 'Slip to the side. Your head moves off the line and he hits nothing.', keys: [[H, 0, -1]], partner: thrower(RP, 100), scene: close(0.8), done: (s, e, m) => count(m, metHis(e, [HitResult.Slipped]) || Math.abs(s.fighters[0].hx) > 0.08 && metHis(e, [HitResult.Miss]) /* gone early is gone as well */, 2) },
    { say: 'He is kicking your lead leg. Lift the shin into it.', keys: [[G | LK]], partner: thrower(RK, 120), scene: close(0.85), done: (_s, e) => metHis(e, [HitResult.Checked]) },
    { say: 'He is going to the body now. Bring the guard down to your ribs.', keys: [[G | B]], partner: thrower(RP | B, 100), scene: close(0.8), done: (_s, e, m) => count(m, metHis(e, [HitResult.Blocked, HitResult.Caught]), 2) },
    { say: 'Duck under, then punch from down there. That is an uppercut.', keys: [[H, 1], [RP]], partner: thrower(LP | M, 120), scene: close(0.75), done: (_s, e) => landed(e, S.RearUppercut) || landed(e, S.LeadUppercut) },
    { say: 'Explode backwards out of range when it gets hot.', keys: [[X, -1]], partner: thrower(LP, 80), scene: close(0.75), done: (s) => s.fighters[0].action.kind === ActionKind.Burst && Math.abs(s.fighters[0].action.dir) > 1.5 && s.fighters[0].action.dir < 5 },
  ] },
  { id: 'clinch', title: 'The clinch', about: 'Tying up, fighting for position, knees, and getting out.', fighters: [5, 6], steps: [
    { say: 'Step in and tie him up.', keys: [[GR]], partner: still, scene: close(0.62), done: (s) => s.grapple.pos !== 0 && s.grapple.move === 0 },
    { say: 'Pummel inside for a better hold. In the clinch, right means forward and left means back out.', keys: [[GR, 1]], partner: still, scene: (s) => putInPosition(s, Pos.CollarTie, 0), done: (_s, e) => moved(e, 0) },
    { say: 'Take the double collar tie: both hands behind his head.', keys: [[M | GR, 1]], partner: still, scene: (s) => putInPosition(s, Pos.CollarTie, 0), done: (s) => s.grapple.pos === Pos.ThaiClinch && s.grapple.move === 0 },
    { say: 'Now the knees. Land two.', keys: [[RK]], partner: still, scene: (s) => putInPosition(s, Pos.ThaiClinch, 0), done: (_s, e, m) => count(m, e.some((x) => x.type === 'contact' && x.who === 0), 2) },
    { say: 'He has you now. Hold guard to fight his hands, then push off and keep backing out.', keys: [[G], [D, -1]], partner: still, scene: (s) => putInPosition(s, Pos.CollarTie, 1), done: (s) => s.grapple.pos === Pos.None },
  ] },
  { id: 'takedowns', title: 'Takedowns', about: 'Shooting behind punches, finishing, and stuffing his.', fighters: [2, 0], steps: [
    { say: 'Shoot for both legs from just outside punching range.', keys: [[B | GR]], partner: still, scene: close(0.72), done: (s) => s.grapple.pos === Pos.DoubleLegShot && s.grapple.move === 0 },
    { say: 'You are in on his hips. Drive through him.', keys: [[GR, 1]], partner: still, scene: (s) => putInPosition(s, Pos.DoubleLegShot, 0), done: (s) => s.grapple.pos !== 0 && !POSITIONS[s.grapple.pos].standing && s.grapple.top === 0 },
    { say: 'Do it properly: make him worry about a punch, then shoot. Jab, then change levels.', keys: [[LP], [B | GR]], partner: (s) => ({ b: G, mx: 0, mz: s.tick % 200 < 100 ? 40 : -40 }), scene: close(0.75), done: (s, e, m) => { if (landed(e, null)) m.t = s.tick; return m.t > 0 && s.tick - m.t < 90 && s.grapple.pos !== 0; } },
    { say: 'From the clinch, trip him. Up or down picks the side.', keys: [[GR, 0, 1]], partner: still, scene: (s) => putInPosition(s, Pos.BodyLock, 0), done: (s) => s.grapple.pos !== 0 && !POSITIONS[s.grapple.pos].standing && s.grapple.top === 0 },
    { say: 'Your turn to defend. When he drops for your legs, throw your hips back once, as he arrives. The fresher he is, the less time you have. The more tired you are, the earlier you must go.', keys: [[D]], wrong: (_s, e) => { const x = e.find((q) => q.type === 'sprawl' && q.who === 0); return !x || x.type !== 'sprawl' || x.off === 0 ? '' : x.off < 0 ? 'Too early: your hips were on the way back when he came. Wait for him to drop.' : 'Too late: he was on your legs already. Go as soon as he drops.'; }, partner: (s) => { const d = Math.hypot(s.fighters[0].x - s.fighters[1].x, s.fighters[0].z - s.fighters[1].z); return { b: s.phaseT % 150 === 60 && d < 1.7 ? B | GR : 0, mx: d > 1.35 ? 80 : 0, mz: 0 }; }, scene: close(0.72), done: (s) => s.grapple.pos === Pos.SprawlPos },
  ] },
  { id: 'ground', title: 'On the floor', about: 'Pushing the weight, the four moves, switching, countering and getting back up.', fighters: [6, 4], steps: [
    { say: 'The white dot is the weight of you both. Push it forward and hold it there.', keys: [[0, 1]], partner: still, scene: (s) => putInPosition(s, Pos.HalfGuard, 0), done: (s, _e, m) => count(m, s.grapple.wx > 0.5, 30) },
    { say: 'Every direction is a move. When the dot is there it lights up, and that is when to go.', keys: [[0, 1], [GR, 1]], partner: still, scene: (s) => putInPosition(s, Pos.HalfGuard, 0), done: (_s, e) => moved(e, 0) },
    { say: 'He pushes back now. Do not fight it: push up, feel him lean into you, then go down. He has done half of it for you.', keys: [[0, 0, -1], [GR, 0, 1]], partner: (s) => ({ b: 0, mx: 0, mz: s.grapple.wz < 0.05 ? -127 : 0 }), scene: (s) => putInPosition(s, Pos.HalfGuard, 0), done: (_s, e) => moved(e, 0) },
    { say: 'The same in the middle of a move. Start one way, and when he throws himself against it, switch.', keys: [[GR, 0, -1], [GR, 0, 1]], partner: (s) => { const g = s.grapple; return { b: 0, mx: 0, mz: g.move !== 0 && g.mover === 0 ? g.lane * 127 : 0 }; }, scene: (s) => putInPosition(s, Pos.FullGuard, 0), done: (s, e, m) => { if (s.grapple.links > 0 && s.grapple.mover === 0) m.t = 1; return m.t === 1 && moved(e, 0); } },
    { say: 'Now he goes for something. Push straight back against it until he gives up.', keys: [[0, 1]], partner: (s) => ({ b: s.phaseT % 170 === 40 ? GR : 0, mx: s.phaseT % 170 > 24 && s.phaseT % 170 < 150 ? 127 : 0, mz: 0 }), scene: (s) => putInPosition(s, Pos.FullGuard, 1), done: (_s, e) => e.some((x) => x.type === 'grapple' && x.who === 1 && x.outcome === 'fail') },
    { say: 'Or go with it. He throws the weight forward, and behind him something lights up. Take it.', keys: [[GR, -1]], partner: (s) => ({ b: s.phaseT % 200 === 70 ? GR : 0, mx: s.phaseT % 200 > 20 && s.phaseT % 200 < 190 ? 127 : 0, mz: 0 }), scene: (s) => putInPosition(s, Pos.Mount, 1), done: (_s, e) => moved(e, 0) },
    { say: 'On top, sit back and hit. The further back you sit the harder it lands, and the easier you are to move.', keys: [[0, -1], [RP]], partner: still, scene: (s) => putInPosition(s, Pos.Mount, 0), done: (_s, e, m) => count(m, e.some((x) => x.type === 'contact' && x.who === 0), 4) },
    { say: 'And from the bottom, get up.', keys: [[D]], partner: still, scene: (s) => putInPosition(s, Pos.FullGuard, 1, 0.3), done: (s) => s.grapple.pos === Pos.None && s.fighters[0].mode === Mode.Standing },
  ] },
  { id: 'subs', title: 'Submissions', about: 'Holding him in the middle, squeezing, and getting to the edge when it is you.', fighters: [3, 1], steps: [
    { say: 'You have his back. Go for the choke.', keys: [[SU, 1]], partner: still, scene: (s) => putInPosition(s, Pos.BackControl, 0), done: (s) => s.grapple.sub.id !== 0 && s.grapple.sub.attacker === 0 },
    { say: 'He is caught while the dot is in the middle. Hold it and squeeze.', keys: [[SU]], partner: still, scene: (s) => putInSub(s, Sub.RearNakedChoke, Pos.BackControl, 0, 0, 0.35), done: (s) => s.grapple.sub.tightness > 0.6 },
    { say: 'He pushes for the edge now. Push the dot back against him, and squeeze whenever it is in the middle.', keys: [[0, 1], [0, -1], [SU]], partner: (s) => ({ b: 0, mx: Math.floor(s.phaseT / 80) % 2 ? 80 : -80, mz: 0 }), scene: (s) => putInSub(s, Sub.RearNakedChoke, Pos.BackControl, 0, 0, 0.45), done: (s) => s.phase === MatchPhase.Stopped && s.winner === 0 },
    { say: 'Now it is you. Push for the edge. When he leans against you, turn and go the other way. At the edge, explode.', keys: [[0, 1], [0, -1], [X]], partner: (s) => { const g = s.grapple, k = g.top === 1 ? 1 : -1, x = g.wx * k, z = g.wz * k; return { b: Math.hypot(x, z) < 0.3 ? SU : 0, mx: s.phaseT % 60 < 34 ? 0 : x > 0.2 ? -110 : x < -0.2 ? 110 : 0, mz: s.phaseT % 60 < 34 ? 0 : z > 0.2 ? -110 : z < -0.2 ? 110 : 0 }; }, scene: (s) => putInSub(s, Sub.Armbar, Pos.Mount, 1, 1, 0.3), done: (_s, e) => e.some((x) => x.type === 'sub' && x.who === 1 && x.outcome === 'escaped') },
  ] },
];

export interface LessonFlow { finished(): void; next: (() => void) | null; nextTitle: string; list(): void }
export function runLesson(host: PracticeHost, l: Lesson, flow: LessonFlow): Promise<void> {
  const config: MatchConfig = { seed: 23, weightClass: ROSTER[l.fighters[0]].weightClass, fighters: l.fighters, rounds: 1, roundSeconds: 300 };
  let at = 0, memo = { n: 0, t: 0 }, hold = 0, note = '', over = false, session: LocalSession, dirty = true, lost = 0;
  const build = (): void => { const s = createMatch(config), st = l.steps[Math.min(at, l.steps.length - 1)]; (st.scene ?? ((x: MatchState): void => standApart(x, 0.85)))(s); session.replace(s); lost = 0; };
  const restart = (): void => { memo = { n: 0, t: 0 }; hold = 0; note = ''; build(); dirty = true; };
  const make = (): LocalSession => {
    session = new LocalSession(config, {
      opponent: (s) => { const st = l.steps[at]; return over || hold > 0 || !st ? NEUTRAL_INPUT : (st.partner ?? still)(s); },
      afterTick: (s, e) => {
        s.clock = s.rules.roundTicks;
        s.grapple.stall = s.grapple.clinchT = 0; for (const f of s.fighters) f.taken = f.storm = f.beaten = 0; // no referee hurries or stops anyone in here
        if (over) return;
        const st = l.steps[at];
        if (hold > 0) { if (--hold === 0) { at++; memo = { n: 0, t: 0 }; note = ''; dirty = true; if (at >= l.steps.length) { over = true; flow.finished(); return; } build(); } return; }
        const before = memo.n;
        if (st.done(s, e, memo)) { hold = secs(1.1); dirty = true; return; }
        if (memo.n !== before) dirty = true;
        const put = st.wrong?.(s, e) || slipped(st, e); if (put && put !== note) { note = put; dirty = true; }
        // Nothing in a lesson should wear anyone out or end the session.
        if (s.tick % 120 === 0) heal(s);
        if (s.phase !== MatchPhase.Fighting) { if (s.phaseT > secs(2)) restart(); return; }
        // Wandered out of the situation the step is about: set it up again.
        const wantsFloor = st.scene !== undefined && isPlaced(st);
        const drifted = wantsFloor ? s.grapple.pos === 0 : s.grapple.pos !== 0;
        lost = drifted ? lost + 1 : 0;
        if (lost > secs(3)) restart();
      },
    });
    build();
    return session;
  };
  return host.fight(l.fighters, make, (el) => {
    const box = h('section', { class: 'lesson' }), draw = (input: InputManager): void => {
      box.classList.toggle('band', !over);
      if (over) {
        const go = flow.next ? button(`Next: ${flow.nextTitle}`, flow.next, { class: 'main', data: { first: 1 } }) : button('Fight the CPU', () => host.title(), { class: 'main', data: { first: 1 } });
        box.replaceChildren(h('h2', {}, flow.next ? `${l.title}: done` : 'That is all six'), h('p', {}, flow.next ? 'You can come back to it any time, or drill it in the open gym.' : 'You know everything the game has. The rest is practice.'), h('div', { class: 'row', style: 'margin-top:0.9rem' }, go, button('All lessons', flow.list)));
        box.style.pointerEvents = 'auto'; return;
      }
      const st = l.steps[at];
      box.replaceChildren(h('h2', {}, l.title), h('p', { class: 'say' }, hold > 0 ? 'Good.' : st.say),
        h('p', { class: 'lkeys' }, (st.keys ?? []).map(([b, mx, mz], i) => [i > 0 && h('span', { class: 'soft' }, ' then '), keys(comboKeys(input, b, mx ?? 0, mz ?? 0))])),
        ...(note && hold === 0 ? [h('p', { class: 'wrong', role: 'status' }, note)] : []),
        h('p', { class: 'soft num stepno' }, `Step ${at + 1} of ${l.steps.length}`), h('div', { class: 'steps', 'aria-hidden': 'true' }, l.steps.map((_, i) => h('i', { class: i < at || (i === at && hold > 0) ? 'done' : i === at ? 'now' : '' }))));
    };
    el.append(box);
    let dev = `${host.input.device}${host.input.version}`;
    return {
      frame: () => { const d = `${host.input.device}${host.input.version}`; if (dirty || dev !== d) { dirty = false; dev = d; draw(host.input); if (over) { host.input.setFighting(false); box.querySelector<HTMLElement>('button')?.focus(); } } },
      menu: [['Set this step up again', restart], ['Skip this step', () => { hold = 1; }], ['All lessons', flow.list]],
    };
  }, 'off');
}
/** Letting go of the direction half way is the commonest way to lose a move, and the least visible one. */
const slipped = (st: Step, e: SimEvent[]): string => ((st.keys ?? []).some(([b, mx, mz]) => (b & (GR | D | X)) !== 0 && (mx || mz)) && e.some((x) => x.type === 'grapple' && x.who === 0 && x.outcome === 'fail') ? 'Lost it half way. Keep the direction held down until the move is finished.' : '');
/** Steps that start tied up or on the floor. Decided by building one and looking. */
const placed = new WeakMap<Step, boolean>();
function isPlaced(st: Step): boolean {
  let v = placed.get(st);
  if (v === undefined) { const s = createMatch({ seed: 1, weightClass: 0, fighters: [0, 1], rounds: 1, roundSeconds: 300 }); st.scene?.(s); v = s.grapple.pos !== 0; placed.set(st, v); }
  return v;
}
