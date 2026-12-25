/** The address options are for tests on one's own machine. A link somebody sends must never be able to touch an online fight. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readDebug, roomInAddress } from '../../src/app/debug';

const HOSTILE = '?room=ABCDE&cpu=0,1&auto&level=3&speed=40&seed=9&intro&res=0.05&drawms=60000&secs=5&rounds=1&p2p&gfx=high';
const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : []; });

describe('address options', () => {
  it('do nothing at all away from this machine, whatever they say', () => {
    const plain = readDebug('', 'headkicked.example', 8); expect(plain).toEqual({ res: 1, drawGap: 0, fight: null, ask: null, probe: false, p2p: false, gfx: null, stock: null });
    for (const host of ['headkicked.onrender.com', 'headkicked.fly.dev', 'abc.trycloudflare.com', '192.168.1.20', 'localhost.evil.com', '127.0.0.1.evil.com', 'notlocalhost', '']) expect(readDebug(HOSTILE, host, 8), host).toEqual(plain);
    expect(roomInAddress(HOSTILE)).toBe('ABCDE'); expect(roomInAddress('?room=../<a>bcdefg')).toBe('ABCDE'); expect(roomInAddress('')).toBe('');
  });
  it('work on this machine, inside sane limits', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) expect(readDebug('?cpu=2,3&auto&speed=9&secs=20&rounds=1&res=0.4&drawms=500', host, 8)).toMatchObject({ res: 0.4, drawGap: 500, ask: null, fight: { fighters: [2, 3], auto: true, speed: 9, roundSeconds: 20, rounds: 1 } });
    expect(readDebug('?cpu=0,1&speed=1e9&rounds=77&secs=0.001&level=9&seed=-4&res=0&drawms=-5', 'localhost', 8)).toMatchObject({ res: 0.05, drawGap: 0, fight: { speed: 40, rounds: 3, roundSeconds: 5, level: 3, seed: 0 } });
    for (const bad of ['0', '0,8', '-1,2', '0.5,1', 'a,b', '1,2,3', '']) expect(readDebug(`?cpu=${bad}`, 'localhost', 8).fight, bad).toBeNull();
  });
  it('are read in one place: nothing else in the page looks at the address', () => {
    // net/browser.ts may read ?rtc=0, which picks the transport and nothing about the fight.
    const readers = files('src').filter((f) => !f.includes('server') && /location\.search|URLSearchParams|searchParams\.get/.test(readFileSync(f, 'utf8'))).map((f) => f.replaceAll('\\', '/'));
    expect(readers.filter((f) => f !== 'src/net/browser.ts').sort()).toEqual(['src/app/app.ts', 'src/app/debug.ts']);
    const app = readFileSync('src/app/app.ts', 'utf8'); expect(app.match(/location\.search/g)!.length).toBe(2); // handed to readDebug and roomInAddress
    // Speed and scripted fighters exist only in the session that never leaves the browser.
    for (const f of files('src/net')) expect(readFileSync(f, 'utf8'), f).not.toMatch(/app\/debug|LocalFight/);
  });
});
