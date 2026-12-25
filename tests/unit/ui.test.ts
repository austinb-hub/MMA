/** What the screen tells a player has to be true. Hints and coaching are pressed through the real simulation. */
import { describe, expect, it } from 'vitest';
import { announce, blowName } from '../../src/ui/announce';
import { standingRows, strikePad } from '../../src/ui/hints';
import { damageColour } from '../../src/ui/condition';
import { subAdvice } from '../../src/ui/subPad';
import { SUB_NAME } from '../../src/ui/text';
import { putInSub, standApart } from '../../src/app/situations';
import { createMatch, stepMatch } from '../../src/sim';
import { STRIKES } from '../../src/sim/combat';
import { Btn, type InputFrame } from '../../src/shared/input';
import { ActionKind, Finish, MatchPhase, Mode, Pos, Stance, StrikeId, Sub } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';

const N: InputFrame = { b: 0, mx: 0, mz: 0 };
const fresh = (a = 0, b = 1, seed = 1): MatchState => createMatch({ seed, weightClass: a > 3 ? 1 : 0, fighters: [a, b], rounds: 3, roundSeconds: 300 });
const cards = (s: MatchState, a: number[][], b: number[][]): void => a.forEach((r, j) => r.forEach((v, k) => { s.scoreA[j * 5 + k] = v; s.scoreB[j * 5 + k] = b[j][k]; }));

describe('the announcement', () => {
  it('has words for every blow and every submission in the game', () => {
    for (let i = 1; i < StrikeId.COUNT; i++) for (const st of [Stance.Orthodox, Stance.Southpaw]) expect(blowName(i, st), STRIKES[i].name).toMatch(/^[a-z]/);
    for (let i = 1; i < Sub.COUNT; i++) expect(SUB_NAME[i], `submission ${i}`).toBeTruthy();
  });
  it('calls hands and feet by the side they came from', () => {
    expect(blowName(StrikeId.RearHeadKick, Stance.Orthodox)).toBe('a right head kick'); expect(blowName(StrikeId.RearHeadKick, Stance.Southpaw)).toBe('a left head kick');
    expect(blowName(StrikeId.Cross, Stance.Southpaw)).toBe('a straight left');
  });
  it('reads every kind of finish as a sentence somebody would say, with the winner in it', () => {
    for (let f = Finish.KO; f <= Finish.Forfeit; f++) for (const w of [0, 1, -1]) {
      const s = fresh(5, 7); s.finish = f; s.winner = f === Finish.Draw ? -1 : w; s.round = 2; s.clock = 60 * 200; s.finishStrike = StrikeId.GnpStraight; s.finishSub = Sub.Armbar;
      if (f >= Finish.UnanimousDecision && f <= Finish.Draw) { s.round = 3; s.clock = 0; cards(s, [[10, 10, 9], [9, 10, 10], [10, 9, 10]], [[9, 9, 10], [10, 9, 9], [9, 10, 9]]); }
      const a = announce(s), text = `${a.how} | ${a.name} | ${a.detail}`;
      expect(text).not.toMatch(/undefined|NaN|\s,|, ,|  /); expect(a.how).toMatch(/^[A-Z]/); expect(a.detail.length).toBeGreaterThan(8);
      if (s.winner >= 0) { expect(a.name).toBe(s.winner ? 'Kobakhia' : 'Vaskelis'); expect(a.how).toMatch(/^Winner by /); }
    }
  });
  it('gives cards from the winner\'s side, and names the three kinds of draw and a double knockout', () => {
    const s = fresh(); s.round = 3; s.clock = 0; s.finish = Finish.SplitDecision; s.winner = 1; cards(s, [[9, 9, 10], [10, 10, 9], [9, 9, 9]], [[10, 10, 9], [9, 9, 10], [10, 10, 10]]);
    expect(announce(s).detail).toContain('29–28, 28–29, 30–27');
    s.finish = Finish.Draw; s.winner = -1; cards(s, [[10, 9, 10], [10, 9, 10], [10, 9, 10]], [[9, 10, 10], [9, 10, 10], [9, 10, 10]]); expect(announce(s).how).toBe('A unanimous draw');
    s.scoreA[2] = 9; expect(announce(s).how).toBe('A majority draw'); s.scoreB[7] = 9; expect(announce(s).how).toBe('A split draw');
    const k = fresh(); k.finish = Finish.Draw; k.winner = -1; k.clock -= 60 * 72; expect(announce(k)).toMatchObject({ how: 'Double knockout', name: 'Draw' }); expect(announce(k).detail).toContain('1:12 of round one');
  });
});

describe('options on the feet', () => {
  it('every strike shown is the strike thrown, from the clinch to out of range, orthodox and southpaw', () => {
    let checked = 0;
    for (const [a, b] of [[0, 1], [3, 2], [5, 6], [7, 4]]) for (let z = 0.36; z < 1.1; z += 0.06) {
      const look = fresh(a, b); standApart(look, z);
      for (const mods of [0, Btn.Body, Btn.Mod, Btn.Power]) { look.fighters[0].prevButtons = mods; for (const c of strikePad(look, 0)!) {
        const r = { label: c.label, bits: c.bits | mods }; expect(c.state).toBe('on');
        const s = fresh(a, b); standApart(s, z); let got = 0; stepMatch(s, [{ b: r.bits, mx: 0, mz: 0 }, N], (e) => { if (e.type === 'strike' && e.who === 0) got = e.strike; });
        for (let t = 0; t < 4 && !got; t++) stepMatch(s, [{ b: r.bits, mx: 0, mz: 0 }, N], (e) => { if (e.type === 'strike' && e.who === 0) got = e.strike; });
        expect(STRIKES[got].name, `${r.label} at ${(z * 2).toFixed(2)} m`).toBe(r.label); checked++;
      } }
    }
    expect(checked).toBeGreaterThan(150);
  });
  it('says sprawl while he is shooting, get up when he can, and follow him down when the other man falls', () => {
    const s = fresh(); standApart(s, 0.8); stepMatch(s, [N, { b: Btn.Body | Btn.Grapple, mx: 0, mz: 0 }]);
    expect(s.fighters[1].action.kind).toBe(ActionKind.Shoot); expect(standingRows(s, 0)[0]).toMatchObject({ label: 'Sprawl', bits: Btn.Disengage, urgent: true });
    const d = fresh(); standApart(d, 0.6); d.fighters[0].mode = Mode.KnockedDown; d.fighters[0].downT = 0; d.fighters[0].body.stun = 0.2;
    expect(standingRows(d, 0)[0].label).toBe('Get up'); expect(standingRows(d, 1).map((r) => r.label)).toContain('Follow him down');
    stepMatch(d, [{ b: standingRows(d, 0)[0].bits, mx: 0, mz: 0 }, N]); expect(d.fighters[0].mode).toBe(Mode.GettingUp);
  });
});

describe('the four buttons in a combination', () => {
  const press = (s: MatchState, ...b: number[]): void => { for (const x of b) { stepMatch(s, [{ b: x, mx: 0, mz: 0 }, N]); for (let t = 0; t < 8; t++) stepMatch(s, [N, N]); } };
  it('lights what goes on, says what it gives, and turns gold with Commit from the third on', () => {
    const s = fresh(); standApart(s, 0.5); press(s, Btn.LeadPunch); expect(strikePad(s, 0)!.map((c) => c.state)).toEqual(['next', 'next', 'next', 'next']);
    press(s, Btn.RearPunch); for (let t = 0; t < 40 && s.fighters[0].action.combo < 1; t++) stepMatch(s, [N, N]); const p = strikePad(s, 0)!; expect(p.map((c) => c.state)).toEqual(['next', 'off', 'next', 'next']); expect(p[0].label).toMatch(/hook|elbow/i); expect(standingRows(s, 0).find((r) => r.bits === Btn.Power)).toMatchObject({ label: 'Special finish', special: true });
    s.fighters[0].prevButtons = Btn.Power; const g = strikePad(s, 0)!; expect(g.map((c) => c.state)).toEqual(['special', 'off', 'special', 'special']); expect(g.filter((c) => c.state === 'special').map((c) => c.label)).toEqual(['Gazelle hook', 'Axe kick', 'Question mark kick']);
  });
});

describe('coaching in a submission', () => {
  /** Someone who does exactly what the display says, a fifth of a second late. */
  const pupil = (me: number): ((s: MatchState) => InputFrame) => {
    const past: InputFrame[] = [];
    return (s) => {
      const a = subAdvice(s, me), b = a.say === 'squeeze' || a.say === 'squeezing' || a.say === 'reach' ? Btn.Sub : (a.say === 'now' || a.say === 'early') && s.tick % 6 < 3 ? Btn.Burst : 0;
      past.push({ b, mx: a.mx * 127, mz: a.mz * 127 }); return past.length > 12 ? past.shift()! : N;
    };
  };
  const contest = (seed: number, atk: (s: MatchState) => InputFrame, def: (s: MatchState) => InputFrame): 'finish' | 'escape' => {
    const s = fresh(3, 1, seed); putInSub(s, Sub.RearNakedChoke, Pos.BackControl, 0, 0, 0.35);
    for (let t = 0; t < 60 * 40; t++) { stepMatch(s, [atk(s), def(s)]); if (s.phase === MatchPhase.Stopped) return 'finish'; if (s.grapple.sub.id === 0) return 'escape'; }
    return 'escape';
  };
  const mash = (s: MatchState): InputFrame => ({ b: s.tick % 6 < 3 ? Btn.Burst : 0, mx: 0, mz: 0 });
  it('an attacker who follows it finishes a man who only mashes', () => {
    let n = 0; for (let i = 0; i < 10; i++) if (contest(40 + i, pupil(0), mash) === 'finish') n++;
    expect(n).toBeGreaterThanOrEqual(9);
  });
  it('an attacker who follows it beats a man who chases every grip, as the last lesson asks', () => {
    const chase = (s: MatchState): InputFrame => ({ b: 0, mx: Math.round(s.grapple.sub.ax * 80), mz: Math.round(s.grapple.sub.ay * 80) });
    let n = 0; for (let i = 0; i < 10; i++) if (contest(20 + i, pupil(0), chase) === 'finish') n++;
    expect(n).toBeGreaterThanOrEqual(8);
  });
  it('a defender who follows it escapes a man who squeezes without thinking', () => {
    const plod = (s: MatchState): InputFrame => ({ b: Btn.Sub, mx: Math.floor(s.tick / 150) % 2 ? 127 : -127, mz: 0 });
    let n = 0; for (let i = 0; i < 10; i++) if (contest(60 + i, plod, pupil(1)) === 'escape') n++;
    expect(n).toBeGreaterThanOrEqual(8);
  });
});

it('the first real damage is visible: an ordinary hard round moves every part well off chalk', () => {
  const lum = (v: number): number => { const [r, g, b] = damageColour(v).match(/\d+/g)!.map(Number); return 0.3 * r + 0.59 * g + 0.11 * b; };
  for (let v = 0; v < 1; v += 0.05) expect(lum(v + 0.05)).toBeLessThan(lum(v));
  expect(lum(0) - lum(0.15)).toBeGreaterThan(40);
});
