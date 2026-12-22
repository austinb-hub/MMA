/** Production entry point. Configuration comes from the environment; see docs/NETWORKING.md. */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_TIMING } from './match';
import { startServer } from './start';

const env = process.env, dev = env.HEADKICKED_DEV === '1';
const here = dirname(fileURLToPath(import.meta.url));
const clientDir = env.HEADKICKED_CLIENT_DIR ?? join(here, '../client');
const range = /^(\d+)-(\d+)$/.exec(env.HEADKICKED_UDP_PORTS ?? '');
const server = await startServer({
  port: Number(env.HEADKICKED_SERVER_PORT ?? env.PORT ?? 8080), host: env.HOST,
  clientDir: existsSync(join(clientDir, 'index.html')) ? clientDir : undefined,
  publicUrl: env.HEADKICKED_PUBLIC_URL ?? env.RENDER_EXTERNAL_URL,
  trustProxy: env.TRUST_PROXY === '1',
  ipHeader: env.HEADKICKED_IP_HEADER ?? (env.FLY_APP_NAME ? 'fly-client-ip' : env.RENDER ? 'cf-connecting-ip' : undefined),
  stun: env.HEADKICKED_STUN === undefined ? undefined : env.HEADKICKED_STUN.split(',').filter(Boolean),
  udpPorts: range ? [Number(range[1]), Number(range[2])] : undefined,
  // Development pages stop at breakpoints and render without a GPU: be patient with them.
  game: dev ? { minRoundSeconds: 10, timing: { ...DEFAULT_TIMING, silenceMs: 4000, maxPauses: 1000, graceBudgetMs: 600000 } } : {},
});
console.log(`HEADKICKED server on http://localhost:${server.port} (webrtc ${server.rtc ? 'on' : 'off, WebSocket only'}${dev ? ', dev' : ''})`);
let stopping = false;
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { if (stopping) process.exit(1); stopping = true; void server.stop().then(() => process.exit(0)); });
