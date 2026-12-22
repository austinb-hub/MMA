/** `npm run dev`: Vite with hot reload for the page, and the game server restarted whenever its code changes. */
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

const serverPort = process.env.HEADKICKED_SERVER_PORT ?? '8080';
process.env.HEADKICKED_SERVER_PORT = serverPort;
const game = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'watch', '--clear-screen=false', 'src/server/index.ts'], { stdio: 'inherit', env: { ...process.env, HEADKICKED_DEV: '1' } });
const vite = await createServer({ server: { host: process.env.HOST ?? true } });
await vite.listen(); vite.printUrls();
let stopping = false;
const stop = (): void => { if (stopping) return; stopping = true; game.kill('SIGTERM'); void vite.close().finally(() => process.exit(0)); };
game.on('exit', stop); process.on('SIGINT', stop); process.on('SIGTERM', stop);
