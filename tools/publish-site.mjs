/**
 * `npm run site`: builds the website and puts it into the branch `site`, as one commit without history, because the
 * branch is a build result and every version of it weighs 14 MB. GitHub Pages serves it once that is switched on in the
 * repository's settings. --no-push only builds and commits.
 * --domain=example.com sets the custom domain; after that it is kept.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const git = (a, env, err = 'inherit') => execFileSync('git', a, { encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', err], maxBuffer: 1 << 26 }).trim();
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'site', '--logLevel', 'error'], { stdio: 'inherit' });
const dir = 'dist/site'; if (!existsSync(join(dir, 'index.html'))) throw new Error('nothing was built');
// Pages would otherwise leave out files whose names it does not like. A custom domain is kept in a file of that branch.
writeFileSync(join(dir, '.nojekyll'), '');
const domain = process.argv.find((a) => a.startsWith('--domain='))?.slice(9);
if (domain) writeFileSync(join(dir, 'CNAME'), `${domain}\n`);
else try { git(['fetch', '-q', 'origin', 'site'], {}, 'ignore'); writeFileSync(join(dir, 'CNAME'), `${git(['show', 'FETCH_HEAD:CNAME'], {}, 'ignore')}\n`); } catch { /* no branch yet, or no domain */ }
const tmp = mkdtempSync(join(tmpdir(), 'headkicked-site-')), env = { GIT_INDEX_FILE: join(tmp, 'index') };
try {
  git(['--work-tree', dir, 'add', '-A', '-f', '.'], env);
  const commit = git(['commit-tree', git(['write-tree'], env), '-m', `Website built from ${git(['rev-parse', '--short', 'HEAD'])}`]);
  git(['update-ref', 'refs/heads/site', commit]); console.log(`branch site is now ${commit.slice(0, 7)}`);
  if (!process.argv.includes('--no-push')) { git(['push', '-f', 'origin', 'site']); console.log('pushed'); }
} finally { rmSync(tmp, { recursive: true, force: true }); }
