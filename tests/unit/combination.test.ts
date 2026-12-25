/** Strikes flow by one rule, and a shot is stopped by a sprawl that is timed. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { Btn, type InputFrame } from '../../src/shared/input';
import { MatchPhase, Move, Pos, StrikeId as S } from '../../src/shared/ids';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { COMBO_BOOK, ENDINGS, FINISHERS, LONGEST, STRIKES, STRIKE_MAP, buttonsFor, isCombination, isFinisher } from '../../src/sim/combat';
import { OFFBEAT } from '../../src/sim/combat/chain';
import { standing } from './grappleHelpers';
import { BEAT_HIM, REPLY } from '../../src/sim/ai/answers';
import { COUNTERS, INSIDE, INTERCEPT, SWARM, isEntry, repertoire, type Beat } from '../../src/sim/ai/combos';
import { PROS, ROSTER } from '../../src/data/roster';

const { LeadPunch: LP, RearPunch: RP, LeadKick: LK, RearKick: RK, Power: P, Mod: M, Grapple: GR, Body: B, Disengage: D } = Btn;
const none: InputFrame = { b: 0, mx: 0, mz: 0 };
/** Presses `keys` one after the other, each held three ticks, `gap` ticks from press to press. Which strikes came, and when. */
function type(keys: number[], gap: number, ticks = 240): { id: number; t: number; combo: number }[] {
  const s = standing(0, 1); s.fighters[0].z = -0.55; s.fighters[1].z = 0.55; const out: { id: number; t: number; combo: number }[] = [];
  for (let t = 0; t < ticks; t++) { const k = Math.floor(t / gap), b = k < keys.length && t % gap < Math.min(3, gap - 1) ? keys[k] : 0; let e = 0; stepMatch(s, [{ b, mx: 0, mz: 0 }, none], (x: SimEvent) => { if (x.type === 'strike' && x.who === 0) e = x.strike; }); if (e) out.push({ id: e, t, combo: s.fighters[0].action.combo }); }
  return out;
}
/** Which buttons give a strike, at a distance at which it is that strike. */
const KEYS: Record<number, number> = { [S.Jab]: LP, [S.Cross]: RP, [S.LeadHook]: LP | M, [S.RearHook]: RP | M, [S.LeadUppercut]: LP | P, [S.RearUppercut]: RP | P | B, [S.Overhand]: RP | P, [S.BodyJab]: LP | B, [S.BodyCross]: RP | B, [S.LeadBodyHook]: LP | B | M, [S.RearBodyHook]: RP | B | M, [S.LeadElbow]: LP | M, [S.RearElbow]: RP | M,
  [S.LeadLowKick]: LK, [S.RearLowKick]: RK, [S.LeadBodyKick]: LK | B, [S.RearBodyKick]: RK | B, [S.LeadHeadKick]: LK | P, [S.RearHeadKick]: RK | P, [S.LeadTeep]: LK | M, [S.RearTeep]: RK | M };
/** Types the combination against somebody who stands still at the right distance, a press every `gap` ticks or as soon as the last one has gone. */
function perform(steps: readonly number[], close: boolean, gap: number): number[] {
  const s = standing(0, 1), out: number[] = []; let k = 0, held = 0, wait = 0; s.fighters[0].z = close ? -0.33 : -0.52; s.fighters[1].z = close ? 0.33 : 0.52;
  for (let t = 0; t < 420 && out.length < steps.length; t++) {
    const p = s.fighters[0], v = s.fighters[1]; v.x = p.x; v.z = p.z + (close ? 0.66 : steps[0] === S.LeadBodyHook || steps[0] === S.RearBodyHook ? 0.9 : 0.98 /* the shortest arms get there with a body hook */); v.body.stun = 0; v.body.stunTicks = 0; v.body.trauma = 0; v.body.body = 0; v.crumpleT = 0; v.mode = 0; v.body.knockdowns = 0; p.stamina = 1;
    if (held === 0 && wait <= 0 && k < steps.length && k <= out.length) { held = 3; wait = gap; } wait--;
    stepMatch(s, [{ b: held > 0 ? KEYS[steps[k]] ?? buttonsFor(steps[k]) : 0, mx: 0, mz: 0 }, none], (e: SimEvent) => { if (e.type === 'strike' && e.who === 0) out.push(e.strike); }); if (held > 0 && --held === 0) k++;
    if (s.grapple.pos) break;
  }
  return out;
}
describe('how strikes go together', () => {
  it('the book keeps the rule, every special strike is a button of its own and nothing else gives one', () => {
    expect(new Set(COMBO_BOOK.map((b) => b.steps.join('-'))).size).toBe(COMBO_BOOK.length); expect(new Set(COMBO_BOOK.map((b) => b.name)).size).toBe(COMBO_BOOK.length);
    for (const b of COMBO_BOOK) { expect(isCombination(b.steps), b.name).toBe(true); expect(b.steps.length).toBeLessThanOrEqual(LONGEST); if (b.ends !== undefined) { expect(b.steps.length).toBeGreaterThanOrEqual(3); expect(b.steps[b.steps.length - 1]).toBe(b.ends); } }
    expect(new Set(ENDINGS.flat()).size).toBe(12); expect([...ENDINGS.flat()].sort()).toEqual([...FINISHERS].sort()); expect(new Set(FINISHERS.map((f) => buttonsFor(f))).size).toBe(12);
    ENDINGS.forEach((row, limb) => row.forEach((e) => expect(STRIKES[e].limb, S[e]).toBe(limb)));
    for (const e of STRIKE_MAP) for (const x of [e.strike, e.close, e.far]) if (x !== undefined) expect(isFinisher(x)).toBe(false);
  });
  for (const b of COMBO_BOOK) it(`${b.name}: comes out when typed`, () => {
    const close = b.steps.some((x) => x === S.LeadElbow || x === S.RearElbow), want = b.steps.length;
    for (const gap of [6, 14]) { const r = perform(b.steps, close, gap); expect(r, r.map((x) => S[x]).join(' ')).toHaveLength(want); if (b.ends !== undefined) expect(S[r[want - 1]]).toBe(S[b.ends]); }
  });
  it('the other side every time, a kick behind any punch, the lead hand twice, four at most', () => {
    const good = [[S.Jab, S.Cross, S.LeadHook, S.RearLowKick], [S.RearLowKick, S.LeadHook, S.Cross, S.LeadLowKick], [S.LeadLowKick, S.RearLowKick], [S.Cross, S.RearLowKick], [S.Jab, S.Jab, S.Cross, S.LeadHook, S.Cross], [S.LeadHook, S.RearHook]];
    const bad = [[S.Cross, S.Cross], [S.RearLowKick, S.RearLowKick], [S.RearLowKick, S.Cross], [S.Jab, S.Jab, S.Jab], [S.Jab, S.Jab, S.Cross, S.LeadHook, S.LeadHook], [S.Jab, S.Cross, S.LeadHook, S.Cross, S.LeadHook], [S.Jab, S.GazelleHook], [S.Jab, S.Cross, S.GazelleHook, S.Cross]];
    for (const c of good) expect(isCombination(c), c.map((x) => S[x]).join(' ')).toBe(true); for (const c of bad) expect(isCombination(c), c.map((x) => S[x]).join(' ')).toBe(false);
  });
  it('plain buttons are enough: the third comes round as a hook, however fast they are pressed', () => {
    expect(type([LP, RP, LP], 5).map((x) => x.combo)).toEqual([0, 1, 2]); for (const gap of [8, 12, 16]) { const r = type([LP, RP, LP, RK], gap); expect(r.map((x) => x.combo), `every ${gap} ticks`).toEqual([0, 1, 2, 3]); expect([S.LeadHook, S.LeadElbow]).toContain(r[2].id); expect([S.RearLowKick, S.CalfKick]).toContain(r[3].id); }
    expect(type([LP, RP, LP], 80, 260).map((x) => x.id)).toEqual([S.Jab, S.Cross, S.Jab]); // one at a time a jab is a jab
  });
  it('Commit is power on the first two and the special end from the third on', () => {
    expect(type([LP, RP | P], 12).map((x) => x.id)).toEqual([S.Jab, S.Overhand]); expect(type([LP, RP, LP | P], 12).map((x) => x.id)).toEqual([S.Jab, S.Cross, S.GazelleHook]); expect(type([LP, RP, RK | P | B], 12).map((x) => x.id)).toEqual([S.Jab, S.Cross, S.SideKick]); expect(type([LP, RP, LK | P | M], 12).map((x) => x.id)).toEqual([S.Jab, S.Cross, S.SwitchKnee]);
    expect(type([LP | P], 12).map((x) => x.id)).toEqual([S.LeadUppercut]);
  });
  it('what does not follow comes late', () => {
    const good = type([LP | M, RP], 20), wild = type([RP, RP | M], 20, 80), again = type([RP, RP, RP, RP, RP], 20), d = STRIKES[S.LeadHook], whole = d.startup + d.active + d.recovery;
    expect(good[1].combo).toBe(1); expect(good[1].t).toBeLessThan(whole); expect(wild).toHaveLength(1);
    for (const x of again) expect(x.combo).toBe(0); expect(again.length).toBeGreaterThan(1); expect(again[1].t).toBeGreaterThan(STRIKES[S.Cross].startup + STRIKES[S.Cross].active + STRIKES[S.Cross].recovery + OFFBEAT - 6);
  });
  it('hammering two keys is a four and then a long breath', () => {
    const mash = type(Array.from({ length: 200 }, (_, k) => (k % 2 ? RP : LP)), 4, 600); expect(mash.length).toBeLessThan(32); expect(Math.max(...mash.map((x) => x.combo))).toBeLessThanOrEqual(LONGEST);
  });
  it('off rhythm he can still cover', () => {
    const s = standing(0, 1); s.fighters[0].offbeat = 12; for (let t = 0; t < 3; t++) stepMatch(s, [{ b: Btn.Guard, mx: 0, mz: 0 }, none]); expect(s.fighters[0].guard).toBeGreaterThan(0);
  });
  it('the CPU practises nothing that breaks the rule, and everybody has the specials', () => {
    const all: (readonly Beat[])[] = [...COUNTERS, ...INTERCEPT, ...INSIDE, ...SWARM, ...Object.values(REPLY).flat(), ...Object.values(BEAT_HIM).flat()];
    for (let k = 0; k < PROS; k++) { const r = repertoire(ROSTER[k], 5).map((c) => c.beats); all.push(...r); for (const b of COMBO_BOOK) if (b.ends !== undefined) expect(r).toContain(b.steps); }
    for (const c of all) { const b = c.filter((x) => !isEntry(x)) as number[]; if (b.some((x) => STRIKES[x].spinning || STRIKES[x].airborne)) continue; expect(isCombination(b), b.map((x) => S[x]).join(' ')).toBe(true); }
  });
});

/** He shoots, the other man presses once `at` ticks later. Share of shots that end under a sprawl. */
function stuffed(at: number, shooter: number, defender: number, n = 40): number {
  let w = 0;
  for (let k = 0; k < n; k++) {
    const s: MatchState = createMatch({ seed: k * 131 + 7, weightClass: 0, fighters: [k % 4, (k + 1 + (k >> 2) % 3) % 4], rounds: 3, roundSeconds: 300 }); s.phase = MatchPhase.Fighting; const [p, q] = s.fighters; p.mode = q.mode = 0; p.x = q.x = 0; p.z = -0.62; q.z = 0.62; p.yaw = 0; q.yaw = Math.PI; let won = 0;
    for (let t = 0; t < 160 && !won; t++) { p.stamina = shooter; q.stamina = defender; stepMatch(s, [t === 30 ? { b: GR | B, mx: 127, mz: 0 } : none, t === 30 + at ? { b: D, mx: 0, mz: 0 } : none], (e) => { if (e.type === 'grapple' && e.move === Move.SprawlDefend && e.outcome === 'success') won = 1; }); if (s.grapple.pos === Pos.DoubleLegShot && s.grapple.move === 0) break; }
    w += won;
  }
  return w / n;
}
describe('the timed sprawl', () => {
  it('stops nearly every shot when it is in time, whoever is tired', () => { expect(stuffed(15, 1, 1)).toBeGreaterThan(0.9); expect(stuffed(16, 0.3, 1)).toBeGreaterThan(0.9); expect(stuffed(10, 1, 0.3)).toBeGreaterThan(0.9); expect(stuffed(14, 0.3, 0.3)).toBeGreaterThan(0.9); });
  it('does little when it is not', () => { expect(stuffed(4, 1, 1)).toBeLessThan(0.45); expect(stuffed(27, 1, 1)).toBeLessThan(0.45); expect(stuffed(999, 1, 1)).toBeLessThan(0.45); });
  it('a tired shooter leaves more time, a tired defender has less', () => { expect(stuffed(25, 0.3, 1)).toBeGreaterThan(0.85); expect(stuffed(25, 1, 1)).toBeLessThan(0.5); expect(stuffed(18, 1, 0.3)).toBeLessThan(0.3); expect(stuffed(17, 1, 1)).toBeGreaterThan(0.85); });
  it('is one try: hammering the key does not find the moment by itself', () => {
    let w = 0; for (let k = 0; k < 60; k++) { const s = createMatch({ seed: k * 17 + 3, weightClass: 0, fighters: [2, 0], rounds: 3, roundSeconds: 300 }); s.phase = MatchPhase.Fighting; const [p, q] = s.fighters; p.mode = q.mode = 0; p.x = q.x = 0; p.z = -0.6; q.z = 0.6; p.yaw = 0; q.yaw = Math.PI; let won = 0;
      for (let t = 0; t < 200 && !won; t++) { const d = Math.hypot(p.x - q.x, p.z - q.z); stepMatch(s, [t === 30 + k ? { b: GR | B, mx: 127, mz: 0 } : { b: 0, mx: d > 1.2 && t < 30 + k ? 90 : 0, mz: 0 }, { b: t % 6 < 3 ? D : 0, mx: 0, mz: 0 }], (e) => { if (e.type === 'grapple' && e.move === Move.SprawlDefend && e.outcome === 'success') won = 1; }); if (s.grapple.pos === Pos.DoubleLegShot && s.grapple.move === 0) break; } w += won; }
    expect(w / 60).toBeLessThan(0.65);
  });
});

