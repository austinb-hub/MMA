/** Everything that touches the browser: WebSocket, WebRTC, timers that survive hidden tabs, storage. */
import { ByteWriter } from './bytes';
import { simFingerprint } from './authority';
import type { Link, LinkEvents, LobbyEnv } from './lobby';
import { RTT_UNKNOWN, encodePing, type C2S, type S2C } from './protocol';

const WS_BACKLOG = 16384;
/**
 * The data channel is trusted while something arrived on it this recently. When it goes quiet, packets travel both
 * ways for a moment (duplicates are harmless), then over the WebSocket only, until probes get an answer again.
 */
const RTC_FRESH_MS = 150, RTC_LOST_MS = 500;
const RTC_PROBE_MS = 100;
const RTC_ATTEMPTS = 3, RTC_RETRY_MS = 12000;

export class BrowserLink implements Link {
  private ws: WebSocket;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private dcHeard = -1e9;
  private probe = 0;
  private attempts = 0;
  private stun: string[] = [];
  private retry: ReturnType<typeof setTimeout> | undefined;
  private earlyIce: RTCIceCandidateInit[] = [];
  private w = new ByteWriter();
  private shut = false;

  constructor(url: string, private e: LinkEvents, private allowRtc: boolean) {
    this.ws = new WebSocket(url); this.ws.binaryType = 'arraybuffer';
    this.ws.onopen = () => e.open();
    this.ws.onmessage = (m) => { if (typeof m.data === 'string') e.text(m.data); else e.binary(new Uint8Array(m.data as ArrayBuffer)); };
    this.ws.onclose = () => { this.stopRtc(); clearTimeout(this.retry); if (!this.shut) { this.shut = true; e.closed(); } };
  }
  private rtcUp(within = RTC_LOST_MS): boolean { return this.dc?.readyState === 'open' && performance.now() - this.dcHeard < within; }
  transport(): 'websocket' | 'webrtc' { return this.rtcUp() ? 'webrtc' : 'websocket'; }
  sendText(s: string): void { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(s); }
  sendFast(b: Uint8Array): void {
    if (this.rtcUp()) { try { this.dc!.send(b as Uint8Array<ArrayBuffer>); if (this.rtcUp(RTC_FRESH_MS)) return; } catch { this.dcHeard = -1e9; } }
    // A backed-up TCP stream only adds delay: every packet is cumulative, so skip this one.
    if (this.ws.readyState === WebSocket.OPEN && this.ws.bufferedAmount < WS_BACKLOG) this.ws.send(b as Uint8Array<ArrayBuffer>);
  }
  close(): void { this.shut = true; this.stopRtc(); clearTimeout(this.retry); this.ws.close(); }

  private signal(m: C2S): void { this.sendText(JSON.stringify(m)); }
  private startRtc(): void {
    if (this.shut || !this.allowRtc || typeof RTCPeerConnection === 'undefined' || this.attempts >= RTC_ATTEMPTS) return;
    this.attempts++; this.stopRtc(); this.signal({ k: 'rtc-want' });
    this.retry = setTimeout(() => { if (!this.rtcUp()) this.startRtc(); }, RTC_RETRY_MS);
  }
  private stopRtc(): void { clearInterval(this.probe); const pc = this.pc; this.pc = null; this.dc = null; this.earlyIce = []; try { pc?.close(); } catch { /* already closed */ } }

  control(m: S2C): void {
    if (m.k === 'hello') { this.stun = m.stun; if (m.rtc) this.startRtc(); }
    else if (m.k === 'rtc-offer') void this.answer(m.sdp).catch(() => this.stopRtc());
    else if (m.k === 'rtc-ice') {
      const c = { candidate: m.candidate, sdpMid: m.mid };
      if (this.pc?.remoteDescription) void this.pc.addIceCandidate(c).catch(() => {}); else this.earlyIce.push(c);
    }
  }
  private async answer(sdp: string): Promise<void> {
    const pc = new RTCPeerConnection({ iceServers: this.stun.length ? [{ urls: this.stun }] : [] });
    this.pc = pc;
    pc.onicecandidate = (ev) => { if (ev.candidate?.candidate) this.signal({ k: 'rtc-ice', candidate: ev.candidate.candidate, mid: ev.candidate.sdpMid ?? '0' }); };
    pc.ondatachannel = (ev) => {
      const dc = ev.channel; dc.binaryType = 'arraybuffer'; this.dc = dc;
      dc.onmessage = (msg) => { if (this.dc !== dc || typeof msg.data === 'string') return; this.dcHeard = performance.now(); this.e.binary(new Uint8Array(msg.data as ArrayBuffer)); };
      const ping = (): void => { if (dc.readyState === 'open') dc.send(encodePing(this.w, Math.round(performance.now()), RTT_UNKNOWN) as Uint8Array<ArrayBuffer>); };
      dc.onopen = ping; clearInterval(this.probe); this.probe = window.setInterval(ping, RTC_PROBE_MS); ping();
    };
    await pc.setRemoteDescription({ type: 'offer', sdp });
    for (const c of this.earlyIce.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    await pc.setLocalDescription(await pc.createAnswer());
    if (this.pc === pc) this.signal({ k: 'rtc-answer', sdp: pc.localDescription!.sdp });
  }
}

/** Page timers are throttled to once a second in hidden tabs; a worker's are not. */
function workerEvery(ms: number, f: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' }));
    const w = new Worker(url); w.onmessage = f;
    return () => { w.terminate(); URL.revokeObjectURL(url); };
  } catch { const id = setInterval(f, ms); return () => clearInterval(id); }
}

const KEY = 'cagework.seat';
const read = (s: Storage): { code: string; token: string } | null => { try { const v = JSON.parse(s.getItem(KEY) ?? 'null') as { code: string; token: string } | null; return v?.code && v.token ? v : null; } catch { return null; } };

export function browserEnv(url: string | undefined): LobbyEnv {
  const ws = url ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  const allowRtc = new URLSearchParams(location.search).get('rtc') !== '0';
  let fp: number | null = null;
  return {
    now: () => performance.now(), every: workerEvery, dial: (e) => new BrowserLink(ws, e, allowRtc), origin: location.origin,
    fingerprint: () => (fp ??= simFingerprint()),
    // This tab's own seat is taken back outright. One remembered from another tab only if that tab is gone,
    // so two tabs of one browser can still play each other.
    loadSeat: () => { try { const own = read(sessionStorage); if (own) return { ...own, soft: false }; const other = read(localStorage); return other && { ...other, soft: true }; } catch { return null; } },
    saveSeat: (s) => { try { for (const st of [sessionStorage, localStorage]) if (s) st.setItem(KEY, JSON.stringify(s)); else st.removeItem(KEY); } catch { /* private mode: no resume after refresh */ } },
  };
}
