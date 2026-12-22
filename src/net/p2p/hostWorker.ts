/**
 * The game server, in a worker of the host's own browser. The very code that runs on a real server (src/server/game.ts):
 * rooms, rules, authority. Only the sockets are missing; the page passes messages in and out.
 *
 * A worker, because its clock keeps running at full speed while the page compiles shaders, draws slowly or is hidden.
 */
import { GameServer, type Client } from '../../server/game';
import { DEFAULT_TIMING } from '../../server/match';
import { Pkt } from '../protocol';
import { LOCAL, type FromHost, type ToHost } from './wire';

/** Handicap for sitting next to the server, one way, ms: as far from it as the friend is, up to this. */
const FAIR_MS = 40;

const post = (m: FromHost): void => (self as unknown as { postMessage(m: FromHost): void }).postMessage(m);
const now = (): number => performance.now(), clients = new Map<number, Client>();
let game: GameServer | null = null, timer = 0, dueAt = 0, pageAt = 0;
/** The page speaks sixty times a second in a fight. Quiet for this long means it is busy, and everything the friend sends is stuck in it. */
const PAGE_BUSY_MS = 400;

const loop = (): void => { game!.update(now()); schedule(); };
const schedule = (): void => { const t = now(); dueAt = game!.nextDue(t); clearTimeout(timer); timer = setTimeout(loop, Math.max(0, Math.min(100, dueAt - t))) as unknown as number; };
const wake = (): void => { if (game!.nextDue(now()) < dueAt - 1) schedule(); };
/** Fight packets of the host take as long as his friend's do, or he would see every punch first. */
const fair = (id: number, f: () => void): void => {
  let far = 0; if (id === LOCAL) for (const [i, c] of clients) if (i !== LOCAL) far = Math.max(far, c.ping / 2);
  const wait = Math.min(FAIR_MS, far); if (wait < 2) f(); else setTimeout(f, wait);
};

onmessage = (e: MessageEvent<ToHost>): void => {
  const m = e.data; pageAt = now();
  if (m.k === 'start') {
    // The line to the friend has no worker keeping it warm, so silence is judged more patiently than on a server.
    game = new GameServer({ house: m.code, minRoundSeconds: m.short ? 10 : 60, maxRooms: 2, timing: { ...DEFAULT_TIMING, silenceMs: 2500, ...(m.short ? { maxPauses: 1000, graceBudgetMs: 600000 } : {}) } });
    // While his page is busy the host is not gone: he is here, in this very process. And whatever his friend is sending
    // has to come through that same page, so then the silence is not the friend's either.
    setInterval(() => { const t = now(), busy = t - pageAt > PAGE_BUSY_MS; for (const [id, c] of clients) if (id === LOCAL || busy) c.onBinary(new Uint8Array([Pkt.Alive]), t); }, 250);
    schedule(); return;
  }
  if (!game) return;
  const c = clients.get(m.id);
  if (m.k === 'open') {
    c?.onClose(now()); const id = m.id;
    const made = game.connect({
      ip: String(id), host: '', sendText: (s) => post({ k: 'text', id, s }),
      // The server writes every packet into the same buffer.
      sendFast: (b) => { const copy = b.slice(); fair(id, () => post({ k: 'fast', id, b: copy })); },
      close: () => { post({ k: 'close', id }); queueMicrotask(() => { const x = clients.get(id); if (x === made && made) { clients.delete(id); made.onClose(now()); wake(); } }); },
    }, now());
    if (made) clients.set(id, made);
  } else if (m.k === 'text') c?.onText(m.s, now());
  else if (m.k === 'fast') { const b = m.b; fair(m.id, () => { c?.onBinary(b, now()); wake(); }); }
  else { clients.delete(m.id); c?.onClose(now()); }
  wake();
};
