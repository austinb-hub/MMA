/** Rewrites the option tables at the end of docs/GRAPPLING.md from the grappling graph. */
import { readFileSync, writeFileSync } from 'node:fs';
import { POSITIONS, edgesFrom, SUB_DEFS } from '../src/sim/grapple';
import { subsFrom } from '../src/sim/grapple/subTable';
import { Pos } from '../src/shared/ids';
const FAM = ['Grapple', 'Mod+Grapple', 'Disengage', 'Sub'], DIR = ['toward', 'away', 'side'];
let out = '<!-- GENERATED -->\n## Every position\n';
for (let p = 1; p < Pos.COUNT; p++) {
  const d = POSITIONS[p];
  out += `\n### ${d.name}\n`;
  for (let r = 0; r < (d.neutral ? 1 : 2); r++) {
    out += `\n**${r === 0 ? d.topRole : d.bottomRole}**${d.strikes[r === 0 ? 'top' : 'bottom'] ? ' (can strike)' : ''}\n\n| Input | Option | Leads to |\n|---|---|---|\n`;
    for (const e of edgesFrom(p, r)) out += `| ${FAM[e.fam]}${e.fam === 2 ? '' : ' ' + DIR[e.dir]}${e.fence ? ' (near fence)' : ''} | ${e.label} | ${e.to === 0 ? 'Standing' : POSITIONS[e.to].name}${e.to === 0 || POSITIONS[e.to].neutral || e.to === p ? '' : e.moverTop ? ', on top' : ', underneath'} |\n`;
    for (const u of subsFrom(p, r)) out += `| ${u.alt ? 'Mod+' : ''}Sub ${DIR[u.dir]} | ${SUB_DEFS[u.sub].name} | Submission |\n`;
  }
}
const f = 'docs/GRAPPLING.md', doc = readFileSync(f, 'utf8');
writeFileSync(f, doc.slice(0, doc.indexOf('<!-- GENERATED -->')) + out);
