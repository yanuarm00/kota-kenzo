import * as THREE from 'three';

export interface BuildingMaterialSet {
  wallMaterials: THREE.MeshStandardMaterial[];
  roofMaterial: THREE.MeshStandardMaterial;
  lodMaterial: THREE.MeshStandardMaterial;
  roadMaterial: THREE.MeshStandardMaterial;
  sidewalkMaterial: THREE.MeshStandardMaterial;
  laneMarkingMaterial: THREE.MeshBasicMaterial;
  parkMaterial: THREE.MeshStandardMaterial;
  waterMaterial: THREE.MeshStandardMaterial;
  setNightMode: (isNight: boolean) => void;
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

function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.0): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const outC = document.createElement('canvas');
  outC.width = w;
  outC.height = h;
  const outCtx = outC.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;
  const sample = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outC;
}

function makeTex(canvas: HTMLCanvasElement, srgb: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface FacadeSpec {
  seed: number;
  baseHex: string;
  trimHex: string;
  frameHex: string;
  glassHex: string;
  cols: number;
  rows: number;
  kind: 'ruko' | 'brick' | 'concrete' | 'colonial' | 'glass';
  roughness: number;
  metalness: number;
}

function buildFacadeMaterial(spec: FacadeSpec): THREE.MeshStandardMaterial {
  const size = 512;
  const rand = mulberry32(spec.seed);

  const cC = document.createElement('canvas');
  const hC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  const eC = document.createElement('canvas');
  cC.width = hC.width = rC.width = eC.width = size;
  cC.height = hC.height = rC.height = eC.height = size;

  const cCtx = cC.getContext('2d')!;
  const hCtx = hC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;
  const eCtx = eC.getContext('2d')!;

  cCtx.fillStyle = spec.baseHex;
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#909090';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = spec.kind === 'glass' ? '#404040' : '#d2d2d2';
  rCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  if (spec.kind === 'brick') {
    const bh = 16;
    const bw = 32;
    for (let y = 0; y < size; y += bh) {
      const off = ((y / bh) % 2) * (bw / 2);
      for (let x = -bw; x < size + bw; x += bw) {
        const v = (rand() - 0.5) * 26;
        cCtx.fillStyle = 'rgb(' + Math.round(166 + v) + ',' + Math.round(98 + v * 0.7) + ',' + Math.round(76 + v * 0.5) + ')';
        cCtx.fillRect(x + off + 1, y + 1, bw - 2, bh - 2);
        const hv = Math.round(150 + rand() * 30);
        hCtx.fillStyle = 'rgb(' + hv + ',' + hv + ',' + hv + ')';
        hCtx.fillRect(x + off + 1, y + 1, bw - 2, bh - 2);
      }
      cCtx.fillStyle = 'rgba(215,205,190,0.45)';
      cCtx.fillRect(0, y, size, 2);
      hCtx.fillStyle = '#555555';
      hCtx.fillRect(0, y, size, 2);
    }
  } else {
    for (let i = 0; i < 3200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const a = 0.03 + rand() * 0.04;
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(30,35,45,' + a + ')';
      cCtx.fillRect(x, y, 2 + rand() * 4, 2 + rand() * 3);
    }
    if (spec.kind === 'concrete') {
      cCtx.strokeStyle = 'rgba(60,68,78,0.22)';
      cCtx.lineWidth = 2;
      for (let x = 0; x < size; x += 128) {
        cCtx.beginPath();
        cCtx.moveTo(x, 0);
        cCtx.lineTo(x, size);
        cCtx.stroke();
      }
    }
  }

  const rowH = size / spec.rows;
  const colW = size / spec.cols;

  for (let row = 0; row < spec.rows; row++) {
    const y0 = row * rowH;
    cCtx.fillStyle = spec.trimHex;
    cCtx.fillRect(0, y0, size, spec.kind === 'colonial' ? 14 : 9);
    hCtx.fillStyle = '#dadada';
    hCtx.fillRect(0, y0, size, 10);
    const lg = cCtx.createLinearGradient(0, y0 + 9, 0, y0 + 22);
    lg.addColorStop(0, 'rgba(0,0,0,0.20)');
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = lg;
    cCtx.fillRect(0, y0 + 9, size, 13);

    for (let col = 0; col < spec.cols; col++) {
      const x0 = col * colW;
      const padX = spec.kind === 'glass' ? 6 : Math.round(colW * 0.19);
      const padTop = spec.kind === 'glass' ? 14 : Math.round(rowH * 0.22);
      const padBot = spec.kind === 'glass' ? 8 : Math.round(rowH * 0.16);
      const wx = x0 + padX;
      const wy = y0 + padTop;
      const ww = colW - padX * 2;
      const wh = rowH - padTop - padBot;

      cCtx.fillStyle = spec.frameHex;
      cCtx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      hCtx.fillStyle = '#404040';
      hCtx.fillRect(wx, wy, ww, wh);

      const gGrad = cCtx.createLinearGradient(wx, wy, wx, wy + wh);
      gGrad.addColorStop(0, spec.glassHex);
      gGrad.addColorStop(0.55, '#2b4257');
      gGrad.addColorStop(1, '#1a2736');
      cCtx.fillStyle = gGrad;
      cCtx.fillRect(wx, wy, ww, wh);

      rCtx.fillStyle = '#262626';
      rCtx.fillRect(wx, wy, ww, wh);

      cCtx.fillStyle = spec.frameHex;
      if (spec.kind === 'colonial') {
        cCtx.fillRect(wx + ww * 0.48, wy, 4, wh);
        cCtx.fillRect(wx, wy + wh * 0.48, ww, 3);
      } else if (spec.kind === 'glass') {
        cCtx.fillRect(wx + ww * 0.5 - 1, wy, 3, wh);
      } else {
        cCtx.fillRect(wx + ww * 0.5 - 1, wy, 3, wh);
        cCtx.fillStyle = spec.trimHex;
        cCtx.fillRect(wx - 5, wy + wh + 2, ww + 10, 5);
      }

      const litRoll = rand();
      if (litRoll > 0.34) {
        const warm = litRoll > 0.5;
        const glowColor = warm ? (litRoll > 0.8 ? '#ffdf9e' : '#ffca78') : '#d6ecff';
        eCtx.fillStyle = glowColor;
        eCtx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
        eCtx.fillStyle = 'rgba(0,0,0,0.28)';
        eCtx.fillRect(wx + 3, wy + 3, ww - 6, Math.round(wh * (0.18 + rand() * 0.22)));
      }
    }
  }

  const normalC = heightToNormalCanvas(hC, 1.8);
  return new THREE.MeshStandardMaterial({
    map: makeTex(cC, true),
    normalMap: makeTex(normalC, false),
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: makeTex(rC, false),
    roughness: spec.roughness,
    metalness: spec.metalness,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: makeTex(eC, true),
    emissiveIntensity: 0.0,
    vertexColors: true,
  });
}

function buildRealisticAsphalt(): THREE.MeshStandardMaterial {
  const size = 512;
  const rand = mulberry32(404);
  const cC = document.createElement('canvas');
  const hC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  cC.width = hC.width = rC.width = size;
  cC.height = hC.height = rC.height = size;
  const cCtx = cC.getContext('2d')!;
  const hCtx = hC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;

  cCtx.fillStyle = '#5c636e';
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);

  const grad = cCtx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.08)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.05)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.05)');
  grad.addColorStop(0.72, 'rgba(255,255,255,0.05)');
  grad.addColorStop(1, 'rgba(0,0,0,0.08)');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.round(82 + rand() * 26);
    cCtx.fillStyle = 'rgb(' + v + ',' + (v + 3) + ',' + (v + 8) + ')';
    cCtx.fillRect(x, y, 2, 2);
    const hv = Math.round(115 + rand() * 26);
    hCtx.fillStyle = 'rgb(' + hv + ',' + hv + ',' + hv + ')';
    hCtx.fillRect(x, y, 2, 2);
  }

  const normalC = heightToNormalCanvas(hC, 1.0);
  return new THREE.MeshStandardMaterial({
    map: makeTex(cC, true),
    normalMap: makeTex(normalC, false),
    normalScale: new THREE.Vector2(0.3, 0.3),
    roughnessMap: makeTex(rC, false),
    roughness: 0.84,
    metalness: 0.05,
  });
}

function buildSidewalkMaterial(): THREE.MeshStandardMaterial {
  const size = 256;
  const rand = mulberry32(505);
  const cC = document.createElement('canvas');
  const hC = document.createElement('canvas');
  cC.width = hC.width = size;
  cC.height = hC.height = size;
  const cCtx = cC.getContext('2d')!;
  const hCtx = hC.getContext('2d')!;

  cCtx.fillStyle = '#c8c3b8';
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#909090';
  hCtx.fillRect(0, 0, size, size);

  const step = 64;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const v = Math.round((rand() - 0.5) * 14);
      cCtx.fillStyle = 'rgb(' + (198 + v) + ',' + (193 + v) + ',' + (182 + v) + ')';
      cCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
      hCtx.fillStyle = '#a4a4a4';
      hCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
    }
  }
  const normalC = heightToNormalCanvas(hC, 1.2);
  return new THREE.MeshStandardMaterial({
    map: makeTex(cC, true),
    normalMap: makeTex(normalC, false),
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.88,
    metalness: 0.02,
  });
}

function buildRoofMaterial(): THREE.MeshStandardMaterial {
  const size = 256;
  const rand = mulberry32(606);
  const cC = document.createElement('canvas');
  cC.width = cC.height = size;
  const ctx = cC.getContext('2d')!;
  ctx.fillStyle = '#8b8d92';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2000; i++) {
    const v = Math.round(125 + rand() * 35);
    ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + (v + 3) + ')';
    ctx.fillRect(rand() * size, rand() * size, 3, 3);
  }
  return new THREE.MeshStandardMaterial({
    map: makeTex(cC, true),
    roughness: 0.9,
    metalness: 0.04,
  });
}

export function createSurabayaMaterials(): BuildingMaterialSet {
  const wallMaterials: THREE.MeshStandardMaterial[] = [
    buildFacadeMaterial({ seed: 101, baseHex: '#e4d5be', trimHex: '#c8b394', frameHex: '#5a4a3c', glassHex: '#52738c', cols: 4, rows: 4, kind: 'ruko', roughness: 0.82, metalness: 0.05 }),
    buildFacadeMaterial({ seed: 202, baseHex: '#a8624c', trimHex: '#d9cbb8', frameHex: '#4b3b32', glassHex: '#4b6880', cols: 4, rows: 4, kind: 'brick', roughness: 0.85, metalness: 0.04 }),
    buildFacadeMaterial({ seed: 303, baseHex: '#cfd4da', trimHex: '#aeb6bf', frameHex: '#3f4752', glassHex: '#5d84a3', cols: 4, rows: 4, kind: 'concrete', roughness: 0.78, metalness: 0.08 }),
    buildFacadeMaterial({ seed: 404, baseHex: '#f1ece1', trimHex: '#d8ceb9', frameHex: '#3b5748', glassHex: '#587b92', cols: 4, rows: 4, kind: 'colonial', roughness: 0.8, metalness: 0.04 }),
    buildFacadeMaterial({ seed: 505, baseHex: '#6c8aa3', trimHex: '#445768', frameHex: '#2f3d4a', glassHex: '#7eb2d6', cols: 5, rows: 4, kind: 'glass', roughness: 0.34, metalness: 0.35 }),
  ];

  const roofMaterial = buildRoofMaterial();
  const lodMaterial = new THREE.MeshStandardMaterial({
    color: 0xd8dce2,
    roughness: 0.88,
    metalness: 0.04,
    vertexColors: true,
  });
  const roadMaterial = buildRealisticAsphalt();
  const sidewalkMaterial = buildSidewalkMaterial();
  const laneMarkingMaterial = new THREE.MeshBasicMaterial({
    color: 0xeef1f5,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const parkMaterial = new THREE.MeshStandardMaterial({
    color: 0x4f8c4a,
    roughness: 0.92,
    metalness: 0.0,
  });
  const waterMaterial = new THREE.MeshStandardMaterial({
    color: 0x2c6e8f,
    roughness: 0.16,
    metalness: 0.25,
  });

  return {
    wallMaterials,
    roofMaterial,
    lodMaterial,
    roadMaterial,
    sidewalkMaterial,
    laneMarkingMaterial,
    parkMaterial,
    waterMaterial,
    setNightMode(isNight: boolean) {
      for (const m of wallMaterials) {
        m.emissiveIntensity = isNight ? 1.15 : 0.0;
      }
      roadMaterial.roughness = isNight ? 0.22 : 0.84;
      roadMaterial.metalness = isNight ? 0.22 : 0.05;
      roadMaterial.color.setHex(isNight ? 0x6f798a : 0xffffff);
      waterMaterial.color.setHex(isNight ? 0x16344d : 0x2c6e8f);
    },
  };
}
