/** Undoes gzip. The browser does it where it can; where it cannot (Safari before 16.4), the few lines below do. */
export async function gunzip(b: Uint8Array): Promise<ArrayBuffer> {
  if (typeof DecompressionStream !== 'undefined') return new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return gunzipJs(b).buffer as ArrayBuffer;
}
export function gunzipJs(b: Uint8Array): Uint8Array {
  let o = 10; const f = b[3]; if (f & 4) o += 2 + b[o] + (b[o + 1] << 8); for (const bit of [8, 16]) if (f & bit) { while (b[o++]); } if (f & 2) o += 2;
  return inflate(b.subarray(o, b.length - 8), new DataView(b.buffer, b.byteOffset + b.length - 4, 4).getUint32(0, true));
}
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
/** Table of a Huffman code: how many codes of each length, and the symbols in order. */
function code(len: ArrayLike<number>): [Uint16Array, Uint16Array] { const n = new Uint16Array(16), at = new Uint16Array(16), sym = new Uint16Array(len.length); for (let i = 0; i < len.length; i++) n[len[i]]++; n[0] = 0; for (let i = 1; i < 16; i++) at[i] = at[i - 1] + n[i - 1]; for (let i = 0; i < len.length; i++) if (len[i]) sym[at[len[i]]++] = i; return [n, sym]; }
export function inflate(b: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size); let o = 0, p = 0, acc = 0, have = 0;
  const bits = (n: number): number => { while (have < n) { acc |= b[p++] << have; have += 8; } const v = acc & ((1 << n) - 1); acc >>>= n; have -= n; return v; };
  const next = ([n, sym]: [Uint16Array, Uint16Array]): number => { let c = 0, first = 0, i = 0; for (let l = 1; l < 16; l++) { c |= bits(1); const k = n[l]; if (c - first < k) return sym[i + c - first]; i += k; first = (first + k) << 1; c <<= 1; } throw new Error('damaged file'); };
  for (let last = 0; !last; ) {
    last = bits(1); const kind = bits(2);
    if (kind === 0) { acc = have = 0; const n = b[p] | (b[p + 1] << 8); p += 4; out.set(b.subarray(p, p + n), o); p += n; o += n; continue; }
    if (kind === 3) throw new Error('damaged file');
    let L: [Uint16Array, Uint16Array], D: [Uint16Array, Uint16Array];
    if (kind === 1) { L = code(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))); D = code(new Array(30).fill(5)); } else {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = new Uint8Array(19); for (let i = 0; i < nc; i++) cl[ORDER[i]] = bits(3); const C = code(cl), len = new Uint8Array(nl + nd);
      for (let i = 0; i < nl + nd; ) { const s = next(C); if (s < 16) len[i++] = s; else { const v = s === 16 ? len[i - 1] : 0; for (let r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); r > 0; r--) len[i++] = v; } } L = code(len.subarray(0, nl)); D = code(len.subarray(nl));
    }
    for (;;) {
      const s = next(L); if (s < 256) { out[o++] = s; continue; } if (s === 256) break;
      const k = s - 257, n = k === 28 ? 258 : k < 8 ? k + 3 : (((k & 3) + 4) << ((k >> 2) - 1)) + 3 + bits((k >> 2) - 1), q = next(D), far = q < 4 ? q + 1 : (((q & 1) + 2) << ((q >> 1) - 1)) + 1 + bits((q >> 1) - 1); for (let i = 0; i < n; i++, o++) out[o] = out[o - far];
    }
  } return out;
}
