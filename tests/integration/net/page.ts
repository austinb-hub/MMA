/** Bundled into a bare page by realBrowser.ts: the real client in a real browser, played by a bot. */
import { NetLobby } from '../../../src/net/lobby';
import { browserEnv } from '../../../src/net/browser';
import type { OnlineSession } from '../../../src/net/session';
import { hashState } from '../../../src/shared/stateCodec';
import { fuzzer } from './bots';

const lobby = new NetLobby(browserEnv(undefined));
let session: OnlineSession | null = null, last: OnlineSession | null = null;
const bot = fuzzer(Math.floor(Math.random() * 1e6));
const seen = { frames: 0, matches: 0, errors: [] as string[], transports: {} as Record<string, number>, phases: {} as Record<string, number>, opponent: {} as Record<string, number>, maxStepMs: 0 };
lobby.on('match', (s) => { session = last = s as OnlineSession; seen.matches++; });
lobby.on('error', (e) => seen.errors.push(e));
const loop = (t: number): void => {
  requestAnimationFrame(loop);
  if (!session) return;
  const t0 = performance.now(); session.update(t, bot); session.view(); session.drainEvents(); seen.maxStepMs = Math.max(seen.maxStepMs, performance.now() - t0);
  const s = session.status; seen.frames++;
  seen.transports[s.transport] = (seen.transports[s.transport] ?? 0) + 1; seen.phases[s.phase!] = (seen.phases[s.phase!] ?? 0) + 1; seen.opponent[s.opponent] = (seen.opponent[s.opponent] ?? 0) + 1;
};
requestAnimationFrame(loop);
Object.assign(window, {
  net: {
    lobby, seen, view: () => lobby.view,
    /** Final or current confirmed state, comparable between pages at the same tick. */
    report: () => last && { tick: last.rb.confTick, hash: hashState(last.rb.conf), stats: { ...last.rb.stats, depth: undefined }, status: { ...last.status }, lead: last.clock.lead, corrections: last.corrections.length, worst: Math.max(0, ...last.corrections) },
    desync: () => { if (session) session.rb.conf.fighters[0].stamina -= 0.1; },
  },
});
