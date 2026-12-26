import { describe, expect, it } from 'vitest';
import { createAudio } from '../../src/audio';
import { SwingCues, swingTick } from '../../src/audio/cues';
import { createMatch, stepMatch } from '../../src/sim';
import { STANDING_STRIKES, STRIKES, STRIKE_MAP, StrikeOutcome, applyStrike, knockDown, legGone, mobility, rangeScale, recoverBetweenRounds, resolveStrikeTiming, spendStamina } from '../../src/sim/combat';
import { ActionKind, HitResult, MatchPhase, Mode, Region, Spot, Stance, StrikeId } from '../../src/shared/ids';
import { Btn } from '../../src/shared/input';
import type { InputFrame } from '../../src/shared/input';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { cloneState, describeSlots, flatten, hashState } from '../../src/shared/stateCodec';
import { angleDelta, yawTo } from '../../src/shared/math';
import { ROSTER, WEIGHT_CLASSES } from '../../src/data/roster';

const IDLE: InputFrame = { b: 0, mx: 0, mz: 0 };
const { LeadPunch: LP, RearPunch: RP, LeadKick: LK, RearKick: RK, Body: B, Mod: M, Power: P, Guard: G, Head: H, Burst: X } = Btn;
type Script = (t: number, s: MatchState) => InputFrame;
const idle: Script = () => IDLE;
/** Moments below are given for a blow at the pace of the tables; lightweights throw at this one. */
const at_ = (tick: number): number => Math.round(tick * WEIGHT_CLASSES[0].strikeTime);
const tap = (b: number, at = 0, mx = 0, mz = 0): Script => (t) => (t === at ? { b, mx, mz } : IDLE);
const hold = (b: number, mx = 0, mz = 0): Script => () => ({ b, mx, mz });

/** Two men `dist` apart on the centre line, everything else from the bell. */
function arena(dist: number, a = 0, b = 1, seed = 7): MatchState {
  const s = createMatch({ seed, weightClass: ROSTER[a].weightClass, fighters: [a, b], rounds: 3, roundSeconds: 300 });
  s.fighters[0].x = s.fighters[1].x = 0; s.fighters[0].z = -dist / 2; s.fighters[1].z = dist / 2;
  s.fighters[0].yaw = 0; s.fighters[1].yaw = Math.PI;
  return s;
}
function run(s: MatchState, n: number, a: Script, b: Script = idle, until?: (s: MatchState) => boolean): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let t = 0; t < n; t++) { stepMatch(s, [a(t, s), b(t, s)], (e) => ev.push(e)); if (until?.(s)) break; }
  return ev;
}
type Contact = Extract<SimEvent, { type: 'contact' }>;
const contacts = (ev: SimEvent[], who = 0): Contact[] => ev.filter((e): e is Contact => e.type === 'contact' && e.who === who);
const LANDED = (r: number): boolean => r === HitResult.Clean || r === HitResult.Partial;
/** Share of seeds in which a scripted exchange ends with fighter 0's strike in one of `results`. */
function rate(results: (c: Contact | undefined, s: MatchState) => boolean, dist: number, a: Script, b: Script, n = 60, ia = 0, ib = 1): number {
  let k = 0;
  for (let i = 0; i < n; i++) { const s = arena(dist, ia, ib, 100 + i * 37); const ev = run(s, 70, a, b); if (results(contacts(ev)[0], s)) k++; }
  return k / n;
}
const landed = (c: Contact | undefined): boolean => c !== undefined && LANDED(c.result);
const mapFor = (id: StrikeId, k: number): number => {
  const e = STRIKE_MAP.find((m) => (m.strike === id && (m.close === undefined || k >= m.closeUnder!) && (m.far === undefined || k <= m.farOver!)) || (m.close === id && k < m.closeUnder!) || (m.far === id && k > m.farOver!));
  if (!e) throw new Error(`${StrikeId[id]} is not on the strike map at ${k}`);
  return e.button | e.mods;
};
/** Starting distance from which the step carries the strike to its best range. */
const startFor = (id: StrikeId, who = 0): number => { const d = STRIKES[id]; return (d.bestRange + Math.min(d.step, 0.6) * 0.8) * rangeScale(ROSTER[who], d.limb >= 2); };

describe('strike map', () => {
  for (const id of STANDING_STRIKES) it(`${StrikeId[id]} is on the buttons and lands at its range`, () => {
    let dist = startFor(id);
    const k = rangeScale(ROSTER[0], STRIKES[id].limb >= 2);
    if (id === StrikeId.LeadElbow || id === StrikeId.RearElbow) dist = 0.72; else if (id === StrikeId.LeadKnee || id === StrikeId.RearKnee) dist = 0.85; else if (id === StrikeId.SpinningElbow) dist = 0.85; else if (id === StrikeId.CalfKick) dist = 1.42 * k;
    const b = mapFor(id, dist / k);
    let hit = 0;
    for (let i = 0; i < 20; i++) {
      const ev = run(arena(dist, 0, 1, i * 13 + 1), 90, tap(b));
      expect(ev.find((e) => e.type === 'strike')).toMatchObject({ who: 0, strike: id });
      if (contacts(ev).some((c) => LANDED(c.result))) hit++;
    }
    expect(hit).toBeGreaterThanOrEqual(18);
  });
  it('nothing lands from well outside its range, and the miss costs recovery', () => {
    for (const id of STANDING_STRIKES) {
      const d = STRIKES[id]; if (d.minRange < 0.5 && (id === StrikeId.LeadElbow || id === StrikeId.RearElbow || id === StrikeId.SpinningElbow || id === StrikeId.LeadKnee || id === StrikeId.RearKnee)) continue; // the map gives the long version out there
      const k = rangeScale(ROSTER[0], d.limb >= 2), dist = (d.maxRange + d.step * 1.5) * k + 0.45;
      if (id === StrikeId.RearLowKick) continue; // becomes the calf kick out there
      const s = arena(dist), ev = run(s, 45, tap(mapFor(id, dist / k)));
      expect(contacts(ev).filter((c) => LANDED(c.result) || c.result === HitResult.Blocked), StrikeId[id]).toHaveLength(0);
    }
  });
  it('a press shows on the very next tick', () => {
    for (const b of [LP, RP, LK, RK, X, G, H, Btn.SwitchStance, Btn.Grapple]) {
      const s = arena(1.6), before = hashState(s); run(s, 1, tap(b)); const f = s.fighters[0];
      expect(f.action.kind !== 0 || f.guard !== 0 || f.headMove !== 0, String(b)).toBe(true); expect(hashState(s)).not.toBe(before);
    }
  });
  it('plain punches out of a duck are uppercuts', () => {
    const s = arena(0.8), ev = run(s, 30, (t) => ({ b: H | (t === 12 ? RP : 0), mx: 0, mz: 0 }));
    expect(ev.some((e) => e.type === 'strike' && e.strike === StrikeId.RearUppercut)).toBe(true);
  });
});

describe('timing and combinations', () => {
  const secondAt = (first: number, second: number): number => {
    const s = arena(1.15); let n = 0, at = 0;
    run(s, 90, (t) => ({ b: t === 0 ? first : t % 2 === 0 && t > 4 ? second : 0, mx: 0, mz: 0 }), idle, (st) => { if (st.fighters[0].stats.thrown === 2 && !at) at = n; n++; return at > 0; });
    return at;
  };
  it('a cross flows out of a jab; two rear hands do not', () => {
    const d = STRIKES[StrikeId.Cross], full = d.startup + d.active + d.recovery;
    expect(secondAt(LP, RP)).toBeLessThan(at_(20)); expect(secondAt(RP, RP)).toBeGreaterThan(full * 0.75);
    expect(secondAt(LP, RP)).toBeLessThan(secondAt(LP, LP));
  });
  it('a missed head kick is a different order of mistake from a missed jab', () => {
    const cost = (b: number): { t: number; bal: number; turned: number } => {
      const s = arena(2.6); let t = 0, bal = 1, turned = 0;
      run(s, 200, tap(b), idle, (st) => { t++; const f = st.fighters[0]; bal = Math.min(bal, f.balance); turned = Math.max(turned, Math.abs(angleDelta(f.yaw, yawTo(f.x, f.z, st.fighters[1].x, st.fighters[1].z)))); return t > 1 && f.action.kind === 0; });
      return { t, bal, turned };
    };
    const jab = cost(LP), kick = cost(RK | P);
    expect(kick.t).toBeGreaterThan(jab.t * 2.5); expect(jab.bal).toBeGreaterThan(0.9); expect(kick.bal).toBeLessThan(0.7); expect(kick.turned).toBeGreaterThan(jab.turned + 0.1);
  });
  it('Disengage pulls a strike early and is too late once it is committed', () => {
    const early = arena(1.2); run(early, 8, (t) => ({ b: t === 0 ? RP : t === 4 ? Btn.Disengage : 0, mx: 0, mz: 0 })); expect(early.fighters[0].action.kind).toBe(ActionKind.None);
    const late = arena(1.2); run(late, at_(14), (t) => ({ b: t === 0 ? RP : t === at_(10) ? Btn.Disengage : 0, mx: 0, mz: 0 })); expect(late.fighters[0].action.kind).toBe(ActionKind.Strike);
  });
  it('tired, hurt and heavy men are slower', () => {
    const t = { startup: 0, active: 0, recovery: 0 }, s = arena(1.2), f = s.fighters[0];
    resolveStrikeTiming(s, 0, StrikeId.Cross, 0.5, t); const fresh = t.startup; f.stamina = 0.05; resolveStrikeTiming(s, 0, StrikeId.Cross, 0.5, t); expect(t.startup).toBeGreaterThan(fresh);
    f.stamina = 1; f.body.rightArm = 0.9; resolveStrikeTiming(s, 0, StrikeId.Cross, 0.5, t); expect(t.startup).toBeGreaterThan(fresh);
    f.body.rightArm = 0; resolveStrikeTiming(s, 0, StrikeId.Cross, 1, t); expect(t.startup).toBeGreaterThan(fresh);
  });
});

describe('defence', () => {
  it('a high guard stops straights and hooks, leaks uppercuts, and does nothing for the legs', () => {
    const g = hold(G);
    const blocked = (c?: Contact): boolean => c?.result === HitResult.Blocked;
    const warm = (b: number, at: number): Script => tap(b, at);
    expect(rate(blocked, 1.15, warm(RP, 20), g)).toBeGreaterThan(0.75);
    expect(rate(blocked, 0.95, warm(LP | M, 20), g)).toBeGreaterThan(0.75);
    expect(rate(landed, 0.85, warm(RP | P | B, 20), g)).toBeGreaterThan(0.6);
    expect(rate(landed, 1.2, warm(RK, 20), g)).toBeGreaterThan(0.9);
    expect(rate(landed, 1.05, warm(RP | B, 20), g)).toBeGreaterThan(0.6);
  });
  it('a low guard stops body shots and leaves the head open', () => {
    const g = hold(G | B);
    expect(rate((c) => c?.result === HitResult.Blocked, 0.9, tap(LP | B | M, 20), g)).toBeGreaterThan(0.6);
    expect(rate(landed, 1.15, tap(RP, 20), g)).toBeGreaterThan(0.85);
  });
  it('blocking is not free: arms take damage and the guard opens up', () => {
    const s = arena(1.1); run(s, 500, (t) => ({ b: t % 5 === 0 ? RK | P : 0, mx: 0, mz: 0 }), hold(G)); const v = s.fighters[1].body;
    expect(v.leftArm + v.rightArm).toBeGreaterThan(0.05);
  });
  it('a slip timed after the punch is committed beats it; slipping too early does not', () => {
    const slip = (at: number): Script => (t) => (t >= at && t < at + 10 ? { b: H, mx: 0, mz: 127 } : IDLE);
    expect(rate(landed, 1.15, tap(RP), slip(at_(5)))).toBeLessThan(0.25);
    expect(rate(landed, 1.15, tap(RP, 14), slip(0))).toBeGreaterThan(0.7);
  });
  it('a duck goes under hooks and head kicks, and into knees and uppercuts', () => {
    const duck = (at: number): Script => (t) => (t >= at && t < at + 14 ? { b: H, mx: 0, mz: 0 } : IDLE);
    expect(rate(landed, 0.95, tap(RP | M), duck(at_(6)))).toBeLessThan(0.2);
    expect(rate(landed, 1.25, tap(RK | P), duck(at_(20)))).toBeLessThan(0.2);
    const hurt = (b: number, dist: number, d: Script): number => { let sum = 0; for (let i = 0; i < 40; i++) { const s = arena(dist, 0, 1, 5 + i * 31); sum += contacts(run(s, 60, tap(b), d)).reduce((x, c) => x + (c.region === Region.Head ? c.power : 0), 0); } return sum / 40; };
    expect(hurt(RK | M, 0.85, duck(at_(8)))).toBeGreaterThan(1); expect(hurt(RK | M, 0.85, idle)).toBeLessThan(0.05);
    expect(hurt(RP | P | B, 0.85, duck(at_(6)))).toBeGreaterThan(hurt(RP | P | B, 0.85, idle) * 1.15);
  });
  it('a pull makes a jab fall short', () => {
    const pull: Script = (t) => (t >= 3 && t < 14 ? { b: H, mx: -127, mz: 0 } : IDLE);
    expect(rate(landed, 1.4, tap(LP), pull)).toBeLessThan(rate(landed, 1.4, tap(LP), idle) - 0.5);
  });
  it('a fresh guard parries a straight, a held one only covers, and mashing guard never parries', () => {
    const parried = (c?: Contact): boolean => c?.result === HitResult.Parried;
    expect(rate(parried, 1.15, tap(RP), (t) => (t >= at_(7) ? { b: G, mx: 0, mz: 0 } : IDLE))).toBeGreaterThan(0.9);
    expect(rate(parried, 1.15, tap(RP, 20), hold(G))).toBe(0);
    expect(rate(parried, 1.15, tap(RP, 40), (t) => ({ b: t % 4 < 2 ? G : 0, mx: 0, mz: 0 }))).toBeLessThan(0.15);
    const s = arena(1.15); run(s, 60, tap(RP), (t) => (t >= at_(7) ? { b: G, mx: 0, mz: 0 } : IDLE), (st) => st.fighters[1].action.kind === ActionKind.Parry);
    expect(s.fighters[0].action.recovery).toBeGreaterThan(STRIKES[StrikeId.Cross].recovery + 5);
  });
  it('a timed check hurts the kicker, a late one does not', () => {
    const check = (at: number): Script => tap(G | LK, at);
    let kicker = 0, checked = 0;
    for (let i = 0; i < 30; i++) { const s = arena(1.2, 0, 1, i * 11 + 3), c = contacts(run(s, 60, tap(RK), check(at_(7))))[0]; if (c?.result === HitResult.Checked) checked++; kicker += s.fighters[0].body.rightLeg - Math.max(s.fighters[1].body.leftLeg, s.fighters[1].body.rightLeg); }
    expect(checked).toBeGreaterThan(26); expect(kicker).toBeGreaterThan(0);
    expect(rate(landed, 1.2, tap(RK), check(at_(17)))).toBeGreaterThan(0.8);
  });
  it('a body kick is caught by a low guard closed at the right moment, and grappling takes over', () => {
    expect(rate((_, s) => s.grapple.pos !== 0, 1.3, tap(RK | B), (t) => (t >= at_(17) ? { b: G | B, mx: 0, mz: 0 } : IDLE))).toBeGreaterThan(0.8);
  });
  it('spamming head movement makes it smaller and dearer', () => {
    const s = arena(2.4); let first = 0, last = 0;
    run(s, 400, idle, (t) => ({ b: t % 14 < 9 ? H : 0, mx: 0, mz: t % 28 < 14 ? 127 : -127 }), (st) => { const h = Math.abs(st.fighters[1].hx); if (st.tick < 14) first = Math.max(first, h); if (st.tick > 370) last = Math.max(last, h); return false; });
    expect(last).toBeLessThan(first * 0.85); expect(s.fighters[1].stamina).toBeLessThan(0.93);
  });
});

describe('phase 3: what QA found', () => {
  const contact1 = (s: MatchState, n: number, a: Script, b: Script): Contact | undefined => contacts(run(s, n, a, b))[0];
  it('guard comes up as soon as a hand could have thrown again, not when the whole punch is over', () => {
    let at = -1; const full = STRIKES[StrikeId.Cross].startup + STRIKES[StrikeId.Cross].active + STRIKES[StrikeId.Cross].recovery;
    const q = arena(1.15); run(q, 60, (t) => (t === 0 ? { b: RP, mx: 0, mz: 0 } : t >= 13 ? { b: G, mx: 0, mz: 0 } : IDLE), idle, (st) => { if (at < 0 && st.fighters[0].guard) at = st.tick; return at > 0; });
    expect(at).toBeGreaterThan(12); expect(at).toBeLessThan(at_(full) - 6);
    const k = arena(2.6); let kick = -1; run(k, 120, (t) => (t === 0 ? { b: RK | P, mx: 0, mz: 0 } : t >= 13 ? { b: G, mx: 0, mz: 0 } : IDLE), idle, (st) => { if (kick < 0 && st.fighters[0].guard) kick = st.tick; return kick > 0; });
    expect(kick).toBeGreaterThan(at + 20); // a head kick has to come back first
  });
  it('pressing guard after a queued strike cancels it; a kick pressed under guard stays a check', () => {
    const s = arena(1.4), ev = run(s, 60, (t) => (t === 0 ? { b: RP, mx: 0, mz: 0 } : t === 14 ? { b: RP, mx: 0, mz: 0 } : t >= 16 ? { b: G, mx: 0, mz: 0 } : IDLE));
    expect(ev.filter((e) => e.type === 'strike' && e.who === 0)).toHaveLength(1);
    const c = arena(1.4); run(c, 3, (t) => ({ b: t === 0 ? G : G | LK, mx: 0, mz: 0 })); expect(c.fighters[0].action.kind).toBe(ActionKind.CheckKick);
  });
  it('Disengage while free is a sprawl, and it helps against a shot', () => {
    const s = arena(1.8); run(s, 8, tap(Btn.Disengage)); expect(s.fighters[0].action.kind).toBe(ActionKind.Sprawl); expect(s.fighters[0].hy).toBeLessThan(-0.25);
    const edge = (sprawl: boolean): number => { let sum = 0; for (let i = 0; i < 30; i++) { const m = arena(1.3, 2, 0, i * 7 + 1); run(m, 20, tap(Btn.Grapple | B, 6), sprawl ? tap(Btn.Disengage, 3) : idle, (st) => st.grapple.pos !== 0); expect(m.grapple.pos).not.toBe(0); sum += m.grapple.edge; } return sum / 30; };
    expect(edge(true)).toBeLessThan(edge(false) - 0.2);
  });
  it('a badly rocked man can lose his legs and stay up, carried the way he was hit', () => {
    let stumbled = 0; for (let i = 0; i < 80; i++) { const s = arena(1, 0, 1, i); applyStrike(s, 0, StrikeId.Overhand, { boost: 1.75, flush: 0 }, () => {}); const v = s.fighters[1]; if (v.action.kind !== ActionKind.Stumble) continue; stumbled++; const z = v.z; run(s, 20, idle); expect(v.mode).toBe(Mode.Standing); expect(v.z).toBeGreaterThan(z + 0.05); }
    expect(stumbled).toBeGreaterThan(10);
  });
  it('a favourite is remembered through a pause, and variety wears the memory down', () => {
    const s = arena(3); run(s, 1500, (t) => ({ b: t % 250 === 0 ? RK | X : 0, mx: 0, mz: 0 }), hold(0, -127, 60)); const spam = s.fighters[0].repeatN; expect(spam).toBeGreaterThanOrEqual(2);
    const m = arena(3), other = [RP, LP | M, LK, RK | B]; run(m, 1500, (t) => ({ b: t % 250 === 0 ? RK | X : t % 125 === 0 ? other[Math.floor(t / 250) % 4] : 0, mx: 0, mz: 0 }), hold(0, -127, 60)); expect(m.fighters[0].repeatN).toBeLessThan(spam);
  });
  it('a one-two over and over is read as well, three things in turn are not, and each thing only for itself', () => {
    const throwing = (l: readonly number[]): MatchState => { const s = arena(3); run(s, 60 * 40, (t) => ({ b: t % 60 === 0 ? l[(t / 60) % l.length] : 0, mx: 0, mz: 0 }), hold(0, -127, 60)); return s; };
    const two = throwing([LP, RP]).fighters[0], three = throwing([LP, RP, RK]).fighters[0], one = throwing([RP]).fighters[0], n = (f: MatchState['fighters'][0], id: number): number => (f.repeatId === id ? f.repeatN : f.repeatId2 === id ? f.repeatN2 : 0);
    expect(n(two, StrikeId.Jab)).toBeGreaterThanOrEqual(3); expect(n(two, StrikeId.Cross)).toBeGreaterThanOrEqual(3); expect(n(two, StrikeId.RearLowKick)).toBe(0);
    expect(Math.max(three.repeatN, three.repeatN2)).toBeLessThanOrEqual(1); expect(n(one, StrikeId.Cross)).toBeGreaterThan(n(two, StrikeId.Cross));
  });
  it('a parried man is open: the answer comes sooner and harder', () => {
    const at = (parry: boolean): number => { const s = arena(1.15); let n = -1; run(s, 60, tap(RP), (t) => (t >= at_(7) && t < at_(14) ? { b: parry ? G : 0, mx: 0, mz: 0 } : t === at_(17) ? { b: RP, mx: 0, mz: 0 } : IDLE), (st) => { const a = st.fighters[1].action; if (a.kind === ActionKind.Strike) n = a.startup; return n >= 0; }); return n; };
    expect(at(true)).toBeLessThan(at(false));
  });
  it('nothing is blocked from behind', () => {
    for (const b of [LP, RP, LP | M, RK | P, RK | M | P]) for (let i = 0; i < 12; i++) { const s = arena(1.2, 0, 1, i * 9 + 1); s.fighters[1].yaw = 0.15; const c = contact1(s, 40, tap(b), hold(G)); if (c && s.tick < 30) expect(c.result, String(b)).not.toBe(HitResult.Blocked); }
  });
  it('marks are left where the blows arrive: the arm that blocked, the side a hook came round, the shin that was checked', () => {
    const s = arena(1.1); for (let i = 0; i < 6; i++) { s.fighters[1].action.kind = 0; applyStrike(s, 0, StrikeId.RearHook, { side: -1, defended: 0.75 }, () => {}); }
    const v = s.fighters[1]; expect(v.bruises[Spot.LeftForearm]).toBeGreaterThan(0.05); expect(v.bruises[Spot.RightForearm]).toBe(0); expect(v.bruises[Spot.LeftEye] + v.bruises[Spot.LeftCheek] + v.bruises[Spot.LeftEar] + v.bruises[Spot.Mouth]).toBeGreaterThan(0.02);
    const left = [Spot.LeftEye, Spot.LeftCheek, Spot.LeftEar], right = [Spot.RightEye, Spot.RightCheek, Spot.RightEar], sum = (f: { bruises: number[] }, k: number[]): number => k.reduce((x, q) => x + f.bruises[q], 0); let l = 0, r = 0;
    for (let i = 0; i < 40; i++) { const m = arena(0.95, 0, 1, i * 5 + 2); run(m, 40, tap(LP | M)); l += sum(m.fighters[1], left); r += sum(m.fighters[1], right); } expect(r).toBeGreaterThan(l * 5); // a lead hook from an orthodox man lands on the other man's right side
    const c = arena(1.2, 0, 1, 3); applyStrike(c, 0, StrikeId.RearLowKick, { result: HitResult.Checked }, () => {}); expect(c.fighters[0].bruises[Spot.RightCalf]).toBeGreaterThan(0); expect(c.fighters[0].body.rightLeg).toBeGreaterThan(c.fighters[1].body.leftLeg);
  });
  it('a head never moves faster than a neck can move it, and a clean miss near a man is reported', () => {
    for (const [mx, mz] of [[0, 0], [0, 127], [-127, 0], [127, 127]]) { const s = arena(2.5); let p = [0, 0, 0], v0 = 0; run(s, 60, (t) => (t < 14 ? { b: H, mx, mz } : IDLE), idle, (st) => { const f = st.fighters[0], q = [f.hx, f.hy, f.hz], v = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * 60; expect(v).toBeLessThan(4.2); expect(Math.abs(v - v0)).toBeLessThan(2.2); p = q; v0 = v; return false; }); }
    const s = arena(1.95), ev = contacts(run(s, 60, tap(RP))); expect(ev.map((e) => e.result)).toEqual([HitResult.Miss]); expect(contacts(run(arena(4), 60, tap(RP)))).toHaveLength(0);
  });
});

describe('footwork', () => {
  it('has mass: it takes time to get going, back is slower than forward, heavyweights slower than lightweights', () => {
    const reach = (mx: number, mz: number, a: number, n: number): number => { const s = arena(5, a, a === 0 ? 1 : 5), x0 = s.fighters[0].x, z0 = s.fighters[0].z; run(s, n, hold(0, mx, mz)); return Math.hypot(s.fighters[0].x - x0, s.fighters[0].z - z0); };
    expect(reach(127, 0, 0, 3)).toBeLessThan(0.05); expect(reach(127, 0, 0, 60)).toBeGreaterThan(1.4);
    expect(reach(-127, 0, 0, 40)).toBeLessThan(reach(127, 0, 0, 40) * 0.85); expect(reach(0, 127, 0, 40)).toBeLessThan(reach(127, 0, 0, 40));
    expect(reach(127, 0, 4, 60)).toBeLessThan(reach(127, 0, 0, 60) * 0.9);
  });
  it('turns at a finite rate, so an angle can be taken', () => {
    const s = arena(1.2); s.fighters[0].yaw = 2; run(s, 5, idle); expect(Math.abs(angleDelta(s.fighters[0].yaw, 0))).toBeGreaterThan(1.4); run(s, 80, idle); expect(Math.abs(angleDelta(s.fighters[0].yaw, 0))).toBeLessThan(0.05);
  });
  it('a sideways burst after the cross is committed makes it miss; strolling does not', () => {
    const go = (b: number): Script => (t) => (t >= 4 ? { b: t === 4 ? b : 0, mx: 0, mz: 127 } : IDLE);
    expect(rate(landed, 1.25, tap(RP), go(X))).toBeLessThan(0.35); expect(rate(landed, 1.15, tap(LP), go(0))).toBeGreaterThan(0.8);
  });
  it('switching stance takes time and actually switches', () => {
    const s = arena(3); run(s, 4, tap(Btn.SwitchStance)); expect(s.fighters[0].stance).toBe(Stance.Orthodox); run(s, 30, idle); expect(s.fighters[0].stance).toBe(Stance.Southpaw); expect(s.fighters[0].action.kind).toBe(0);
  });
  it('fighters never overlap or leave the cage', () => {
    const s = arena(1.5); run(s, 900, (t) => ({ b: t % 50 === 0 ? X : 0, mx: 127, mz: 0 }), hold(0, -127, 40), (st) => { const [p, q] = st.fighters; expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.615); for (const f of st.fighters) expect(Math.hypot(f.x, f.z)).toBeLessThan(4.95); return false; });
  });
});

describe('damage', () => {
  it('leg kicks take away movement and kicking, then the leg', () => {
    const s = arena(1.2), before = mobility(s.fighters[1]); let kicks = 0;
    while (!legGone(s.fighters[1]) && kicks < 80) { applyStrike(s, 0, StrikeId.RearLowKick, { side: -1 }, () => {}); kicks++; if (kicks === 8) expect(mobility(s.fighters[1])).toBeLessThan(before * 0.95); if (s.fighters[1].mode === Mode.KnockedDown) s.fighters[1].mode = Mode.Standing; }
    expect(kicks).toBeGreaterThan(12); expect(kicks).toBeLessThan(45); expect(mobility(s.fighters[1])).toBeLessThan(0.75);
  });
  it('leg kick TKO, KO and body stoppage all end a real match', () => {
    const s = arena(1.2); s.fighters[1].body.leftLeg = 0.99; run(s, 200, (t) => ({ b: t % 6 === 0 ? RK : 0, mx: 40, mz: 0 }), idle, (st) => st.finish !== 0); expect(s.winner).toBe(0);
    let ko = 0; for (let i = 0; i < 20; i++) { const k = arena(1.3, 4, 5, i); k.fighters[1].body.trauma = 0.8; k.fighters[1].body.stun = 0.5; run(k, 600, (t) => ({ b: t % 6 === 0 ? RK | P : 0, mx: 60, mz: 0 }), idle, (st) => st.finish !== 0); if (k.winner === 0) ko++; } expect(ko).toBeGreaterThan(10);
    const b = arena(1); applyStrike(b, 0, StrikeId.SpinningBackKick, { side: 1, boost: 1.6 }, () => {}); expect(b.fighters[1].crumpleT).toBeGreaterThan(0); run(b, 40, idle); expect(b.fighters[1].mode === Mode.KnockedDown || b.fighters[1].action.kind === ActionKind.Stunned).toBe(true);
  });
  it('one jab never ends anything; accumulated trauma makes the same punch worse', () => {
    const outcome = (trauma: number): number => { let sum = 0; for (let i = 0; i < 60; i++) { const s = arena(1, 0, 1, i); s.fighters[1].body.trauma = trauma; sum += applyStrike(s, 0, StrikeId.Overhand, { boost: 1.2, flush: 0.3 }, () => {}); } return sum; };
    expect(outcome(0.8)).toBeGreaterThan(outcome(0) * 1.2);
    for (let i = 0; i < 200; i++) { const s = arena(1, 0, 1, i); expect(applyStrike(s, 0, StrikeId.Jab, {}, () => {})).toBeLessThan(StrikeOutcome.Rocked); }
  });
  it('the body model is anatomical: a southpaw loses his right leg to lead-leg kicks', () => {
    const s = arena(1.2, 0, 2); run(s, 60, tap(RK)); expect(s.fighters[1].stance).toBe(Stance.Southpaw); expect(s.fighters[1].body.rightLeg).toBeGreaterThan(0); expect(s.fighters[1].body.leftLeg).toBe(0);
  });
  it('body work empties the tank', () => {
    const s = arena(1), f = s.fighters[1]; for (let i = 0; i < 10; i++) applyStrike(s, 0, StrikeId.LeadBodyHook, { side: 1 }, () => {}); expect(f.stamina).toBeLessThan(0.75); expect(f.staminaMax).toBeLessThan(0.97); expect(f.body.wind).toBeGreaterThan(0.3);
  });
  it('stamina: heavyweights pay more, a stool helps, a skipped break helps less', () => {
    const l = arena(2, 0, 1), h = arena(2, 6, 7); spendStamina(l, 0, 0.2); spendStamina(h, 0, 0.2); expect(h.fighters[0].stamina).toBeLessThan(l.fighters[0].stamina);
    const a = arena(2), b = arena(2); for (const s of [a, b]) for (let i = 0; i < 100; i++) spendStamina(s, 0, 0.02); recoverBetweenRounds(a, 0, 60); recoverBetweenRounds(b, 0, 10);
    expect(a.fighters[0].stamina).toBeGreaterThan(b.fighters[0].stamina); expect(a.fighters[0].staminaMax).toBeLessThan(1);
  });
  it('weak hits never overwrite a strong reaction', () => {
    const s = arena(1); applyStrike(s, 0, StrikeId.Overhand, {}, () => {}); const m = s.fighters[1].react.mag; s.fighters[1].react.t = 2; applyStrike(s, 0, StrikeId.Jab, { quality: 0.4 }, () => {}); expect(s.fighters[1].react.mag).toBe(m); expect(s.fighters[1].react.strike).toBe(StrikeId.Overhand);
  });
  it('a fall is written down with the blow that caused it, not the one before', () => {
    const s = arena(1.05); let falls = 0;
    // a jab from the front, then something heavy from his right: whoever draws the fall must see the second one
    for (let k = 0; k < 40 && !falls; k++) {
      applyStrike(s, 0, StrikeId.Jab, {}, () => {}); const n = s.fighters[1].fall.n; applyStrike(s, 0, StrikeId.RearHeadKick, { boost: 1.6, dx: 1, dy: 0, dz: 0 }, () => {});
      if (s.fighters[1].fall.n > n) { falls++; const f = s.fighters[1].fall, r = s.fighters[1].react; expect([f.dx, f.dy, f.dz]).toEqual([1, 0, 0]); expect(f.mag).toBe(r.mag); expect(f.region).toBe(r.region); expect(f.mag).toBeGreaterThan(0.8); }
    }
    expect(falls).toBe(1);
  });
  it('a knocked-down man can survive, get up, or be finished', () => {
    const up = arena(1.5); knockDown(up, 0, 1, 60, () => {}); run(up, 400, idle, hold(Btn.Disengage), (s) => s.fighters[1].mode === Mode.Standing); expect(up.fighters[1].mode).toBe(Mode.Standing);
    let fin = 0; for (let i = 0; i < 12; i++) { const s = arena(1.1, 0, 1, i); knockDown(s, 0, 1, 160, () => {}); s.fighters[1].body.stun = 0.7; run(s, 500, (t) => ({ b: t % 6 === 0 ? RP : 0, mx: 127, mz: 0 }), idle, (st) => st.finish !== 0); if (s.winner === 0) fin++; } expect(fin).toBeGreaterThan(8);
    const uk = arena(0.9); knockDown(uk, 0, 1, 120, () => {}); const ev = run(uk, 90, idle, (t) => ({ b: t % 10 === 0 ? RK : 0, mx: 0, mz: 0 })); expect(contacts(ev, 1).some((c) => c.strike === StrikeId.Upkick)).toBe(true);
    const fol = arena(1.2); knockDown(fol, 0, 1, 120, () => {}); run(fol, 10, tap(Btn.Grapple)); expect(fol.grapple.pos).not.toBe(0);
  });
});

describe('no broken states', () => {
  /** Longest unbroken stretch in which the victim could not choose to do anything. */
  function lock(attack: Script, dist: number, a = 0, b = 1): number {
    const s = arena(dist, a, b); let cur = 0, worst = 0;
    run(s, 1500, attack, (t) => ({ b: t % 2 ? G : 0, mx: -127, mz: 0 }), (st) => {
      const f = st.fighters[1]; if (st.finish !== 0 || f.mode !== Mode.Standing) { f.mode === Mode.Standing || (cur = 0); return st.finish !== 0; }
      if (f.action.kind === ActionKind.HitReact || f.action.kind === ActionKind.Stunned || f.action.kind === ActionKind.Stumble) cur++; else cur = 0; worst = Math.max(worst, cur); return false;
    });
    return worst;
  }
  it('nobody can be stunlocked by any button', () => {
    for (const [b, d] of [[LP, 1.1], [RP, 1.1], [LP | M, 0.9], [RP | M, 0.9], [LP | B | M, 0.8], [RK, 1.2], [RK | M, 1.3], [RK | M, 0.8]] as const) for (const [x, y] of [[0, 1], [4, 5]]) expect(lock((t) => ({ b: t % 2 ? 0 : b, mx: 127, mz: 0 }), d, x, y), String(b)).toBeLessThan(75);
    expect(lock((t) => ({ b: t % 4 === 0 ? LP : t % 4 === 2 ? RP : 0, mx: 127, mz: 0 }), 1.1)).toBeLessThan(75);
  });
  it('mashing any one button empties the tank', () => {
    for (const b of [LP, RP, RK, RK | P]) { const s = arena(4); run(s, 60 * 90, (t) => ({ b: t % 2 ? 0 : b, mx: -127, mz: 60 }), hold(0, -127, 60), (st) => st.phase !== MatchPhase.Fighting); expect(s.fighters[0].stamina, String(b)).toBeLessThan(0.45); }
  });
  it('is deterministic, finite and rolls back in the middle of anything', () => {
    let n = 12345; const r = (): number => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return n >>> 8; };
    for (const pair of [[0, 2], [5, 6], [3, 1], [7, 4]]) {
      const s = arena(1.4, pair[0], pair[1], pair[0] * 9 + 1), log: [InputFrame, InputFrame][] = []; let save = cloneState(s), saveAt = 0, cur: [InputFrame, InputFrame] = [IDLE, IDLE];
      for (let t = 0; t < 9000; t++) {
        if (t % 5 === 0) cur = [0, 1].map(() => ({ b: r() & r() & 0x3fff & ~(r() % 4 ? Btn.Grapple : 0), mx: (r() % 255) - 127, mz: (r() % 255) - 127 })) as [InputFrame, InputFrame];
        log.push(cur); stepMatch(s, cur);
        if (t % 97 === 96) { for (let k = saveAt; k <= t; k++) stepMatch(save, log[k]); if (hashState(save) !== hashState(s)) { const a = flatten(s), b = flatten(save), i = a.findIndex((v, j) => v !== b[j]); throw new Error(`replay differs at ${describeSlots(s)[i]} tick ${t}`); } save = cloneState(s); saveAt = t + 1; const f = flatten(s), bad = f.findIndex((v) => !Number.isFinite(v)); if (bad >= 0) throw new Error(`bad value ${describeSlots(s)[bad]}`); }
        for (const f of s.fighters) { expect(f.stamina).toBeGreaterThanOrEqual(0); expect(f.balance).toBeGreaterThanOrEqual(0); }
        if (s.phase === MatchPhase.Over) break;
      }
    }
  }, 60000);
  it('costs well under 50 microseconds a tick', () => {
    const s = arena(1.2); const c0 = process.cpuUsage(); let n = 0; // CPU time, because the machine is shared
    for (; n < 20000 && s.phase === MatchPhase.Fighting; n++) stepMatch(s, [{ b: n % 3 ? 0 : LP, mx: 80, mz: 40 }, { b: n % 40 < 20 ? G : n % 7 ? 0 : RK, mx: 20, mz: -60 }]);
    const c = process.cpuUsage(c0); expect((c.user + c.system) / n).toBeLessThan(50);
  });
});

describe('swing sounds', () => {
  const heard = (a: Script): number => { const s = arena(1.6), c = new SwingCues(); let n = 0; for (let t = 0; t < 70; t++) { stepMatch(s, [a(t, s), IDLE]); n += c.step(s).length; } return n; };
  it('a thrown strike is heard once, a pulled one not at all, whenever it is pulled', () => {
    for (const b of [LP, RP, RK, RK | P, LK | M]) {
      expect(heard(tap(b))).toBe(1);
      for (let at = 1; at < 20; at++) { const s = arena(1.6), c = new SwingCues(); let n = 0, pulled = false; for (let t = 0; t < 70; t++) { const was = s.fighters[0].action.kind; stepMatch(s, [t === 0 ? { b, mx: 0, mz: 0 } : t === at ? { b: Btn.Disengage, mx: 0, mz: 0 } : IDLE, IDLE]); if (t === at && was === ActionKind.Strike && s.fighters[0].action.kind === ActionKind.None) pulled = true; n += c.step(s).length; } expect(n, `${b} pulled at ${at}`).toBe(pulled ? 0 : 1); }
    }
  });
  it('is heard just before the strike arrives and is not repeated by a small correction or a slow frame', () => {
    expect(swingTick(9)).toBeLessThan(9); expect(swingTick(25)).toBe(21);
    const s = arena(1.6), c = new SwingCues(); let n = 0; for (let t = 0; t < 30; t++) { stepMatch(s, [tap(RP)(t, s), IDLE]); if (t % 4 === 0) n += c.step(s).length; if (t === 12) { s.tick += 2; n += c.step(s).length; } } expect(n).toBe(1);
  });
});

describe('audio without a sound card', () => {
  it('every call is a safe no-op', async () => {
    const a = createAudio(), s = arena(1.2), ev = run(s, 60, tap(RP)); a.update(s, s, ev, 0.016); await a.resume(); a.update(s, s, ev, 0.016, 1); a.setVolume('crowd', 0.2); a.ui('confirm'); a.stop(); a.dispose(); a.update(s, s, ev, 0.016);
    expect(ev.length).toBeGreaterThan(0);
  });
});

describe('how hard it lands', () => {
  const DUCK = (from: number): Script => (t) => ({ b: t >= from && t < from + 14 ? Btn.Head : 0, mx: 0, mz: 0 });
  const many = (id: StrikeId, his: Script): { region: number; power: number; hurt: number; down: number }[] => Array.from({ length: 30 }, (_, i) => { const d = STRIKES[id], s = arena((d.bestRange + d.step * 0.8) * rangeScale(ROSTER[0], d.limb >= 2), 0, 1, 40 + i * 17), c = contacts(run(s, 60, tap(mapFor(id, d.bestRange)), his))[0]; const v = s.fighters[1]; return { region: c?.region ?? -1, power: c?.power ?? 0, hurt: v.body.stun, down: v.mode === Mode.Standing ? 0 : 1 }; });
  const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
  it('a body kick that meets a ducking head is a kick to the head, and a hard one', () => {
    const start = 16, into = many(StrikeId.RearBodyKick, DUCK(start)), plain = many(StrikeId.RearBodyKick, idle);
    expect(plain.every((c) => c.region === Region.Body)).toBe(true); expect(into.filter((c) => c.region === Region.Head).length).toBeGreaterThan(25);
    expect(into.filter((c) => c.down || c.hurt > 0.3).length).toBeGreaterThan(24); expect(into.filter((c) => c.down).length).toBeGreaterThan(8);
  });
  it('walking into it makes it harder, walking away softer', () => {
    const d = STRIKES[StrikeId.Cross], hit = (mx: number): number => mean(Array.from({ length: 40 }, (_, i) => { const s = arena(d.bestRange + d.step * 0.8, 0, 1, 300 + i * 7), v = s.fighters[1]; const c = contacts(run(s, 40, tap(mapFor(StrikeId.Cross, 1)), () => { v.vx = 0; v.vz = mx * 1.6; return { b: 0, mx: 0, mz: 0 }; }))[0]; return c ? c.power : 0; }));
    expect(hit(-0.35)).toBeGreaterThan(hit(0.35));
  });
  it('a clean head kick is the end of many a fight, and a covered one is not', () => {
    const open = many(StrikeId.RearHeadKick, idle), shut = many(StrikeId.RearHeadKick, hold(G));
    expect(open.filter((c) => c.down || c.hurt > 0.3).length).toBeGreaterThan(24); expect(open.filter((c) => c.down).length).toBeGreaterThan(3) /* standing still, cold, from one kick */; expect(shut.filter((c) => c.down).length).toBeLessThan(2);
  });
});
