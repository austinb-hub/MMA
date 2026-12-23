/** Strikes flow only as a combination, and a shot is stopped by a sprawl that is timed. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { Btn, type InputFrame } from '../../src/shared/input';
import { MatchPhase, Move, Pos, StrikeId as S } from '../../src/shared/ids';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { COMBO_MOST, STRIKES, isCombination, flows } from '../../src/sim/combat';
import { OFFBEAT, addToSeq } from '../../src/sim/combat/chain';
import { standing } from './grappleHelpers';
import { BEAT_HIM, REPLY } from '../../src/sim/ai/answers';
import { COUNTERS, INSIDE, INTERCEPT, SWARM, isEntry, repertoire, type Beat } from '../../src/sim/ai/combos';
import { PROS, ROSTER } from '../../src/data/roster';

const { LeadPunch: LP, RearPunch: RP, Mod: M, Grapple: GR, Body: B, Disengage: D } = Btn;
const none: InputFrame = { b: 0, mx: 0, mz: 0 };
/** Presses `keys` one after the other, each held three ticks, `gap` ticks from press to press. Which strikes came, and when. */
function type(keys: number[], gap: number, ticks = 240): { id: number; t: number; combo: number }[] {
  const s = standing(0, 1); s.fighters[0].z = -0.55; s.fighters[1].z = 0.55; const out: { id: number; t: number; combo: number }[] = [];
  for (let t = 0; t < ticks; t++) { const k = Math.floor(t / gap), b = k < keys.length && t % gap < Math.min(3, gap - 1) ? keys[k] : 0; let e = 0; stepMatch(s, [{ b, mx: 0, mz: 0 }, none], (x: SimEvent) => { if (x.type === 'strike' && x.who === 0) e = x.strike; }); if (e) out.push({ id: e, t, combo: s.fighters[0].action.combo }); }
  return out;
}
describe('combinations', () => {
  it('knows them when it sees them', () => {
    for (const c of [[S.Jab, S.Cross], [S.Jab, S.Jab, S.Cross], [S.Jab, S.Cross, S.LeadHook, S.Cross], [S.Jab, S.Cross, S.LeadHook, S.RearLowKick], [S.LeadBodyHook, S.LeadHook], [S.LeadTeep, S.RearLowKick], [S.LeadHook, S.RearUppercut, S.LeadHook], [S.RearLowKick, S.LeadHook]]) expect(isCombination(c), c.map((x) => S[x]).join(' ')).toBe(true);
    for (const c of [[S.Cross, S.Cross], [S.LeadHook, S.RearHook], [S.Overhand, S.LeadHook], [S.RearLowKick, S.RearLowKick], [S.RearLowKick, S.Cross], [S.RearHeadKick, S.LeadHeadKick], [S.Jab, S.Jab, S.Jab], [S.Jab, S.Cross, S.Jab, S.Cross], [S.SpinningBackfist, S.LeadHook]]) expect(isCombination(c), c.map((x) => S[x]).join(' ')).toBe(false);
  });
  it('ends somewhere, whatever is in it', () => { let seq = 0, n = 0; for (;;) { const id = [...Array(31).keys()].slice(1).find((x) => n === 0 || flows(seq, x)); if (!id) break; seq = addToSeq(seq, id); n++; expect(n).toBeLessThanOrEqual(COMBO_MOST); } expect(n).toBe(COMBO_MOST); });
  it('one, two, three typed as fast as fingers go comes out as one, two, three', () => {
    for (const gap of [5, 8, 12, 16]) { const r = type([LP, RP, LP | M], gap); expect(r.map((x) => x.combo), `every ${gap} ticks`).toEqual([0, 1, 2]); expect([S.LeadHook, S.LeadElbow]).toContain(r[2].id); }
  });
  it('what does not follow comes late: two hooks for the fence, or the same hand again', () => {
    const good = type([LP | M, RP], 20), wild = type([LP | M, RP | M], 20, 80), again = type([RP, RP, RP, RP, RP], 20), d = STRIKES[S.LeadHook], whole = d.startup + d.active + d.recovery;
    expect(good[1].combo).toBe(1); expect(good[1].t).toBeLessThan(whole); expect(wild).toHaveLength(1);
    for (const x of again) expect(x.combo).toBe(0); expect(again.length).toBeGreaterThan(1); expect(again[1].t).toBeGreaterThan(STRIKES[S.Cross].startup + STRIKES[S.Cross].active + STRIKES[S.Cross].recovery + OFFBEAT - 6);
  });
  it('hammering two keys is worth far fewer punches than boxing with them', () => {
    const mash = type(Array.from({ length: 200 }, (_, k) => (k % 2 ? RP : LP)), 4, 600); expect(mash.length).toBeLessThan(26);
    let run = 0, most = 0; for (const x of mash) { run = x.combo ? run + 1 : 1; most = Math.max(most, run); } expect(most).toBeLessThanOrEqual(4);
  });
  it('off rhythm he can still cover', () => {
    const s = standing(0, 1); s.fighters[0].offbeat = 12; for (let t = 0; t < 3; t++) stepMatch(s, [{ b: Btn.Guard, mx: 0, mz: 0 }, none]); expect(s.fighters[0].guard).toBeGreaterThan(0);
  });
  it('the CPU practises nothing that would not flow', () => {
    const all: (readonly Beat[])[] = [...COUNTERS, ...INTERCEPT, ...INSIDE, ...SWARM, ...Object.values(REPLY).flat(), ...Object.values(BEAT_HIM).flat()]; for (let k = 0; k < PROS; k++) all.push(...repertoire(ROSTER[k], 5).map((c) => c.beats));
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

