import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTex(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Convert a grayscale height canvas into a tangent-space normal map
function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.0): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const outCtx = out.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const u = sample(x, y - 1);
      const d = sample(x, y + 1);

      const dx = (l - r) * strength;
      const dy = (u - d) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return out;
}

// 1. ASPHALT ROAD PBR (aggregate grain, hairline cracks, wet puddle roughness mask)
let asphaltCache: PBRTextureSet | null = null;
export function getAsphaltTextures(repeatX = 1, repeatY = 12): PBRTextureSet {
  if (!asphaltCache) {
    const size = 256;
    const rand = mulberry32(101);

    const colorC = document.createElement('canvas');
    const heightC = document.createElement('canvas');
    const roughC = document.createElement('canvas');
    colorC.width = heightC.width = roughC.width = size;
    colorC.height = heightC.height = roughC.height = size;

    const cCtx = colorC.getContext('2d')!;
    const hCtx = heightC.getContext('2d')!;
    const rCtx = roughC.getContext('2d')!;

    // Base dark slate asphalt
    cCtx.fillStyle = '#666e7b'; // lighter, softer dry asphalt
    cCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#d4d4d4'; // rough dry asphalt (~0.83)
    rCtx.fillRect(0, 0, size, size);

    // Subtle longitudinal tire wear bands
    const bandGrad = cCtx.createLinearGradient(0, 0, size, 0);
    bandGrad.addColorStop(0, 'rgba(0,0,0,0.08)');
    bandGrad.addColorStop(0.28, 'rgba(255,255,255,0.04)');
    bandGrad.addColorStop(0.5, 'rgba(0,0,0,0.06)');
    bandGrad.addColorStop(0.72, 'rgba(255,255,255,0.04)');
    bandGrad.addColorStop(1, 'rgba(0,0,0,0.08)');
    cCtx.fillStyle = bandGrad;
    cCtx.fillRect(0, 0, size, size);

    // Fine aggregate speckles
    for (let i = 0; i < 2600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const sz = 1 + rand() * 1.8;
      const v = Math.floor(92 + rand() * 26);
      cCtx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
      cCtx.fillRect(x, y, sz, sz);

      const hv = Math.floor(85 + rand() * 90);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, sz, sz);
    }

    // Organic wet puddle patches (smooth dark roughness = mirror-like gleams!)
    for (let p = 0; p < 14; p++) {
      const px = rand() * size;
      const py = rand() * size;
      const rx = 20 + rand() * 44;
      const ry = 14 + rand() * 34;

      const rGrad = rCtx.createRadialGradient(px, py, rx * 0.15, px, py, rx);
      rGrad.addColorStop(0, 'rgba(18,18,18,0.92)'); // super glossy puddle center
      rGrad.addColorStop(0.65, 'rgba(55,55,55,0.65)');
      rGrad.addColorStop(1, 'rgba(212,212,212,0)');
      rCtx.save();
      rCtx.translate(px, py);
      rCtx.scale(1, ry / rx);
      rCtx.translate(-px, -py);
      rCtx.fillStyle = rGrad;
      rCtx.beginPath();
      rCtx.arc(px, py, rx, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();

      // Slightly darker damp asphalt inside puddles
      const cGrad = cCtx.createRadialGradient(px, py, rx * 0.1, px, py, rx);
      cGrad.addColorStop(0, 'rgba(18,22,30,0.16)');
      cGrad.addColorStop(1, 'rgba(18,22,30,0)');
      cCtx.fillStyle = cGrad;
      cCtx.beginPath();
      cCtx.arc(px, py, rx, 0, Math.PI * 2);
      cCtx.fill();
    }

    // Subtle asphalt cracks
    cCtx.strokeStyle = 'rgba(30,34,42,0.22)';
    hCtx.strokeStyle = 'rgb(30,30,30)';
    cCtx.lineWidth = 1.2;
    hCtx.lineWidth = 1.5;
    for (let c = 0; c < 6; c++) {
      let cx = rand() * size;
      let cy = rand() * size;
      cCtx.beginPath();
      hCtx.beginPath();
      cCtx.moveTo(cx, cy);
      hCtx.moveTo(cx, cy);
      for (let s = 0; s < 6; s++) {
        cx += (rand() - 0.5) * 30;
        cy += (rand() - 0.5) * 30;
        cCtx.lineTo(cx, cy);
        hCtx.lineTo(cx, cy);
      }
      cCtx.stroke();
      hCtx.stroke();
    }

    const normalC = heightToNormalCanvas(heightC, 1.2);
    asphaltCache = {
      map: configureTex(colorC, repeatX, repeatY, true),
      normalMap: configureTex(normalC, repeatX, repeatY, false),
      roughnessMap: configureTex(roughC, repeatX, repeatY, false),
    };
  }
  return asphaltCache;
}

// 2. BRICK / TOY-BLOCK WALL PBR (neutral white-tinted albedo so material.color tints cleanly!)
let brickCache: PBRTextureSet | null = null;
export function getBrickTextures(): PBRTextureSet {
  if (!brickCache) {
    const size = 256;
    const rand = mulberry32(202);

    const colorC = document.createElement('canvas');
    const heightC = document.createElement('canvas');
    const roughC = document.createElement('canvas');
    colorC.width = heightC.width = roughC.width = size;
    colorC.height = heightC.height = roughC.height = size;

    const cCtx = colorC.getContext('2d')!;
    const hCtx = heightC.getContext('2d')!;
    const rCtx = roughC.getContext('2d')!;

    // Mortar base
    cCtx.fillStyle = '#cfcfcf';
    cCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#383838';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#eaeaea';
    rCtx.fillRect(0, 0, size, size);

    const rows = 8;
    const cols = 4;
    const brickH = size / rows;
    const brickW = size / cols;
    const gap = 3;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (brickW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * brickW + offset + gap * 0.5;
        const by = r * brickH + gap * 0.5;
        const bw = brickW - gap;
        const bh = brickH - gap;

        const shade = Math.floor(234 + rand() * 21);
        cCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
        cCtx.fillRect(bx, by, bw, bh);

        const hVal = Math.floor(195 + rand() * 45);
        hCtx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
        hCtx.fillRect(bx, by, bw, bh);

        const rVal = Math.floor(110 + rand() * 55);
        rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rCtx.fillRect(bx, by, bw, bh);
      }
    }

    // Subtle plaster grain
    for (let i = 0; i < 1800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const a = 0.04 + rand() * 0.05;
      cCtx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      cCtx.fillRect(x, y, 2, 2);
    }

    const normalC = heightToNormalCanvas(heightC, 1.8);
    brickCache = {
      map: configureTex(colorC, 2, 2, true),
      normalMap: configureTex(normalC, 2, 2, false),
      roughnessMap: configureTex(roughC, 2, 2, false),
    };
  }
  return brickCache;
}

// 3. SIDEWALK PAVING TILE PBR
let sidewalkCache: PBRTextureSet | null = null;
export function getSidewalkTextures(): PBRTextureSet {
  if (!sidewalkCache) {
    const size = 256;
    const rand = mulberry32(303);

    const colorC = document.createElement('canvas');
    const heightC = document.createElement('canvas');
    const roughC = document.createElement('canvas');
    colorC.width = heightC.width = roughC.width = size;
    colorC.height = heightC.height = roughC.height = size;

    const cCtx = colorC.getContext('2d')!;
    const hCtx = heightC.getContext('2d')!;
    const rCtx = roughC.getContext('2d')!;

    cCtx.fillStyle = '#c8c4bc';
    cCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#404040';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#d8d8d8';
    rCtx.fillRect(0, 0, size, size);

    const grid = 4;
    const tile = size / grid;
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const s = Math.floor(230 + rand() * 22);
        cCtx.fillStyle = `rgb(${s},${s - 2},${s - 5})`;
        cCtx.fillRect(gx * tile + 2, gy * tile + 2, tile - 4, tile - 4);

        const h = Math.floor(205 + rand() * 35);
        hCtx.fillStyle = `rgb(${h},${h},${h})`;
        hCtx.fillRect(gx * tile + 2, gy * tile + 2, tile - 4, tile - 4);

        const rv = Math.floor(140 + rand() * 50);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(gx * tile + 2, gy * tile + 2, tile - 4, tile - 4);
      }
    }

    const normalC = heightToNormalCanvas(heightC, 1.5);
    sidewalkCache = {
      map: configureTex(colorC, 6, 6, true),
      normalMap: configureTex(normalC, 6, 6, false),
      roughnessMap: configureTex(roughC, 6, 6, false),
    };
  }
  return sidewalkCache;
}

// 4. VEHICLE BRUSHED TOY-PAINT + MICRO-SCRATCHES PBR
let vehiclePaintCache: PBRTextureSet | null = null;
export function getVehiclePaintTextures(): PBRTextureSet {
  if (!vehiclePaintCache) {
    const size = 256;
    const rand = mulberry32(404);

    const colorC = document.createElement('canvas');
    const heightC = document.createElement('canvas');
    const roughC = document.createElement('canvas');
    colorC.width = heightC.width = roughC.width = size;
    colorC.height = heightC.height = roughC.height = size;

    const cCtx = colorC.getContext('2d')!;
    const hCtx = heightC.getContext('2d')!;
    const rCtx = roughC.getContext('2d')!;

    // Clean bright painted metal base (white so vehicle color multiplies cleanly)
    cCtx.fillStyle = '#fafafa';
    cCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#c8c8c8';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#525252'; // glossy toy-car paint (~0.32)
    rCtx.fillRect(0, 0, size, size);

    // Subtle panel seam lines
    hCtx.strokeStyle = '#606060';
    hCtx.lineWidth = 2;
    hCtx.strokeRect(6, 6, size - 12, size - 12);

    // Playful fine toy scratches & brushed wear marks
    for (let i = 0; i < 65; i++) {
      const x1 = rand() * size;
      const y1 = rand() * size;
      const len = 10 + rand() * 34;
      const ang = (rand() - 0.5) * 0.6;
      const x2 = x1 + Math.cos(ang) * len;
      const y2 = y1 + Math.sin(ang) * len;

      cCtx.strokeStyle = `rgba(255,255,255,${0.18 + rand() * 0.2})`;
      cCtx.lineWidth = 1;
      cCtx.beginPath();
      cCtx.moveTo(x1, y1);
      cCtx.lineTo(x2, y2);
      cCtx.stroke();

      hCtx.strokeStyle = '#909090';
      hCtx.lineWidth = 1;
      hCtx.beginPath();
      hCtx.moveTo(x1, y1);
      hCtx.lineTo(x2, y2);
      hCtx.stroke();

      rCtx.strokeStyle = '#c8c8c8'; // scratches are rougher than glossy paint
      rCtx.lineWidth = 1.4;
      rCtx.beginPath();
      rCtx.moveTo(x1, y1);
      rCtx.lineTo(x2, y2);
      rCtx.stroke();
    }

    const normalC = heightToNormalCanvas(heightC, 1.4);
    vehiclePaintCache = {
      map: configureTex(colorC, 1, 1, true),
      normalMap: configureTex(normalC, 1, 1, false),
      roughnessMap: configureTex(roughC, 1, 1, false),
    };
  }
  return vehiclePaintCache;
}

// 5. WEATHERED METAL / LIGHT RUST PATINA PBR (bumpers, lamp poles, becak frame)
let weatheredMetalCache: PBRTextureSet | null = null;
export function getWeatheredMetalTextures(): PBRTextureSet {
  if (!weatheredMetalCache) {
    const size = 256;
    const rand = mulberry32(505);

    const colorC = document.createElement('canvas');
    const heightC = document.createElement('canvas');
    const roughC = document.createElement('canvas');
    colorC.width = heightC.width = roughC.width = size;
    colorC.height = heightC.height = roughC.height = size;

    const cCtx = colorC.getContext('2d')!;
    const hCtx = heightC.getContext('2d')!;
    const rCtx = roughC.getContext('2d')!;

    cCtx.fillStyle = '#d4d8df';
    cCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#a0a0a0';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#707070';
    rCtx.fillRect(0, 0, size, size);

    // Warm rust / patina speckles along edges & crevices
    for (let i = 0; i < 38; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const rad = 6 + rand() * 20;
      const grad = cCtx.createRadialGradient(px, py, 1, px, py, rad);
      grad.addColorStop(0, 'rgba(176, 92, 46, 0.55)');
      grad.addColorStop(0.6, 'rgba(142, 74, 38, 0.28)');
      grad.addColorStop(1, 'rgba(142, 74, 38, 0)');
      cCtx.fillStyle = grad;
      cCtx.beginPath();
      cCtx.arc(px, py, rad, 0, Math.PI * 2);
      cCtx.fill();

      // Rust patches are rougher and slightly pitted
      rCtx.fillStyle = 'rgba(225, 225, 225, 0.65)';
      rCtx.beginPath();
      rCtx.arc(px, py, rad * 0.85, 0, Math.PI * 2);
      rCtx.fill();

      hCtx.fillStyle = 'rgba(65, 65, 65, 0.5)';
      hCtx.beginPath();
      hCtx.arc(px, py, rad * 0.75, 0, Math.PI * 2);
      hCtx.fill();
    }

    // Metallic brush streaks
    for (let i = 0; i < 120; i++) {
      const y = rand() * size;
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';
      cCtx.fillRect(0, y, size, 1);
    }

    const normalC = heightToNormalCanvas(heightC, 1.9);
    weatheredMetalCache = {
      map: configureTex(colorC, 1, 1, true),
      normalMap: configureTex(normalC, 1, 1, false),
      roughnessMap: configureTex(roughC, 1, 1, false),
    };
  }
  return weatheredMetalCache;
}
