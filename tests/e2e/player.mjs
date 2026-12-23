/** What one person does with a keyboard, a pad and a phone. --out=DIR */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/player', errors = [], soft = 'res=0.3&drawms=1500';
mkdirSync(out, { recursive: true });
const b = await launch(), ok = (cond, what) => { console.log(`${cond ? 'pass' : 'FAIL'}  ${what}`); if (!cond) errors.push(what); };
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png`, timeout: 60000 }).catch(() => {});
const S = (p, f) => p.evaluate(`(() => { const s = window.headkicked?.view().curr; return s ? (${f})(s) : null; })()`);
const section = async (name, f) => { try { await f(); } catch (e) { errors.push(`${name}: ${e.message.slice(0, 500)}`); console.log(`FAIL  ${name} stopped`); } };
const size = { width: 900, height: 540 };

await section('touch', async () => {
  const p = await openPage(b, 'touch', errors, { width: 390, height: 844 }, { hasTouch: true, isMobile: true });
  await p.goto(base); await p.waitForTimeout(600);
  ok((await p.innerText('body')).includes('You need a keyboard or a gamepad'), 'a phone is told plainly that it needs a keyboard or gamepad'); await shot(p, 'touch'); await p.context().close();
});
await section('keyboard', async () => {
  const p = await openPage(b, 'keyboard', errors, size);
  // Count GPU contexts that are still alive.
  await p.addInitScript(() => { const o = HTMLCanvasElement.prototype.getContext, live = (window.__gl = new Set()); HTMLCanvasElement.prototype.getContext = function (k, ...r) { const c = o.call(this, k, ...r); if (c && /webgl/.test(k)) { live.add(c); this.addEventListener('webglcontextlost', () => live.delete(c)); } return c; }; });
  await p.goto(`${base}/?cpu=0,1&level=0&secs=20&rounds=1&${soft}`); await p.waitForSelector('.hud', { state: 'attached', timeout: 90000 });
  const gap = '(s) => Math.hypot(s.fighters[0].x - s.fighters[1].x, s.fighters[0].z - s.fighters[1].z)';
  const d0 = await S(p, gap); await p.keyboard.down('KeyD'); await p.waitForTimeout(700); await p.keyboard.up('KeyD'); const d1 = await S(p, gap);
  ok(d1 < d0 - 0.2, `holding D closes the distance (${d0.toFixed(2)} to ${d1.toFixed(2)} m)`);
  const thrown = () => S(p, '(s) => s.fighters[0].stats.thrown'); let n0 = await thrown();
  await p.waitForTimeout(400); n0 = await thrown(); const at0 = await S(p, '(s) => s.tick'); await p.keyboard.press('KeyJ', { delay: 0 });
  // 0.7 s on the fight's own clock (42 ticks): without a graphics card the first picture can stop the page, and the clock with it, for a second.
  const jab = await p.waitForFunction(([n, t]) => { const s = window.headkicked?.view().curr; return s && (s.fighters[0].stats.thrown > n ? 'thrown' : s.tick > t + 42 ? 'nothing' : false); }, [n0, at0], { timeout: 20000, polling: 30 }).then((h) => h.jsonValue()); ok(jab === 'thrown', 'a zero-length tap still throws a jab');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); const t0 = await S(p, '(s) => s.tick'); await p.waitForTimeout(700); ok((await S(p, '(s) => s.tick')) === t0, 'Esc pauses the fight'); await shot(p, 'paused');
  await p.getByRole('button', { name: 'Controls' }).click(); await p.waitForTimeout(200); ok(await p.locator('.moves').count() === 1, 'controls open from the pause menu'); const onTop = () => p.evaluate(() => { const s = document.querySelector('.fight > .screen'), ground = s.querySelector('.mat'); let bad = 0; for (let x = 0.05; x < 1; x += 0.1) for (let y = 0.05; y < 1; y += 0.1) { const all = document.elementsFromPoint(innerWidth * x, innerHeight * y), g = all.findIndex((e) => ground.contains(e)), under = all.findIndex((e) => !s.contains(e)); if (g < 0 || g > under) bad++; } return bad; }); ok((await onTop()) === 0, 'and hide the fight and the menu behind them'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(await p.getByRole('button', { name: 'Resume' }).count() === 1, 'Esc goes back to the pause menu'); await p.keyboard.press('Escape'); await p.waitForTimeout(600); ok((await S(p, '(s) => s.tick')) > t0, 'Esc again resumes');
  const heap = () => p.evaluate(() => { window.gc?.(); return Math.round(performance.memory.usedJSHeapSize / 1e6); }), heaps = [], gls = [];
  for (let k = 0; k < 4; k++) {
    await p.waitForSelector('.results', { timeout: 120000 }); heaps.push(await heap()); gls.push(await p.evaluate(() => window.__gl.size));
    if (k === 0) await shot(p, 'results');
    if (k < 3) { await p.keyboard.press('Enter'); await p.waitForSelector('.hud', { state: 'attached', timeout: 60000 }); ok((await S(p, '(s) => s.finish')) === 0, `rematch ${k + 1} starts clean`); }
  }
  console.log(`      heap MB ${heaps.join(' ')}, GPU contexts ${gls.join(' ')}`);
  ok(Math.max(...gls) <= 1, 'rematches never hold more than one GPU context'); ok(heaps[3] < heaps[0] * 1.5 + 30, 'memory stays level over rematches');
  await p.getByRole('button', { name: 'Main menu' }).click(); await p.waitForTimeout(1500); ok(await p.evaluate(() => window.__gl.size) <= 1, 'the fight gives the GPU back on the way to the menu');
  await p.context().close();
});
await section('rebinding', async () => {
  const p = await openPage(b, 'rebinding', errors, size);
  await p.goto(`${base}/?${soft}`); await p.getByRole('button', { name: 'Controls' }).click(); await p.getByRole('button', { name: 'Change keys' }).click();
  await p.locator('[data-action="leadPunch"]').click(); await p.keyboard.press('KeyK'); await p.waitForTimeout(150);
  ok((await p.innerText('[role=status]')).includes('Rear punch needs a new key'), 'taking a key from another action says so');
  await p.locator('[data-action="rearPunch"]').click(); await p.keyboard.press('Tab'); ok((await p.innerText('[role=status]')).includes('used by the browser'), 'reserved keys are refused with a reason'); await p.keyboard.press('KeyN'); await p.waitForTimeout(100);
  await p.reload(); await p.getByRole('button', { name: 'Controls' }).click(); await p.getByRole('button', { name: 'Change keys' }).click();
  ok((await p.innerText('[data-action="leadPunch"]')).includes('K') && (await p.innerText('[data-action="rearPunch"]')).includes('N'), 'bindings survive a reload'); await p.context().close();
});
await section('gamepad', async () => {
  const p = await openPage(b, 'gamepad', errors, size);
  await p.addInitScript(() => { const pad = { connected: true, id: 'test pad', index: 0, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) }; window.__pad = pad; navigator.getGamepads = () => [pad]; });
  const set = (i, on) => p.evaluate(([k, v]) => { const x = window.__pad.buttons[k]; x.pressed = v; x.value = v ? 1 : 0; window.__pad.timestamp++; }, [i, on]);
  const press = async (i, ms = 90) => { await set(i, true); await p.waitForTimeout(ms); await set(i, false); await p.waitForTimeout(120); };
  await p.goto(`${base}/?${soft}`); await p.waitForTimeout(500); await press(13); await press(13); await press(13); await press(0); await p.waitForTimeout(200); ok((await p.innerText('h1')) === 'Learn to fight', 'd-pad and A walk the menu'); await press(1); await p.waitForTimeout(200); ok(await p.locator('.title').count() === 1, 'B goes back');
  await p.goto(`${base}/?cpu=0,1&level=0&secs=60&rounds=1&${soft}`); await p.waitForSelector('.hud', { state: 'attached', timeout: 90000 });
  const x0 = await S(p, '(s) => s.fighters[0].z'); await p.evaluate(() => { window.__pad.axes[0] = 1; }); await p.waitForTimeout(600); await p.evaluate(() => { window.__pad.axes[0] = 0; }); ok((await S(p, '(s) => s.fighters[0].z')) > x0 + 0.15, 'the left stick walks him forward');
  await p.waitForTimeout(400); const n = await S(p, '(s) => s.fighters[0].stats.thrown'); await press(2); await p.waitForTimeout(500); ok((await S(p, '(s) => s.fighters[0].stats.thrown')) > n, 'X throws a punch');
  await p.waitForTimeout(700); await p.evaluate(() => { window.__pad.axes[3] = -1; }); let head = 0; for (let k = 0; k < 12; k++) { head ||= await S(p, '(s) => s.fighters[0].headMove'); await p.waitForTimeout(25); } await p.evaluate(() => { window.__pad.axes[3] = 0; }); ok(head > 0, 'the right stick moves the head');
  await press(9); await p.waitForTimeout(250); ok(await p.locator('.overlay').count() === 1, 'Start pauses'); await p.context().close();
});
await section('lesson', async () => {
  const p = await openPage(b, 'lesson', errors, size);
  await p.goto(`${base}/?${soft}`); await p.getByRole('button', { name: 'Learn to fight' }).click(); await p.waitForSelector('.lessonlist'); await p.keyboard.press('Enter'); await p.waitForSelector('.lesson', { timeout: 90000 });
  const at = async () => Number((await p.innerText('.lesson .num')).match(/Step (\d+)/)?.[1] ?? 0);
  await shot(p, 'lesson'); await p.keyboard.down('KeyD'); await p.waitForFunction(() => document.querySelector('.lesson .num')?.textContent.includes('Step 2'), null, { timeout: 15000 }); await p.keyboard.up('KeyD'); ok((await at()) === 2, 'walking in completes step 1');
  for (let k = 0; k < 12 && (await at()) < 3; k++) { await p.keyboard.press('KeyJ', { delay: 40 }); await p.waitForTimeout(600); } ok((await at()) === 3, 'three jabs complete step 2'); await shot(p, 'lesson-3');
  await p.context().close();
});
await section('open gym', async () => {
  const p = await openPage(b, 'gym', errors, size);
  await p.goto(`${base}/?${soft}`); await p.getByRole('button', { name: 'Open gym' }).click(); await p.getByRole('button', { name: 'Fight', exact: true }).click(); await p.waitForSelector('.gymbox', { timeout: 90000 });
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); await shot(p, 'gym-menu'); await p.getByRole('button', { name: 'Half guard' }).click(); await p.getByRole('button', { name: 'Resume' }).click();
  await p.waitForSelector('.hint', { timeout: 10000 }); ok((await p.locator('.hint').count()) >= 3, 'the gym starts from a chosen position and shows what can be done there'); await p.waitForTimeout(2000); await shot(p, 'gym-half-guard');
  await p.keyboard.press('Escape'); await p.getByRole('button', { name: 'Leave the gym' }).click(); await p.waitForTimeout(300); ok(await p.locator('.title').count() === 1, 'leaving the gym goes to the main menu'); await p.context().close();
});
await b.close();
console.log(errors.length ? `\n${errors.join('\n')}` : 'ok'); process.exit(errors.length ? 1 : 0);
