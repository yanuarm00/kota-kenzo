import type { SurabayaMapData, StarCollectible } from './surabayaWorld';
import type { ArcadeVehicle } from './vehicles';

export class SurabayaMinimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mapCanvas: HTMLCanvasElement;
  private bounds: SurabayaMapData['meta']['bounds'];
  private scale = 0.45; // pixels per meter on offscreen map
  private mapW: number;
  private mapH: number;

  constructor(canvas: HTMLCanvasElement, mapData: SurabayaMapData) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.bounds = mapData.meta.bounds;

    this.mapW = Math.ceil((this.bounds.maxX - this.bounds.minX) * this.scale);
    this.mapH = Math.ceil((this.bounds.maxZ - this.bounds.minZ) * this.scale);
    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width = this.mapW;
    this.mapCanvas.height = this.mapH;

    this.prerenderBaseMap(mapData);
  }

  private toMapXY(x: number, z: number): [number, number] {
    return [(x - this.bounds.minX) * this.scale, (z - this.bounds.minZ) * this.scale];
  }

  private prerenderBaseMap(mapData: SurabayaMapData) {
    const ctx = this.mapCanvas.getContext('2d')!;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, this.mapW, this.mapH);

    // Parks
    ctx.fillStyle = '#2d6a4f';
    for (const pk of mapData.parks) {
      if (pk.p.length < 6) continue;
      ctx.beginPath();
      const [x0, y0] = this.toMapXY(pk.p[0], pk.p[1]);
      ctx.moveTo(x0, y0);
      for (let i = 2; i < pk.p.length; i += 2) {
        const [xi, yi] = this.toMapXY(pk.p[i], pk.p[i + 1]);
        ctx.lineTo(xi, yi);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Water (Kali Mas)
    ctx.fillStyle = '#1d4ed8';
    for (const wt of mapData.waters) {
      if (wt.p.length < 6) continue;
      ctx.beginPath();
      const [x0, y0] = this.toMapXY(wt.p[0], wt.p[1]);
      ctx.moveTo(x0, y0);
      for (let i = 2; i < wt.p.length; i += 2) {
        const [xi, yi] = this.toMapXY(wt.p[i], wt.p[i + 1]);
        ctx.lineTo(xi, yi);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Roads (draw minor first, then primary on top)
    for (let tier = 3; tier >= 0; tier--) {
      ctx.strokeStyle = tier === 0 ? '#f8fafc' : tier === 1 ? '#cbd5e1' : '#64748b';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const r of mapData.roads) {
        if (r.t !== tier || r.p.length < 4) continue;
        ctx.lineWidth = Math.max(1, r.w * this.scale * 0.72);
        ctx.beginPath();
        const [x0, y0] = this.toMapXY(r.p[0], r.p[1]);
        ctx.moveTo(x0, y0);
        for (let i = 2; i < r.p.length; i += 2) {
          const [xi, yi] = this.toMapXY(r.p[i], r.p[i + 1]);
          ctx.lineTo(xi, yi);
        }
        ctx.stroke();
      }
    }

    // Tugu Pahlawan gold marker at (0, 0)
    const [tx, ty] = this.toMapXY(0, 0);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(tx, ty, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  update(playerX: number, playerZ: number, heading: number, stars: StarCollectible[], vehicles: ArcadeVehicle[]) {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    const [px, py] = this.toMapXY(playerX, playerZ);
    const zoom = 0.88; // ~360m diameter visible

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(zoom, zoom);
    ctx.drawImage(this.mapCanvas, -px, -py);

    // Uncollected stars
    ctx.fillStyle = '#fde047';
    for (const s of stars) {
      if (s.collected) continue;
      const [sx, sy] = this.toMapXY(s.position.x, s.position.z);
      ctx.beginPath();
      ctx.arc(sx - px, sy - py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vehicles
    for (const v of vehicles) {
      const [vx, vy] = this.toMapXY(v.position.x, v.position.z);
      ctx.fillStyle = v.kind === 'car' ? '#ef4444' : v.kind === 'angkot' ? '#38bdf8' : '#a855f7';
      ctx.beginPath();
      ctx.arc(vx - px, vy - py, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Player directional arrow at center
    ctx.save();
    ctx.translate(cx, cy);
    // heading 0 = +Z (down on map), heading PI = -Z (up), +X = right -> angle on canvas = Math.PI - heading
    ctx.rotate(Math.PI - heading);
    ctx.fillStyle = '#fb923c';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3.2);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
