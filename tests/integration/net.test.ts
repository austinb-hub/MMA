import { describe, expect, it, vi } from 'vitest';
import { Btn, NEUTRAL_INPUT, type InputFrame } from '../../src/shared/input';
import { Finish, HitResult, MatchPhase, Mode, Pos } from '../../src/shared/ids';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { hashState } from '../../src/shared/stateCodec';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { ByteReader, ByteWriter, BadPacket, fromBase64 } from '../../src/net/bytes';
import { decodeInput, decodeTicks, encodeInput, encodeTicks, type TicksPacket } from '../../src/net/protocol';
import { decodeSnapshot, encodeSnapshot } from '../../src/net/stateWire';
import { copyState, fastHash } from '../../src/net/fastState';
import { isPredictable } from '../../src/net/ledger';
import type { MatchHost } from '../../src/server/match';
import { Prng, fuzzer } from './net/bots';
import { Machine, World, net, pickAndConfirm, startFight, type NetProfile } from './net/world';

// Virtual time is fast, but the build machine is shared.
vi.setConfig({ testTimeout: 180000 });
const cfg = { seed: 9, weightClass: 0, fighters: [0, 2] as [number, number], rounds: 1, roundSeconds: 20 };
interface Fight { w: World; a: Machine; b: Machine; code: string; host: MatchHost; truth: SimEvent[] }
async function fight(p: NetProfile, seed: number, o: Parameters<typeof startFight>[3] & { pb?: NetProfile; intro?: boolean } = {}): Promise<Fight> {
  const w = new World(seed, { intro: o.intro ?? false }), a = new Machine(w, p, 'Anna'), b = new Machine(w, o.pb ?? p, 'Benno');
  const code = await startFight(w, a, b, o);
  a.sample = fuzzer(seed * 2); b.sample = fuzzer(seed * 2 + 1);
  const host = w.server.rooms.get(code)!.match!, truth: SimEvent[] = [];
  host.tap = (e) => truth.push(structuredClone(e));
  return { w, a, b, code, host, truth };
}
const over = (f: Fight, ms = 400000): Promise<void> => f.w.until(() => f.w.server.rooms.get(f.code)?.match !== f.host && f.a.lobby.view?.stage === 'results' && f.b.lobby.view?.stage === 'results', ms, 'results');
/** Sessions are dropped by the lobby at the end, so keep hold of them. */
async function finishAndCompare(f: Fight, desyncs = 0): Promise<void> {
  const sa = f.a.session!, sb = f.b.session!;
  await over(f);
  const want = hashState(f.host.state);
  for (const s of [sa, sb]) { expect(s.rb.confTick).toBe(f.host.tick); expect(hashState(s.rb.conf)).toBe(want); }
  // What stays on the canvas, on the men and in the hall: byte for byte, also for a player who was away for a part of it.
  const night = f.host.night.encode();
  for (const s of [sa, sb]) expect(s.night.encode()).toEqual(night);
  expect(sa.rb.stats.desyncs + sb.rb.stats.desyncs).toBe(desyncs);
  expect(f.a.lobby.view!.lastResult).toEqual(f.b.lobby.view!.lastResult);
}

describe('wire formats', () => {
  it('packets and snapshots survive the round trip exactly', () => {
    const w = new ByteWriter(), f = fuzzer(3), r = new Prng(4);
    for (let n = 0; n < 300; n++) {
      const frames = Array.from({ length: r.int(40) }, f);
      const p = { tag: r.int(256), epoch: r.int(256), time: r.int(65536), ack: r.int(1e6), rtt: r.int(500), ready: r.int(2) === 1, first: r.int(1e6), frames };
      const rd = new ByteReader(encodeInput(w, p)); rd.u8(); expect(decodeInput(rd)).toEqual(p);
      const tick = 1000 + r.int(1e6), opp = Array.from({ length: r.int(90) }, f);
      const t: TicksPacket = { tag: 1, epoch: 3, paused: r.int(2) > 0, loading: false, ended: r.int(2) > 0, opponentUnstable: false, opponentGone: true, graceSeconds: 14, echo: 77, hold: 12, clock: -3.25, tick, base: tick - r.int(1000), inputAck: tick + 5, marginTick: tick + 1, marginMs: -7.5, hashTick: tick - 2, hash: r.int(4e9), first: tick - opp.length + 1, opp, own: r.int(2) ? opp.map(f) : null, directives: [{ tick: tick + 9, kind: 1, value: r.int(4e9) }] };
      const rt = new ByteReader(encodeTicks(w, t)); rt.u8(); expect(decodeTicks(rt)).toEqual(t);
    }
    const s = createMatch(cfg), a = fuzzer(1), b = fuzzer(2), other = createMatch(cfg);
    for (let i = 1; i <= 1500; i++) {
      stepMatch(s, [a(), b()]);
      if (i % 50) continue;
      const bytes = encodeSnapshot({ state: s, night: Uint8Array.of(i & 255, 7), tick: i, epoch: 1, inputs: [a(), b()], directives: [] }, cfg);
      expect(hashState(decodeSnapshot(bytes, cfg).state)).toBe(hashState(s)); expect([...decodeSnapshot(bytes, cfg).night]).toEqual([i & 255, 7]);
      copyState(s, other); expect(fastHash(other)).toBe(hashState(s)); expect(hashState(other)).toBe(hashState(s));
    }
  });
  it('garbage raises BadPacket, never anything else', () => {
    const r = new Prng(8);
    for (let n = 0; n < 20000; n++) {
      const b = Uint8Array.from({ length: r.int(60) }, () => r.int(256));
      for (const d of [decodeInput, decodeTicks]) try { d(new ByteReader(b)); } catch (e) { expect(e).toBeInstanceOf(BadPacket); }
    }
    expect(() => decodeSnapshot(fromBase64('AAAA'), cfg)).toThrow(BadPacket);
  });
});

describe('both players and the server agree', () => {
  for (const rtt of [0, 30, 80, 150, 250]) for (const loss of [0, 0.02, 0.05, 0.1]) {
    it(`${rtt} ms, ${loss * 100}% loss`, async () => { await finishAndCompare(await fight(net(rtt, loss), rtt + loss * 1000 + 1, { roundSeconds: 15, fighters: [rtt % 4, 3], weightClass: 0 })); });
  }
  const odd: [string, NetProfile, NetProfile?][] = [
    ['heavy jitter, duplicates, reordering', net(80, 0.03, { jitter: 30, dup: 0.1, reorder: 0.15 })],
    ['burst loss of 250 ms', net(60, 0.01, { burst: 0.004, burstMs: 250 })],
    ['narrow link, 14 kB/s', net(60, 0, { bandwidth: 14000 })],
    ['asymmetric 20 up / 130 down', net(150, 0.02, { up: 20, down: 130 })],
    ['asymmetric 130 up / 20 down', net(150, 0.02, { up: 130, down: 20 })],
    ['WebSocket with 2% loss (head-of-line blocking)', net(80, 0.02, { reliable: true })],
    ['one fast, one slow', net(10), net(250, 0.05, { jitter: 25 })],
  ];
  for (const [name, p, pb] of odd) it(name, async () => { await finishAndCompare(await fight(p, 77, { roundSeconds: 25, pb, weightClass: 1, fighters: [5, 7] })); });

  it('three full rounds with walkouts, breaks and a decision', async () => {
    const f = await fight(net(80, 0.03), 5, { rounds: 3, roundSeconds: 12, intro: true });
    await finishAndCompare(f);
  });
  it('a stalled server loses time, not the fight', async () => {
    const f = await fight(net(50), 6); await f.w.run(3000);
    for (const ms of [900, 3000]) { const t0 = f.host.tick; f.w.stallUntil = f.w.now + ms; await f.w.run(ms + 100); expect(f.host.tick - t0).toBeLessThan(25); expect(f.host.mode).toBe('live'); await f.w.run(1500); }
    await finishAndCompare(f);
  });
  it('the connection changing from 20 to 200 ms mid-fight', async () => {
    const f = await fight(net(20), 7, { roundSeconds: 30 }); await f.w.run(6000);
    f.a.profile = net(200, 0.03); await f.w.run(8000); expect(f.host.mode).toBe('live');
    f.a.profile = net(20); await finishAndCompare(f);
  });
  it('a forced divergence heals within a few hundred milliseconds', async () => {
    const f = await fight(net(80, 0.05), 8, { roundSeconds: 30 }); await f.w.run(4000);
    f.a.session!.rb.conf.fighters[1].x += 0.4; f.a.session!.rb.conf.rng ^= 1; const t = f.w.now;
    await f.w.until(() => f.a.session!.rb.stats.desyncs === 1 && !f.a.session!.rb.desynced, 3000, 'healing');
    expect(f.w.now - t).toBeLessThan(500);
    await finishAndCompare(f, 1);
  });
});

describe('simultaneous actions', () => {
  const press = (b: number, at: number, len = 5) => (tick: number): InputFrame => ({ b: tick >= at && tick < at + len ? b : 0, mx: tick < at ? 127 : 0, mz: 0 });
  /** Both players press on the same simulation tick, however far apart their connections are. */
  async function same(ba: number, bb: number, pa: NetProfile, pb: NetProfile): Promise<Fight> {
    const f = await fight(pa, 21, { pb, roundSeconds: 12 });
    for (const [m, b] of [[f.a, ba], [f.b, bb]] as const) { const at = press(b, 260); m.sample = () => at(m.session!.rb.predTick + m.session!.clock.inputDelay); }
    await finishAndCompare(f); return f;
  }
  it('trading strikes on one tick', async () => {
    const f = await same(Btn.LeadPunch, Btn.LeadPunch, net(20), net(160, 0.02));
    const s = f.truth.filter((e) => e.type === 'strike'); expect(s.length).toBeGreaterThanOrEqual(2);
    expect(Math.abs(s[0].tick - s[1].tick)).toBeLessThanOrEqual(2); expect(new Set(s.slice(0, 2).map((e) => 'who' in e && e.who)).size).toBe(2);
  });
  it('both shooting for a takedown on one tick', async () => { const f = await same(Btn.Grapple, Btn.Grapple, net(20), net(160, 0.02)); expect(f.truth.some((e) => e.type === 'grapple')).toBe(true); });
  it('strike against takedown on one tick', async () => { await same(Btn.RearPunch, Btn.Grapple, net(40, 0.05), net(150, 0.05)); });
});

describe('events', () => {
  it('decisive events are heard exactly once, in order, and sounds are never doubled', async () => {
    for (const [seed, p] of [[31, net(80, 0.05, { jitter: 12 })], [32, net(200, 0.1)], [33, net(0)]] as const) {
      const f = await fight(p, seed, { rounds: 3, roundSeconds: 15 });
      await finishAndCompare(f); await f.w.run(500);
      const decisive = f.truth.filter((e) => !isPredictable(e)).map((e) => `${e.type}@${e.tick}`);
      expect(decisive.length).toBeGreaterThan(2);
      for (const m of [f.a, f.b]) {
        expect(m.events.filter((e) => !isPredictable(e)).map((e) => `${e.type}@${e.tick}`)).toEqual(decisive);
        for (const type of ['strike', 'contact'] as const) {
          const real = f.truth.filter((e) => e.type === type).length, heard = m.events.filter((e) => e.type === type && !(e.type === 'contact' && e.late /* the rest of a blow already told */)).length;
          // Phantoms may add a few; nothing real may be missing and nothing may play twice.
          expect(heard).toBeGreaterThanOrEqual(real); expect(heard).toBeLessThanOrEqual(real * 1.25 + 3);
        }
      }
    }
  });
});

describe('what the player sees', () => {
  it('nobody is ever shown falling, tapping or being waved off unless it really happened', async () => {
    const down = (s: MatchState, i: number): boolean => s.fighters[i].mode === Mode.KnockedDown || s.fighters[i].mode === Mode.Unconscious || s.fighters[i].mode === Mode.Tapped;
    let falls = 0, finishes = 0;
    let games = 0;
    // As many one-round fights as it takes to see enough men go down: how often that happens is a matter of balance, not of networking.
    for (let g = 0; g < 5 || (falls <= 20 && g < 20); g++, games++) {
      const w = (g & 1) * 4, f = await fight(net(220, 0.05), 400 + g, { rounds: 1, roundSeconds: 60, weightClass: (g & 1) as 0 | 1, fighters: [w + (g % 4), w + ((g + 1) % 4)] });
      const real = new Set<string>(); let finishTick = 0;
      for (const [k, m] of [[0, f.a], [1, f.b]] as const) { const cpu = createCpu(k, 3, g * 2 + k); m.sample = () => cpu.think(m.session!.rb.pred); }
      f.a.onFrame = () => {
        const t = f.a.session!.rb.confTick, s = f.a.session!, v = s.view();
        for (const i of [0, 1]) { if (down(s.rb.conf, i)) real.add(`${i}`); else real.delete(`${i}`); if (down(v.curr, i)) { falls++; expect(real.has(`${i}`)).toBe(true); } }
        if (s.rb.conf.finish && !finishTick) { finishTick = t; finishes++; }
        if (v.curr.finish) expect(finishTick).toBeGreaterThan(0);
      };
      await finishAndCompare(f);
    }
    expect(falls).toBeGreaterThan(20); expect(finishes).toBe(games);
  });
});

describe('blows whose outcome is still open', () => {
  it('contact is answered at once, the rest follows only when it is true, and at most once', async () => {
    // Two minutes: a player has about six open blows a minute, and in 3 of 8 one-minute fights one of them had three or fewer, before and after blows got weight. The limits are the same.
    const f = await fight(net(150, 0.02), 86, { roundSeconds: 120 }), S = [f.a.session!, f.b.session!], heard: { e: Extract<SimEvent, { type: 'contact' }>; at: number }[][] = [[], []];
    for (const [k, m] of [f.a, f.b].entries()) { const cpu = createCpu(k as 0 | 1, 3, 500 + k); m.sample = () => cpu.think(S[k].rb.pred); m.onFrame = () => { for (const e of m.events.splice(0)) if (e.type === 'contact') heard[k].push({ e: structuredClone(e), at: S[k].rb.predTick }); }; }
    await over(f); const blows = f.truth.filter((e) => e.type === 'contact'), good = (r: number): boolean => r === HitResult.Clean || r === HitResult.Partial; let late = 0;
    for (const k of [0, 1] as const) {
      const first = heard[k].filter((h) => !h.e.late), rest = heard[k].filter((h) => h.e.late); late += rest.length; expect(S[k].doubts.softened).toBeGreaterThan(3);
      // The contact itself never waits. A blow of his may arrive late, that is the line.
      const mine = first.filter((h) => h.e.who === k); expect(mine.filter((h) => h.at - h.e.tick > 2).length / mine.length).toBeLessThan(0.03);
      for (const h of rest) { expect(h.e.who).toBe(k); const t = blows.filter((e) => e.who === k && e.strike === h.e.strike && Math.abs(e.tick - h.e.tick) <= 12); expect(t.some((e) => good(e.result)), `tick ${h.e.tick}`).toBe(true); expect(rest.filter((x) => x.e.strike === h.e.strike && Math.abs(x.e.tick - h.e.tick) <= 3).length).toBe(1); expect(h.at - h.e.tick).toBeLessThan(20); }
    }
    expect(late).toBeGreaterThan(5);
  });
  it('without delay nothing is softened for long', async () => {
    const f = await fight(net(10), 78, { roundSeconds: 30 }), S = f.a.session!, cpu = createCpu(0, 3, 9), waits: number[] = []; f.a.sample = () => cpu.think(S.rb.pred); f.a.onFrame = () => { for (const e of f.a.events.splice(0)) if (e.type === 'contact' && e.late) waits.push(S.rb.predTick - e.tick); }; await over(f); expect(Math.max(0, ...waits)).toBeLessThanOrEqual(4);
  });
});

describe('disconnects', () => {
  const ground = (s: MatchState): boolean => s.grapple.pos >= Pos.FullGuard && s.grapple.move === 0;
  const moments: [string, (s: MatchState) => boolean][] = [
    ['standing', (s) => s.phase === MatchPhase.Fighting && s.grapple.pos === 0],
    ['during a strike', (s) => s.fighters[0].action.strike > 0],
    ['in the clinch', (s) => s.grapple.pos > 0 && s.grapple.pos <= Pos.FenceClinch],
    ['mid-transition', (s) => s.grapple.move !== 0],
    ['on the ground', ground],
    ['mid-submission', (s) => s.grapple.sub.stage > 0],
    ['between rounds', (s) => s.phase === MatchPhase.RoundBreak],
    ['during the walkout', (s) => s.phase === MatchPhase.Intro],
    ['after the finish', (s) => s.phase === MatchPhase.Stopped || s.phase === MatchPhase.Decision],
  ];
  const ways: [string, (m: Machine) => void, (m: Machine, code: string) => void][] = [
    ['page refresh', (m) => m.refresh(), (m, code) => { void m.lobby.join(code, m.name); }],
    ['connection reset', (m) => m.cut(), () => {}],
    ['cable pulled for 4 s', (m) => { m.unplugged = true; }, (m) => { m.unplugged = false; }],
  ];
  /** Fuzz different fights until the wanted moment turns up. */
  async function reach(when: (s: MatchState) => boolean, intro: boolean, rounds: 1 | 3 = 3): Promise<Fight> {
    for (let seed = 100; seed < 140; seed++) {
      const f = await fight(net(60, 0.02), seed, { rounds, roundSeconds: 20, intro, fighters: [2, 3] });
      try { await f.w.until(() => f.host.mode === 'live' && f.host.tick > 60 && when(f.host.state), 60000, 'moment'); return f; } catch { f.a.kill(); f.b.kill(); }
    }
    throw new Error('moment never came up');
  }
  for (const [moment, when] of moments) it(`${moment}: the same fight continues`, async () => {
    for (const [how, drop, back] of ways) {
      const f = await reach(when, moment === 'during the walkout', moment === 'after the finish' ? 1 : 3); // one round: the decision is then never more than 20 s away
      drop(f.b); await f.w.until(() => f.host.mode === 'paused', 2500, `${how}: pause`);
      const frozen = hashState(f.host.state), tick = f.host.tick;
      if (how !== 'connection reset') { // that one heals by itself, at once
        await f.w.run(1500);
        expect(f.a.session!.status).toMatchObject({ opponent: 'gone', phase: 'paused' }); expect(f.a.session!.status.graceSeconds).toBeGreaterThan(10);
        expect(f.a.session!.rb.predTick).toBe(tick);
        await f.w.run(1000);
      }
      expect(hashState(f.host.state)).toBe(frozen);
      back(f.b, f.code); await f.w.until(() => f.host.mode === 'live', 9000, `${how}: resume`);
      expect(f.host.tick).toBe(tick); expect(hashState(f.host.state)).toBe(frozen);
      await f.w.until(() => !!f.b.session && f.b.session.status.phase === 'live' && f.a.session!.status.phase === 'live', 8000, 'both live');
      f.b.sample = fuzzer(5); await finishAndCompare(f);
    }
  });

  it('a refresh while loading or during the countdown', async () => {
    for (const early of [true, false]) {
      const f = await fight(net(60), 49, { roundSeconds: 10 });
      if (!early) await f.w.until(() => f.host.mode === 'live', 5000, 'countdown');
      f.b.refresh(); void f.b.lobby.join(f.code, 'Benno'); await f.w.until(() => f.host.tick > 100, 15000, 'start'); f.b.sample = fuzzer(9); await finishAndCompare(f);
    }
  });
  it('not coming back loses by disconnect; the room survives and the seat can be refilled', async () => {
    const f = await fight(net(60), 50, { roundSeconds: 60 }); await f.w.run(4000); f.b.kill();
    await f.w.until(() => f.a.lobby.view?.stage === 'results', 40000, 'result');
    expect(f.a.lobby.view!.lastResult).toMatchObject({ finish: Finish.Disconnect, winner: 0 }); expect(f.a.lobby.view!.score).toEqual([1, 0]);
    const c = new Machine(f.w, net(40), 'Clara'); void c.lobby.join(f.code, 'Clara'); await f.w.until(() => c.lobby.view?.stage === 'select', 5000, 'new opponent');
  });
  it('pausing over and over runs out of grace', async () => {
    const f = await fight(net(40), 57, { rounds: 5, roundSeconds: 120 });
    for (let i = 0; i < 12 && f.a.lobby.view!.stage === 'fighting'; i++) { await f.w.run(2000); f.b.unplugged = true; await f.w.run(6000); f.b.unplugged = false; await f.w.run(8000); }
    expect(f.a.lobby.view!.lastResult).toMatchObject({ finish: Finish.Disconnect, winner: 0 });
  });
  it('both gone: the room cleans itself up', async () => {
    const f = await fight(net(40), 52, { roundSeconds: 60 }); await f.w.run(3000); f.a.kill(); f.b.kill(); await f.w.run(180000); expect(f.w.server.rooms.size).toBe(0); expect(f.w.server.clients.size).toBe(0);
  });
  it('one player never finishes loading', async () => {
    const w = new World(53), a = new Machine(w, net(40), 'Anna'), b = new Machine(w, net(40), 'Benno'); b.rendering = false;
    await startFight(w, a, b, { roundSeconds: 60 }); await w.run(3000); expect(a.session!.status.phase).toBe('loading'); expect(a.session!.rb.predTick).toBe(0);
    await w.until(() => a.lobby.view?.stage === 'results', 90000, 'result'); expect(a.lobby.view!.lastResult).toMatchObject({ finish: Finish.Disconnect, winner: 0 });
  });
  it('a hidden tab keeps the connection and stands still', async () => {
    const f = await fight(net(60, 0.02), 54, { roundSeconds: 30 }); await f.w.run(3000); f.b.rendering = false; await f.w.run(6000);
    expect(f.host.mode).toBe('live'); expect(f.host.seats[1].used[f.host.tick % 256]).toEqual(NEUTRAL_INPUT);
    f.b.rendering = true; await f.w.run(1000); await finishAndCompare(f);
  });
  it('a slow renderer (7 fps) still plays a full-speed fight', async () => {
    const f = await fight(net(60, 0.02), 55, { roundSeconds: 25 }); f.b.fps = 7; await f.w.run(6000);
    expect(f.host.mode).toBe('live'); const s = f.host.seats[1]; const late = s.late; await f.w.run(4000); expect(s.late - late).toBeLessThan(25); await finishAndCompare(f);
  });
});

describe('rooms', () => {
  it('rematches, counts the score, goes back to select, forfeits and leaves', async () => {
    const f = await fight(net(50, 0.02), 60, { roundSeconds: 8 }); const { w, a, b, code } = f;
    let wins = 0;
    for (let i = 0; i < 4; i++) {
      await w.until(() => a.lobby.view!.stage === 'results' && b.lobby.view!.stage === 'results', 90000, 'results');
      if (a.lobby.view!.lastResult!.winner >= 0) wins++;
      expect(a.lobby.view!.score[0] + a.lobby.view!.score[1]).toBe(wins); expect(a.sessions).toBe(i + 1);
      const host = w.server.rooms.get(code)!;
      if (i === 3) break;
      a.lobby.requestRematch(); await w.run(300); expect(b.lobby.view!.players[0]!.rematch).toBe(true); expect(b.lobby.view!.stage).toBe('results');
      b.lobby.requestRematch(); await w.until(() => !!host.match && a.sessions === i + 2, 5000, 'rematch');
    }
    b.lobby.backToSelect(); await w.until(() => a.lobby.view!.stage === 'select', 3000, 'select');
    b.lobby.configure({ weightClass: 1 }); await w.run(300); expect(a.lobby.view!.weightClass).toBe(0); // only the host may
    a.lobby.configure({ weightClass: 1 }); await w.run(300); expect(b.lobby.view!.players[0]!.fighter).toBe(-1);
    await pickAndConfirm(w, a, b, [5, 5]); await w.run(4000); b.lobby.forfeit();
    await w.until(() => a.lobby.view!.stage === 'results', 30000, 'forfeit'); expect(a.lobby.view!.lastResult).toMatchObject({ finish: Finish.Forfeit, winner: 0 });
    a.lobby.leave(); await w.run(500); expect(b.errors).toContain('opponent-left'); b.lobby.backToSelect(); await w.run(500);
    expect(b.lobby.view).toMatchObject({ you: 0, stage: 'waiting' });
    b.lobby.leave(); await w.run(500); expect(w.server.rooms.size).toBe(0);
  });
  it('a refresh on the results screen brings the final state back', async () => {
    const f = await fight(net(50), 64, { roundSeconds: 5 }); await over(f); const want = hashState(f.host.state); expect(f.host.state.phase).toBe(MatchPhase.Over);
    f.b.refresh(); void f.b.lobby.join(f.code, 'Benno'); await f.w.until(() => !!f.b.session, 5000, 'session'); const s = f.b.session!; await f.w.run(3000);
    expect(hashState(s.rb.conf)).toBe(want); expect(s.view().curr.phase).toBe(MatchPhase.Over); expect(s.status.phase).toBe('ended'); expect(f.b.lobby.view!.lastResult).toEqual(f.a.lobby.view!.lastResult);
    f.a.lobby.requestRematch(); f.b.lobby.requestRematch(); await f.w.until(() => f.b.lobby.view!.stage === 'fighting' && f.b.session !== s, 5000, 'rematch');
  });
  it('a rematch or a return to select clicked the instant the fight ends on screen is not lost', async () => {
    for (const pick of ['rematch', 'select'] as const) {
      const f = await fight(net(120), 67, { roundSeconds: 5 }); const s = f.a.session!, sb = f.b.session!;
      await f.w.until(() => s.view().curr.phase === MatchPhase.Over, 60000, 'over on screen'); s.dispose();
      if (pick === 'rematch') { f.a.lobby.requestRematch(); await f.w.until(() => sb.view().curr.phase === MatchPhase.Over, 5000, 'other screen'); f.b.lobby.requestRematch(); await f.w.until(() => f.a.sessions === 2 && f.b.sessions === 2, 3000, 'rematch'); expect(f.a.lobby.view!.stage).toBe('fighting'); }
      else { await f.w.run(150); f.a.lobby.backToSelect(); await f.w.until(() => f.b.lobby.view!.stage === 'select' && f.a.lobby.view!.stage === 'select', 3000, 'select'); }
      expect(f.a.lobby.view!.score[0] + f.a.lobby.view!.score[1]).toBeLessThanOrEqual(1);
    }
  });
  it('a player who missed the last packets still sees the ending', async () => {
    const f = await fight(net(50), 65, { roundSeconds: 5 }); await f.w.until(() => f.host.state.phase === MatchPhase.Decision || f.host.state.phase === MatchPhase.Stopped, 60000, 'ending');
    const s = f.a.session!; f.a.tamper = () => new Uint8Array([2]); await over(f); expect(s.view().curr.phase).toBe(MatchPhase.Over); expect(hashState(s.rb.conf)).toBe(hashState(f.host.state));
  });
  it('a crash in one fight does not touch another', async () => {
    const errors: string[] = [], w = new World(66, { onError: (m) => errors.push(m) }), [a, b, c, d] = ['Anna', 'Benno', 'Clara2', 'Dietrich'].map((n) => new Machine(w, net(30), n));
    const one = await startFight(w, a, b, { roundSeconds: 60 }), two = await startFight(w, c, d, { roundSeconds: 60 }); await w.run(4000);
    const other = w.server.rooms.get(two)!.match!, t = other.tick; (w.server.rooms.get(one)!.match!.state as unknown as { fighters: null }).fighters = null; await w.run(2000);
    expect(errors.length).toBe(1); expect(other.tick - t).toBeGreaterThan(110); expect(a.lobby.view!.stage).toBe('select');
  });
  it('leaving mid-fight is a forfeit', async () => {
    const f = await fight(net(50), 61, { roundSeconds: 60 }); await f.w.run(3000); f.a.lobby.leave();
    await f.w.until(() => f.b.lobby.view!.stage === 'results', 30000, 'result'); expect(f.b.lobby.view!.lastResult).toMatchObject({ finish: Finish.Forfeit, winner: 1 });
  });
  it('wrong code, full room, taken seat, idle room', async () => {
    const f = await fight(net(20), 62, { roundSeconds: 5 }), c = new Machine(f.w, net(20), 'Clara'); const fails: string[] = [];
    for (const code of ['QQQQQ', '0O1Il', f.code]) { void c.lobby.join(code, 'Clara').catch((e: { code: string }) => fails.push(e.code)); await f.w.run(500); }
    expect(fails).toEqual(['room-not-found', 'room-not-found', 'room-full']);
    await over(f); await f.w.run(16 * 60000); expect(f.a.errors).toContain('kicked-idle'); expect(f.w.server.rooms.size).toBe(0);
  });
  it('the same seat in a second tab takes over from the first', async () => {
    const w = new World(63), a = new Machine(w, net(20), 'Anna'); void a.lobby.create('Anna'); await w.run(500);
    const twin = new Machine(w, net(20), 'Anna'); twin.seat = a.seat; void twin.lobby.join(a.lobby.view!.code, 'Anna'); await w.run(500);
    expect(a.errors).toEqual(['replaced']); expect(twin.lobby.view!.you).toBe(0); await w.run(20000); expect(a.errors.length).toBe(1);
  });
});

describe('cheating and abuse', () => {
  it('confirmation cannot be skipped, picks are checked, floods are cut off', async () => {
    const w = new World(70), a = new Machine(w, net(10), 'Anna'), b = new Machine(w, net(10), 'Benno'); void a.lobby.create('Anna'); await w.run(300); void b.lobby.join(a.lobby.view!.code, 'B'); await w.run(300);
    a.lobby.setReady(true); a.lobby.pickFighter(5); a.lobby.pickFighter(-1); a.lobby.pickFighter(1.5); a.lobby.requestRematch(); await w.run(200);
    expect(a.lobby.view).toMatchObject({ stage: 'select' }); expect(a.lobby.view!.players[0]).toMatchObject({ fighter: -1, ready: false });
    const raw = (b.lobby as unknown as { link: { raw(x: string | Uint8Array): void } }).link;
    for (const m of ['{', 'null', '[]', '{"k":5}', '{"k":"configure","rounds":1e9}', '{"k":"pick","fighter":"__proto__"}', '{"k":"join"}', '{"k":"rtc-answer","sdp":5}', 'x'.repeat(20000)]) raw.raw(m);
    await w.run(300); expect(w.server.clients.size).toBe(2); expect(a.lobby.view!.rounds).toBe(3);
    for (let i = 0; i < 500; i++) raw.raw('{"k":"rematch"}'); await w.run(100); expect([...w.server.clients].some((c) => c.closed) || w.server.clients.size < 2).toBe(true);
  });
  it('limits rooms and connections per address', async () => {
    const w = new World(71), errors: string[] = [], ms = Array.from({ length: 9 }, (_, i) => new Machine(w, net(10), `P${i}`, '1.2.3.4'));
    for (const m of ms) void m.lobby.create('X').catch((e: { code: string }) => errors.push(e.code)); await w.run(1000);
    expect(w.server.rooms.size).toBe(6); expect(errors).toEqual(['server-full', 'server-full', 'server-full']);
  });
  it('inputs cannot be changed after the fact, sent for the past or the far future, or for the other player', async () => {
    const f = await fight(net(80), 72, { roundSeconds: 30 }); f.a.sample = f.b.sample = () => NEUTRAL_INPUT; await f.w.run(3000);
    const h = f.host, s = h.seats[0], T = h.tick, bad: InputFrame = { b: Btn.Power, mx: 127, mz: 0 }, w = f.w.now;
    const send = (first: number, n: number): void => h.onInput(0, { tag: h.tag, epoch: h.epoch, time: 0, ack: T, rtt: 0, ready: true, first, frames: new Array(n).fill(bad) }, w);
    const before = hashState(h.state);
    send(T - 5, 6); expect(hashState(h.state)).toBe(before); // the past
    const sent = T + s.frames.filter((x) => x !== null).length; expect(sent).toBeGreaterThan(T);
    send(T + 1, sent - T); expect(s.frames[(T + 1) % 256]).toEqual(NEUTRAL_INPUT); // already sent
    send(T + 49, 40); expect(s.frames.every((x) => x === null || x.b === 0)).toBe(true); // far future
    h.onInput(0, { tag: h.tag, epoch: h.epoch + 1, time: 0, ack: T, rtt: 0, ready: true, first: T + 20, frames: [bad] }, w); expect(s.frames[(T + 20) % 256]).toBe(null);
    expect(h.seats[1].frames.every((x) => x === null || x.b === 0)).toBe(true);
    await finishAndCompare(f);
  });
  it('sending faster does not make time faster', async () => {
    const f = await fight(net(20), 73, { roundSeconds: 60 }); await f.w.run(2000); const t = f.host.tick, at = f.w.now; f.a.fps = 240; f.a.session!.clock.position += 40;
    await f.w.run(5000); expect(Math.abs((f.host.tick - t) - ((f.w.now - at) * 60) / 1000)).toBeLessThanOrEqual(1);
  });
  it('random bytes and truncated packets during a fight change nothing', async () => {
    const f = await fight(net(40), 74, { roundSeconds: 20 }), r = new Prng(3); let n = 0;
    f.a.tamper = (b) => { if (n++ % 9 === 0) return b.slice(0, r.int(b.length)); return b; };
    const raw = (f.b.lobby as unknown as { link: { raw(x: Uint8Array): void } }).link;
    for (let i = 0; i < 40; i++) { raw.raw(Uint8Array.from({ length: 1 + r.int(80) }, () => r.int(256))); await f.w.run(50); }
    await finishAndCompare(f);
  });
});

describe('fairness', () => {
  it('a slow connection delays only its owner', async () => {
    const f = await fight(net(10), 80, { pb: net(250, 0.05), roundSeconds: 25 }); const sa = f.a.session!, sb = f.b.session!; await f.w.run(8000);
    expect(sa.status.rollbackTicks).toBeLessThanOrEqual(3); expect(sa.clock.inputDelay).toBe(1);
    expect(sb.rb.predTick - sb.rb.authTick).toBeGreaterThan(8);
    expect(f.host.seats[0].late).toBeLessThan(6);
    await finishAndCompare(f);
  });
  it('a press that arrives late happens late: the opponent is never rewound', async () => {
    const f = await fight(net(40), 81, { roundSeconds: 30 }); f.a.sample = f.b.sample = () => NEUTRAL_INPUT; await f.w.run(3000);
    const seen: number[] = []; f.host.tap = (e) => { if (e.type === 'strike') seen.push(e.tick); };
    // 100 ms of silence around a 3-tick tap.
    let tapped = 0; f.a.sample = () => (tapped++ < 3 ? { b: Btn.LeadPunch, mx: 0, mz: 0 } : NEUTRAL_INPUT);
    f.a.unplugged = true; await f.w.run(100); const T = f.host.tick; f.a.unplugged = false; await f.w.run(1000);
    expect(seen.length).toBeLessThanOrEqual(1); if (seen.length) expect(seen[0]).toBeGreaterThan(T);
    await finishAndCompare(f);
  });
});
