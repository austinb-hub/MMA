/** Whose connection is this? Limits per player are only as good as the answer. */
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';

/** Undo the IPv4-in-IPv6 spelling of a dual-stack socket. */
const plain = (ip: string): string => ip.trim().replace(/^\[|\]$/g, '').replace(/%.*$/, '').replace(/^::ffff:(?=\d+\.)/i, '');
export const isLoopback = (ip: string): boolean => /^(::1$|127\.)/.test(plain(ip));
/** Addresses that never appear on the internet: whoever connects from one is on this machine, this network, or is a proxy. */
export const isPrivate = (ip: string): boolean => isLoopback(ip) || /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/i.test(plain(ip));

/** One household has one IPv4 address but 2^64 IPv6 ones, so those are counted by network. */
export function limitKey(ip: string): string {
  const a = plain(ip);
  if (isIP(a) !== 6) return a;
  const [head, tail] = a.split('::'), h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const full = a.includes('::') ? [...h, ...new Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return `${full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '').toLowerCase()).join(':')}::/64`;
}

/**
 * The player behind the proxies. `header` is one that the host's own proxy always overwrites (Fly-Client-IP, CF-Connecting-IP).
 * Without it, X-Forwarded-For is read from the right: its left end is whatever the client chose to claim.
 */
export function clientAddress(req: Pick<IncomingMessage, 'headers'> & { socket: { remoteAddress?: string } }, o: { trustProxy: boolean; header?: string }): string {
  const direct = plain(req.socket.remoteAddress ?? '?');
  // A proxy always connects from this machine or from a private network, so its headers count even if nobody set TRUST_PROXY.
  if (!o.trustProxy && !isPrivate(direct)) return direct;
  const read = (n: string): string | undefined => { const v = req.headers[n]; return Array.isArray(v) ? v.join(',') : v; };
  const own = o.header && read(o.header.toLowerCase());
  if (own && isIP(plain(own))) return plain(own);
  const hops = (read('x-forwarded-for') ?? '').split(',').map(plain).filter((x) => isIP(x));
  return hops.findLast((x) => !isPrivate(x)) ?? hops[0] ?? direct;
}

/** Host header to name and port, IPv6 brackets included. */
export function splitHost(host: string): { name: string; port: string | null } {
  const m = /^(\[[^\]]*\]|[^:]*)(?::(\d+))?$/.exec(host);
  return m ? { name: m[1], port: m[2] ?? null } : { name: host, port: null };
}
