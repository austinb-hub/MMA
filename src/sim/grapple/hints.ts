/** OWNER: Agent 2. What a fighter can do right now, for the HUD and the CPU. Pure: reads state, changes nothing. */
import type { MatchState } from '../../shared/state';
import { Btn } from '../../shared/input';
import { Mode, Move, StrikeId, Sub, SubStage } from '../../shared/ids';
import { clamp01 } from '../../shared/math';
import { STRIKES } from '../combat/strikes';
import type { Edge } from './graph';
import { Dir, Fam, POSITIONS, activeEdge, edgesFrom, findEdge } from './graph';
import { groundPad, type GroundPad } from './pad';
import { advantage, labour, oddsFrom, roleOf } from './contest';
import { ST, subAdvantage } from './subs';
import { SUB_DEFS, chainTarget, subsFrom } from './subTable';
import { ready, strikeFor } from './strikes';
import { SP, shotComing, sprawlOff } from './sprawl';
import { WEIGHT_CLASSES } from '../../data/roster';

export interface AvailableMove {
  kind: 'move' | 'sub' | 'strike' | 'defend' | 'escape';
  /** Move | Sub | StrikeId */
  id: number;
  label: string;
  /** Btn bits to press. */
  b: number;
  /** -1 | 0 | 1 required direction, fighter-relative. On the feet side options use mz = 1 and either side works; on the canvas each side is its own. */
  mx: number; mz: number;
  hold: boolean;
  /** 0..1 rough current odds. */
  chance: number;
  /** Stamina, 0..1 of a full tank. */
  cost: number;
  /** 0..1 how bad it is if it fails. */
  danger?: number;
  /** Ticks before this can be started. Absent or 0 = now. A press in the last 14 is remembered. */
  wait?: number;
}
export const NEAR_FENCE = 0.45;
const dx = (d: Dir): number => (d === Dir.Toward ? 1 : d === Dir.Away ? -1 : 0), dz = (d: Dir): number => (d === Dir.Side ? 1 : 0);
const famBtn = (f: Fam): number => (f === Fam.G ? Btn.Grapple : f === Fam.Alt ? Btn.Grapple | Btn.Mod : f === Fam.D ? Btn.Disengage : Btn.Sub);
const risk = (e: Edge): number => (e.punish >= 0 ? 0.8 : e.takedown ? 0.35 : e.move === Move.BridgeAndRoll || e.move === Move.TakeBack ? 0.4 : 0.2);

/** Best first. Empty while locked into your own move or a scripted one. */
export function availableMoves(s: MatchState, who: number): AvailableMove[] {
  const g = s.grapple, out: AvailableMove[] = [];
  if (g.pos === 0 || s.fighters[0].mode !== Mode.Grappling || s.fighters[1].mode !== Mode.Grappling) return out;
  const role = roleOf(s, who), u = g.sub, wc = WEIGHT_CLASSES[s.weightClass], pad = groundPad(s, who);
  if (pad) return onCanvas(s, who, pad);
  if (u.id !== Sub.None) { // caught or holding on while still on the feet: the same contest, without the pad
    const def = SUB_DEFS[u.id];
    if (u.attacker === who) { out.push({ kind: 'sub', id: u.id, label: `Squeeze: ${def.name}`, b: Btn.Sub, mx: 0, mz: 0, hold: true, chance: u.tightness, cost: def.burn * 60 }, { kind: 'escape', id: u.id, label: 'Let go', b: Btn.Disengage, mx: 0, mz: 0, hold: false, chance: 1, cost: 0 }); }
    else out.push(...fleeing(s));
    return out;
  }
  if (g.move !== Move.None) {
    if (g.mover === who) return out;
    const e = activeEdge(g.pos, g.move, g.to, 1 - role);
    if (!e || g.success === 1) return out;
    out.push({ kind: 'defend', id: g.move, label: `Stop it: ${e.label.toLowerCase()}`, b: Btn.Guard, mx: dx(e.stop), mz: dz(e.stop), hold: true, chance: clamp01(0.5 - 0.6 * (g.contest - 0.2)), cost: 0.02 });
    const shot = shotComing(s);
    for (const c of edgesFrom(g.pos, role)) if (c.counter) {
      // One try, one key, and what decides is when.
      if (shot && c.move === Move.SprawlDefend) { if (c.fam === Fam.D && g.hips === 0) out.push({ kind: 'move', id: c.move, label: c.label, b: Btn.Disengage, mx: 0, mz: 0, hold: false, chance: sprawlOff(s, who) === 0 ? SP.sure : 0.2, cost: SP.cost, danger: 0.3 }); continue; }
      out.push({ wait: g.cd[who], kind: 'move', id: c.move, label: c.label, b: famBtn(c.fam), mx: dx(c.dir), mz: dz(c.dir), hold: false, chance: oddsFrom(advantage(s, who, c) - 0.4 * g.contest), cost: labour(c) * wc.staminaCost, danger: risk(c) });
    }
    return out;
  }
  // a punch still coming back has to finish first, whatever is wanted next
  const a = s.fighters[who].action, busy = ready(s, who) ? 0 : Math.ceil(a.startup + a.active + a.recovery * 0.6 - a.t), wait = Math.max(g.cd[who], busy);
  const near = g.fence > NEAR_FENCE;
  let scoot = false;
  for (const e of edgesFrom(g.pos, role)) {
    if (e.fence && !near) continue;
    if (e.fam === Fam.D) { if (scoot) continue; scoot = true; } // near the fence the first Disengage row wins
    out.push({ wait, kind: 'move', id: e.move, label: e.label, b: famBtn(e.fam), mx: dx(e.dir), mz: dz(e.dir), hold: false, chance: oddsFrom(advantage(s, who, e)), cost: labour(e) * wc.staminaCost, danger: risk(e) });
  }
  for (const e of subsFrom(g.pos, role)) {
    out.push({ wait, kind: 'sub', id: e.sub, label: SUB_DEFS[e.sub].name, b: Btn.Sub | (e.alt ? Btn.Mod : 0), mx: dx(e.dir), mz: dz(e.dir), hold: false, chance: clamp01(0.3 + 0.55 * subAdvantage(s, who, e.sub, e.ease)), cost: 0.016 * wc.staminaCost, danger: e.out ? 0.6 : 0.25 });
  }
  blowsFrom(s, who, role, busy, out);
  return out.sort((a, b) => b.chance - a.chance);
}
/** The way out of a hold: early with a jerk, later by pushing for the rim. */
function fleeing(s: MatchState): AvailableMove[] {
  const g = s.grapple, u = g.sub, def = SUB_DEFS[u.id], out: AvailableMove[] = [], r = Math.sqrt(g.wx * g.wx + g.wz * g.wz), k = g.top === u.attacker ? -1 : 1;
  if (u.stage === SubStage.Setup) {
    if (u.cdD === 0) out.push({ kind: 'escape', id: u.id, label: `Rip free early: ${def.name}`, b: Btn.Sub, mx: 0, mz: 0, hold: false, chance: u.progress < 0.45 ? 0.7 : 0.25, cost: 0.008 });
    out.push({ kind: 'defend', id: u.id, label: 'Fight the hands', b: Btn.Guard, mx: 0, mz: 0, hold: true, chance: 0.6, cost: 0.02 }); return out;
  }
  const far = Math.abs(g.wx) > Math.abs(g.wz), mx = r < 0.12 ? 1 : far ? Math.sign(g.wx * k) : 0, mz = r < 0.12 || far ? 0 : Math.sign(g.wz * k);
  out.push({ kind: 'defend', id: u.id, label: 'Push for the edge', b: 0, mx, mz, hold: true, chance: clamp01(0.4 + u.defense * 0.6), cost: 0.03 });
  if (u.cdD === 0) out.push({ kind: 'escape', id: u.id, label: 'Explode out', b: Btn.Sub, mx: 0, mz: 0, hold: false, chance: r > ST.out ? 0.8 : 0.05, cost: 0.014, danger: r > ST.out ? 0.1 : 0.7 });
  if (r > ST.out && u.cdD === 0) out.reverse(); return out;
}
/** The pad (pad.ts) as a list. */
function onCanvas(s: MatchState, who: number, pad: GroundPad): AvailableMove[] {
  const g = s.grapple, u = g.sub, out: AvailableMove[] = [], wc = WEIGHT_CLASSES[s.weightClass], role = roleOf(s, who);
  if (pad.phase === 'caught') return fleeing(s);
  if (pad.phase === 'attack') {
    const def = SUB_DEFS[u.id]; if (u.stage !== SubStage.Setup) out.push({ kind: 'sub', id: u.id, label: `Squeeze: ${def.name}`, b: Btn.Sub, mx: 0, mz: 0, hold: true, chance: u.tightness, cost: def.burn * 60 });
    for (const c of pad.moves) if (c.label && c.state === 'open') out.push({ kind: 'sub', id: chainTarget(g.pos, role, u.id, c.dir), label: `Switch to ${c.label.toLowerCase()}`, b: Btn.Grapple, mx: c.mx, mz: c.mz, hold: false, chance: c.chance, cost: 0.016 });
    out.push({ kind: 'escape', id: u.id, label: 'Let go', b: Btn.Disengage, mx: 0, mz: 0, hold: false, chance: 1, cost: 0 }); return out;
  }
  if (pad.phase === 'wait') return out;
  const a = s.fighters[who].action, busy = ready(s, who) ? 0 : Math.ceil(a.startup + a.active + a.recovery * 0.6 - a.t), wait = pad.phase === 'free' ? Math.max(g.cd[who], busy) : 0;
  for (const c of pad.moves) {
    if (c.state === 'stop') out.push({ kind: 'defend', id: g.move, label: `Stop it: ${pad.doing.toLowerCase()}`, b: 0, mx: c.mx, mz: c.mz, hold: true, chance: clamp01(0.5 - 0.6 * (g.contest - 0.2)), cost: 0.02 });
    else if (c.edge && (pad.phase === 'free' || (pad.phase === 'his' ? c.state === 'open' : c.state !== 'off' && !(c.edge.move === g.move && c.edge.to === g.to && c.lane === g.lane))))
      out.push({ wait, kind: 'move', id: c.edge.move, label: c.label, b: Btn.Grapple, mx: c.mx, mz: c.mz, hold: false, chance: c.chance, cost: labour(c.edge) * wc.staminaCost, danger: risk(c.edge) });
    if (c.entry && pad.phase === 'free') out.push({ wait, kind: 'sub', id: c.entry.sub, label: c.sub, b: Btn.Sub, mx: c.mx, mz: c.mz, hold: false, chance: clamp01(0.3 + 0.55 * (subAdvantage(s, who, c.entry.sub, c.entry.ease) + 0.4 * c.lies)), cost: 0.016 * wc.staminaCost, danger: c.entry.out ? 0.6 : 0.25 });
  }
  if (pad.phase !== 'free') return out;
  const d = findEdge(g.pos, role, Fam.D, Dir.Away, g.fence > NEAR_FENCE); if (d) out.push({ wait, kind: 'move', id: d.move, label: d.label, b: Btn.Disengage, mx: 0, mz: 0, hold: false, chance: oddsFrom(advantage(s, who, d)), cost: labour(d) * wc.staminaCost, danger: risk(d) });
  blowsFrom(s, who, role, busy, out); return out.sort((x, y) => y.chance - x.chance);
}
function blowsFrom(s: MatchState, who: number, role: number, busy: number, out: AvailableMove[]): void {
  const g = s.grapple, st = POSITIONS[g.pos].strikes, wc = WEIGHT_CLASSES[s.weightClass]; void who; if (!(role === 0 ? st.top : st.bottom)) return; let seen = 0;
  for (const [b, mods] of STRIKE_KEYS) {
    const id = strikeFor(g.pos, role, b, mods, g.posture); if (id === StrikeId.None || out.some((m) => m.kind === 'strike' && m.id === id)) continue;
    out.push({ wait: busy, kind: 'strike', id, label: STRIKES[id].name, b: b | mods, mx: 0, mz: 0, hold: false, chance: 0.7, cost: STRIKES[id].stamina * wc.staminaCost, danger: 0.15 }); if (++seen > 6) break;
  }
}
const STRIKE_KEYS: readonly [number, number][] = [
  [Btn.RearPunch, 0], [Btn.LeadPunch, 0], [Btn.RearPunch, Btn.Mod], [Btn.RearPunch, Btn.Body],
  [Btn.RearKick, 0], [Btn.RearKick, Btn.Power], [Btn.LeadKick, 0], [Btn.LeadKick, Btn.Body],
];
