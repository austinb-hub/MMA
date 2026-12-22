/** Bounds-checked binary reader/writer. A malformed packet throws `BadPacket`, never reads past its end. */
export class BadPacket extends Error {}

export class ByteWriter {
  private buf = new Uint8Array(256);
  private view = new DataView(this.buf.buffer);
  private n = 0;
  private room(k: number): void {
    if (this.n + k <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    next.set(this.buf); this.buf = next; this.view = new DataView(next.buffer);
  }
  reset(): this { this.n = 0; return this; }
  u8(v: number): this { this.room(1); this.buf[this.n++] = v; return this; }
  i8(v: number): this { return this.u8(v & 0xff); }
  u16(v: number): this { this.room(2); this.view.setUint16(this.n, v, true); this.n += 2; return this; }
  i16(v: number): this { this.room(2); this.view.setInt16(this.n, v < -32768 ? -32768 : v > 32767 ? 32767 : v, true); this.n += 2; return this; }
  u32(v: number): this { this.room(4); this.view.setUint32(this.n, v >>> 0, true); this.n += 4; return this; }
  i32(v: number): this { this.room(4); this.view.setInt32(this.n, v, true); this.n += 4; return this; }
  f32(v: number): this { this.room(4); this.view.setFloat32(this.n, v, true); this.n += 4; return this; }
  f64(v: number): this { this.room(8); this.view.setFloat64(this.n, v, true); this.n += 8; return this; }
  /** Unsigned LEB128, up to 32 bits. */
  uv(v: number): this { let x = v >>> 0; while (x > 127) { this.u8((x & 127) | 128); x >>>= 7; } return this.u8(x); }
  /** Zigzag signed. */
  sv(v: number): this { return this.uv(((v << 1) ^ (v >> 31)) >>> 0); }
  bytes(b: Uint8Array): this { this.uv(b.length); this.room(b.length); this.buf.set(b, this.n); this.n += b.length; return this; }
  /** A copy: safe to queue. */
  done(): Uint8Array { return this.buf.slice(0, this.n); }
}

export class ByteReader {
  private view: DataView;
  private n = 0;
  constructor(private buf: Uint8Array) { this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); }
  private take(k: number): number {
    const at = this.n;
    if (at + k > this.buf.length) throw new BadPacket('truncated');
    this.n = at + k; return at;
  }
  u8(): number { return this.buf[this.take(1)]; }
  i8(): number { return (this.u8() << 24) >> 24; }
  u16(): number { return this.view.getUint16(this.take(2), true); }
  i16(): number { return this.view.getInt16(this.take(2), true); }
  u32(): number { return this.view.getUint32(this.take(4), true); }
  i32(): number { return this.view.getInt32(this.take(4), true); }
  f32(): number { return this.view.getFloat32(this.take(4), true); }
  f64(): number { return this.view.getFloat64(this.take(8), true); }
  uv(): number {
    let v = 0;
    for (let s = 0; s < 35; s += 7) { const b = this.u8(); v |= (b & 127) << s; if (b < 128) return v >>> 0; }
    throw new BadPacket('varint too long');
  }
  sv(): number { const v = this.uv(); return (v >>> 1) ^ -(v & 1); }
  bytes(): Uint8Array { const k = this.uv(), at = this.take(k); return this.buf.slice(at, at + k); }
  get left(): number { return this.buf.length - this.n; }
}

export function toBase64(b: Uint8Array): string { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); }
export function fromBase64(t: string): Uint8Array { const s = atob(t); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
