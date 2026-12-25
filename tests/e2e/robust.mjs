/**
 * The bad days: the graphics driver takes the picture away, files do not arrive, there is no WebGL 2, the player looks
 * at another window, and an evening of changing fighters. --out=DIR --only=context,files
 */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/robust', errors = [], soft = 'res=0.2&drawms=1200', only = args.only?.split(',');
mkdirSync(out, { recursive: true });
const b = await launch(), ok = (cond, what) => { console.log(`${cond ? 'pass' : 'FAIL'}  ${what}`); if (!cond) errors.push(what); };
const tick = (p) => p.evaluate(() => window.headkicked?.view().curr.tick ?? -1), shot = (p, n) => p.screenshot({ path: `${out}/${n}.png`, timeout: 60000 }).catch(() => {});
const section = async (name, f) => { if (only && !only.includes(name)) return; const p = await openPage(b, name, name === 'files' || name === 'nogl' ? [] : errors, { width: 900, height: 540 }); try { await f(p); } catch (e) { errors.push(`${name}: ${e.message.slice(0, 400)}`); console.log(`FAIL  ${name} stopped`); await shot(p, `${name}-stuck`); } await p.context().close(); };
/** Every WebGL context the page ever made and has not lost. */
const count = (p) => p.addInitScript(() => { const o = HTMLCanvasElement.prototype.getContext, live = (window.__gl = new Set()); HTMLCanvasElement.prototype.getContext = function (k, ...r) { const c = o.call(this, k, ...r); if (c && /webgl/.test(k) && !live.has(c) && !c.isContextLost()) { live.add(c); this.addEventListener('webglcontextlost', () => live.delete(c)); } return c; }; });
const lose = (p, sel) => p.evaluate((q) => document.querySelector(q).getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(), sel);
const inFight = (p, q = 'cpu=0,1&level=0') => p.goto(`${base}/?${q}&${soft}`).then(() => p.waitForSelector('.hud', { state: 'attached', timeout: 120000 }));

await section('context', async (p) => {
  await count(p); await inFight(p); await p.waitForTimeout(1500); const t0 = await tick(p);
  await lose(p, '.cage > canvas:not(.ghost)'); await p.waitForSelector('.linkdown:not([hidden])', { timeout: 3000 }); ok((await p.innerText('.linkdown:not([hidden])')).includes('Bringing back a lighter one'), 'losing the graphics context says so'); ok(await p.getByRole('button', { name: 'Copy report' }).count() === 1, 'and offers a report'); await shot(p, 'context-lost'); const held = await tick(p); await p.waitForTimeout(150); ok((await tick(p)) - held < 3, 'a fight against the CPU waits meanwhile');
  await p.waitForFunction(() => document.querySelector('.cage > canvas:not(.ghost)')?.style.visibility !== 'hidden' && [...document.querySelectorAll('.linkdown')].every((e) => e.hidden), null, { timeout: 60000 }); await p.waitForTimeout(1500);
  ok((await tick(p)) > t0 + 20, 'the picture comes back and the fight goes on'); ok(await p.evaluate(() => window.__gl.size) === 2, 'one graphics context alive afterwards, and the one that watches it'); await shot(p, 'context-back'); const rep = await p.evaluate(() => JSON.parse(localStorage.getItem('headkicked.report.v1')).join('\n')); ok(/PICTURE LOST level=\w+ after=.* other=alive/.test(rep) && /asked for a new picture ok=true/.test(rep), 'the report says what happened'); if (args.v) console.log(rep);
  await p.keyboard.press('KeyJ', { delay: 60 }); await p.waitForTimeout(700); ok(await p.evaluate(() => window.headkicked.view().curr.fighters[0].stats.thrown) > 0, 'and still listens to the keys');
});
await section('menu', async (p) => {
  await count(p); await p.goto(`${base}/?${soft}`); await p.getByRole('button', { name: 'Play CPU' }).click(); await p.waitForSelector('.cage.live', { timeout: 60000 }); await p.waitForTimeout(2500);
  await lose(p, '.cage > canvas:not(.ghost)'); await p.waitForFunction(() => { const c = document.querySelector('.cage.live > canvas:not(.ghost)'); return c && !c.getContext('webgl2')?.isContextLost() && window.__gl.size === 1; }, null, { timeout: 30000 }); ok(true, 'the cage behind the menus comes back as well');
});
await section('crash', async (p) => {
  // A driver that goes down as soon as the first real picture is asked of it, at every level but the lightest.
  await p.addInitScript(() => { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, a) { const c = o.call(this, k, a); if (c && k === 'webgl2' && a?.powerPreference === 'high-performance') { const d = c.linkProgram.bind(c); let n = 0; c.linkProgram = (x) => { d(x); if (++n === 3) c.getExtension('WEBGL_lose_context').loseContext(); }; } return c; };
    const q = WebGL2RenderingContext.prototype.getParameter; WebGL2RenderingContext.prototype.getParameter = function (x) { return x === 37446 ? 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11)' : q.call(this, x); }; });
  await p.goto(`${base}/?${soft}`); await p.waitForTimeout(3000); await p.getByRole('button', { name: 'Play CPU' }).click(); await p.getByRole('button', { name: 'Fight', exact: true }).click(); await p.waitForSelector('.hud', { state: 'attached', timeout: 120000 }); ok(await p.evaluate(() => window.headkickedStage().quality) === 'lite', 'a driver that crashes on the ordinary picture gets the lightest one, without a word to the player');
  await p.reload(); await p.getByRole('button', { name: 'Play CPU' }).click(); await p.getByRole('button', { name: 'Fight', exact: true }).click(); await p.waitForSelector('.hud', { state: 'attached', timeout: 120000 }); ok(await p.evaluate(() => window.headkickedStage().quality) === 'lite', 'and is not asked again the next time');
});
await section('culprit', async (p) => {
  // A driver that falls over on one thing only: many copies at once, which is how the crowd is drawn.
  await p.addInitScript(() => { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, a) { const c = o.call(this, k, a); if (c && k === 'webgl2') { const d = c.drawElementsInstanced.bind(c); c.drawElementsInstanced = (m, n, t, f, i) => { d(m, n, t, f, i); if (i > 500) c.getExtension('WEBGL_lose_context')?.loseContext(); }; } return c; }; });
  await p.goto(`${base}/?${soft}`); await p.getByRole('button', { name: 'Play CPU' }).click(); await p.getByRole('button', { name: 'Fight', exact: true }).click(); await p.waitForSelector('.hud', { state: 'attached', timeout: 60000 }); await p.waitForTimeout(9000);
  const rep = await p.evaluate(() => JSON.parse(localStorage.getItem('headkicked.report.v1')).join('\n')); if (args.v) console.log(rep); ok(/DRIVER STOPPED AT thing=crowd vital=false/.test(rep) && /DRIVER STOPPED AT thing=strands vital=false/.test(rep), 'the things a driver cannot draw are found by name'); ok(!/PICTURE LOST/.test(rep) && /first pictures checked/.test(rep), 'and left out, and the fight goes on without it'); await shot(p, 'culprit');
});
await section('portraits', async (p) => {
  // A driver that stops when a picture is copied out of the 3D canvas.
  await p.addInitScript(() => { const d = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (s, ...r) { d.call(this, s, ...r); if (s instanceof HTMLCanvasElement && s.getAttribute('aria-label') === 'The fight') s.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); }; });
  await p.goto(`${base}/?res=0.2`); await p.waitForTimeout(500); await p.getByRole('button', { name: 'Play CPU' }).click(); await p.getByRole('button', { name: 'Fight', exact: true }).click(); await p.waitForSelector('.hud', { state: 'attached', timeout: 60000 }); await p.waitForFunction(() => /held up/.test(localStorage.getItem('headkicked.report.v1')), null, { timeout: 40000 }); if (args.v) console.log(await p.evaluate(() => JSON.parse(localStorage.getItem('headkicked.report.v1')).join('\n')));
  ok(/DRIVER STOPPED AT thing=portraits/.test(await p.evaluate(() => localStorage.getItem('headkicked.report.v1'))), 'a copy that stops the driver is found and left out as well, and the fight goes on');
});
await section('files', async (p) => {
  let fails = 2, dead = false, asked = 0; await p.route(/assets\/(bodies|kit|skin|motion|creator|people|contact)\//, (r) => { asked++; return dead || fails-- > 0 ? r.abort() : r.continue(); });
  await inFight(p); ok(fails < 0 && asked > 2, 'two dropped requests are asked for again without a word');
  dead = true; await p.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); }); await p.goto(`${base}/?cpu=4,5&level=0&${soft}`); await p.waitForFunction(() => document.body.innerText.includes('did not load'), null, { timeout: 60000, polling: 300 }); ok((await p.innerText('.page')).includes('did not load'), 'with nothing arriving at all the page says so'); await shot(p, 'files-failed');
  dead = false; await p.getByRole('button', { name: 'Try again' }).click(); await p.waitForSelector('.hud', { state: 'attached', timeout: 120000 }); ok(true, 'Try again works once the line is back');
});
await section('nogl', async (p) => {
  await p.addInitScript(() => { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...r) { return /webgl/.test(k) && !window.__on ? null : o.call(this, k, ...r); }; });
  await p.goto(`${base}/?${soft}`); await p.waitForTimeout(1200); ok(await p.locator('.title .btn').count() > 3, 'without WebGL 2 the menus still work');
  await p.goto(`${base}/?cpu=0,1&${soft}`); await p.waitForSelector('.steps', { timeout: 30000 }); ok((await p.innerText('.screen:not(.going)')).includes('chrome://settings/system'), 'and starting a fight says what to do'); await shot(p, 'nogl');
  await p.evaluate(() => { window.__on = true; }); await p.waitForSelector('.hud', { state: 'attached', timeout: 60000 }); ok(true, 'the fight starts by itself once the browser draws again');
});
await section('away', async (p) => {
  await inFight(p); await p.waitForTimeout(800); await p.keyboard.down('KeyD'); await p.evaluate(() => window.dispatchEvent(new Event('blur'))); await p.waitForTimeout(150); ok(await p.locator('.overlay').count() === 1, 'switching windows pauses a fight against the CPU'); const t = await tick(p); await p.waitForTimeout(500); ok((await tick(p)) === t, 'time stands still');
  await p.keyboard.up('KeyD'); await p.evaluate(() => window.dispatchEvent(new Event('blur'))); ok(await p.locator('.overlay').count() === 1, 'a second switch does not stack a second menu');
  await p.getByRole('button', { name: 'Settings' }).click(); await p.getByRole('button', { name: 'Off' }).last().click(); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(700); ok(await p.locator('.hint').count() === 0, 'hints turned off in the pause menu are gone at once'); ok((await tick(p)) > t, 'and Esc resumes');
});
await section('evening', async (p) => {
  // waitForSelector hands back the element and so keeps it alive: that would measure this script, not the game.
  const there = (q) => p.waitForFunction((x) => !!document.querySelector(x), q, { timeout: 120000 }).then((h) => h.dispose());
  await count(p); const rounds = Number(args.fights ?? 14), heap = async () => { const c = await p.context().newCDPSession(p); await c.send('HeapProfiler.collectGarbage'); await c.send('HeapProfiler.collectGarbage'); const { usedSize } = await c.send('Runtime.getHeapUsage'), d = await c.send('Memory.getDOMCounters'); await c.detach(); return { mb: usedSize / 1e6, nodes: d.nodes, listeners: d.jsEventListeners }; }, seen = [];
  await p.goto(`${base}/?${soft}`);
  for (let k = 0; k < rounds; k++) {
    await p.getByRole('button', { name: 'Play CPU' }).click(); if (k & 1) await p.getByRole('button', { name: 'Heavyweight', exact: true }).click();
    await p.locator('.roll.blue .men .man').nth(k % 4).click(); await p.locator('.roll.red .men .man').nth(k % 4 ? 0 : 1).click(); await p.getByRole('button', { name: 'Fight', exact: true }).click();
    await there('.hud'); await p.waitForTimeout(900); await p.keyboard.press('Escape'); await p.getByRole('button', { name: 'Leave the fight' }).click(); await there('.title'); await p.waitForTimeout(400);
    const h = await heap(); seen.push({ ...h, gl: await p.evaluate(() => window.__gl.size) });
  }
  console.log(`      after each of ${rounds} fights with other fighters: heap MB ${seen.map((x) => x.mb.toFixed(0)).join(' ')}; page nodes ${seen.map((x) => x.nodes).join(' ')}; listeners ${seen.map((x) => x.listeners).join(' ')}; GPU contexts ${seen.map((x) => x.gl).join(' ')}`);
  const a = seen[Math.min(7, seen.length - 1)], z = seen.at(-1); ok(Math.max(...seen.map((x) => x.gl)) <= 1, 'never more than one GPU context'); ok(z.nodes < a.nodes * 1.2 + 50 && z.listeners < a.listeners * 1.2 + 10, 'page nodes and listeners stay level'); ok(z.mb < a.mb + 1.5, 'and so does memory, once every fighter has been seen');
});
await b.close(); console.log(errors.length ? `\n${errors.join('\n')}` : 'ok'); process.exit(errors.length ? 1 : 0);
