/**
 * The drawn bodies of everyone who can be damaged or stand near it, in the real renderer:
 *  - nobody is drawn further than a hand from his own skeleton, fresh or at the worst a fight can do (a referee whose
 *    shape inputs were never set was once drawn with a metre of belly);
 *  - damage to the fighters changes nothing else in the hall;
 *  - no skin shows through the shorts, standing and in every grappling position, on top and underneath.
 * usage: tools/browser-lock.sh node tests/e2e/bodies.mjs [--fighters=0,1;2,3]
 */
import { spawnSync } from 'node:child_process'; import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const arg = process.argv.find((a) => a.startsWith('--fighters='))?.slice(11) ?? '0,1;2,3;4,5;6,7', pairs = arg.split(';').map((p) => p.split(',').map(Number));
/** Metres beyond the outermost joints: a head is 0.2 above its joint, a trunk 0.15 in front of its spine. */ const REACH = 0.35;
/** Square centimetres of one patch, and share of the garment. */ const PATCH = 9, /** a shin on the belly pushes a fold of it over the waistband */ PRESSED = 30, SHARE = 0.01;
const dir = mkdtempSync(join(tmpdir(), 'bodies-')), plan = join(dir, 'plan.mjs'), out = join(dir, 'out.json');
writeFileSync(plan, `import { writeFileSync } from 'node:fs';
export default async (shot, lab) => { const rows = [];
  for (const f of ${JSON.stringify(pairs)}) { await lab('match', f, 'medium', { dist: 1.6, seed: 5 }); await lab('run', [[20, '', 0, 0, '', 0, 0]], true);
    const fresh = [await lab('reach', 0), await lab('reach', 1), await lab('reach', 2)]; await lab('settle', 1); const before = await lab('hall'), again = await lab('hall'); await lab('worst'); await lab('settle', 0); rows.push({ f, fresh, before, again, after: await lab('hall') });
    await lab('settle', 20); rows.push({ f, worst: [await lab('reach', 0), await lab('reach', 1), await lab('reach', 2)], stand: [await lab('through', 0), await lab('through', 1)] });
    for (let pos = 1; pos < 26; pos++) for (const top of [0, 1]) { await lab('hold', pos, top, 0); rows.push({ f, pos, top, cloth: [await lab('through', 0), await lab('through', 1)], reach: [await lab('reach', 0), await lab('reach', 1)] }); } }
  writeFileSync(${JSON.stringify(out)}, JSON.stringify(rows)); };`);
const r = spawnSync(process.execPath, ['tools/assets/shot.mjs', plan, '--w', '320', '--h', '180'], { encoding: 'utf8', timeout: 1500000 }); if (r.status !== 0) { console.log(r.stdout, r.stderr); process.exit(1); }
const rows = JSON.parse(readFileSync(out, 'utf8')), bad = []; let far = 0, skin = 0, share = 0; const worst = [], reach = [];
for (const q of rows) {
  for (const k of ['fresh', 'worst', 'reach']) for (const [i, m] of (q[k] ?? []).entries()) { reach.push([Math.max(...m), i === 2 ? 'referee' : `fighter ${q.f[i]}`, k, q.pos ?? 0, q.top ?? 0]); far = Math.max(far, ...m); if (Math.max(...m) > REACH) bad.push(`${q.f} ${k}${q.pos ? ` pos ${q.pos} top ${q.top}` : ''}: ${i === 2 ? 'referee' : `man ${i}`} drawn ${m} m beyond his joints`); }
  if (q.before !== undefined && q.before === q.again && q.before !== q.after) bad.push(`${q.f}: damage changed something else in the hall`);
  for (const [i, m] of (q.stand ?? q.cloth ?? []).entries()) { skin = Math.max(skin, m.cm2); share = Math.max(share, m.share); worst.push([m.cm2, m.share, q.f[i], q.pos ?? 0, q.top ?? 0]); if (m.cm2 > (q.pos === 19 ? PRESSED : PATCH) || m.share > SHARE) bad.push(`fighter ${q.f[i]} ${q.pos ? `pos ${q.pos} top ${q.top}` : 'standing'}: skin through the shorts, patch ${m.cm2} cm2, ${(m.share * 100).toFixed(1)}%`); }
}
worst.sort((a, b) => b[0] - a[0]); reach.sort((a, b) => b[0] - a[0]); console.log(`bodies: furthest beyond the joints ${far} m; largest patch of skin through cloth ${skin} cm2, largest share ${(share * 100).toFixed(1)}% over ${worst.length} views`); console.log('worst (cm2, share, fighter, pos, top):', worst.slice(0, 12).map((x) => x.join('/')).join('  '));
console.log('furthest (m, who, when, pos, top):', reach.slice(0, 6).map((x) => x.join('/')).join('  '));
if (bad.length) { console.log(`${bad.length} failures`); console.log(bad.slice(0, 40).join('\n')); process.exit(1); } console.log('ok');
