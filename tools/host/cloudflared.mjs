/**
 * Finds cloudflared, or fetches it from Cloudflare's own releases after asking, and checks it against the digest GitHub
 * publishes for that very file. Plain Node, no packages.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const RELEASE = process.env.HEADKICKED_CLOUDFLARED_API ?? 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest';
export const MANUAL = { darwin: 'brew install cloudflared', win32: 'winget install --id Cloudflare.cloudflared', linux: 'https://github.com/cloudflare/cloudflared/releases/latest' };

/** Which file of a release runs here, or null. */
export function assetName(platform = process.platform, arch = process.arch) {
  // Windows on ARM and Apple silicon both run Intel programs; Cloudflare builds natively only for the second.
  const cpu = { x64: 'amd64', arm64: platform === 'win32' ? 'amd64' : 'arm64', ia32: '386', arm: 'arm' }[arch];
  if (!cpu) return null;
  if (platform === 'win32') return `cloudflared-windows-${cpu}.exe`;
  if (platform === 'darwin') return cpu === 'amd64' || cpu === 'arm64' ? `cloudflared-darwin-${cpu}.tgz` : null;
  return platform === 'linux' ? `cloudflared-linux-${cpu}` : null;
}
const runs = (file) => { const r = spawnSync(file, ['--version'], { encoding: 'utf8', timeout: 15000, windowsHide: true }); return r.status === 0 && /version/i.test(r.stdout + r.stderr); };
export const ownCopy = (cache) => join(cache, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
/** One that is already here: installed, or fetched by an earlier run. */
export function findCloudflared(cache) { const own = ownCopy(cache); return runs('cloudflared') ? 'cloudflared' : existsSync(own) && runs(own) ? own : null; }

/** The one program inside Cloudflare's macOS archive. */
export function untar(b, name) {
  for (let o = 0; o + 512 <= b.length && b[o];) {
    const text = (a, n) => b.toString('latin1', o + a, o + a + n).replace(/\0.*$/s, ''), size = parseInt(text(124, 12).trim() || '0', 8);
    if (text(0, 100).split('/').pop() === name && (text(156, 1) === '0' || text(156, 1) === '')) return b.subarray(o + 512, o + 512 + size);
    o += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}
class Problem extends Error {}
const get = async (url, what, ms) => {
  const r = await fetch(url, { headers: { 'user-agent': 'headkicked-host', accept: url === RELEASE ? 'application/vnd.github+json' : '*/*' }, signal: AbortSignal.timeout(ms) }).catch((e) => { throw new Problem(`${what} could not be reached (${e.cause?.code ?? e.name}). Are you online, or is a firewall in the way?`); });
  if (r.status === 403 || r.status === 429) throw new Problem(`${what} is refusing requests from your address for now. Try again in an hour, or install cloudflared yourself.`);
  if (!r.ok) throw new Problem(`${what} answered with error ${r.status}.`); return r;
};
/** What would be fetched: shown to the player before anything is. */
export async function offer() {
  const name = assetName(); if (!name) throw new Problem(`Cloudflare has no cloudflared for this computer (${process.platform}, ${process.arch}).`);
  const rel = await (await get(RELEASE, 'GitHub, where Cloudflare publishes it,', 20000)).json(), a = rel.assets?.find((x) => x.name === name); if (!a) throw new Problem(`The newest cloudflared release has no ${name}.`);
  // The digest GitHub computes for the file it serves. The list in the release notes is only a second choice: for the macOS
  // archives it has been seen to differ from the published files, which are signed after the list is made.
  const digest = /^sha256:([0-9a-f]{64})$/.exec(a.digest ?? '')?.[1] ?? new RegExp(`^${name.replaceAll('.', '\\.')}: ([0-9a-f]{64})`, 'm').exec(rel.body ?? '')?.[1] ?? null;
  return { name, version: String(rel.tag_name), size: a.size, url: a.browser_download_url, digest };
}
/** Downloads, verifies, unpacks. Leaves nothing behind when any of it fails. `tell` gets 0..1. */
export async function fetchCloudflared(o, cache, tell = () => {}) {
  if (!o.digest) throw new Problem('No checksum is published for this file, so it will not be used.');
  const r = await get(o.url, 'The download', 600000), hash = createHash('sha256'), parts = []; let n = 0;
  try { for await (const p of r.body) { parts.push(p); hash.update(p); n += p.length; tell(Math.min(1, n / o.size)); } } catch { throw new Problem('The download broke off. Try again.'); }
  if (hash.digest('hex') !== o.digest) throw new Problem('The downloaded file does not match its published checksum. It was thrown away and nothing was run.');
  const all = Buffer.concat(parts), body = o.name.endsWith('.tgz') ? untar(gunzipSync(all), 'cloudflared') : all; if (!body) throw new Problem('The archive does not contain cloudflared.');
  const file = ownCopy(cache), tmp = `${file}.part`; mkdirSync(cache, { recursive: true });
  try { writeFileSync(tmp, body); chmodSync(tmp, 0o755); renameSync(tmp, file); } finally { rmSync(tmp, { force: true }); }
  if (!runs(file)) { rmSync(file, { force: true }); throw new Problem('cloudflared was downloaded but does not start on this computer. A virus scanner may have stopped it.'); }
  return file;
}
