/** `room` may move the buffer, so it always goes first. */
/** Little binary tape for the night's log: numbers go in and come out bit for bit. */
export class Out {
  private b = new Uint8Array(4096); private v = new DataView(this.b.buffer); private n = 0;
  private room(k: number): number { if (this.n + k > this.b.length) { const q = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); q.set(this.b); this.b = q; this.v = new DataView(q.buffer); } const at = this.n; this.n += k; return at; }
  u8(x: number): void { const at = this.room(1); this.b[at] = x; }
  u16(x: number): void { const at = this.room(2); this.v.setUint16(at, x, true); }
  i16(x: number): void { const at = this.room(2); this.v.setInt16(at, x, true); }
  u32(x: number): void { const at = this.room(4); this.v.setUint32(at, x, true); }
  f64(x: number): void { const at = this.room(8); this.v.setFloat64(at, x, true); }
  /** Bytes that are mostly zero: a run of zeros is a zero and its length. */
  sparse(a: Uint8Array): void { for (let i = 0; i < a.length;) { if (a[i]) { this.u8(a[i++]); continue; } let k = 0; while (i < a.length && !a[i] && k < 65535) { i++; k++; } this.u8(0); this.u16(k); } }
  done(): Uint8Array { return this.b.slice(0, this.n); }
}
export class In {
  private readonly v: DataView; private n = 0;
  constructor(b: Uint8Array) { this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  private at(k: number): number { const a = this.n; this.n += k; return a; }
  u8(): number { return this.v.getUint8(this.at(1)); }
  u16(): number { return this.v.getUint16(this.at(2), true); }
  i16(): number { return this.v.getInt16(this.at(2), true); }
  u32(): number { return this.v.getUint32(this.at(4), true); }
  f64(): number { return this.v.getFloat64(this.at(8), true); }
  sparse(a: Uint8Array): void { for (let i = 0; i < a.length;) { const x = this.u8(); if (x) { a[i++] = x; continue; } const k = this.u16(); a.fill(0, i, i + k); i += k; } }
}
