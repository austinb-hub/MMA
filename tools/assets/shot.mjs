/**
 * Real-renderer screenshots. Always through the lock:  tools/browser-lock.sh node tools/assets/shot.mjs plan.mjs [--w 960 --h 540] [--sheet out.png --cols 4]
 * plan.mjs default-exports async (shot, lab) => {}: lab(name, ...args) calls the page half (tools/assets/lab/lab.ts), shot(name) saves <name>.png in --out, /tmp/shots if left out.
 */
import { createServer } from 'vite'; import { chromium } from 'playwright-core'; import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path';
const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, w = +opt('w', 960), h = +opt('h', 540), sheet = opt('sheet', ''), out = opt('out', '/tmp/shots'), cols = +opt('cols', 4);
const srv = await createServer({ root: process.cwd(), logLevel: 'silent', server: { port: 5131, strictPort: false, hmr: false, watch: null }, optimizeDeps: { include: ['three', 'three/addons/utils/BufferGeometryUtils.js'] } }); await srv.listen(); const port = srv.httpServer.address().port;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let code = 0;
try {
  const p = await b.newPage({ viewport: { width: w, height: h } }); const seen = new Set(); p.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/ReadPixels|favicon|404/.test(t) && !seen.has(t.slice(0, 80))) { seen.add(t.slice(0, 80)); console.log('[page]', t.slice(0, 900)); } }); p.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 800)));
  await p.goto(`http://localhost:${port}/tools/assets/lab/index.html?w=${w}&h=${h}`); await p.waitForFunction('window.ready', null, { timeout: 60000 }); mkdirSync(out, { recursive: true }); const files = [];
  const lab = (n, ...args) => p.evaluate(([n, args]) => window.lab[n](...args), [n, args]), shot = async (n) => { const f = `${out}/${n}.png`; await p.screenshot({ timeout: 240000, path: f, clip: { x: 0, y: 0, width: w, height: h } }); files.push(f); };
  await (await import(pathToFileURL(resolve(a[0])).href)).default(shot, lab, p);
  if (sheet && files.length) { const rows = Math.ceil(files.length / cols), html = `<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px)">${files.map((f) => `<img src="data:image/png;base64,${readFileSync(f).toString('base64')}" style="display:block">`).join('')}`; const q = await b.newPage({ viewport: { width: w * cols, height: h * rows } }); await q.setContent(html); await q.screenshot({ path: sheet }); }
} catch (e) { console.error(e); code = 1; } finally { await b.close(); await srv.close(); } void writeFileSync; process.exit(code);
