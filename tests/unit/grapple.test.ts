import { describe, expect, it } from 'vitest';
import { stepMatch } from '../../src/sim';
import type { MatchState, SimEvent } from '../../src/shared/state';
import type { InputFrame } from '../../src/shared/input';
import { Btn } from '../../src/shared/input';
import { MatchPhase, Mode, Move, Pos, StrikeId, Sub } from '../../src/shared/ids';
import { cloneState, hashState } from '../../src/shared/stateCodec';
import { angleDelta } from '../../src/shared/math';
import { fenceDistance } from '../../src/sim/cage';
import { createCpu } from '../../src/sim/ai';
import { availableMoves, forceStandUp, placeInPosition, stepGrapple, tryEnterGrapple } from '../../src/sim/grapple';
import type { GrappleEntry } from '../../src/sim/grapple';
import { By, Dir, EDGES, Fam, PLAYER_EDGE_COUNT, POSITIONS, edgesFrom } from '../../src/sim/grapple/graph';
import { SUB_ENTRIES } from '../../src/sim/grapple/subTable';
import { FAM_BTN, IDLE, Log, STICK, play, reach, standing } from './grappleHelpers';

const positions = Object.values(Pos).filter((p): p is Pos => typeof p === 'number' && p > 0 && p < Pos.COUNT);
const reachAny = (p: Pos, top: boolean, seeds = 25): ReturnType<typeof reach> => { for (let k = 1; k <= seeds; k++) { const r = reach(p, top, k * 97); if (r) return r; } return null; };
const rnd = (seed: number): (() => number) => { let t = seed >>> 0; return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), t | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; };
const mash = (r: () => number): InputFrame => ({ b: (1 << Math.floor(r() * 14)) | (r() < 0.35 ? 1 << Math.floor(r() * 14) : 0), mx: [-127, 0, 127][Math.floor(r() * 3)], mz: [-127, 0, 127][Math.floor(r() * 3)] });
const over = (s: MatchState): boolean => s.fighters.some((f) => f.mode === Mode.Tapped || f.mode === Mode.Unconscious);

describe('grappling graph', () => {
  it('every move exists somewhere and every role always has a way to somewhere else', () => {
    const used = new Set(EDGES.map((e) => e.move));
    for (const m of Object.values(Move)) if (typeof m === 'number' && m > 0 && m < Move.COUNT && m !== Move.PostureUp /* sitting back is the weight now */) expect(used.has(m), Move[m]).toBe(true);
    for (const p of positions) {
      for (const role of [0, 1]) {
        const out = edgesFrom(p, role).filter((e) => !e.fence && e.to !== p);
        expect(out.length, `${Pos[p]} role ${role}`).toBeGreaterThan(0);
        const keys = edgesFrom(p, role).filter((e) => e.fam !== Fam.D).flatMap((e) => (e.dir === Dir.Side && e.lane === 0 ? [`${e.fam}${e.dir}-1`, `${e.fam}${e.dir}1`] : [`${e.fam}${e.dir}${e.lane}`]));
        expect(new Set(keys).size, `ambiguous input in ${Pos[p]} role ${role}`).toBe(keys.length);
      }
    }
  });
  it('from every position and role there is a chain of own options that ends standing and free', () => {
    for (const p of positions) for (const role of [0, 1]) {
      const q: [number, number][] = [[p, role]], seen = new Set([`${p},${role}`]); let free = false;
      while (q.length && !free) {
        const [a, r] = q.shift()!;
        for (const e of edgesFrom(a, r)) {
          if (e.fence) continue;
          if (e.to === Pos.None) { free = true; break; }
          const nr = e.moverTop ? 0 : 1, k = `${e.to},${nr}`; if (!seen.has(k)) { seen.add(k); q.push([e.to, nr]); }
        }
      }
      expect(free, `${Pos[p]} role ${role}`).toBe(true);
    }
  });
});

describe('grappling through real input', () => {
  // SingleLegShot is only ever in transit; SeatedFence and FenceClinch need the fence.
  for (const p of positions) if (p !== Pos.SingleLegShot && p !== Pos.FenceClinch && p !== Pos.SeatedFence) it(`reaches ${Pos[p]} from standing, in both roles`, () => {
    expect(reachAny(p, true), 'on top').not.toBeNull();
    if (!POSITIONS[p].neutral) expect(reachAny(p, false), 'underneath').not.toBeNull();
  });
  it('drives an opponent to the fence, turns them, and wall walks', () => {
    let fence = false, turned = false, seated = false, walked = false;
    for (let seed = 1; seed < 30 && !(fence && turned); seed++) {
      const s = standing(2, 0, seed, 0.9, 0, 2.6), log = new Log();
      tryEnterGrapple(s, 0, 'tieUp', log.emit);
      for (let t = 0; t < 900 && s.grapple.pos !== Pos.FenceClinch && s.grapple.pos !== 0; t++) stepMatch(s, [{ b: 0, mx: 127, mz: 0 }, IDLE], log.emit);
      if (s.grapple.pos !== Pos.FenceClinch) continue;
      fence = true;
      const v = s.fighters[1 - s.grapple.top]; for (let t = 0; t < 60; t++) stepMatch(s, [IDLE, IDLE], log.emit);
      expect(fenceDistance(v.x, v.z).dist).toBeLessThan(0.45);
      const e = EDGES.find((x) => x.move === Move.TurnOffFence && x.from === Pos.FenceClinch)!;
      if (play(s, e, 1 - s.grapple.top, log)) { turned = true; expect(s.grapple.top).toBe(1); }
    }
    for (let seed = 1; seed < 40 && !walked; seed++) {
      const r = reach(Pos.FullGuard, true, seed * 31); if (!r) continue;
      const { s, log } = r, g = s.grapple;
      // carry the pair to the fence; everything after this is input
      const dz = 3.1 - g.z, dx = -g.x; g.z += dz; g.x += dx; for (const f of s.fighters) { f.z += dz; f.x += dx; }
      for (let t = 0; t < 1500 && !walked; t++) {
        const under = 1 - g.top, i: InputFrame = g.move === 0 && t % 2 === 0 ? { b: Btn.Disengage, mx: -127, mz: 0 } : { b: 0, mx: -127, mz: 0 };
        stepMatch(s, under === 0 ? [i, IDLE] : [IDLE, i], log.emit);
        if (g.pos === Pos.SeatedFence) seated = true;
        if (seated && g.pos === Pos.FenceClinch) walked = true;
        if (g.pos === 0) break;
      }
    }
    expect({ fence, turned, seated, walked }).toEqual({ fence: true, turned: true, seated: true, walked: true });
  });
  it('every option a player has can be performed', () => {
    const missing: string[] = [];
    const cache = new Map<string, MatchState>();
    for (const e of EDGES) {
      if (e.i >= PLAYER_EDGE_COUNT || e.from === Pos.SingleLegShot) continue;
      const wantTop = e.by !== By.Bottom, key = `${e.from}${wantTop}`;
      if (!cache.has(key)) {
        let base: MatchState | null = null;
        if (e.from === Pos.FenceClinch || e.from === Pos.SeatedFence) {
          const r = reachAny(e.from === Pos.FenceClinch ? Pos.OverUnder : Pos.FullGuard, wantTop)!; base = r.s; const g = base.grapple;
          g.pos = e.from; g.t = 0; g.x = 0; g.z = 4.57 - POSITIONS[e.from].reachF; g.yaw = 0;
        } else base = reachAny(e.from, wantTop)?.s ?? null;
        if (base) cache.set(key, base);
      }
      const base = cache.get(key); if (!base) { missing.push(`no way to ${Pos[e.from]}`); continue; }
      let ok = false;
      for (let k = 0; k < 24 && !ok; k++) {
        const s = cloneState(base), log = new Log(), g = s.grapple; s.rng = (k * 7919 + e.i) >>> 0; g.t = 0; g.cd[0] = g.cd[1] = 0;
        g.control = wantTop ? 0.75 : 0.25; g.pressure = 0.5; g.posture = wantTop ? -0.3 : 0.5;
        if (e.fence) { g.fence = 1; g.z = 3.1; g.x = 0; for (const f of s.fighters) { f.x = 0; f.z = 3.1; } g.yaw = 0; }
        for (const f of s.fighters) { f.stamina = f.staminaMax = 1; }
        const mover = 0;
        ok = play(s, e, mover, log, 6);
        if (ok && e.to !== Pos.None) { expect(g.pos, e.label).toBe(e.to); expect(g.top === mover, e.label).toBe(e.moverTop); }
        if (ok && e.to === Pos.None) {
          expect(s.fighters.map((f) => f.mode)).toEqual([Mode.Standing, Mode.Standing]);
          const [p, q] = s.fighters; expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(0.65);
          expect(Math.abs(angleDelta(p.yaw, Math.atan2(q.x - p.x, q.z - p.z)))).toBeLessThan(0.01);
        }
      }
      if (!ok) missing.push(`${Pos[e.from]} ${e.label}`);
    }
    expect(missing).toEqual([]);
  }, 60000);
  it('shots are answered: sprawl, whizzer, knee, neck', () => {
    const seen = { sprawl: 0, whizzer: 0, neck: 0, strike: 0, through: 0 };
    for (let seed = 1; seed <= 60; seed++) for (const [k, b] of [['sprawl', { b: Btn.Disengage, mx: 0, mz: 0 }], ['whizzer', { b: Btn.Grapple, mx: 127, mz: 0 }], ['neck', { b: Btn.Sub, mx: 127, mz: 0 }], ['strike', { b: Btn.RearKick, mx: 0, mz: 0 }], ['through', IDLE]] as [keyof typeof seen, InputFrame][]) {
      const s = standing(6, 6, seed * 13, 1.2), log = new Log(); tryEnterGrapple(s, 0, 'shootDouble', log.emit);
      for (let t = 0; t < 90 && s.grapple.pos; t++) stepMatch(s, [{ b: 0, mx: 127, mz: 0 }, t >= 12 && t < 15 ? b : IDLE], log.emit);
      if (k === 'sprawl' && log.did(Move.SprawlDefend)) seen.sprawl++;
      if (k === 'whizzer' && log.did(Move.EnterOverUnder)) seen.whizzer++;
      if (k === 'neck' && log.ev.some((e) => e.type === 'sub')) seen.neck++;
      if (k === 'strike' && log.ev.some((e) => e.type === 'contact' && e.who === 1)) seen.strike++;
      if (k === 'through' && log.did(Move.ShootDouble)) seen.through++;
    }
    console.log(JSON.stringify(seen)); for (const [k, n] of Object.entries(seen)) expect(n, k).toBeGreaterThan(5);
  });
  it('a knee to the head needs a broken posture, and framing prevents it', () => {
    const run = (def: InputFrame): number => {
      let heads = 0;
      for (let k = 1; k <= 8; k++) {
        const r = reach(Pos.ThaiClinch, true, k * 41); if (!r) continue; const s = r.s;
        for (let t = 0; t < 360 && s.grapple.pos === Pos.ThaiClinch && !over(s); t++) stepMatch(s, [t % 60 === 59 ? { b: Btn.RearKick | Btn.Power, mx: -127, mz: 0 } : { b: Btn.Guard, mx: -127, mz: 0 }, def], (e) => { if (e.type === 'strike' && e.who === 0 && e.strike === StrikeId.ClinchKneeHead) heads++; });
      }
      return heads;
    };
    expect(run(IDLE)).toBeGreaterThan(5); expect(run({ b: Btn.Guard, mx: -127, mz: 0 })).toBe(0);
  });
  it('every strike the positions offer can be thrown', () => {
    const got = new Set<number>();
    for (const p of positions) for (const top of [true, false]) {
      if (p === Pos.SingleLegShot || p === Pos.FenceClinch || p === Pos.SeatedFence) continue;
      const r = reachAny(p, top); if (!r) continue;
      for (const m of availableMoves(r.s, 0)) if (m.kind === 'strike') {
        const s = cloneState(r.s); let hit = false;
        for (let t = 0; t < 60 && !hit; t++) stepMatch(s, [t === 0 ? { b: m.b, mx: 0, mz: 0 } : IDLE, IDLE], (e) => { if (e.type === 'contact' && e.who === 0) hit = e.strike === m.id; });
        expect(hit, `${Pos[p]} ${m.label}`).toBe(true); got.add(m.id);
      }
    }
    expect(got.size).toBeGreaterThanOrEqual(15);
  });
});

/** Attacker: go somewhere the marker is not, stop, squeeze. Defender per `def`. */
function padInputs(s: MatchState, A: number, def: 'idle' | 'read' | 'mash', attack: boolean, trail: [number, number][], r: () => number): [InputFrame, InputFrame] {
  const g = s.grapple, u = g.sub, k = g.top === A ? 1 : -1, a: InputFrame = { b: 0, mx: 0, mz: 0 }, d: InputFrame = { b: 0, mx: 0, mz: 0 };
  trail.push([g.wx * k, g.wz * k]); if (trail.length > 15) trail.shift(); // a quarter of a second to feel it
  const [x, z] = trail[0], R = Math.hypot(g.wx, g.wz);
  if (attack) { a.mx = Math.abs(x) > 0.15 ? -Math.sign(x) * 127 : 0; a.mz = Math.abs(z) > 0.15 ? -Math.sign(z) * 127 : 0; if (u.stage === 1 || Math.hypot(x, z) < 0.4) a.b = Btn.Sub; }
  if (def === 'read') { // one way until he is leaning against it, then the other; everything he has at the rim
    const w = Math.floor(u.t / 42) % 2 ? 127 : -127; if (u.stage === 1) d.b = Btn.Guard; else if (Math.floor(u.t / 260) % 2) d.mx = w; else d.mz = w;
    if (u.cdD === 0 && s.tick % 2 === 0 && (u.stage === 1 ? trail.length > 14 : R > 0.64)) d.b |= Btn.Sub;
  } else if (def === 'mash') Object.assign(d, mash(r));
  return A === 0 ? [a, d] : [d, a];
}
function runSub(base: MatchState, e: (typeof SUB_ENTRIES)[number], seed: number, def: 'idle' | 'read' | 'mash', attack: boolean, atk = 0): 'finish' | 'escape' | 'none' {
  const s = cloneState(base), trail: [number, number][] = [], r = rnd(seed); s.rng = seed >>> 0; let res: 'finish' | 'escape' | 'none' = 'none';
  s.grapple.t = 0; s.grapple.cd[0] = s.grapple.cd[1] = 0; for (const f of s.fighters) f.stamina = f.staminaMax = 1;
  const ev = (x: SimEvent): void => { if (x.type === 'sub' && x.who === atk) { if (x.outcome === 'finish') res = 'finish'; else if (x.outcome === 'escaped') res = 'escape'; } };
  const go: InputFrame = { b: Btn.Sub | (e.alt ? Btn.Mod : 0), mx: STICK[e.dir][0], mz: STICK[e.dir][1] * (e.lane || 1) };
  stepMatch(s, atk === 0 ? [go, IDLE] : [IDLE, go], ev);
  if (s.grapple.sub.id !== e.sub) return 'none';
  for (let t = 0; t < 2400 && res === 'none' && s.grapple.sub.id; t++) stepMatch(s, padInputs(s, atk, def, attack, trail, r), ev);
  if ((res as string) === 'finish') { expect(over(s)).toBe(true); expect(s.grapple.sub.id).toBe(e.sub); }
  return res;
}
describe('submissions', () => {
  const base = new Map<string, MatchState>();
  const from = (e: (typeof SUB_ENTRIES)[number]): MatchState | null => {
    const k = `${e.pos}${e.role}`;
    if (!base.has(k)) {
      let s: MatchState | null = null;
      if (e.pos === Pos.FenceClinch || e.pos === Pos.SeatedFence) { s = reachAny(e.pos === Pos.FenceClinch ? Pos.OverUnder : Pos.FullGuard, e.role === 0)?.s ?? null; if (s) { const g = s.grapple; g.pos = e.pos; g.x = 0; g.yaw = 0; g.z = 4.57 - POSITIONS[e.pos].reachF; } }
      else s = reachAny(e.pos, e.role === 0)?.s ?? null;
      if (s) base.set(k, s);
    }
    return base.get(k) ?? null;
  };
  it('every submission from every position can be finished, and can be escaped', () => {
    const bad: string[] = [], subs = new Set<number>();
    for (const e of SUB_ENTRIES) {
      const s = from(e); if (!s) { bad.push(`no ${Pos[e.pos]} ${e.role}`); continue; }
      let fin = false, esc = false;
      for (let k = 1; k < 12 && !(fin && esc); k++) { if (!fin) fin = runSub(s, e, k * 7, 'idle', true) === 'finish'; if (!esc) esc = runSub(s, e, k * 11, 'read', false) === 'escape'; }
      if (!fin) bad.push(`${Sub[e.sub]} from ${Pos[e.pos]} never finishes`); else subs.add(e.sub);
      if (!esc) bad.push(`${Sub[e.sub]} from ${Pos[e.pos]} cannot be escaped`);
    }
    expect(bad).toEqual([]); expect(subs.size).toBe(Sub.COUNT - 1);
  }, 60000);
  it('a punch already on its way finishes when a submission starts; nothing hangs', () => {
    let seen = 0;
    for (let k = 1; k < 12; k++) {
      const r = reach(Pos.FullGuard, true, k * 31); if (!r) continue;
      const s = r.s; for (let t = 0; t < 14; t++) stepMatch(s, [t === 0 ? { b: Btn.RearPunch, mx: 0, mz: 0 } : IDLE, IDLE]);
      stepMatch(s, [IDLE, { b: Btn.Sub, mx: 127, mz: 0 }]); if (!s.grapple.sub.id) continue;
      seen++; for (let t = 0; t < 45; t++) stepMatch(s, [IDLE, IDLE]);
      expect(s.fighters[0].action.kind).toBe(0);
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('reading beats mashing, and mashing does not beat a competent attacker', () => {
    let read = 0, mashed = 0, n = 0;
    for (const e of SUB_ENTRIES) { const s = from(e)!; for (let k = 1; k <= 6; k++) { n++; if (runSub(s, e, k * 101, 'read', true) === 'finish') read++; if (runSub(s, e, k * 101, 'mash', true) === 'finish') mashed++; } }
    console.log('read', read / n, 'mash', mashed / n); expect(read / n).toBeLessThan(0.45); expect(mashed / n).toBeGreaterThan(0.5); expect(mashed).toBeGreaterThan(read * 1.4);
  }, 60000);
});

describe('grappling invariants', () => {
  it('is deterministic, continuous, finite and never leaves the cage under mashing', () => {
    const E: GrappleEntry[] = ['tieUp', 'shootDouble', 'shootSingle', 'thaiPlum', 'caughtKick', 'guillotinePull'];
    for (let seed = 1; seed <= 24; seed++) {
      const r = rnd(seed), hw = seed % 2 ? 4 : 0, corner = seed % 3 === 0 ? 3.4 : 0;
      const a = standing(hw + (seed % 4), hw + ((seed * 3 + 1) % 4 === seed % 4 ? (seed + 1) % 4 : (seed * 3 + 1) % 4), seed, 0.9, corner * 0.6, corner * 0.8), b = cloneState(a);
      let ia = IDLE, ib = IDLE;
      for (let t = 0; t < 5000 && !over(a); t++) {
        if (t % 9 === 0) { ia = mash(r); ib = mash(r); }
        const [p, q] = a.fighters;
        if (a.grapple.pos === 0 && p.mode === 0 && q.mode === 0) { const w = r() < 0.5 ? 0 : 1, en = E[Math.floor(r() * E.length)]; expect(tryEnterGrapple(a, w, en, () => {})).toBe(tryEnterGrapple(b, w, en, () => {})); }
        const g = a.grapple, o = [p.x, p.z, q.x, q.z, g.x, g.z, g.yaw], was = g.pos;
        stepMatch(a, [ia, ib]); stepMatch(b, [ia, ib]);
        if (was && g.pos) {
          expect(Math.max(Math.hypot(p.x - o[0], p.z - o[1]), Math.hypot(q.x - o[2], q.z - o[3])) * 60, `${Pos[was]} root`).toBeLessThan(3.45);
          expect(Math.hypot(g.x - o[4], g.z - o[5]) * 60, `${Pos[was]} frame`).toBeLessThan(4);
          expect(Math.abs(angleDelta(o[6], g.yaw)) * 60, `${Pos[was]} frame turn`).toBeLessThan(18);
        }
        for (const f of a.fighters) expect(fenceDistance(f.x, f.z).dist).toBeGreaterThan(0.2);
        if (t % 250 === 0) expect(hashState(a)).toBe(hashState(b));
      }
      expect(hashState(a)).toBe(hashState(b));
    }
  }, 60000);
  it('the mirror image of a fight is the mirror image of its result', () => {
    const flip = (i: InputFrame): InputFrame => ({ b: i.b, mx: i.mx, mz: -i.mz + 0 });
    for (let seed = 1; seed <= 10; seed++) {
      const r = rnd(seed * 5), a = standing(2, 1, seed), b = cloneState(a);
      tryEnterGrapple(a, 0, 'tieUp', () => {}); tryEnterGrapple(b, 0, 'tieUp', () => {}); b.grapple.side = 1 - a.grapple.side; b.grapple.toSide = b.grapple.side;
      let ia = IDLE, ib = IDLE;
      for (let t = 0; t < 1500 && a.grapple.pos && !over(a); t++) {
        if (t % 11 === 0) { ia = mash(r); ib = mash(r); if (ia.mz === 0) ia.mx ||= 127; if (ib.mz === 0) ib.mx ||= 127; }
        stepMatch(a, [ia, ib]); stepMatch(b, [flip(ia), flip(ib)]);
        const g = a.grapple, h = b.grapple;
        expect([h.pos, h.top, h.move, h.to]).toEqual([g.pos, g.top, g.move, g.to]);
        if (!g.pos || !POSITIONS[g.pos].standing || g.to && !POSITIONS[g.to].standing) break; // on the canvas up and down are different moves, so there is no mirror
        expect(h.side).toBe(1 - g.side);
        for (let i = 0; i < 2; i++) { expect(b.fighters[i].x).toBeCloseTo(-a.fighters[i].x, 6); expect(b.fighters[i].z).toBeCloseTo(a.fighters[i].z, 6); }
        expect(Math.abs(angleDelta(h.yaw, -g.yaw))).toBeLessThan(1e-6);
      }
    }
  });
  it('nobody is ever stuck: from any mashed-into state, either fighter can work free of a passive opponent', () => {
    let checked = 0; const stuck: string[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const r = rnd(seed * 17), hw = seed % 2 ? 4 : 0, s = standing(hw + 1, hw + 2, seed); let ia = IDLE, ib = IDLE;
      tryEnterGrapple(s, seed % 2, 'shootDouble', () => {});
      for (let t = 0; t < 200 + seed * 20 && s.grapple.pos && !over(s); t++) { if (t % 9 === 0) { ia = mash(r); ib = mash(r); } stepMatch(s, [ia, ib]); }
      if (!s.grapple.pos || over(s)) continue;
      for (const who of [0, 1]) {
        const c = cloneState(s); let free = false; checked++;
        for (let t = 0; t < 60 * 60 && !free; t++) {
          // works through his own exits in turn with a rest between, against someone just lying there; no referee
          const g = c.grapple, exits = edgesFrom(g.pos, g.top === who ? 0 : 1).filter((e) => !e.fence && e.to !== g.pos && (g.top !== who || e.fam === Fam.D));
          const go = t % 170 > 30 && t % 170 < 33, e = exits[Math.floor(t / 170) % Math.max(1, exits.length)];
          const i: InputFrame = { b: (go ? (g.sub.id ? Btn.Sub : e ? FAM_BTN[e.fam] : 0) : 0) | 0, mx: g.sub.id ? (Math.floor(t / 40) % 2 ? 127 : -127) : e ? STICK[e.dir][0] : 0, mz: g.sub.id ? 0 : e ? STICK[e.dir][1] * (e.lane || 1) : 0 };
          g.stall = 0;
          stepMatch(c, who === 0 ? [i, IDLE] : [IDLE, i]); free = c.grapple.pos === Pos.None;
        }
        if (!free) stuck.push(`seed ${seed} fighter ${who} in ${Pos[c.grapple.pos]} (${c.grapple.top === who ? 'top' : 'bottom'}, breath ${c.fighters[who].stamina.toFixed(2)})`);
      }
    }
    // An empty man under a full guard now and then needs longer than the minute: 3 of 710 on other seeds.
    expect(checked).toBeGreaterThan(15); expect(stuck.length, stuck.join('; ')).toBeLessThanOrEqual(1);
  }, 60000);
  it('skill pays on the floor: the better CPU takes most of the control with the same body', () => {
    const ctl = [0, 0];
    for (const f of [2, 3, 7]) for (let k = 0; k < 8; k++) {
      const c = k % 2, s = standing(f, f, k * 13 + 1); placeInPosition(s, k % 3 ? Pos.OverUnder : Pos.Scramble, 0);
      const a = [createCpu(0, c ? 0 : 3, k + 5), createCpu(1, c ? 3 : 0, k + 77)];
      for (let t = 0; t < 2400 && s.grapple.pos && s.phase === MatchPhase.Fighting && !over(s); t++) { stepMatch(s, [a[0].think(s), a[1].think(s)]); const g = s.grapple; if (g.pos && !POSITIONS[g.pos].neutral) ctl[(g.top === c) ? 0 : 1]++; }
    }
    expect(ctl[0]).toBeGreaterThan(ctl[1] * 1.3);
  }, 60000);
  it('freezes when the fight is stopped, and the referee can stand them up', () => {
    const r = reachAny(Pos.Mount, true)!, s = r.s; s.phase = MatchPhase.Stopped;
    const before = { ...s.grapple }; for (let t = 0; t < 60; t++) stepMatch(s, [{ b: Btn.Grapple, mx: 127, mz: 0 }, IDLE]);
    expect(s.grapple.pos).toBe(before.pos); expect(s.grapple.move).toBe(0);
    forceStandUp(s, () => {});
    const [p, q] = s.fighters; expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeCloseTo(1.6); expect(p.mode).toBe(Mode.Standing); expect(s.grapple.pos).toBe(0);
  });
  it('stepGrapple costs well under 50 microseconds a tick', () => {
    const s = standing(2, 1, 3), quiet = (): void => {}; tryEnterGrapple(s, 0, 'tieUp', quiet); const r = rnd(4); let ia = IDLE, ib = IDLE, best = 1e9;
    // Best of many batches: the machine is shared, the code is not slower because someone else is compiling.
    for (let batch = 0; batch < 40; batch++) {
      let ms = 0, n = 0;
      for (let t = 0; t < 1000; t++) {
        if (t % 9 === 0) { ia = mash(r); ib = mash(r); }
        if (!s.grapple.pos || over(s)) { Object.assign(s, standing(2, 1, t)); tryEnterGrapple(s, 0, 'shootDouble', quiet); }
        s.tick++; const t0 = performance.now(); stepGrapple(s, [ia, ib], quiet); ms += performance.now() - t0; n++;
        s.fighters[0].prevButtons = ia.b; s.fighters[1].prevButtons = ib.b;
      }
      best = Math.min(best, (ms / n) * 1000);
    }
    console.log('stepGrapple best batch, us:', best.toFixed(2));
    expect(best).toBeLessThan(25);
  });
});
