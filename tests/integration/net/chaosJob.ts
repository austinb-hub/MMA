/** One evening of two friends on terrible lines, for chaos.ts: any bodies the creator allows, several fights in a row, everything that can go wrong going wrong. */
import { ROSTER, fightersIn } from '../../../src/data/roster';
import { slotsInUse } from '../../../src/data/registry';
import { CLASS_ORDER, LIMIT, RANGE, encodeCustom, fatRange, freshSpec, weightRange, type CustomSpec } from '../../../src/shared/custom';
import { STYLES, checkCustom, spendFor } from '../../../src/shared/customBuild';
import { Finish } from '../../../src/shared/ids';
import { hashState } from '../../../src/shared/stateCodec';
import { createCpu } from '../../../src/sim/ai';
import { Prng, fuzzer } from './bots';
import { Machine, World, net } from './world';
export interface Evening { fights: { finish: string; ticks: number; desyncs: number; happened: string }[]; wrong: string[]; /** wall ms per fight tick, both clients and the server */ cost: number }

function anybody(r: Prng, c: number): CustomSpec {
  const k = CLASS_ORDER.indexOf(c), low = k ? LIMIT[CLASS_ORDER[k - 1]] + 1 : RANGE.weight[0];
  for (;;) {
    const height = RANGE.height[0] + r.int(RANGE.height[1] - RANGE.height[0] + 1), [w0, w1] = weightRange(height), lo = Math.max(low, w0), hi = Math.min(LIMIT[c as 0], w1); if (lo > hi) continue;
    const weight = lo + r.int(hi - lo + 1), [f0, f1] = fatRange(height, weight), arch = r.int(STYLES.length), s: CustomSpec = { ...freshSpec(), arch, ...STYLES[arch].s, moves: r.int(8), last: 'Somebody', height, weight, fat: f0 + r.int(f1 - f0 + 1), ape: RANGE.ape[0] + r.int(23), legs: 525 + r.int(61), stance: r.int(2) }, o = { ...s, ...spendFor(s) }; if (!checkCustom(o)) return o;
  }
}
export async function run({ seed }: { seed: number }): Promise<Evening> {
  const r = new Prng(seed * 104729 + 1), out: Evening = { fights: [], wrong: [], cost: 0 }, w = new World(seed, { intro: r.int(3) === 0 }), line = (): ReturnType<typeof net> => net([0, 20, 40, 80, 150, 250][r.int(6)], [0, 0.01, 0.03, 0.1][r.int(4)], { jitter: r.int(30), dup: r.int(2) * 0.05, reorder: r.int(2) * 0.1, burst: r.int(3) ? 0 : 0.002, burstMs: 250, reliable: r.int(4) === 0 });
  const a = new Machine(w, line(), 'Anna'), b = new Machine(w, line(), 'Benno'), m = [a, b], wc = r.int(5), t0 = performance.now(); let ticks = 0; a.fps = [30, 60, 60, 144][r.int(4)]; b.fps = [30, 60, 60, 144][r.int(4)];
  const bad = (s: string): void => { out.wrong.push(`seed ${seed}: ${s}`); };
  try {
    const pa = a.lobby.create('Anna'); await w.until(() => !!a.lobby.view); const code = (await pa).code, pb = b.lobby.join(code, 'Benno'); await w.until(() => !!b.lobby.view); await pb;
    a.lobby.configure({ weightClass: wc, rounds: ([1, 1, 3, 5] as const)[r.int(4)], roundSeconds: [10, 20, 40][r.int(3)] }); await w.run(1200);
    for (const q of m) if (r.int(3)) q.lobby.pickCustom(encodeCustom(anybody(r, wc))); else q.lobby.pickFighter(fightersIn(wc)[r.int(4)]);
    await w.run(1500); a.lobby.setReady(true); b.lobby.setReady(true); await w.until(() => m.every((q) => q.lobby.view?.stage === 'confirm'), 20000, 'confirm'); a.lobby.setReady(true); b.lobby.setReady(true);
    for (let n = 1 + r.int(4); n > 0; n--) {
      await w.until(() => !!w.server.rooms.get(code)?.match && m.every((q) => !!q.session), 30000, 'fight');
      const host = w.server.rooms.get(code)!.match!, log: string[] = []; const play = (i: number): void => { const q = m[i]; if (r.int(2)) { q.sample = fuzzer(r.int(1e6)); return; } const cpu = createCpu(i as 0, 2, r.int(1e6)); q.sample = () => (q.session ? cpu.think(q.session.rb.pred) : { b: 0, mx: 0, mz: 0 }); }; play(0); play(1);
      const last = m.map((q) => q.session!); let left = r.int(4), next = w.now + 2000 + r.int(15000); const done = (): boolean => w.server.rooms.get(code)?.match !== host && m.every((q) => q.lobby.view?.stage === 'results' || q.lobby.view?.stage === 'fighting' && w.server.rooms.get(code)?.match !== host && q.lobby.view.lastResult !== undefined), end = w.now + 900000;
      while (!done()) {
        await w.run(200); m.forEach((q, i) => { if (q.session) last[i] = q.session; }); if (w.now > end) { bad(`fight never ended (${log.join(', ')}) mode ${host.mode} tick ${host.tick}`); return out; }
        if (left > 0 && w.now > next && !host.ended) {
          left--; next = w.now + 6000 + r.int(12000); const i = r.int(2), q = m[i], what = r.int(7); log.push(`${['reload', 'cut', 'unplugged', 'frozen', 'other line', 'broken state', 'slow machine'][what]} ${i ? 'guest' : 'host'}@${host.tick}`);
          if (what === 0) { q.refresh(); await w.run(300 + r.int(1500)); void q.lobby.join(code, q.name).catch(() => {}); } else if (what === 1) q.cut(); else if (what === 2) { q.unplugged = true; await w.run(500 + r.int(5000)); q.unplugged = false; } else if (what === 3) q.frozenUntil = w.now + 300 + r.int(6000); else if (what === 4) q.profile = line(); else if (what === 5) { if (q.session) q.session.rb.conf.fighters[r.int(2)].x += 0.01; } else q.fps = [8, 15, 30, 60][r.int(4)];
          play(i);
        }
      }
      await w.run(800); ticks += host.tick; const want = hashState(host.state), night = String(host.night.encode()); out.fights.push({ finish: Finish[host.state.finish], ticks: host.tick, desyncs: last.reduce((x, s) => x + s.rb.stats.desyncs, 0), happened: log.join(', ') });
      if (host.state.finish !== Finish.Disconnect) last.forEach((s, i) => { if (hashState(s.rb.conf) !== want) bad(`${i ? 'guest' : 'host'} ends with another fight, tick ${s.rb.confTick} of ${host.tick} (${log.join(', ')})`); else if (String(s.night.encode()) !== night) bad(`${i ? 'guest' : 'host'} sees another cage (${log.join(', ')})`); });
      if (!log.some((l) => l.startsWith('broken')) && last.some((s) => s.rb.stats.desyncs)) bad(`diverged by itself (${log.join(', ')}) ${host.config.fighters.map((f) => ROSTER[f]?.last)}`);
      const res = m.map((q) => JSON.stringify(q.lobby.view?.lastResult)); if (res[0] !== res[1]) bad(`results differ: ${res.join(' and ')}`);
      if (n > 1) { a.session = b.session = null; a.lobby.requestRematch(); b.lobby.requestRematch(); await w.until(() => m.every((q) => !!q.session), 30000, 'rematch'); }
    }
    a.lobby.leave(); b.lobby.leave(); await w.run(5000); if (w.server.rooms.size) bad('room left behind'); if (slotsInUse()) bad('fighter numbers left behind');
  } catch (e) { bad(`${e instanceof Error ? e.message : e} after ${out.fights.length} fights; errors ${a.errors} | ${b.errors}`); }
  a.kill(); b.kill(); out.cost = (performance.now() - t0) / Math.max(1, ticks); return out;
}
