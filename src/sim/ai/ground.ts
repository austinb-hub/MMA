/** Fighting in the clinch and on the floor, entirely through sim/grapple's own list of what is possible. */
import type { FighterDef } from '../../shared/fighter';
import { Btn, type InputFrame } from '../../shared/input';
import type { MatchState } from '../../shared/state';
import { Move, Pos, Sub, SubStage, Zone } from '../../shared/ids';
import { clamp, hypot2 } from '../../shared/math';
import { ROSTER } from '../../data/roster';
import { EDGES, POSITIONS, availableMoves, isGuard, isRear, type AvailableMove } from '../grapple';
import { STRIKES } from '../combat/strikes';
import { fatigueOf } from '../combat/condition';
import type { Dice, Sight } from './senses';
import type { Skill } from './index';

/** Where each (position, option) leads, so the CPU can want a position and not just a button. */
const LEADS = new Map<string, { to: Pos; moverTop: boolean; takedown: boolean }>();
for (const e of EDGES) LEADS.set(`${e.from}|${e.move}|${e.label}`, { to: e.to, moverTop: e.moverTop, takedown: e.takedown });

/** How much worse anyone is at stopping escapes than at stopping takedowns. */
const HOLDING = 0.5;
/** How far along the way back to the feet each bottom position is. */
const UPNESS: Partial<Record<Pos, number>> = { [Pos.SeatedFence]: 0.5, [Pos.OpenGuardStanding]: 0.45, [Pos.Turtle]: 0.36, [Pos.ButterflyGuard]: 0.2, [Pos.FullGuard]: 0.12, [Pos.HalfGuard]: 0.1, [Pos.SprawlPos]: 0.25 };

export class Ground {
  private readonly def: FighterDef;
  private think = 0; private held: InputFrame = { b: 0, mx: 0, mz: 0 }; private pressNext = 0;
  private answered = 0; private answer: InputFrame | null = null; private strikeAt = 0; private mood = 0; private moodT = 0;
  private gx = 0; private gy = 0; private gripT = 0;
  /** Ticks before he goes looking for another submission: a defended neck gets protected for a while. */
  private subWait = 0; private hadSub = false;

  constructor(private readonly who: 0 | 1, def: number, private readonly k: Skill, private readonly dice: Dice) { this.def = ROSTER[def]; }
  reset(): void { this.think = Math.round(this.dice.range(6, 16)); this.answered = 0; this.answer = null; this.gripT = 0; this.held = { b: 0, mx: 0, mz: 0 }; }

  step(s: MatchState, seen: Sight): InputFrame {
    const g = s.grapple, u = g.sub, out: InputFrame = { b: 0, mx: 0, mz: 0 };
    if (this.subWait > 0) this.subWait--;
    if (u.id === Sub.None && this.hadSub) { this.hadSub = false; this.subWait = Math.round(this.dice.range(480, 1300) * (1.35 - 0.95 * this.def.style.subBias)); }
    if (u.id !== Sub.None) { this.hadSub = u.attacker === this.who; return u.attacker === this.who ? this.attack(s, seen, out) : this.escape(s, seen, out); }
    if (g.move !== Move.None) return g.mover === this.who ? { b: 0, mx: this.held.mx, mz: this.held.mz } : this.counter(s, seen, out);
    this.answered = 0; this.answer = null;
    // One tick of nothing between presses, so every press is a press.
    const hurt = seen.hurt === 1;
    if (this.pressNext) { this.pressNext = 0; return this.settle(s, out, hurt); }
    if (--this.think > 0) return this.settle(s, out, hurt);
    // A hurt man underneath is the end of the fight if you hurry and the start of another round if you do not.
    const finish = seen.hurt === 1 && g.top === this.who && !POSITIONS[g.pos].standing && this.dice.chance(0.4 + 0.6 * this.k.punish);
    const m = this.decide(s, finish);
    this.think = finish ? Math.round(this.dice.range(9, 20)) : Math.round(this.dice.range(22, 74) * (1.7 - 0.8 * this.k.grapple) * (1 + 0.9 * fatigueOf(s.fighters[this.who])));
    if (!m) return this.settle(s, out);
    const burst = m.kind === 'move' && s.fighters[this.who].stamina > 0.5 && this.dice.chance(0.12 + 0.25 * (this.def.attr.explosiveness - 60) * 0.02);
    out.b = burst && (m.b & Btn.Grapple) !== 0 ? m.b | Btn.Burst : m.b; out.mx = m.mx * 127; out.mz = m.mz * (this.dice.chance(0.5) ? 127 : -127);
    this.held = { b: 0, mx: out.mx, mz: out.mz }; this.pressNext = 1;
    return out;
  }

  // ---------------------------------------------------------------------------------------------- choosing
  /** How much this man wants to be there, about -1..1. */
  private like(pos: number, top: boolean): number {
    const st = this.def.style, a = this.def.attr;
    const floor = clamp(0.25 + st.takedownBias * 0.9 + st.subBias * 0.5 + (a.topControl - 60) * 0.008, 0, 1.3);
    if (pos === Pos.None) return 0.42 - 0.75 * (st.clinchBias + st.takedownBias) + (floor < 0.4 ? 0.2 : 0);
    const p = POSITIONS[pos];
    if (p.neutral) return pos === Pos.Scramble ? 0.05 : 0.1 + 0.3 * st.clinchBias;
    if (pos === Pos.ThaiClinch) return top ? 0.25 + st.clinchBias * (a.clinch > 90 ? 0.9 : 0.2) : -0.5;
    // To a striker, holding on to somebody is only a different way of being held.
    if (p.standing && top && floor < 0.4) return p.dominance * 0.25;
    if (p.standing) return (top ? 1 : -1) * p.dominance * (0.55 + 0.5 * (st.clinchBias + st.takedownBias));
    if (top) return p.dominance * (0.35 + 0.75 * floor) + (isRear(pos) ? 0.3 * st.subBias : 0);
    // Everyone without a guard game wants the same thing from down here: up.
    return -p.dominance + (isGuard(pos) ? 0.55 * st.subBias + 1.6 * Math.max(0, st.subBias - 0.7) : 0) + (UPNESS[pos as Pos] ?? 0) * (1 - 0.8 * st.subBias);
  }
  private decide(s: MatchState, finish: boolean): AvailableMove | null {
    const g = s.grapple, me = s.fighters[this.who], top = g.top === this.who, here = this.like(g.pos, top || POSITIONS[g.pos].neutral), st = this.def.style, a = this.def.attr, k = this.k;
    const list = availableMoves(s, this.who); if (!list.length || g.cd[this.who] > 0) return null;
    const tired = fatigueOf(me), ground = !POSITIONS[g.pos].standing;
    // Good fighters rest where it is safe to rest, and hold a position while they get their breath.
    const breath = finish ? 0 : me.stamina < 0.18 ? 0.85 : me.stamina < 0.32 ? 0.6 : me.stamina < 0.45 ? 0.25 : 0;
    if (here > -0.55 && this.dice.chance(breath * (0.4 + 0.6 * k.grapple))) return null;
    // Underneath and flat: make space before trying anything clever.
    const pinned = ground && !top && here < -0.3;
    const w = list.map((m) => {
      if (m.kind === 'strike') {
        if (!this.dice.chance(0.9)) return 0;
        const d = STRIKES[m.id], knee = d.limb >= 2;
        let v = 0.16 + 0.35 * (ground ? a.gnp : knee ? st.clinchBias * 100 : 45) * 0.01 + 0.18 * Math.min(1.6, d.damage);
        // Punching is what loses positions. He picks his moments unless the other man is hurt.
        if (ground && top) v *= 0.32 + 0.42 * (1 - g.pressure);
        if (d.zone === Zone.Head && s.fighters[1 - this.who].guard === 1) v *= 0.7;
        // Trading knees with a clincher is his fight. Someone who does not belong there spends his effort leaving.
        if (!ground) v *= clamp(0.3 + 1.6 * Math.max(st.clinchBias, 0.6 * st.takedownBias), 0.3, 1.2);
        if (finish) return v * 5;
        return v * (1 - 0.5 * tired) * (ground && !top ? 0.45 : 1) * k.pace;
      }
      if (m.kind === 'sub') {
        if (this.subWait > 0 || (k.grapple > 0.4 && (m.chance < 0.4 - 0.2 * st.subBias || me.stamina < 0.3))) return 0;
        const v = (0.04 + 0.62 * st.subBias + 0.5 * Math.max(0, st.subBias - 0.5) + (a.submissions - 60) * 0.004) * (0.3 + m.chance) * (0.5 + 0.5 * k.grapple);
        // A choke from the back is why you took the back.
        return Math.max(0, v * (isRear(g.pos) && m.id === Sub.RearNakedChoke ? 2.2 : 1) * (tired > 0.6 ? 0.6 : 1));
      }
      const e = LEADS.get(`${g.pos}|${m.id}|${m.label}`); if (!e) return 0.02;
      // Space is what every escape is made of. Good fighters make some before they spend it.
      if (m.id === Move.HipEscape) return clamp(0.25 - g.posture, 0, 1) * (0.2 + 0.9 * k.grapple) * m.chance * (me.stamina > 0.15 ? 1.1 : 0.3);
      const gain = this.like(e.to, e.moverTop) - here + (e.takedown ? 0.25 * st.takedownBias : 0);
      const chance = k.grapple * m.chance + (1 - k.grapple) * 0.5;
      // Pinned, a poor chance is worth taking, but a hopeless one only feeds him: frame and wait for a better one.
      const v = pinned ? (m.chance < 0.17 * k.grapple || me.stamina < 0.2 * k.grapple ? 0 : gain * (0.1 + chance) - m.cost * 2) : gain * chance - (1 - chance) * 0.3 * (m.danger ?? 0) * k.grapple - m.cost * (2 + 6 * tired);
      return Math.max(0, v) * 1.5;
    });
    // The settled strikers' instinct: if nothing is better than here, stay and work.
    let best = 0; for (const v of w) if (v > best) best = v;
    if (best < 0.03) return null;
    // Better grapplers pick the best thing; novices pick a thing.
    return list[this.dice.pick(w.map((v) => { const r = v / best; return v <= 0 ? 0 : k.grapple > 0.8 ? r * r * r : k.grapple > 0.5 ? r * r : r; }))];
  }
  /** What the body does between decisions: weight, frames, hand fighting. */
  private settle(s: MatchState, out: InputFrame, finish = false): InputFrame {
    const g = s.grapple, top = g.top === this.who, p = POSITIONS[g.pos];
    if (--this.moodT <= 0) { this.moodT = Math.round(this.dice.range(40, 130)); this.mood = this.dice.next(); }
    if (g.pos === Pos.ThaiClinch) {
      // The plum is a fight over posture: he bends, the other man stands tall. Knees to the head only come once he is bent.
      out.b = Btn.Guard; out.mx = -120;
      if (top && g.posture < -0.4) out.b = 0;
      if (s.fighters[this.who].stamina < 0.08) { out.b = 0; out.mx = 0; }
      return out;
    }
    if (p.standing) {
      if (s.fighters[this.who].stamina < 0.1 + 0.25 * this.k.reads) return out;
      if (this.mood < 0.35 + 0.3 * this.k.defend) out.b = Btn.Guard;
      else if (top || p.neutral) { out.mx = 100 * this.def.style.aggression; out.mz = this.mood > 0.8 ? 90 : 0; }
      return out;
    }
    // Leaning on somebody and framing against him both burn. Do it to get somewhere, then rest where you are.
    // Knowing when to stop pushing is most of what separates a champion from a strong beginner.
    const me = s.fighters[this.who], spare = me.stamina - (top ? 0.12 + 0.3 * this.k.reads : 0.1 + 0.08 * this.k.reads), work = spare > 0 || this.dice.chance(0.25 * (1 - this.k.reads));
    if (top) {
      const strike = finish || (this.mood < this.def.attr.gnp * 0.007 && g.control > 0.35 && work);
      if (strike) out.mx = g.posture > 0.55 ? 110 : -110;
      else if (work && (g.control < 0.6 || g.pressure < 0.45 || this.mood > 0.85)) { out.mx = 110; if (this.mood > 0.6) out.b = Btn.Guard; }
      return out;
    }
    if (g.unanswered[this.who] > 0 && this.dice.chance(this.k.defend + 0.3)) out.b = Btn.Guard;
    if (g.posture < 0.4 && work) { out.b = Btn.Guard; out.mx = isGuard(g.pos) && this.mood < 0.3 ? 100 : -110; }
    return out;
  }

  // ---------------------------------------------------------------------------------------------- stopping theirs
  private counter(s: MatchState, seen: Sight, out: InputFrame): InputFrame {
    const g = s.grapple;
    // He has to have felt it start.
    if (seen.move !== g.move || seen.mover !== g.mover) { out.b = this.k.defend > 0.5 ? Btn.Guard : 0; return out; }
    if (this.answered !== g.move) {
      this.answered = g.move;
      const list = availableMoves(s, this.who), stop = list.find((m) => m.kind === 'defend'), other = list.filter((m) => m.kind === 'move' && !m.wait);
      // Feeling which way a man underneath you is going is harder than seeing a shot come.
      const over = !POSITIONS[g.pos].standing && g.top === this.who;
      const d = this.dice, up = POSITIONS[g.pos].standing, good = over ? (0.25 + 0.72 * this.k.grapple) * HOLDING : up ? 0.35 + 0.63 * this.k.grapple : 0.25 + 0.72 * this.k.grapple;
      this.pressNext = 0;
      if (other.length && d.chance(0.5 * this.k.grapple)) {
        const c = other[d.pick(other.map((m) => m.chance * m.chance * (m.id === Move.SprawlDefend ? 2.5 : 1)))];
        this.answer = { b: c.b, mx: c.mx * 127, mz: c.mz * 127 }; this.pressNext = 2;
      } else if (stop) {
        // Right idea or wrong one: a novice braces the wrong way.
        const right = d.chance(good), dirs = [[1, 0], [-1, 0], [0, 1]], w = right ? [stop.mx, stop.mz] : dirs[Math.floor(d.next() * 3)];
        this.answer = d.chance(over ? (0.4 + 0.6 * this.k.defend) * HOLDING : 0.4 + 0.65 * this.k.defend) ? { b: Btn.Guard, mx: w[0] * 127, mz: w[1] * 127 } : null;
      } else this.answer = null;
    }
    if (!this.answer) return out;
    if (this.pressNext === 2) { this.pressNext = 0; const a = this.answer; this.answer = { b: Btn.Guard, mx: a.mx, mz: a.mz }; return a; }
    return this.answer;
  }

  // ---------------------------------------------------------------------------------------------- submissions
  private attack(s: MatchState, seen: Sight, out: InputFrame): InputFrame {
    const u = s.grapple.sub, k = this.k, me = s.fighters[this.who];
    if (u.stage === SubStage.Setup) return out;
    // Know when it is gone.
    if (u.defense > 0.8 && k.grapple > 0.6 && this.dice.chance(0.02)) { out.b = Btn.Disengage; return out; }
    // Where his answer will be in a moment, judging by where it was going.
    const gap = hypot2(u.ax - seen.dx, u.ay - seen.dy), covered = gap < 0.5;
    if (--this.gripT <= 0 || (gap < 0.45 + 0.35 * k.grapple && this.gripT > 6 && (covered || u.still > 10) && this.dice.chance(0.05 + 0.3 * k.grapple))) {
      // Go where he is not, and not so far that he gets there first.
      let bx = 0, by = 0, far = -9;
      for (let n = 0; n < 2 + Math.round(5 * k.grapple); n++) {
        const x = this.dice.range(-1, 1), y = this.dice.range(-1, 1), v = hypot2(x - seen.dx, y - seen.dy) - 0.35 * Math.max(Math.abs(x - u.ax), Math.abs(y - u.ay));
        if (v > far) { far = v; bx = x; by = y; }
      }
      // Small stick angles read as centred, so a corner is either used or not.
      const snap = (v: number): number => (Math.abs(v) < 0.38 ? 0 : v);
      this.gx = snap(bx); this.gy = snap(by); this.gripT = Math.round(this.dice.range(60, 110));
    }
    out.mx = Math.trunc(this.gx * 127); out.mz = Math.trunc(this.gy * 127);
    const set = u.still >= (k.grapple > 0.5 ? 9 : 4), tank = me.stamina > 0.1 || (u.tightness > 0.5 && me.stamina > 0.03);
    if (set && tank && (!covered || !this.dice.chance(k.grapple))) out.b = Btn.Sub;
    return out;
  }
  private escape(s: MatchState, seen: Sight, out: InputFrame): InputFrame {
    const u = s.grapple.sub, k = this.k, d = this.dice, me = s.fighters[this.who];
    if (u.stage === SubStage.Setup) {
      if (seen.sub === Sub.None) return out;
      out.b = d.chance(0.4 + 0.6 * k.defend) ? Btn.Guard : 0;
      if (u.cdD === 0 && u.progress < 0.45 && d.chance(0.03 + 0.1 * k.grapple) && (me.prevButtons & Btn.Burst) === 0) out.b |= Btn.Burst;
      return out;
    }
    // Follow his grip, as he had it a moment ago.
    const wob = 0.28 * (1 - k.grapple);
    out.mx = Math.trunc(clamp(seen.ax + d.range(-wob, wob), -1, 1) * 127); out.mz = Math.trunc(clamp(seen.ay + d.range(-wob, wob), -1, 1) * 127);
    const covering = hypot2(u.ax - u.dx, u.ay - u.dy) < 0.4;
    if (u.cdD === 0 && (me.prevButtons & Btn.Burst) === 0 && d.chance(covering ? 0.04 + 0.16 * k.grapple : 0.012 * (1 - k.grapple))) out.b |= Btn.Burst;
    return out;
  }
}
