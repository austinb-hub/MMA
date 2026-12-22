/** WebRTC data channels on the server, through node-datachannel. Optional: without the native module everything runs over WebSocket. */
import type { DataChannel, PeerConnection } from 'node-datachannel';
import type { C2S, S2C } from '../net/protocol';

type Lib = typeof import('node-datachannel');
let lib: Lib | null = null;
export async function loadRtc(): Promise<boolean> {
  if (process.env.HEADKICKED_RTC === '0') return false;
  try { const l = await import('node-datachannel'); l.initLogger('Fatal', () => {}); lib = l; return true; }
  catch (e) { console.warn(`WebRTC unavailable, using WebSocket only: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`); return false; }
}
// The module's cleanup() is not called on the way out: with players still connected it crashes the process (tests/integration/net/rtcChurn.ts).

/** Trust in the channel depends on when the client was last heard on it. See RTC_FRESH_MS in net/browser.ts. */
const FRESH_MS = 150, LOST_MS = 500;
const MAX_BACKLOG = 16384;
const MAX_CANDIDATES = 40;

export interface RtcConfigIn { stun: string[]; portBegin?: number; portEnd?: number }

export class RtcPeer {
  private pc: PeerConnection | null = null;
  private dc: DataChannel | null = null;
  private heardAt = -1e9;
  private remote = false; private pendingIce: { candidate: string; mid: string }[] = [];
  private offers = 0; private candidates = 0;

  constructor(private cfg: RtcConfigIn, private signal: (m: S2C) => void, private receive: (b: Uint8Array) => void) {}

  handle(m: C2S): void {
    try {
      if (m.k === 'rtc-want') this.offer();
      else if (m.k === 'rtc-answer' && typeof m.sdp === 'string' && this.pc && !this.remote) {
        this.pc.setRemoteDescription(m.sdp, 'answer'); this.remote = true;
        for (const c of this.pendingIce.splice(0)) this.pc.addRemoteCandidate(c.candidate, c.mid);
      } else if (m.k === 'rtc-ice' && typeof m.candidate === 'string' && typeof m.mid === 'string' && m.candidate.length < 512 && this.pc && ++this.candidates < MAX_CANDIDATES) {
        if (this.remote) this.pc.addRemoteCandidate(m.candidate, m.mid); else this.pendingIce.push({ candidate: m.candidate, mid: m.mid });
      }
    } catch { this.close(); } // libdatachannel throws on malformed SDP and candidates
  }
  private offer(): void {
    if (!lib || ++this.offers > 4) return;
    this.close();
    this.remote = false; this.candidates = 0;
    const pc = new lib.PeerConnection('client', {
      iceServers: this.cfg.stun, maxMessageSize: 4096,
      ...(this.cfg.portBegin ? { portRangeBegin: this.cfg.portBegin, portRangeEnd: this.cfg.portEnd ?? this.cfg.portBegin + 200 } : {}),
    });
    this.pc = pc;
    // Callbacks from a connection already replaced must not leak into the new one.
    pc.onLocalDescription((sdp, type) => { if (this.pc === pc && type === 'offer') this.signal({ k: 'rtc-offer', sdp }); });
    pc.onLocalCandidate((candidate, mid) => { if (this.pc === pc) this.signal({ k: 'rtc-ice', candidate, mid }); });
    pc.onStateChange((s) => { if (this.pc === pc && (s === 'failed' || s === 'closed')) this.close(); });
    const dc = pc.createDataChannel('fight', { unordered: true, maxRetransmits: 0 });
    this.dc = dc;
    dc.onMessage((msg) => {
      if (this.dc !== dc || typeof msg === 'string') return;
      this.heardAt = performance.now();
      this.receive(msg instanceof ArrayBuffer ? new Uint8Array(msg) : new Uint8Array(msg.buffer, msg.byteOffset, msg.byteLength));
    });
  }
  /** False when the packet should (also) go over the WebSocket. */
  send(b: Uint8Array): boolean {
    const quiet = performance.now() - this.heardAt;
    if (!this.dc || quiet > LOST_MS) return false;
    try {
      if (!this.dc.isOpen()) return false;
      if (this.dc.bufferedAmount() < MAX_BACKLOG) this.dc.sendMessageBinary(b);
      return quiet < FRESH_MS;
    } catch { return false; }
  }
  close(): void {
    const { pc, dc } = this; this.pc = null; this.dc = null; this.pendingIce = []; this.heardAt = -1e9;
    try { dc?.close(); } catch { /* already closed */ }
    try { pc?.close(); } catch { /* already closed */ }
  }
}
