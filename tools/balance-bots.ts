/**
 * Scripted fighters for the balance harness. They see the opponent with a human delay and press buttons; they never read
 * anything a player could not. Two kinds: `styled` fights like the roster entry's StyleDef, the rest are the degenerate
 * strategies a bored player will try in the first ten minutes.
 */
import type { InputFrame } from '../src/shared/input';
import { Btn } from '../src/shared/input';
import type { MatchState } from '../src/shared/state';
import { ActionKind, Mode, Phase, StrikeId, Zone } from '../src/shared/ids';
import { STRIKES, rangeScale } from '../src/sim/combat';
import { ROSTER } from '../src/data/roster';

export type Bot = (s: MatchState, me: number) => InputFrame;
const { LeadPunch: LP, RearPunch: RP, LeadKick: LK, RearKick: RK, Body: B, Mod: M, Power: P, Guard: G, Head: H, Burst: X, Grapple: GR, Disengage: D } = Btn;
/** [button, mods, earliest range, latest range] */
type Beat = [number, number];
const COMBOS: { near: number; far: number; kick: number; beats: Beat[] }[] = [
  { near: 0.9, far: 1.5, kick: 0, beats: [[LP, 0]] }, { near: 0.9, far: 1.5, kick: 0, beats: [[LP, 0], [LP, 0]] },
  { near: 0.9, far: 1.45, kick: 0, beats: [[LP, 0], [RP, 0]] }, { near: 0.9, far: 1.45, kick: 0, beats: [[LP, 0], [RP, 0], [LP, M]] },
  { near: 0.8, far: 1.4, kick: 0, beats: [[LP, 0], [RP, B]] }, { near: 0.7, far: 1.15, kick: 0, beats: [[LP, B | M], [LP, M]] },
  { near: 0.7, far: 1.15, kick: 0, beats: [[RP, B | M], [LP, M]] }, { near: 0.8, far: 1.4, kick: 0, beats: [[RP, P]] },
  { near: 0.62, far: 1.0, kick: 0, beats: [[LP, P], [RP, M]] }, { near: 0.62, far: 0.95, kick: 0, beats: [[LP, M], [RP, M]] },
  { near: 0.62, far: 1.0, kick: 0, beats: [[LP, B], [RP, P | B]] }, { near: 0.8, far: 1.4, kick: 0, beats: [[RP, 0]] },
  { near: 1.0, far: 1.55, kick: 1, beats: [[RK, 0]] }, { near: 1.0, far: 1.45, kick: 1, beats: [[LK, 0]] },
  { near: 0.9, far: 1.4, kick: 1, beats: [[LP, 0], [RP, 0], [LK, 0]] }, { near: 0.9, far: 1.4, kick: 1, beats: [[LP, 0], [RP, 0], [RK, 0]] },
  { near: 1.05, far: 1.6, kick: 1, beats: [[RK, B]] }, { near: 1.05, far: 1.55, kick: 1, beats: [[LK, B]] },
  { near: 1.05, far: 1.55, kick: 1, beats: [[LP, 0], [RK, P]] }, { near: 1.05, far: 1.55, kick: 1, beats: [[RK, P]] },
  { near: 1.2, far: 1.7, kick: 1, beats: [[LK, M]] }, { near: 1.2, far: 1.75, kick: 1, beats: [[RK, M]] },
  { near: 0.62, far: 0.98, kick: 1, beats: [[RK, M]] }, { near: 1.2, far: 1.7, kick: 1, beats: [[RK, M | P]] },
  { near: 1.1, far: 1.65, kick: 1, beats: [[RK, X]] }, { near: 1.5, far: 1.9, kick: 1, beats: [[LK, X]] },
];
class Rnd { constructor(private a: number) {} next(): number { this.a = (this.a + 0x6d2b79f5) >>> 0; let t = Math.imul(this.a ^ (this.a >>> 15), this.a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } }

export interface BotTuning { grapple: boolean; pace: number; reaction: number; skill: number }
/** Fights the way the roster says this man fights. */
export function styled(def: number, seed: number, t: BotTuning): Bot {
  const d = ROSTER[def], st = d.style, r = new Rnd(seed), legS = rangeScale(d, true), armS = rangeScale(d, false);
  let plan: Beat[] = [], pressed = false, wait = 60, circle = 1, circleT = 0, seenStrike = 0, seenT = 0, react: { at: number; b: number; mx: number; mz: number; hold: number } | null = null, wantRange = 1.7, combo = COMBOS[0], cover = false, planAge = 0, punishAt = 0;
  return (s, me) => {
    const f = s.fighters[me], o = s.fighters[1 - me], dx = o.x - f.x, dz = o.z - f.z, dist = Math.sqrt(dx * dx + dz * dz), tick = s.tick;
    const out: InputFrame = { b: 0, mx: 0, mz: 0 };
    if (s.grapple.pos !== 0) { if (tick % 40 < 2) out.b = D; return out; }
    if (f.mode === Mode.KnockedDown) { out.b = G; if (f.downT === 0) { out.b |= D; out.mx = -127; } return out; }
    if (f.mode === Mode.GettingUp) return out;
    if (o.mode === Mode.KnockedDown) {
      if (dist > 0.75) out.mx = 127; else if (tick % 26 === 0) out.b = r.next() < 0.6 ? RP : LP;
      return out;
    }
    if (o.mode === Mode.GettingUp) { plan = []; if (dist < 1.3) out.mx = -90; return out; }
    // --- see what is coming, a human moment late
    const oa = o.action;
    if (oa.kind === ActionKind.Strike && oa.phase === Phase.Startup && (oa.strike !== seenStrike || oa.t < seenT)) {
      seenStrike = oa.strike; seenT = oa.t;
      const sd = STRIKES[oa.strike], def01 = (d.attr.blocking + d.attr.headMovement) / 200;
      if (dist < sd.maxRange + 0.45 && r.next() < (0.42 + 0.4 * def01) * t.skill) {
        const at = tick + Math.round(t.reaction * (0.8 + 0.5 * r.next())); let b = 0, mx = 0, mz = 0, hold = 14;
        if (sd.zone === Zone.Legs) { b = G | LK; hold = 2; }
        else if (sd.zone === Zone.Body) { b = G | B; hold = 22; }
        else if (r.next() < d.attr.headMovement / (d.attr.headMovement + d.attr.blocking * 1.4)) {
          b = H; hold = 8; const k = r.next(); if (sd.arcSide > 0.2) mx = 0; else if (k < 0.7) mz = k < 0.35 ? -127 : 127; else mx = -127;
        } else { b = G; hold = 20; }
        react = { at, b, mx, mz, hold };
      }
    } else if (oa.kind !== ActionKind.Strike) seenStrike = 0;
    if (react && tick >= react.at) {
      if (tick < react.at + react.hold) { if (f.action.kind !== ActionKind.Strike) { out.b = react.b; out.mx = react.mx; out.mz = react.mz; plan = []; } return out; }
      react = null;
      if (r.next() < 0.25 + 0.6 * st.counter) { plan = r.next() < 0.5 ? [[RP, 0], [LP, M]] : [[LP, M]]; pressed = false; planAge = 0; } // make him pay
    }
    // --- punish a big miss: he is off balance and half turned
    if (!plan.length && oa.kind === ActionKind.Strike && oa.phase === Phase.Recovery && oa.resolved !== 1 && oa.resolved !== 2 && STRIKES[oa.strike].commit > 0.4 && dist < 1.7 && tick > punishAt) {
      punishAt = tick + 90;
      if (r.next() < 0.7 * t.skill) { plan = r.next() < 0.6 ? [[RP, 0], [LP, M]] : [[RP, P]]; combo = COMBOS[2]; pressed = false; planAge = 0; }
    }
    if (circleT-- <= 0) { circleT = 40 + r.next() * 120; cover = r.next() < 0.2 + 0.5 * st.handHeight * d.attr.blocking * 0.01; circle = r.next() < 0.45 ? 1 : r.next() < 0.7 ? -1 : 0; wantRange = 1.45 + 0.45 * r.next() - 0.3 * st.aggression + 0.15 * st.kickBias; }
    // --- run the combination
    if (plan.length) {
      planAge++; if (planAge > 80) { plan = []; }
      else {
        const [btn, mods] = plan[0];
        if (f.action.kind === ActionKind.Strike && f.action.t <= 1 && pressed) { plan.shift(); pressed = false; }
        else if (dist > combo.far * (btn >= LK ? legS : armS)) out.mx = 127;
        else if (dist < combo.near * 0.8) out.mx = -80;
        else if (f.bufferT <= 1 && tick % 2 === 0) { out.b = btn | mods; pressed = true; }
        return out;
      }
      wait = 30;
    }
    // --- footwork between exchanges
    const tired = 1 - f.stamina;
    if (dist > wantRange + 0.12) out.mx = 100; else if (dist < wantRange - 0.12) out.mx = st.aggression > 0.8 ? -30 : -100;
    out.mz = circle * 70;
    if (f.body.stunTicks > 0) { out.b = G; out.mx = -127; return out; }
    if (o.body.stunTicks > 0) wait = Math.min(wait, 8);
    if (dist < 1.65 && cover) out.b = G; // hands up in range is a habit, not a reaction
    if (--wait <= 0) {
      const pace = (0.55 + 0.75 * st.aggression) * t.pace * (1 - 0.55 * tired);
      wait = Math.round((130 + 330 * r.next()) / pace);
      if (t.grapple && r.next() < 0.3 * (st.takedownBias + st.clinchBias)) { out.b = GR | (r.next() < 0.5 ? B : 0); return out; }
      const wantKick = r.next() < st.kickBias ? 1 : 0, opts = COMBOS.filter((c) => c.kick === wantKick);
      combo = opts[Math.floor(r.next() * r.next() * opts.length)]; plan = combo.beats.slice(); pressed = false; planAge = 0;
    }
    return out;
  };
}

// ---------------------------------------------------------------------------------------------- degenerate strategies
const chase = (s: MatchState, me: number, range: number): { dist: number; mx: number } => {
  const f = s.fighters[me], o = s.fighters[1 - me], dist = Math.sqrt((o.x - f.x) ** 2 + (o.z - f.z) ** 2);
  return { dist, mx: dist > range ? 127 : dist < range - 0.25 ? -60 : 0 };
};
const recover = (s: MatchState, me: number): InputFrame | null => {
  const f = s.fighters[me]; if (s.grapple.pos !== 0) return { b: s.tick % 40 < 2 ? D : 0, mx: 0, mz: 0 };
  return f.mode === Mode.KnockedDown ? { b: G | D, mx: -127, mz: 0 } : null;
};
const spam = (b: number, range: number, every = 2): Bot => (s, me) => { const c = chase(s, me, range); return recover(s, me) ?? { b: c.dist < range + 0.15 && s.tick % every === 0 ? b : 0, mx: c.mx, mz: 0 }; };
export const DEGENERATE: Record<string, Bot> = {
  jabSpam: spam(LP, 1.25), crossSpam: spam(RP, 1.2), oneTwoSpam: (s, me) => { const c = chase(s, me, 1.2); return recover(s, me) ?? { b: s.tick % 4 === 0 ? LP : s.tick % 4 === 2 ? RP : 0, mx: c.mx, mz: 0 }; },
  hookSpam: (s, me) => { const c = chase(s, me, 1.0); return recover(s, me) ?? { b: s.tick % 4 === 0 ? LP | M : s.tick % 4 === 2 ? RP | M : 0, mx: c.mx, mz: 0 }; },
  overhandSpam: spam(RP | P, 1.3), lowKickSpam: spam(RK, 1.3), headKickSpam: spam(RK | P, 1.4), teepSpam: spam(RK | M, 1.5),
  spinSpam: spam(RK | X, 1.5), bodyHookSpam: spam(LP | B | M, 0.95), flyingKnee: spam(LK | X, 1.8, 40),
  turtleGuard: (s, me) => recover(s, me) ?? { b: G, mx: 0, mz: 0 },
  guardAndCounter: (s, me) => { const o = s.fighters[1 - me]; return recover(s, me) ?? { b: o.action.kind === ActionKind.Strike && o.action.phase === Phase.Recovery && o.action.t > o.action.startup + 13 ? (s.tick % 2 ? RP : 0) : G, mx: 0, mz: 0 }; },
  backpedal: (s, me) => recover(s, me) ?? { b: 0, mx: -127, mz: 90 },
  backpedalJab: (s, me) => { const c = chase(s, me, 1.6); return recover(s, me) ?? { b: c.dist < 1.45 && s.tick % 3 === 0 ? LP : 0, mx: -127, mz: 70 }; },
  weaver: (s, me) => recover(s, me) ?? { b: s.tick % 9 < 5 ? H : 0, mx: 0, mz: s.tick % 18 < 9 ? 127 : -127 },
  mash: (s, me) => { const n = Math.imul(s.tick + me * 977, 0x9e3779b1) >>> 0; const c = chase(s, me, 1.15); return recover(s, me) ?? { b: s.tick % 3 === 0 ? (1 << (n >>> 28) % 4) | ((n >>> 8) & (B | M | P)) : 0, mx: c.mx, mz: 0 }; },
};
export const strikeName = (id: number): string => StrikeId[id];
