/**
 * What catching up with the server costs in the real page, with the renderer attached: CPU profile of both players during an online
 * fight over a slow link. --rtt=250 --secs=20 --drawms=400
 */
import { args, launch, openPage, serve } from './lib.mjs';
import { proxy } from './proxy.mjs';
const rtt = Number(args.rtt ?? 250), errors = [], game = await serve(), P = await proxy(game, { delay: rtt, jitter: rtt / 40 }), b = await launch(), size = { width: 640, height: 360 };
const A = await openPage(b, 'host', errors, size), B = await openPage(b, 'guest', errors, size), res = `res=0.3&drawms=${args.drawms ?? 400}&rtc=0`, button = (p, t) => p.getByRole('button', { name: t }).first();
await A.goto(`${P.url}/?${res}&secs=300&rounds=1`); await button(A, 'Play a friend').click(); await A.getByLabel('Your name').fill('Marit'); await A.keyboard.press('Enter'); await A.waitForSelector('.roomcode', { timeout: 20000 });
await B.goto(`${P.url}/?${res}&room=${await A.locator('.roomcode').innerText()}`); await B.getByLabel('Your name').fill('Jonas'); await B.getByLabel('Your name').press('Enter');
await Promise.all([A, B].map((p) => p.waitForSelector('.select', { timeout: 20000 }))); await A.waitForTimeout(800); await button(A, 'Lock in').click(); await button(B, 'Lock in').click();
await Promise.all([A, B].map((p) => p.waitForSelector('.tape', { timeout: 20000 }))); await button(A, 'Accept the fight').click(); await button(B, 'Accept the fight').click();
await Promise.all([A, B].map((p) => p.waitForSelector('.hud', { state: 'attached', timeout: 120000 }))).catch(async (e) => { console.log(errors.join('\n'), await A.locator('body').innerText(), '\n--\n', await B.locator('body').innerText()); await A.screenshot({ path: '/tmp/net-cost-A.png' }).catch(() => {}); throw e; });
for (let i = 0; i < 120 && !(await A.locator('.bug:not(.away)').count()); i++) { await A.keyboard.press('KeyJ'); await B.keyboard.press('KeyJ'); await A.waitForTimeout(250); }
let stop = false; const keys = ['KeyJ', 'KeyD', 'KeyK', 'KeyA', 'KeyI', 'KeyU', 'KeyH'];
const play = async (p, n) => { while (!stop) { await p.keyboard.press(keys[(n += 3) % keys.length], { delay: 60 + (n % 5) * 30 }); await p.waitForTimeout(40); } };
const playing = [play(A, 0), play(B, 1)];
const profile = async (p) => { const c = await p.context().newCDPSession(p); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 250 }); await c.send('Profiler.start'); await p.waitForTimeout(Number(args.secs ?? 20) * 1000); return (await c.send('Profiler.stop')).profile; };
const got = await Promise.all([A, B].map(profile)); stop = true; await Promise.all(playing).catch(() => {});
for (const [who, pr] of [['host', got[0]], ['guest', got[1]]]) {
  const parent = new Map(), node = new Map(); for (const n of pr.nodes) { node.set(n.id, n); for (const c of n.children ?? []) parent.set(c, n.id); }
  const under = (id, name) => { for (let n = id; n !== undefined; n = parent.get(n)) if (node.get(n).callFrame.functionName === name) return true; return false; };
  const line = (label, name) => {
    const memo = new Map(), calls = []; let now = 0, total = 0;
    pr.samples.forEach((id, i) => { if (!memo.has(id)) memo.set(id, under(id, name)); const d = Math.max(0, pr.timeDeltas[i + 1] ?? 0) / 1000; if (memo.get(id)) { now += d; total += d; } else if (now) { calls.push(now); now = 0; } });
    calls.sort((x, y) => x - y); const at = (q) => (calls[Math.min(calls.length - 1, Math.floor(calls.length * q))] ?? 0).toFixed(2);
    console.log(`${who}, ${rtt} ms: ${label}: ${((100 * total) / ((pr.endTime - pr.startTime) / 1000)).toFixed(1)}% of the time, runs p50 ${at(0.5)} p95 ${at(0.95)} p99 ${at(0.99)} max ${at(1)} ms (${calls.length})`);
  };
  const self = new Map(); pr.samples.forEach((id, i) => { if (under(id, 'reconcile')) { const n = node.get(id).callFrame.functionName || '(anonymous)'; self.set(n, (self.get(n) ?? 0) + (pr.timeDeltas[i + 1] ?? 0) / 1000); } });
  console.log(`  inside reconcile: ${[...self].sort((x, y) => y[1] - x[1]).slice(0, 12).map(([n, t]) => `${n} ${t.toFixed(0)} ms`).join(', ')}`);
  line('rebuilding the prediction (reconcile)', 'reconcile'); line('one tick of the fight (stepMatch side: advance)', 'advance'); line('animation (MatchAnim.update and mesh)', 'frame');
}
console.log(errors.length ? errors.join('\n') : 'ok'); P.close(); await b.close(); process.exit(errors.length ? 1 : 0);
