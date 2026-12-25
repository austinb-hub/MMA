/**
 * Every browser script against one build. One at a time, because the build machine has 2 cores and 8 GB for everybody:
 * two browsers there ran it out of memory. On a bigger machine --jobs=3 is quicker; each script has its own server and
 * browser, so they do not disturb one another. --only=lessons,sizes
 */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { args, buildGame } from './lib.mjs';
const here = dirname(fileURLToPath(import.meta.url)), names = (args.only ?? 'engines,site,versions,creator,creator-online,creator-keys,pad,local,online,lessons,player,robust,dropout,net,cpu-fight,sizes,tour,host,units,bodies,duo').split(','), t0 = Date.now(), secs = (t) => ((Date.now() - t) / 1000).toFixed(0);
buildGame(); console.log(`built (${secs(t0)} s)`);
/** The two-screen comparison only fails when it is told to be strict; a brawl with a reload in it touches everything it compares. */
const ARGS = { duo: ['--strict', '--brawl', '--rtt=80', '--fps=30:144', '--seed=1,4', '--refresh=200', '--fighters=0,2'] };
const failed = [], queue = [...names];
const next = async () => {
  for (let n = queue.shift(); n; n = queue.shift()) {
    const t = Date.now(); let text = '';
    const code = await new Promise((ok) => { const c = spawn(process.execPath, [join(here, `${n}.mjs`), ...(ARGS[n] ?? [])], { stdio: ['ignore', 'pipe', 'pipe'] }); c.stdout.on('data', (d) => { text += d; }); c.stderr.on('data', (d) => { text += d; }); c.on('exit', ok); });
    console.log(`\n== ${n}: ${code ? 'FAILED' : 'ok'} (${secs(t)} s)\n${text.trim()}`); if (code) failed.push(n);
  }
};
await Promise.all(Array.from({ length: Number(args.jobs ?? 1) }, next));
console.log(`\n${failed.length ? `failed: ${failed.join(', ')}` : 'all passed'} in ${secs(t0)} s`); process.exit(failed.length ? 1 : 0);
