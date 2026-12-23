/** Situations in which weight shows, for `weight.ts` (numbers) and `tools/assets/weigh.ts` (pictures): the same press on the same man, so that two versions can be laid side by side. */
import { createMatch, stepMatch } from '../../src/sim';
import { applyStrike, knockOut } from '../../src/sim/combat/condition';
import { STRIKES } from '../../src/sim/combat/strikes';
import { rangeScale } from '../../src/sim/combat/body';
import { STRIKE_MAP } from '../../src/sim/combat/strikemap';
import { Btn, type InputFrame } from '../../src/shared/input';
import { StrikeId } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';

export interface Case { name: string; /** metres apart */ d: number; /** what each presses at tick t after the start (`hit`: tick of the first contact, or -1) */ in: (t: number, who: number, hit: number) => Partial<InputFrame>; /** the strike whose contact is time 0; 0: the start is */ strike?: number; at?: (s: MatchState, t: number, emit: (e: SimEvent) => void) => void; ticks: number }
const button = (id: number): number => { const e = STRIKE_MAP.find((x) => x.strike === id) ?? STRIKE_MAP.find((x) => x.close === id || x.far === id)!; return e.button | e.mods; };
const blow = (name: string, id: StrikeId, more: Partial<Case> = {}, guard = 0): Case => ({ name, strike: id, d: STRIKES[id].bestRange + 0.02, ticks: 90, in: (t, w) => (w ? { b: guard } : { b: t >= 0 && t < 2 ? button(id) : 0 }), ...more });
export const CASES: Record<string, Case> = {
  jab: blow('a clean jab', StrikeId.Jab), cross: blow('a clean cross', StrikeId.Cross), hook: blow('a clean lead hook', StrikeId.LeadHook), over: blow('a clean overhand', StrikeId.Overhand), bodyHook: blow('a hook to the body', StrikeId.LeadBodyHook), teep: blow('a teep', StrikeId.RearTeep),
  bodyKick: blow('a body kick', StrikeId.RearBodyKick), lowKick: blow('a low kick', StrikeId.RearLowKick), headKick: blow('a head kick', StrikeId.RearHeadKick), knee: blow('a knee', StrikeId.RearKnee),
  blocked: blow('a loaded overhand on the guard', StrikeId.Overhand, {}, Btn.Guard), blockedKick: blow('a head kick on the guard', StrikeId.RearHeadKick, {}, Btn.Guard), jabGuard: blow('a jab on the guard', StrikeId.Jab, {}, Btn.Guard),
  miss: blow('an overhand that hits nothing', StrikeId.Overhand, { d: 1.95, strike: 0 }), missKick: blow('a body kick that hits nothing', StrikeId.RearBodyKick, { d: 2.1, strike: 0 }), missJab: blow('a jab that hits nothing', StrikeId.Jab, { d: 1.95, strike: 0 }),
  walk: { name: 'start, stop', d: 4, ticks: 90, in: (t, w) => (w || t < 0 || t > 40 ? {} : { mx: 127 }) }, turn: { name: 'forward, then back', d: 4, ticks: 90, in: (t, w) => (w || t < 0 ? {} : { mx: t < 30 ? 127 : -127 }) }, side: { name: 'one way, then the other', d: 2.2, ticks: 90, in: (t, w) => (w || t < 0 ? {} : { mz: t < 30 ? 127 : -127 }) },
  bump: { name: 'walking into a man who stands', d: 1.6, ticks: 90, in: (t, w) => (w || t < 0 ? {} : { mx: 127 }) },
  clinch: { name: 'tied up: one pushes', d: 0.95, ticks: 170, in: (t, w) => (w ? {} : { b: t >= 0 && t < 2 ? Btn.Grapple : 0, mx: t > 60 ? 127 : 0 }) }, clinch2: { name: 'tied up: both push', d: 0.95, ticks: 170, in: (t, w) => (w ? { mx: t > 60 ? 127 : 0 } : { b: t >= 0 && t < 2 ? Btn.Grapple : 0, mx: t > 60 ? 127 : 0 }) },
  double: { name: 'a double leg', d: 1.35, ticks: 150, in: (t, w) => (w ? {} : { b: t >= 0 && t < 2 ? Btn.Grapple | Btn.Body : t > 25 && t % 12 < 2 ? Btn.Grapple : 0, mx: t > 4 ? 127 : 0 }) },
  ko: { name: 'knocked out by an overhand', d: 1.0, ticks: 150, strike: StrikeId.Overhand, in: (t, w) => (w ? {} : { b: t >= 0 && t < 2 ? button(StrikeId.Overhand) : 0 }) }, down: { name: 'knocked down by a hook', d: 0.88, ticks: 150, strike: StrikeId.LeadHook, in: (t, w) => (w ? {} : { b: t >= 0 && t < 2 ? button(StrikeId.LeadHook) : 0 }) },
};
export interface Shown { s: MatchState; an: MatchAnim; /** ticks after the blow landed (or after the start, where nothing lands) */ t: number; hit: number }
/** Plays a case and shows every tick of it from `from` ticks before time 0. */
export function run(key: string, F: [number, number], from: number, show: (q: Shown) => void, seed = 7): void {
  const c = CASES[key], leg = c.strike ? STRIKES[c.strike].limb >= 2 : false, s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips()), d = c.d * (c.strike ? rangeScale(ROSTER[F[0]], leg) : 1); s.fighters[0].z = -d / 2; s.fighters[1].z = d / 2;
  if (key === 'ko') s.fighters[1].body.trauma = 0.9; if (key === 'down') s.fighters[1].body.trauma = 0.42;
  let hit = c.strike ? -1 : 0; const none = { b: 0, mx: 0, mz: 0 }, kept: { s: MatchState }[] = []; void kept; void applyStrike; void knockOut;
  for (let t = -50; t < c.ticks + 60; t++) { const p = cloneState(s), ev: SimEvent[] = []; stepMatch(s, [{ ...none, ...(t > -20 || c.in(-1, 0, hit).b ? c.in(t, 0, hit) : {}) }, { ...none, ...c.in(t, 1, hit) }], (e) => ev.push(e)); c.at?.(s, t, (e) => ev.push(e)); an.update(p, s, 1, 1 / 60); if (hit < 0 && ev.some((e) => e.type === 'contact')) hit = t; const zero = c.strike ? hit : 0, due = c.strike ? STRIKES[c.strike].startup : 0; if (hit < 0) { if (t >= due - from) show({ s, an, t: -999, hit }); continue; } if (t - zero >= -from) show({ s, an, t: t - zero, hit }); if (t - zero >= c.ticks) break; }
}
