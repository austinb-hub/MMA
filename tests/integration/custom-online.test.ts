/** Fighters somebody made, through the real room, two real clients and a network: same man on both screens and at the authority. */
import { describe, expect, it, vi } from 'vitest';
import { PROS, ROSTER } from '../../src/data/roster';
import { ROOM_FROM, slotsInUse } from '../../src/data/registry';
import { presetOf } from '../../src/data/presets';
import { encodeCustom, freshSpec, type CustomError, type CustomSpec } from '../../src/shared/custom';
import { SKILLS, buildDef, spendFor } from '../../src/shared/customBuild';
import { WeightClass } from '../../src/shared/ids';
import { hashState } from '../../src/shared/stateCodec';
import { fuzzer } from './net/bots';
import { Machine, World, net } from './net/world';

vi.setConfig({ testTimeout: 180000 });
const legal = (o: Partial<CustomSpec> = {}): CustomSpec => { const s = { ...freshSpec(), ...o }; return { ...s, ...spendFor(s) }; };
const LONG = legal({ last: 'Longfellow', arch: 0, height: 189, ape: 12, legs: 575, fat: 8 }), SHORT = legal({ last: 'Stump', arch: 7, height: 166, ape: -2, legs: 532, fat: 20 }), HEAVY = legal({ last: 'Anvil', arch: 8, height: 186, weight: 1180, fat: 22 });
async function room(seed: number, rtt = 60, loss = 0.02): Promise<{ w: World; a: Machine; b: Machine; code: string; no: CustomError[][] }> {
  const w = new World(seed), a = new Machine(w, net(rtt, loss), 'Anna'), b = new Machine(w, net(rtt, loss), 'Benno'), no: CustomError[][] = [[], []];
  [a, b].forEach((m, i) => m.lobby.on('refused', (e) => no[i].push(e)));
  const pa = a.lobby.create('Anna'); await w.until(() => !!a.lobby.view); const code = (await pa).code; const pb = b.lobby.join(code, 'Benno'); await w.until(() => !!b.lobby.view); await pb; await w.until(() => a.lobby.view!.stage === 'select' && b.lobby.view!.stage === 'select');
  a.lobby.configure({ rounds: 1, roundSeconds: 15 }); await w.run(500); return { w, a, b, code, no };
}
async function begin(q: { w: World; a: Machine; b: Machine }): Promise<void> {
  const { w, a, b } = q; a.lobby.setReady(true); b.lobby.setReady(true); await w.until(() => a.lobby.view!.stage === 'confirm' && b.lobby.view!.stage === 'confirm'); a.lobby.setReady(true); b.lobby.setReady(true); await w.until(() => !!a.session && !!b.session && a.lobby.view!.stage === 'fighting');
}

describe('custom fighters online', () => {
  it('two of them, one authority, identical states to the end; rematch; both see who the other one is', async () => {
    const q = await room(5), { w, a, b, code } = q; a.lobby.pickCustom(encodeCustom(LONG)); b.lobby.pickCustom(encodeCustom(SHORT)); await w.run(600);
    for (const m of [a, b]) { const v = m.lobby.view!; expect(v.players.map((p) => p!.custom)).toEqual([encodeCustom(LONG), encodeCustom(SHORT)]); for (const p of v.players) { expect(p!.fighter).toBeGreaterThanOrEqual(ROOM_FROM); expect(ROSTER[p!.fighter].code).toBe(p!.custom); } }
    for (let n = 0; n < 2; n++) {
      if (!n) await begin(q); else { a.session = b.session = null; a.lobby.requestRematch(); b.lobby.requestRematch(); await w.until(() => !!a.session && !!b.session); }
      const host = w.server.rooms.get(code)!.match!, sa = a.session!, sb = b.session!; expect(ROSTER[host.config.fighters[0]].last).toBe('Longfellow'); a.sample = fuzzer(30 + n); b.sample = fuzzer(40 + n);
      await w.until(() => a.lobby.view?.stage === 'results' && b.lobby.view?.stage === 'results', 400000, 'results');
      const want = hashState(host.state); for (const s of [sa, sb]) { expect(s.rb.confTick).toBe(host.tick); expect(hashState(s.rb.conf)).toBe(want); expect(s.rb.stats.desyncs).toBe(0); expect(s.config.fighters).toEqual(host.config.fighters); }
      expect(host.tick).toBeGreaterThan(300);
    }
    a.lobby.leave(); b.lobby.leave(); await w.run(2000); expect(slotsInUse()).toBe(0);
  });
  it('against one of the game, with a reload in the middle', async () => {
    const q = await room(6), { w, a, b, code } = q; a.lobby.pickCustom(encodeCustom(LONG)); b.lobby.pickFighter(2); await w.run(500); await begin(q);
    const host = w.server.rooms.get(code)!.match!; a.sample = fuzzer(3); b.sample = fuzzer(4); await w.run(4000); b.refresh(); const back = b.lobby.join(code, 'Benno'); await w.until(() => !!b.session); await back; b.sample = fuzzer(5); const sa = a.session!, sb = b.session!;
    expect(ROSTER[sb.config.fighters[0]].last).toBe('Longfellow'); await w.until(() => a.lobby.view?.stage === 'results' && b.lobby.view?.stage === 'results', 400000, 'results');
    const want = hashState(host.state); for (const s of [sa, sb]) expect(hashState(s.rb.conf)).toBe(want); a.lobby.leave(); b.lobby.leave(); await w.run(1500); expect(slotsInUse()).toBe(0);
  });
  it('the class of the room decides, and every kind of forgery is refused with a reason', async () => {
    const { w, a, b, no } = await room(7), v = (): (number | undefined)[] => b.lobby.view!.players.map((p) => p?.fighter);
    a.lobby.pickFighter(1); b.lobby.pickFighter(0); await w.run(400); expect(v()).toEqual([1, 0]);
    const rich = { ...LONG, ...Object.fromEntries(SKILLS.map((k) => [k, 95])) } as CustomSpec, tries: [string, CustomError][] = [[encodeCustom(HEAVY), 'wrong-class'], [encodeCustom(rich), 'over-budget'], [encodeCustom({ ...LONG, height: 208, weight: 600 }), 'wrong-weight'], [encodeCustom({ ...LONG, last: '<script>' }), 'bad-name'], [encodeCustom({ ...LONG, age: 200 }), 'out-of-range'], ['HKnonsense', 'damaged'], ['', 'not-a-code']];
    for (const [c, why] of tries) { no[1].length = 0; b.lobby.pickCustom(c); await w.run(300); expect(no[1], why).toEqual([why]); expect(v()).toEqual([1, 0]); }
    // numbers that belong to other rooms or to nobody
    for (const n of [PROS, ROOM_FROM, ROOM_FROM + 1, -5, 1.5, 1e9]) { b.lobby.pickFighter(n); await w.run(120); expect(v()).toEqual([1, 0]); }
    // heavyweight room: now he may, and the light ones are sent away
    a.lobby.configure({ weightClass: WeightClass.Heavyweight }); await w.run(400); expect(v()).toEqual([-1, -1]); b.lobby.pickCustom(encodeCustom(HEAVY)); await w.run(400); expect(ROSTER[v()[1]!].last).toBe('Anvil');
    a.lobby.configure({ weightClass: WeightClass.Middleweight }); await w.run(400); expect(v()).toEqual([-1, -1]); a.lobby.pickFighter(12); await w.run(400); expect(ROSTER[v()[0]!].last).toBe('Ferreira-Lobo'); expect(b.errors).toEqual([]);
    a.lobby.leave(); b.lobby.leave(); await w.run(1500); expect(slotsInUse()).toBe(0);
  });
  it('rooms never share a number, and a preset of the game goes in like anybody else', async () => {
    const w = new World(8), men = [LONG, SHORT, presetOf(0), presetOf(3)], M = men.map((_, i) => new Machine(w, net(20), `P${i}`, `10.0.1.${i}`)), codes: string[] = [];
    for (const i of [0, 2]) { const p = M[i].lobby.create('A'); await w.until(() => !!M[i].lobby.view); codes.push((await p).code); const j = M[i + 1].lobby.join(codes[i / 2], 'B'); await w.until(() => !!M[i + 1].lobby.view); await j; }
    await w.run(300); M.forEach((m, i) => m.lobby.pickCustom(encodeCustom(men[i]))); await w.run(300);
    const at = [0, 2].flatMap((i) => M[i].lobby.view!.players.map((p) => p!.fighter)); expect(new Set(at).size).toBe(4); at.forEach((n, i) => expect(ROSTER[n]).toBe(buildDef(men[i]))); expect(slotsInUse()).toBe(4);
    // changing his mind gives the number back
    M[0].lobby.pickFighter(1); await w.run(300); expect(slotsInUse()).toBe(3); for (const m of M) m.kill(); await w.run(700000); expect(w.server.rooms.size).toBe(0); expect(slotsInUse()).toBe(0);
  });
  it('a host who sends a fighter no honest one would is not believed', async () => {
    const { w, a, b } = await room(9), bad = encodeCustom({ ...LONG, ...Object.fromEntries(SKILLS.map((k) => [k, 99])) } as CustomSpec), real = w.server.rooms.get(a.lobby.view!.code)!, view = real.view.bind(real);
    real.view = (you) => { const v = view(you); v.players[0] = { ...v.players[0]!, fighter: ROOM_FROM + 7, custom: bad }; return v; }; real.broadcast(); await w.run(400); expect(b.errors).toContain('bad-fighter'); expect(ROSTER[ROOM_FROM + 7]).toBeUndefined();
  });
});
