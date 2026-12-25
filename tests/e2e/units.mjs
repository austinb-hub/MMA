/**
 * A graphics card (Direct3D 11, most phones) takes 16 pictures at once in one surface, the software renderer of the build machine 32: a surface that asks for more is simply not drawn
 * on a real one. Once every fighter lost his face that way. Counts them in every surface of a fight, at each quality.
 * usage: tools/browser-lock.sh node tests/e2e/units.mjs
 */
import { spawnSync } from 'node:child_process'; import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const PICTURES = 16, ATTRIBUTES = 16, dir = mkdtempSync(join(tmpdir(), 'units-')), plan = join(dir, 'plan.mjs'), out = join(dir, 'out.json');
writeFileSync(plan, `import { writeFileSync } from 'node:fs';
export default async (shot, lab, page) => { const rows = [];
  for (const q of ['low', 'medium', 'high']) { await lab('match', [2, 0], q, { intro: true }); await lab('run', [[60, '', 0, 0, '', 0, 0]]);
    rows.push(...(await page.evaluate(() => { const r = window.lab.gl(), gl = r.getContext(); return r.info.programs.map(({ name, program: P }) => {
      const part = (t) => gl.getShaderSource(gl.getAttachedShaders(P).find((s) => gl.getShaderParameter(s, gl.SHADER_TYPE) === t)), fs = part(gl.FRAGMENT_SHADER), body = fs.replace(/uniform[^;]*;/g, ''); let f = 0;
      for (let i = 0; i < gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(P, i), n = u.name.replace(/\\[0\\]$/, ''); if (new RegExp('sampler\\\\w*\\\\s[^;]*\\\\b' + n + '\\\\b').test(fs) && new RegExp('\\\\b' + n + '\\\\b').test(body)) f += u.size; }
      return { name, f, a: gl.getProgramParameter(P, gl.ACTIVE_ATTRIBUTES) }; }); })).map((x) => ({ ...x, q }))); }
  writeFileSync(${JSON.stringify(out)}, JSON.stringify(rows)); };`);
const r = spawnSync(process.execPath, ['tools/assets/shot.mjs', plan, '--w', '320', '--h', '200'], { encoding: 'utf8', timeout: 900000 }); if (r.status !== 0) { console.log(r.stdout, r.stderr); process.exit(1); }
const rows = JSON.parse(readFileSync(out, 'utf8')).sort((a, b) => b.f - a.f), bad = rows.filter((x) => x.f > PICTURES || x.a > ATTRIBUTES);
console.log(`units: ${rows.length} surfaces, most pictures ${rows[0].f} (${rows[0].name}) of ${PICTURES}, most attributes ${Math.max(...rows.map((x) => x.a))} of ${ATTRIBUTES}`);
if (bad.length) { console.log(bad.map((x) => `${x.q} ${x.name}: ${x.f} pictures, ${x.a} attributes`).join('\n')); process.exit(1); } console.log('ok');
