/**
 * All six lessons, start to finish, by someone who only does what the screen says: it reads the key caps in the lesson
 * box and, in a submission, the lit keys and the instruction on the display, and presses real keys. The one thing it
 * takes from the simulation is what a person would see: how far away he is and whether a strike is on its way.
 *   --only=clinch,subs  --limit=60 (seconds a step may take)  --out=DIR
 */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/lessons', errors = [], limit = Number(args.limit ?? 60) * 1000;
mkdirSync(out, { recursive: true });
const TITLES = { striking: 'Hands and feet', defence: 'Not getting hit', clinch: 'The clinch', takedowns: 'Takedowns', ground: 'On the floor', subs: 'Submissions' };
const CODE = { ';': 'Semicolon', Space: 'Space', Shift: 'ShiftLeft' }, code = (l) => CODE[l] ?? `Key${l}`;
const b = await launch(), p = await openPage(b, 'lessons', errors, { width: 900, height: 540 });
const look = () => p.evaluate(() => {
  const s = window.headkicked.view().curr, [me, him] = s.fighters, a = him.action, box = document.querySelector('.lesson'), pad = document.querySelector('.groundpad'), txt = (e) => e?.textContent ?? '';
  return {
    step: Number(/Step (\d+)/.exec(txt(box?.querySelector('.num')))?.[1] ?? 0), done: /: done$|^That is all six/.test(txt(box?.querySelector('h2'))), good: /^Good/.test(txt(box?.querySelectorAll('p')[0])),
    fix: txt(box?.querySelector('.wrong')), groups: [...(box?.querySelectorAll('.lkeys .keys') ?? [])].map((g) => [...g.querySelectorAll('kbd')].map(txt)), say: txt(box?.querySelectorAll('p')[0]),
    far: s.grapple.pos === 0 ? Math.hypot(me.x - him.x, me.z - him.z) : 0, coming: (a.strike !== 0 && a.t >= (/kicking your lead leg/.test(txt(box?.querySelectorAll('p')[0])) ? 9 : 3) /* a shin lifted 0.05 s after he starts is down again when the kick lands; nobody is that quick */ && a.t < a.startup + 3) || (a.kind === 9 && a.t < 12),
    pad: pad && !pad.hidden ? { lit: [...pad.querySelectorAll('.k.lit')].map(txt), tell: txt(pad.querySelector('.tell')), press: txt(pad.querySelector('.tell kbd')) } : null,
  };
});
const held = new Set();
const hold = async (want) => { for (const c of [...held]) if (!want.includes(c)) { held.delete(c); await p.keyboard.up(c); } for (const c of want) if (!held.has(c)) { held.add(c); await p.keyboard.down(c); } };
/** Presses these together, then lets go of all but `keep`. */
const chord = async (labels, ms, keep = []) => { await hold(labels.map(code)); await p.waitForTimeout(ms); await hold(keep.map(code)); };
const reactive = /arrives|Slip to the side|kicking your lead leg|When he shoots|Duck under|to the body now/;
async function play(id) {
  const t0 = Date.now(); let step = 0, since = Date.now(), beat = 0; const times = [];
  for (;;) {
    const s = await look();
    if (s.done) { times.push(((Date.now() - since) / 1000).toFixed(0)); break; }
    if (s.step !== step) { if (step) times.push(((Date.now() - since) / 1000).toFixed(0)); step = s.step; since = Date.now(); beat = 0; }
    if (Date.now() - since > limit) { errors.push(`${TITLES[id]}, step ${step} not done in ${limit / 1000} s: "${s.say}"`); await p.screenshot({ path: `${out}/${id}-stuck-${step}.png`, timeout: 60000 }).catch(() => {}); await hold([]); return times; }
    if (s.good) { await hold([]); await p.waitForTimeout(80); continue; }
    if (s.pad) {
      const dirs = s.pad.lit.map(code), key = s.pad.press ? code(s.pad.press) : null;
      if (/^Now!|^Tap/.test(s.pad.tell)) { await hold(dirs); await p.keyboard.press(key, { delay: 50 }); await p.waitForTimeout(80); } else { await hold(key ? [...dirs, key] : dirs); await p.waitForTimeout(60); }
      continue;
    }
    const g = s.groups[beat % Math.max(1, s.groups.length)] ?? [];
    if (reactive.test(s.say)) {
      if (s.far > 1.2) { await hold(['KeyD']); await p.waitForTimeout(60); continue; }
      if (!s.coming) { await hold([]); await p.waitForTimeout(12); continue; }
      for (const k of s.groups) await chord(k, 190);
      continue;
    }
    if (/Too close/.test(s.fix) && s.far < 1.15) { await chord(['A'], 250); continue; }
    // Told to hold something: hold it.
    if (/hold guard and forward/.test(s.say)) { await chord(g, 2500); continue; }
    // Punching range is the player's job when the step is about something else.
    if (s.far > (/front kick/.test(s.say) ? 1.6 : 1.15) && !g.includes('D')) { await hold(['KeyD']); await p.waitForTimeout(70); continue; }
    beat++; await chord(g, 90 + 60 * (beat % 7), /Keep the direction held/.test(s.fix) ? g.filter((k) => 'WASD'.includes(k)) : []); await p.waitForTimeout(40 + 45 * (beat % 5));
  }
  await hold([]);
  if (!(await p.evaluate((l) => JSON.parse(localStorage.getItem('headkicked.lessons.v1') ?? '[]').includes(l), id))) errors.push(`${TITLES[id]} finished but was not marked done`);
  console.log(`pass  ${TITLES[id]}: ${times.length} steps in ${((Date.now() - t0) / 1000).toFixed(0)} s (${times.join(' ')})`);
  return times;
}
try {
  for (const id of (args.only ?? Object.keys(TITLES).join()).split(',')) {
    await p.goto(`${base}/?res=0.3&drawms=2500`); await p.getByRole('button', { name: 'Learn to fight' }).click(); await p.getByRole('button', { name: TITLES[id] }).click();
    await p.waitForSelector('.lesson .lkeys', { timeout: 90000 }); await p.waitForFunction(() => window.headkicked); await play(id); await p.screenshot({ path: `${out}/${id}.png`, timeout: 60000 }).catch(() => {});
  }
} catch (e) { errors.push(`stopped: ${e.message.slice(0, 700)}`); }
await b.close(); console.log(errors.length ? errors.join('\n') : 'ok'); process.exit(errors.length ? 1 : 0);
