/** What a first visit costs on a given line: bytes by kind, time to a usable title, to the two men on the poster, and from "Fight" to the fight. --mbit=10 --rtt=40 */
import { args, launch, openPage, serve } from '../../tests/e2e/lib.mjs';
const base = await serve(), errors = [], b = await launch(), p = await openPage(b, 'load', errors), mbit = Number(args.mbit ?? 10), cdp = await p.context().newCDPSession(p);
await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: Number(args.rtt ?? 40), downloadThroughput: (mbit * 1e6) / 8, uploadThroughput: 1e6 / 8 });
const seen = new Map(), url = new Map(); let mark = 'title';
cdp.on('Network.responseReceived', (e) => url.set(e.requestId, e.response.url)); cdp.on('Network.loadingFinished', (e) => { const u = url.get(e.requestId) ?? '', k = /\.js/.test(u) ? 'code' : /css|woff/.test(u) ? 'style and type' : /bodies|kit.*bin|kit\.json/.test(u) ? 'bodies' : /webp/.test(u) ? 'textures' : /motion/.test(u) ? 'motion' : 'page', o = seen.get(`${mark}|${k}`) ?? [0, 0]; o[0]++; o[1] += e.encodedDataLength; seen.set(`${mark}|${k}`, o); });
let t0 = Date.now(); const since = () => ((Date.now() - t0) / 1000).toFixed(1);
await p.goto(`${base}/?res=0.2`, { waitUntil: 'commit' }); await p.waitForSelector('.menu .btn'); console.log(`title usable after ${since()} s`);
await p.waitForFunction(() => { const c = document.querySelector('.slab canvas'); if (!c || !c.width) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 200) return true; return false; }, null, { timeout: 120000, polling: 100 }); console.log(`fighters on the poster after ${since()} s`);
await p.waitForLoadState('networkidle'); mark = 'fight'; const button = (t) => p.getByRole('button', { name: t }).first();
await button('Choose fighters').click(); await button('Heavyweight').click(); await p.waitForTimeout(Number(args.dwell ?? 0) * 1000);
t0 = Date.now(); await p.getByRole('button', { name: 'Fight', exact: true }).click(); const steps = []; for (;;) { const s = await p.evaluate(() => { const l = document.querySelector('.loading .pull'); return document.querySelector('.hud') ? 'in' : l ? Number(getComputedStyle(l).getPropertyValue('--len')) : -1; }); if (s === 'in') break; if (steps.at(-1)?.[1] !== s) steps.push([since(), s]); await p.waitForTimeout(40); }
console.log(`fight on screen ${since()} s after pressing start; bar: ${steps.map(([t, v]) => `${v}% at ${t}`).join(', ')}`);
let all = 0; for (const [k, [n, bytes]] of [...seen].sort()) { console.log(`  ${k.replace('|', ': ').padEnd(24)} ${String(n).padStart(3)} files ${(bytes / 1024).toFixed(0).padStart(6)} KB`); all += bytes; } console.log(`  total ${(all / 1048576).toFixed(2)} MB at ${mbit} Mbit/s`);
console.log(errors.length ? errors.join('\n') : 'ok'); await b.close(); process.exit(errors.length ? 1 : 0);
