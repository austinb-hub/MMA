// usage: tools/browser-lock.sh node tools/audio-check/run.mjs [spectrogram.png]
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
const js = (await build({ entryPoints: ['tools/audio-check/page.ts'], bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
const b = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
try {
  const p = await b.newPage({ viewport: { width: 1270, height: 400 } }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await p.setContent('<body style="margin:0;background:#000"></body>'); await p.addScriptTag({ content: js });
  const r = await p.evaluate(() => window.check()); console.table(r.sounds); console.log(r.live);
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
} finally { await b.close(); }
