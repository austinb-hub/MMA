/**
 * Runs heavy, independent jobs (whole fights, mostly) as they would run in the game: compiled into one file, on every
 * core. Inside the test runner each call from one module to another goes through a lookup, which makes a fight cost
 * several times what it does for a player. Nothing about what is tested changes, only how long it takes.
 */
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { availableParallelism, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';

/** Same depth below the project as src/render/body, so code that finds assets from its own address still does. */
const CACHE = resolve('node_modules/.cache/bundled');
async function compile(entry: string): Promise<string> {
  const { outputFiles } = await build({
    stdin: { contents: `import { parentPort } from 'node:worker_threads'; import { run } from ${JSON.stringify(resolve(entry))};\nparentPort.on('message', async ({ i, job }) => { try { parentPort.postMessage({ i, out: await run(job) }); } catch (e) { parentPort.postMessage({ i, error: e?.stack ?? String(e) }); } });`, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', target: 'node20', write: false, logLevel: 'error', sourcemap: 'inline',
  });
  const text = outputFiles[0].text, file = join(CACHE, `${createHash('sha1').update(text).digest('hex').slice(0, 16)}.mjs`);
  if (!existsSync(file)) { mkdirSync(CACHE, { recursive: true }); const tmp = `${file}.${process.pid}`; writeFileSync(tmp, text); renameSync(tmp, file); }
  return file;
}
/**
 * How many fights at once. The runner already uses a process per test file, so this stays small whatever the machine:
 * at most three, and no more than one for every 2 GB, which leaves a 4 GB laptop two. A worker may not grow past its share.
 */
const memory = Math.min(totalmem(), process.constrainedMemory?.() || Infinity);
const WORKERS = Math.max(1, Math.min(3, availableParallelism(), Math.round(memory / 2 ** 31))), HEAP_MB = 384;
/** `entry` is a module exporting `run(job)`. Results come back in the order of `jobs`. */
export async function runBundled<J, R>(entry: string, jobs: readonly J[]): Promise<R[]> {
  const file = await compile(entry), out = new Array<R>(jobs.length); let next = 0;
  const one = (): Promise<void> => new Promise((ok, bad) => {
    const w = new Worker(file, { resourceLimits: { maxOldGenerationSizeMb: HEAP_MB } }), feed = (): void => { if (next >= jobs.length) { ok(); void w.terminate(); return; } const i = next++; w.postMessage({ i, job: jobs[i] }); };
    w.on('message', (m: { i: number; out: R; error?: string }) => { if (m.error) { bad(new Error(`job ${JSON.stringify(jobs[m.i])}: ${m.error}`)); void w.terminate(); return; } out[m.i] = m.out; feed(); }); w.on('error', bad); feed();
  });
  await Promise.all(Array.from({ length: Math.min(jobs.length, WORKERS) }, one));
  return out;
}
