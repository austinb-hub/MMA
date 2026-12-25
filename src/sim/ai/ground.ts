/** Fighting in the clinch and on the floor, entirely through sim/grapple's own list of what is possible. */
import type { FighterDef } from '../../shared/fighter';
import { Btn, type InputFrame } from '../../shared/input';
import type { MatchState } from '../../shared/state';
import { Move, Pos, Sub, SubStage, Zone } from '../../shared/ids';
import { clamp, hypot2 } from '../../shared/math';
import { ROSTER } from '../../data/roster';
import { Dir, EDGES, MOVE_DEFS, POSITIONS, availableMoves, isGuard, isRear, type AvailableMove } from '../grapple';
import { groundPad, planned, plannedSub, type GroundPad, type PadMove } from '../grapple/pad';
import { ST } from '../grapple/subs';
import { ready } from '../grapple/strikes';
import { STRIKES } from '../combat/strikes';
import { fatigueOf } from '../combat/condition';
import { hipsTake, shotComing, sprawlWindow } from '../grapple/sprawl';
import type { Dice, Sight } from './senses';
import type { Opponent } from './model';
import type { Skill } from './index';

/** Where each (position, option) leads, so the CPU can want a position and not just a button. */
const LEADS = new Map<string, { to: Pos; moverTop: boolean; takedown: boolean }>();
for (const e of EDGES) LEADS.set(`${e.from}|${e.move}|${e.label}`, { to: e.to, moverTop: e.moverTop, takedown: e.takedown });

/** How much worse anyone is at stopping escapes than at stopping takedowns. */
const HOLDING = 0.72;
/** How far along the way back to the feet each bottom position is. */
const UPNESS: Partial<Record<Pos, number>> = { [Pos.SeatedFence]: 0.5, [Pos.OpenGuardStanding]: 0.45, [Pos.Turtle]: 0.36, [Pos.ButterflyGuard]: 0.2, [Pos.FullGuard]: 0.12, [Pos.HalfGuard]: 0.1, [Pos.SprawlPos]: 0.25 };

/** Ticks of a shot that are to be seen before the two touch, and how often a master of it tries to time his hips. */
const SHOOT = 5, SPRAWLS = 0.85;
export class Ground {
  private readonly def: FighterDef;
  private think = 0; private held: InputFrame = { b: 0, mx: 0, mz: 0 }; private pressNext = 0;
  private answered = 0; private answer: InputFrame | null = null; private strikeAt = 0; private mood = 0; private moodT = 0;
  /** Ticks before he goes looking for another submission: a defended neck gets protected for a while. */
  private subWait = 0; private hadSub = false; /** this one will be let go before the tap (sparring only) */ private kind = false;

  /** Punches still to come in this flurry from on top. */
  private flurry = 0;
  /** His move has begun and this is the brace that was ready for it, before there was anything to see. */
  /** Tick of the shot at which he throws his hips back: 0 = not thought about yet, -1 = he will not, or has. */
  private shot = 0;
  private guess: { move: number; answer: InputFrame } | null = null; private felt = 0; private late = 0; private know = 0;

  /** What each position is worth to him with what it leads to, [pos * 2 + (0 on top, 1 underneath)]. */
  private readonly worth: readonly number[];
  /** What he has been working on in the gym: some submissions come to mind sooner than others tonight. */
  private readonly taste: readonly number[];
  /** His last few choices: the other man has seen them, and nobody good is that predictable. */
  private readonly seenBefore: number[] = [];

  constructor(private readonly who: 0 | 1, def: number, private readonly k: Skill, private readonly dice: Dice, private readonly opp: Opponent) { this.def = ROSTER[def]; this.worth = this.look(); this.taste = Array.from({ length: Sub.COUNT }, () => dice.range(0.35, 1.65)); }
  /** A submission is an opening, not a habit: nobody dives on the first arm he sees. */
  reset(): void { this.plan = null; this.pushT = 0; this.subWait = Math.max(this.subWait, Math.round(this.dice.range(90, 900) * (1.5 - 1.4 * this.def.style.subBias) * (1 + 6 * Math.max(0, 0.7 - this.k.grapple)))); this.think = Math.round(this.dice.range(6, 16)); this.answered = 0; this.answer = null; this.guess = null; this.felt = 0; this.held = { b: 0, mx: 0, mz: 0 }; }

  step(s: MatchState, seen: Sight): InputFrame {
    const g = s.grapple, u = g.sub, out: InputFrame = { b: 0, mx: 0, mz: 0 };
    if (this.subWait > 0) this.subWait = Math.max(0, this.subWait - 1 - 3 * seen.tired * this.k.grapple); // a man with nothing left is a neck waiting to be taken
    if (u.id === Sub.None && this.hadSub) { this.hadSub = false; this.subWait = Math.round(this.dice.range(6500, 14000) * (1.45 - 0.95 * this.def.style.subBias)); }
    if (u.id !== Sub.None) { this.hadSub = u.attacker === this.who; return u.attacker === this.who ? this.attack(s, seen, out) : this.escape(s, seen, out); }
    const low = !POSITIONS[g.pos].standing;
    if (g.move !== Move.None) return low && !shotComing(s) ? (g.mover === this.who ? this.carry(s, out) : this.answerIt(s, seen, out)) : g.mover === this.who ? { b: 0, mx: this.held.mx, mz: this.held.mz } : this.counter(s, seen, out);
    this.answered = 0; this.answer = null; this.guess = null; this.felt = 0;
    // One tick of nothing between presses, so every press is a press.
    const hurt = seen.hurt === 1;
    if (this.pressNext) { this.pressNext = 0; return this.settle(s, out, hurt); }
    if (this.flurry > 0 && (g.top !== this.who || POSITIONS[g.pos].standing)) this.flurry = 0;
    if (this.flurry > 0) {
      // One after the other, as fast as they come back: that is what opens a guard.
      if (!ready(s, this.who)) return this.settle(s, out, true);
      this.flurry--; const l = availableMoves(s, this.who).filter((m) => m.kind === 'strike' && STRIKES[m.id].damage > 0.4); if (!l.length) this.flurry = 0;
      else { const m = l[this.dice.pick(l.map((x) => STRIKES[x.id].damage * (STRIKES[x.id].zone === Zone.Head || seen.guard === 1 ? 1 : 0.5)))]; this.pressNext = 1; out.b = m.b; out.mx = m.mx * 127; out.mz = m.mz * 127; return out; }
    }
    this.changed = 0; this.dealt = 0; if (low) { if (this.plan) { const o = this.pursue(s, out); if (o) return o; } else { const o = this.grab(s, out); if (o) return o; } } else this.plan = null;
    if (--this.think > 0) return this.settle(s, out, hurt);
    // A hurt man underneath is the end of the fight if you hurry and the start of another round if you do not.
    const finish = this.k.reads > 0 && seen.hurt === 1 && g.top === this.who && !POSITIONS[g.pos].standing && this.dice.chance(0.4 + 0.6 * this.k.punish);
    const m = this.decide(s, seen, finish);
    this.think = finish ? Math.round(this.dice.range(9, 20)) : Math.round(this.dice.range(22, 74) * (1.7 - 0.8 * this.k.grapple) * (1 + 0.9 * fatigueOf(s.fighters[this.who])));
    if (!m) return this.settle(s, out);
    if (m.kind === 'strike' && g.top === this.who && !POSITIONS[g.pos].standing && this.k.reads > 0) {
      const air = s.fighters[this.who].stamina; if (air > 0.12) this.flurry = Math.round(this.dice.range(1, 2 + 5 * this.k.pace * Math.min(1, air + 0.35)) + 2 * seen.worn + 3 * seen.open);
    }
    if (low && (m.kind === 'move' || m.kind === 'sub') && !(m.b & Btn.Disengage)) { this.plan = { b: m.b, mx: m.mx, mz: m.mz, sub: m.kind === 'sub', t: 0, for: Math.round(this.dice.range(34, 80)), want: this.k.grapple < 0.3 && this.dice.chance(0.6) ? -1 : this.dice.range(0.16, 0.3) + 0.22 * this.k.grapple }; const o = this.pursue(s, out); if (o) return o; }
    const burst = !low && m.kind === 'move' && s.fighters[this.who].stamina > 0.5 && this.dice.chance(0.12 + 0.25 * (this.def.attr.explosiveness - 60) * 0.02);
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
  /** A good player wants a position for the next one too: knee on belly for the mount, the body lock for the throw. */
  private look(): number[] {
    const own: number[] = []; for (let p = 0; p < POSITIONS.length; p++) for (const top of [true, false]) own.push(this.like(p, top || POSITIONS[p].neutral));
    let v = own.slice();
    for (let pass = 0; pass < 3; pass++) {
      const n = own.slice(), best = own.map(() => 0);
      for (const e of EDGES) for (let role = 0; role < 2; role++) {
        if (e.by !== 2 && e.by !== role) continue;
        const at = e.from * 2 + role, d = MOVE_DEFS[e.move]; let skill = 0; for (const [a, w] of d.atk) skill += this.def.attr[a] * w;
        const odds = clamp(0.42 + 0.75 * (d.ease + e.ease + (skill - 74) / 74), 0.05, 0.9), g = odds * (v[e.to * 2 + (e.moverTop ? 0 : 1)] - own[at]); if (g > best[at]) best[at] = g;
      }
      for (let i = 0; i < n.length; i++) n[i] += 0.45 * best[i]; v = n;
    }
    return v;
  }
  private value(pos: number, top: boolean): number { return this.worth[pos * 2 + (top || POSITIONS[pos].neutral ? 0 : 1)]; }
  private decide(s: MatchState, seen: Sight, finish: boolean): AvailableMove | null {
    const g = s.grapple, me = s.fighters[this.who], top = g.top === this.who, here = this.like(g.pos, top || POSITIONS[g.pos].neutral), worth = this.value(g.pos, top), st = this.def.style, a = this.def.attr, k = this.k;
    const list = availableMoves(s, this.who); if (!list.length || g.cd[this.who] > 0) return null;
    // On the canvas he judges a move by what it will be once he has put the weight there, not by how it lies this instant.
    const pad = groundPad(s, this.who); if (pad) for (const m of list) if ((m.kind === 'move' || m.kind === 'sub') && !(m.b & Btn.Disengage)) { const c = pad.moves.find((x) => x.mx === m.mx && x.mz === m.mz); if (c) { const w = Math.max(c.lies, 0.05 + 0.35 * k.grapple); m.chance = m.kind === 'sub' ? plannedSub(s, this.who, c, w) : planned(s, this.who, c, w); } }
    const tired = fatigueOf(me), ground = !POSITIONS[g.pos].standing;
    // Good fighters rest where it is safe to rest, and hold a position while they get their breath.
    const breath = finish ? 0 : me.stamina < 0.18 ? 0.85 : me.stamina < 0.32 ? 0.6 : me.stamina < 0.45 ? 0.25 : 0;
    // Nobody gets his breath back underneath somebody.
    if (here > -0.55 && this.dice.chance(breath * (0.4 + 0.6 * k.grapple) * (ground ? 0.4 : 1))) return null;
    // Underneath and flat: make space before trying anything clever.
    const pinned = ground && !top && here < -0.3;
    // The longer nothing happens the more anything looks better than this; and a pin that is being framed off is a pin to move on from.
    const stale = clamp((g.t - 240) / 1200, 0, 1), framed = ground && top && !POSITIONS[g.pos].neutral && POSITIONS[g.pos].dominance > 0.5 ? clamp(g.posture * 0.5 + 0.18 + 0.2 * stale, 0, 0.5) : 0;
    const again = (id: number): number => { let n = 0; for (const x of this.seenBefore) if (x === id) n++; return 1 / (1 + 0.7 * n * k.grapple); };
    const w = list.map((m) => {
      if (m.kind === 'strike') {
        if (!this.dice.chance(0.9)) return 0;
        const d = STRIKES[m.id], knee = d.limb >= 2;
        let v = 0.16 + 0.35 * (ground ? a.gnp : knee ? st.clinchBias * 100 : 45) * 0.01 + 0.18 * Math.min(1.6, d.damage);
        // Punching is what loses positions. He picks his moments unless the other man is hurt.
        if (ground && top) v *= 0.45 + 0.45 * (1 - g.pressure);
        if (d.zone === Zone.Head && seen.guard === 1) v *= 0.7;
        // Trading knees with a clincher is his fight. Someone who does not belong there spends his effort leaving.
        if (!ground) v *= clamp(0.3 + 1.6 * Math.max(st.clinchBias, 0.6 * st.takedownBias), 0.3, 1.2);
        if (k.reads === 0) v *= seen.hurt ? 0.05 : 0.35; // sparring
        if (ground && top && k.reads > 0) v *= 1 + 0.7 * seen.worn + 2 * seen.open; // his arms are going: this is when
        if (finish) return v * 5;
        return v * (1 - 0.5 * tired) * (ground && !top ? 0.45 : 1) * k.pace;
      }
      if (m.kind === 'sub') {
        if (this.subWait > 0 || (k.grapple > 0.4 && (m.chance < 0.4 - 0.2 * st.subBias || me.stamina < 0.3))) return 0;
        const v = (0.04 + 0.62 * st.subBias + 0.5 * Math.max(0, st.subBias - 0.5) + (a.submissions - 60) * 0.004) * (0.3 + m.chance) * (0.5 + 0.5 * k.grapple);
        // A choke from the back is why you took the back.
        return Math.max(0, v * (1 + 0.8 * seen.tired * k.grapple) * (isRear(g.pos) && m.id === Sub.RearNakedChoke ? 2.2 : this.taste[m.id] * again(1000 + m.id)) * (tired > 0.6 ? 0.6 : 1));
      }
      const e = LEADS.get(`${g.pos}|${m.id}|${m.label}`); if (!e) return 0.02;
      // Settling, posturing up or flattening him changes no position. It is worth it when it is needed.
      if (e.to === g.pos && e.moverTop === top) return again(m.id) * m.chance * 0.5 * (m.id === Move.PostureUp ? clamp(g.pressure - 0.35, 0, 0.6) * (0.3 + a.gnp * 0.008) : clamp(0.55 - g.control + 0.4 * Math.max(0, g.posture), 0, 0.8)) * k.grapple;
      const pin = framed > 0 && e.moverTop && POSITIONS[e.to].dominance > 0.5 && !POSITIONS[e.to].standing;
      // Pulling guillotine gives up the feet for one choke: a submission, whatever button it shares.
      if (m.id === Move.GuillotinePull) return this.subWait > 0 || me.stamina < 0.3 ? 0 : again(m.id) * (0.5 * st.subBias + (a.submissions - 70) * 0.004) * (0.2 + m.chance) * 0.5;
      const gain = this.value(e.to, e.moverTop) - worth + (e.takedown ? 0.18 + 0.25 * st.takedownBias : 0) + (pin ? framed : 0) + 0.32 * stale;
      const chance = k.grapple * m.chance + (1 - k.grapple) * 0.5;
      // Pinned, a poor chance is worth taking, but a hopeless one only feeds him: frame and wait for a better one.
      // Too tired to try is only true of poor chances: waiting for a second wind with a man on top is how rounds are lost.
      const v = pinned ? (m.chance < 0.17 * k.grapple || me.stamina < 0.1 * k.grapple && m.chance < 0.4 - 0.3 * stale ? 0 : gain * (0.1 + chance) - m.cost) : gain * chance - (1 - chance) * 0.3 * (m.danger ?? 0) * k.grapple - m.cost * (1 + 3 * tired);
      return Math.max(0, v) * 1.5 * again(m.id) * this.opp.moveWorth(m.id);
    });
    // The settled strikers' instinct: if nothing is better than here, stay and work.
    let best = 0; for (const v of w) if (v > best) best = v;
    if (best < 0.03) return null;
    // Better grapplers pick the best thing; novices pick a thing.
    const m = list[this.dice.pick(w.map((v) => { const r = v / best; return v <= 0 ? 0 : k.grapple > 0.5 ? r * r : r; }))];
    // The lower the level, the less often he hunts for a neck: it is over in seconds for somebody who has never been shown the way out.
    if (m.kind === 'sub' && !this.dice.chance(0.25 + 1.1 * k.grapple)) { this.subWait = 900; return null; }
    if (m.kind !== 'strike') { this.seenBefore.push(m.kind === 'sub' ? 1000 + m.id : m.id); if (this.seenBefore.length > 7) this.seenBefore.shift(); }
    return m;
  }
  /** Hands that go up stay up for a moment, and so do hands that did not. */ private hands = false; private handsT = 0;
  private covering(chance: number): boolean { if (--this.handsT <= 0) { this.hands = this.dice.chance(chance); this.handsT = Math.round(this.dice.range(12, 26)); } return this.hands; }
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
      else if (top || p.neutral) { out.mx = Math.round(100 * this.def.style.aggression); out.mz = this.mood > 0.8 ? 90 : 0; }
      return out;
    }
    // Leaning on somebody and framing against him both burn. Do it to get somewhere, then rest where you are.
    // Knowing when to stop pushing is most of what separates a champion from a strong beginner.
    const me = s.fighters[this.who], spare = me.stamina - (top ? 0.12 + 0.3 * this.k.reads : 0.1 + 0.08 * this.k.reads), work = spare > 0 || this.dice.chance(0.25 * (1 - this.k.reads)), k2 = top ? 1 : -1, x = g.wx * k2, z = g.wz * k2;
    // Covering saves him now and costs him his guard later: once it is going he moves instead of hiding.
    if (!top && g.unanswered[this.who] > 0 && this.covering((this.k.defend + 0.3) * (me.guardWear > 0.65 ? 1 - 0.6 * this.k.reads : 1))) out.b = Btn.Guard;
    // The weight has gone somewhere he did not send it: he brings it back, as far as he has learned to feel it.
    if (work && Math.max(Math.abs(x), Math.abs(z)) > 0.3 && this.mood < 0.35 + 0.6 * this.k.grapple && !(top && finish)) { if (Math.abs(x) > Math.abs(z)) out.mx = x > 0 ? -110 : 110; else out.mz = z > 0 ? -110 : 110; return out; }
    // Sat back he hits harder; leaning in he is harder to move.
    if (top) { const strike = finish || (this.mood < this.def.attr.gnp * 0.007 && g.control > 0.35 && work); if (strike) out.mx = g.posture > 0.6 ? 60 : -84; else if (work && this.mood > 0.7) out.mx = 80; return out; }
    if (work && this.mood > 0.45) { out.mx = this.mood > 0.75 ? -90 : 0; out.mz = this.mood > 0.75 ? 0 : this.mood > 0.6 ? 90 : -90; }
    return out;
  }

  // ---------------------------------------------------------------------------------------------- the canvas: push, feint, go over, go with it
  /** What he is after: which way, for how long, and how far he wants the weight there before he goes. */
  private plan: { b: number; mx: number; mz: number; sub: boolean; t: number; for: number; want: number } | null = null;
  /** Times he has gone over from one move into another; what he has done about the other man's; which way he pushes against a hold, and since when. */
  private changed = 0; private dealt = 0; private push: [number, number] = [0, 0]; private pushT = 0;
  private toward(out: InputFrame, c: { mx: number; mz: number }, b = 0): InputFrame { out.b = b; out.mx = c.mx * 127; out.mz = c.mz * 127; return out; }
  private press(out: InputFrame, c: { mx: number; mz: number }, b: number): InputFrame { this.pressNext = 1; this.held = { b: 0, mx: c.mx * 127, mz: c.mz * 127 }; return this.toward(out, c, b); }
  /** What a move here is worth to him, with the odds it has. */
  private good(s: MatchState, c: PadMove, odds = c.chance): number { const g = s.grapple, e = c.edge; if (!e) return -1; const top = g.top === this.who || POSITIONS[g.pos].neutral; return e.to === g.pos && e.moverTop === top ? 0.02 : (this.value(e.to, e.moverTop) - this.value(g.pos, top)) * odds - (1 - odds) * 0.06; }
  /** Push the weight where the plan is; go when it is there. Pushed back too long, a good man lets him, and takes what that opens. */
  private pursue(s: MatchState, out: InputFrame): InputFrame | null {
    const g = s.grapple, q = this.plan!, k = this.k, pad = groundPad(s, this.who), me = s.fighters[this.who]; if (!pad || pad.phase !== 'free') { this.plan = null; return null; }
    const c = pad.moves.find((m) => m.mx === q.mx && m.mz === q.mz)!; q.t++; if (g.cd[this.who] > 0 || !ready(s, this.who)) return q.t > q.for ? ((this.plan = null), null) : this.toward(out, c);
    if (c.lies >= q.want) { this.plan = null; return this.press(out, c, q.b); }
    if (q.t > 14 && c.lies < 0.12) {
      const far = pad.moves.find((m) => m.mx === -q.mx && m.mz === -q.mz)!;
      if (far.edge && this.good(s, far, planned(s, this.who, far, 0.4)) > 0 && this.dice.chance(0.004 + 0.05 * k.grapple * k.grapple)) { this.plan = { ...q, mx: far.mx, mz: far.mz, b: Btn.Grapple, sub: false, t: 0, for: 34, want: 0.2 + 0.2 * k.grapple }; return this.toward(out, far); }
    }
    if (q.t > q.for || me.stamina < 0.08) { this.plan = null; if (this.dice.chance(0.55 - 0.4 * k.grapple) && c.lies > -0.2) return this.press(out, c, q.b); return null; }
    return this.toward(out, c);
  }
  /** Something lies open that he was not even looking for. */
  private grab(s: MatchState, out: InputFrame): InputFrame | null {
    const g = s.grapple, k = this.k; if (g.cd[this.who] > 0 || !ready(s, this.who) || !this.dice.chance(0.002 + 0.028 * k.grapple * k.grapple) || s.fighters[this.who].stamina < 0.12) return null; const pad = groundPad(s, this.who); if (!pad || pad.phase !== 'free') return null;
    let best: PadMove | null = null, v = 0.05; for (const c of pad.moves) if (c.state === 'open') { const w = this.good(s, c); if (w > v) { v = w; best = c; } } return best ? this.press(out, best, Btn.Grapple) : null;
  }
  /** His own move is on its way. When the other man has thrown himself against it, there is another one behind him. */
  private carry(s: MatchState, out: InputFrame): InputFrame {
    const g = s.grapple, k = this.k; if (this.pressNext) { this.pressNext = 0; return this.toward(out, { mx: Math.sign(this.held.mx), mz: Math.sign(this.held.mz) }); }
    if (g.success === -1 && g.hold > 10 && g.contest < 0.12 && this.changed < 2 && s.fighters[this.who].stamina > 0.14 && this.dice.chance(0.004 + 0.075 * k.grapple * k.grapple)) {
      const pad = groundPad(s, this.who); let best: PadMove | null = null, v = -0.02; if (pad && pad.phase === 'mine') for (const c of pad.moves) if (c.edge && (c.state === 'open' || c.state === 'on')) { const w = this.good(s, c) + 0.1 * c.lies; if (w > v) { v = w; best = c; } }
      if (best) { this.changed++; return this.press(out, best, Btn.Grapple); }
    }
    out.mx = this.held.mx; out.mz = this.held.mz; return out;
  }
  /** The other man goes for something. Push back, or go with it and take what he has opened. */
  private answerIt(s: MatchState, seen: Sight, out: InputFrame): InputFrame {
    const g = s.grapple, k = this.k, d = this.dice, now = g.move * 8 + g.lane + 1; if (this.plan) this.plan = null; if (this.pressNext) { this.pressNext = 0; return out; }
    if (seen.move !== g.move || seen.mover !== g.mover) { out.mx = this.held.mx; out.mz = this.held.mz; return out; } // he has not felt it yet and is still about his own business
    const pad = groundPad(s, this.who); if (!pad || pad.phase !== 'his') return out;
    if (this.dealt !== now) {
      this.dealt = now; const known = this.opp.expectMove(g.top === this.who, [g.move]).sure, over = g.top === this.who, right = d.chance(clamp((over ? 0.32 : 0.38) + 0.52 * k.grapple + 0.25 * known * k.best, 0, 0.97)), stop = pad.moves.find((c) => c.state === 'stop')!;
      this.push = right ? [stop.mx, stop.mz] : d.chance(0.5) ? [0, 0] : [-stop.mx, -stop.mz]; if (!d.chance(0.45 + 0.55 * k.defend)) this.push = [0, 0];
    }
    const turn = pad.moves.find((c) => c.state === 'open'); if (turn && turn.edge && this.good(s, turn) > 0 && d.chance(0.006 + 0.07 * k.grapple * k.grapple) && s.fighters[this.who].stamina > 0.1) return this.press(out, turn, Btn.Grapple);
    this.held = { b: 0, mx: this.push[0] * 127, mz: this.push[1] * 127 }; out.mx = this.held.mx; out.mz = this.held.mz; return out;
  }
  // ---------------------------------------------------------------------------------------------- stopping theirs
  private counter(s: MatchState, seen: Sight, out: InputFrame): InputFrame {
    const g = s.grapple;
    if (shotComing(s)) { const f = this.sprawl(s); if (f) return f; } else this.shot = 0;
    // He has to have felt it start.
    if (seen.move !== g.move || seen.mover !== g.mover) {
      // A body moves against his and he has a good idea what it is, because it always is. Right, he is in its way at once; wrong, he is leaning into it.
      if (!this.felt) {
        this.felt = 1; const mine = g.top === this.who, role = g.top === g.mover ? 0 : 1, coming = g.entry === 1, can = EDGES.filter((e) => e.from === g.pos && (e.by === 2 || e.by === role) && (!coming || e.move === Move.ShootDouble || e.move === Move.ShootSingle || e.move === Move.EnterCollarTie || e.move === Move.EnterThai)), x = this.opp.expectMove(mine, can.map((e) => e.move)), e = can.find((q) => q.move === x.move);
        this.know = x.sure; this.late = 0; this.guess = e && this.dice.chance(x.sure * this.k.best * 0.6) ? { move: x.move, answer: { b: Btn.Guard, mx: e.stop === Dir.Toward ? 127 : e.stop === Dir.Away ? -127 : 0, mz: e.stop === Dir.Side ? 127 : 0 } } : null;
      }
      if (this.guess) return this.guess.answer;
      out.b = this.k.defend > 0.5 ? Btn.Guard : 0; return out;
    }
    if (this.guess && this.guess.move !== g.move && this.answered !== g.move && ++this.late < 14) return this.guess.answer; // the wrong way, and it takes a moment to turn round
    if (this.answered !== g.move) {
      this.answered = g.move; if (this.guess?.move === g.move) { this.answer = this.guess.answer; this.pressNext = 0; return this.answer; }
      const known = this.guess ? 0 : 0.7 * this.know * (this.opp.expectMove(g.top === this.who, [g.move]).sure > 0 ? 1 : 0);
      const list = availableMoves(s, this.who), stop = list.find((m) => m.kind === 'defend'), other = list.filter((m) => m.kind === 'move' && !m.wait && !(m.id === Move.SprawlDefend && shotComing(s)) && (m.id !== Move.GuillotinePull || this.subWait <= 0 && this.dice.chance(this.def.style.subBias)));
      // Feeling which way a man underneath you is going is harder than seeing a shot come.
      const over = !POSITIONS[g.pos].standing && g.top === this.who, hold = HOLDING + (1 - HOLDING) * known;
      const d = this.dice, up = POSITIONS[g.pos].standing, good = over ? (0.25 + 0.72 * this.k.grapple) * hold : up ? 0.35 + 0.63 * this.k.grapple : 0.25 + 0.72 * this.k.grapple;
      this.pressNext = 0;
      if (other.length && d.chance(0.5 * this.k.grapple)) {
        const c = other[d.pick(other.map((m) => m.chance * m.chance * (m.id === Move.SprawlDefend ? 2.5 : 1)))];
        this.answer = { b: c.b, mx: c.mx * 127, mz: c.mz * 127 }; this.pressNext = 2;
      } else if (stop) {
        // Right idea or wrong one: a novice braces the wrong way.
        const right = d.chance(good), dirs = [[1, 0], [-1, 0], [0, 1]], w = right ? [stop.mx, stop.mz] : dirs[Math.floor(d.next() * 3)];
        this.answer = d.chance(over ? (0.4 + 0.6 * this.k.defend) * hold : 0.4 + 0.65 * this.k.defend) ? { b: Btn.Guard, mx: w[0] * 127, mz: w[1] * 127 } : null;
      } else this.answer = null;
    }
    if (!this.answer) return out;
    if (this.pressNext === 2) { this.pressNext = 0; const a = this.answer; this.answer = { b: Btn.Guard, mx: a.mx, mz: a.mz }; return a; }
    return this.answer;
  }

  /**
   * A shot from the outside: one try, and it is all timing. He sees it as late as anybody, means the middle of the window and misses it by as much as
   * his level says; a favourite he was waiting for he times better. Null while there is nothing to press.
   */
  private sprawl(s: MatchState): InputFrame | null {
    const g = s.grapple, k = this.k, d = this.dice;
    if (this.shot === 0) {
      const known = this.opp.expectMove(false, [g.move]).sure * k.best, w = sprawlWindow(s, this.who), mid = (w.from + w.to) / 2 - hipsTake(s.fighters[this.who]) - g.slow;
      // What he can see has to have reached him first; what he expects he is quicker with.
      const sees = (k.delay - SHOOT) * (1 - 0.35 * known) + d.range(0, 4), off = d.range(-1, 1) * (1 - 0.5 * known) * (3 + 11 * (1 - k.grapple));
      this.shot = d.chance(SPRAWLS * (0.25 + 0.75 * k.grapple) + 0.25 * known) ? Math.max(1, Math.round(Math.max(sees, mid + off))) : -1;
    }
    if (this.shot < 0 || g.hold + 1 < this.shot) return null;
    this.shot = -1; return { b: Btn.Disengage, mx: -127, mz: 0 };
  }

  // ---------------------------------------------------------------------------------------------- submissions
  private attack(s: MatchState, seen: Sight, out: InputFrame): InputFrame {
    const u = s.grapple.sub, k = this.k, me = s.fighters[this.who];
    if (u.stage === SubStage.Setup) { this.kind = this.dice.chance(0.75); this.pushT = 0; return out; }
    // In the gym nobody cranks it. He shows you that it was on, and lets go.
    if (k.reads === 0 && this.kind && u.danger > 0.5) { out.b = Btn.Disengage; return out; }
    // Know when it is gone.
    if (u.defense > 0.8 && k.grapple > 0.6 && this.dice.chance(0.02)) { out.b = Btn.Disengage; return out; }
    // The middle is his. He pushes against wherever the other man is getting to, as late as anybody feels it, and squeezes while he has him there.
    const k2 = s.grapple.top === this.who ? 1 : -1, x = seen.wx * k2, z = seen.wz * k2, r = hypot2(x, z), pad = this.dice.chance(0.012 + 0.03 * k.grapple) ? groundPad(s, this.who) : null, next = pad?.phase === 'attack' ? pad.moves.find((c) => c.state === 'open') : undefined;
    if (this.pressNext) this.pressNext = 0; else if (next && r > 0.45) return this.press(out, next, Btn.Grapple);
    // A body that has been thrown one way cannot be thrown back at once: he leans where he has decided to lean for a moment, right or not.
    if (--this.pushT <= 0) { const off = 0.2 + 0.2 * (1 - k.grapple); this.push = r < off ? [0, 0] : Math.abs(x) > Math.abs(z) ? [-Math.sign(x), 0] : [0, -Math.sign(z)]; if (r >= off && this.dice.chance(0.14 + 0.3 * (1 - k.grapple))) this.push = [0, 0]; this.pushT = Math.round(this.dice.range(16, 34) * (1.4 - 0.4 * k.grapple)); }
    out.mx = this.push[0] * 127; out.mz = this.push[1] * 127;
    const tank = me.stamina > 0.1 || (u.tightness > 0.5 && me.stamina > 0.03); if (tank && r < ST.held + 0.12 * (1 - k.grapple)) out.b = Btn.Sub;
    return out;
  }
  private escape(s: MatchState, seen: Sight, out: InputFrame): InputFrame {
    const u = s.grapple.sub, k = this.k, d = this.dice, me = s.fighters[this.who];
    if (u.stage === SubStage.Setup) {
      const known = this.opp.expectSub(u.id); // the same one again: the hands are there first
      this.pushT = 0; if (seen.sub === Sub.None) { if (this.covering(known)) out.b = Btn.Guard; return out; }
      out.b = this.covering(0.4 + 0.6 * k.defend + 0.5 * known) ? Btn.Guard : 0;
      if (u.cdD === 0 && u.progress < 0.45 && d.chance(0.03 + 0.1 * k.grapple + 0.12 * known) && (me.prevButtons & Btn.Burst) === 0) out.b |= Btn.Burst;
      return out;
    }
    // One way until it is plainly not going; then the other, while the man who holds him is still leaning against the first.
    const g = s.grapple, k2 = g.top === this.who ? 1 : -1, x = g.wx * k2, z = g.wz * k2, r = hypot2(x, z), along = x * this.push[0] + z * this.push[1];
    if (this.pushT <= 0 || (this.push[0] === 0 && this.push[1] === 0)) { const q = Math.floor(d.next() * 4); this.push = q === 0 ? [1, 0] : q === 1 ? [-1, 0] : q === 2 ? [0, 1] : [0, -1]; this.pushT = Math.round(d.range(26, 60) * (1.7 - k.grapple)); }
    else if (along < 0.36 && --this.pushT <= 0 && d.chance(0.35 + 0.6 * k.grapple)) { this.push = d.chance(0.75) ? [-this.push[0], -this.push[1]] : [this.push[1], this.push[0]]; this.pushT = Math.round(d.range(22, 48) * (1.6 - 0.8 * k.grapple)); }
    if (me.stamina > 0.04 || d.chance(0.5)) { out.mx = this.push[0] * 127; out.mz = this.push[1] * 127; }
    if (u.cdD === 0 && (me.prevButtons & Btn.Burst) === 0 && d.chance(r > ST.out ? 0.02 + 0.12 * k.grapple : 0.01 * (1 - k.grapple))) out.b |= Btn.Burst;
    return out;
  }
}
