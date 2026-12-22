/** TEMPORARY: top-down 2D view so the game can be driven before src/render exists. Delete once it lands. */
import type { CameraMode, MatchRenderer, Quality } from '../shared/renderer';
import type { MatchState, SimEvent } from '../shared/state';
import { CAGE_APOTHEM } from '../shared/constants';
import { forwardX, forwardZ } from '../shared/math';

export class PlaceholderRenderer implements MatchRenderer {
  cameraYaw = Math.PI / 2;
  private readonly g: CanvasRenderingContext2D;
  constructor(private readonly canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d')!; }
  async load(): Promise<void> {}
  setCamera(_m: CameraMode): void {}
  setQuality(_q: Quality): void {}
  resize(w: number, h: number, dpr: number): void { this.canvas.width = w * dpr; this.canvas.height = h * dpr; }
  // Looks along +X, so +Z is screen right and the blue corner (-Z) stands on the left.
  private map(x: number, z: number): [number, number, number] { const s = this.canvas.height / 11; return [this.canvas.width / 2 + z * s, this.canvas.height / 2 - x * s, s]; }
  project(x: number, _y: number, z: number): { x: number; y: number; visible: boolean } { const [px, py] = this.map(x, z), k = this.canvas.clientWidth / this.canvas.width; return { x: px * k, y: py * k, visible: true }; }
  frame(v: { curr: MatchState }, _e: SimEvent[]): void {
    const { g, canvas } = this, s = v.curr;
    g.fillStyle = '#59636b'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.beginPath();
    for (let k = 0; k < 8; k++) { const a = ((k + 0.5) * Math.PI) / 4, r = CAGE_APOTHEM / Math.cos(Math.PI / 8); const [x, y] = this.map(Math.sin(a) * r, Math.cos(a) * r); if (k) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath(); g.fillStyle = '#c4c8c5'; g.fill();
    s.fighters.forEach((f, i) => {
      const [x, y, m] = this.map(f.x, f.z), [hx, hy] = this.map(f.x + forwardX(f.yaw) * 0.6, f.z + forwardZ(f.yaw) * 0.6);
      g.fillStyle = g.strokeStyle = i ? '#a3252b' : '#1f4f9a'; g.lineWidth = m * (f.action.strike ? 0.2 : 0.08);
      g.beginPath(); g.arc(x, y, m * 0.28, 0, 7); g.fill(); g.beginPath(); g.moveTo(x, y); g.lineTo(hx, hy); g.stroke();
    });
    const [rx, ry, m] = this.map(s.ref.x, s.ref.z); g.fillStyle = '#182334'; g.beginPath(); g.arc(rx, ry, m * 0.22, 0, 7); g.fill();
  }
  dispose(): void {}
}
