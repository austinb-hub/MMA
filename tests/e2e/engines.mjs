/** Do a browser and Node compute the same fight, whoever is in it? Ten fights between the most unequal men the creator allows, compared every five seconds. */
import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './lib.mjs';
const entry = join(dirname(fileURLToPath(import.meta.url)), 'enginesJob.ts'), make = async (format) => (await build({ entryPoints: [entry], bundle: true, write: false, format, globalName: 'job', platform: 'neutral', target: 'es2022', logLevel: 'error' })).outputFiles[0].text;
const here = (await import(`data:text/javascript;base64,${Buffer.from(await make('esm')).toString('base64')}`)).hashes(), browser = await launch();
try {
  const page = await browser.newPage(); await page.addScriptTag({ content: `${await make('iife')}; window.job = job;` }); const there = await page.evaluate(() => window.job.hashes());
  let bad = 0; here.forEach((h, i) => { const same = h === there[i]; if (!same) bad++; console.log(`${same ? 'same     ' : 'DIFFERENT'} ${h}${same ? '' : ` | browser ${there[i]}`}`); }); process.exitCode = bad ? 1 : 0; console.log(bad ? `${bad} differ` : 'Node and the browser agree');
} finally { await browser.close(); }
