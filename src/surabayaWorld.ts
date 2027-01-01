import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createSurabayaMaterials } from './facades';
import { createSurabayaLandmarks } from './landmarks';
import { createSurabayaTraffic } from './traffic';
import { createWetRoadReflection, type ReflectionQuality } from './reflections';
import type { GraphicsQuality } from './postprocessing';

export interface SurabayaRoad {
  p: number[]; // [x0, z0, x1, z1, ...]
  w: number;
  t: number; // 0=primary, 1=secondary/tertiary, 2=residential, 3=service/alley
  n: string;
}

export interface SurabayaBuilding {
  p: number[]; // flat polygon [x0, z0, ...] CCW in X,Z
  h: number;
  s: number; // style 0..4
  id: number;
}

export interface SurabayaArea {
  p: number[];
  n?: string;
}

export interface SurabayaMapData {
  meta: {
    attribution: string;
    origin: { name: string; lat: number; lon: number };
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  };
  roads: SurabayaRoad[];
  buildings: SurabayaBuilding[];
  parks: SurabayaArea[];
  waters: SurabayaArea[];
}

export interface StarCollectible {
  mesh: THREE.Group;
  position: THREE.Vector3;
  collected: boolean;
  baseY: number;
}

export interface SurabayaWorld {
  group: THREE.Group;
  mapData: SurabayaMapData;
  stars: StarCollectible[];
  resolveCircle: (x: number, z: number, radius: number) => { x: number; z: number };
  castToWall: (ax: number, az: number, bx: number, bz: number) => number;
  setNightMode: (isNight: boolean) => void;
  setQuality: (q: GraphicsQuality) => void;
  setReflectionQuality: (q: ReflectionQuality) => void;
  update: (dt: number, elapsed: number, focusX: number, focusZ: number) => void;
  getChunkStats: () => { near: number; far: number; total: number };
}

interface GeomBucket {
  pos: number[];
  norm: number[];
  uv: number[];
  col?: number[];
}

function makeBucket(withColor = false): GeomBucket {
  return withColor ? { pos: [], norm: [], uv: [], col: [] } : { pos: [], norm: [], uv: [] };
}

function bucketToGeometry(b: GeomBucket): THREE.BufferGeometry | null {
  if (b.pos.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  if (b.col && b.col.length > 0) {
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  }
  g.computeBoundingSphere();
  return g;
}

function pushTri(
  b: GeomBucket,
  x0: number, y0: number, z0: number, u0: number, v0: number,
  x1: number, y1: number, z1: number, u1: number, v1: number,
  x2: number, y2: number, z2: number, u2: number, v2: number,
  nx: number, ny: number, nz: number,
  c0?: [number, number, number],
  c1?: [number, number, number],
  c2?: [number, number, number]
) {
  b.pos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
  b.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  b.uv.push(u0, v0, u1, v1, u2, v2);
  if (b.col && c0 && c1 && c2) {
    b.col.push(c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], c2[0], c2[1], c2[2]);
  }
}

function appendRibbon(b: GeomBucket, pts: number[], width: number, y: number, uvScale = 0.12, addCaps = true) {
  const halfW = width * 0.5;
  let distAcc = 0;
  const nPts = pts.length / 2;
  for (let i = 0; i < nPts - 1; i++) {
    const x0 = pts[i * 2];
    const z0 = pts[i * 2 + 1];
    const x1 = pts[(i + 1) * 2];
    const z1 = pts[(i + 1) * 2 + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const px = (-dz / len) * halfW;
    const pz = (dx / len) * halfW;

    const v0 = distAcc * uvScale;
    const v1 = (distAcc + len) * uvScale;
    distAcc += len;

    // Facing +Y: (a, c, b) and (a, d, c)
    const ax = x0 + px, az = z0 + pz;
    const bx = x0 - px, bz = z0 - pz;
    const cx = x1 - px, cz = z1 - pz;
    const dxp = x1 + px, dzp = z1 + pz;

    pushTri(b, ax, y, az, 0, v0, cx, y, cz, 1, v1, bx, y, bz, 1, v0, 0, 1, 0);
    pushTri(b, ax, y, az, 0, v0, dxp, y, dzp, 0, v1, cx, y, cz, 1, v1, 0, 1, 0);

    if (addCaps) {
      // Small 6-sided junction disc at x0, z0 so corners & intersections are seamless
      const segs = 6;
      for (let s = 0; s < segs; s++) {
        const a1 = (s / segs) * Math.PI * 2;
        const a2 = ((s + 1) / segs) * Math.PI * 2;
        pushTri(
          b,
          x0, y, z0, 0.5, 0.5,
          x0 + Math.cos(a2) * halfW, y, z0 + Math.sin(a2) * halfW, 0.5, 0.5,
          x0 + Math.cos(a1) * halfW, y, z0 + Math.sin(a1) * halfW, 0.5, 0.5,
          0, 1, 0
        );
      }
    }
  }
}

function appendLaneMarkings(b: GeomBucket, pts: number[], width: number, y: number) {
  const nPts = pts.length / 2;
  const dashLen = 3.2;
  const gapLen = 3.6;
  const stripeW = 0.16;
  for (let i = 0; i < nPts - 1; i++) {
    const x0 = pts[i * 2];
    const z0 = pts[i * 2 + 1];
    const x1 = pts[(i + 1) * 2];
    const z1 = pts[(i + 1) * 2 + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1.5) continue;
    const ux = dx / len;
    const uz = dz / len;
    const px = -uz * (stripeW * 0.5);
    const pz = ux * (stripeW * 0.5);

    // Dashed centerline
    let d = 0.6;
    while (d + dashLen < len - 0.6) {
      const sx = x0 + ux * d;
      const sz = z0 + uz * d;
      const ex = x0 + ux * (d + dashLen);
      const ez = z0 + uz * (d + dashLen);
      pushTri(b, sx + px, y, sz + pz, 0, 0, ex - px, y, ez - pz, 1, 1, sx - px, y, sz - pz, 1, 0, 0, 1, 0);
      pushTri(b, sx + px, y, sz + pz, 0, 0, ex + px, y, ez + pz, 0, 1, ex - px, y, ez - pz, 1, 1, 0, 1, 0);
      d += dashLen + gapLen;
    }

    // Subtle edge lines on wide roads
    if (width >= 9.0) {
      for (const side of [-1, 1]) {
        const off = side * (width * 0.5 - 0.45);
        const ox = -uz * off;
        const oz = ux * off;
        const sx = x0 + ox, sz = z0 + oz;
        const ex = x1 + ox, ez = z1 + oz;
        pushTri(b, sx + px * 0.8, y, sz + pz * 0.8, 0, 0, ex - px * 0.8, y, ez - pz * 0.8, 1, 1, sx - px * 0.8, y, sz - pz * 0.8, 1, 0, 0, 1, 0);
        pushTri(b, sx + px * 0.8, y, sz + pz * 0.8, 0, 0, ex + px * 0.8, y, ez + pz * 0.8, 0, 1, ex - px * 0.8, y, ez - pz * 0.8, 1, 1, 0, 1, 0);
      }
    }
  }
}

function appendFlatPolygon(b: GeomBucket, pts: number[], y: number, uvScale = 0.05) {
  const n = pts.length / 2;
  if (n < 3) return;
  const contour: THREE.Vector2[] = [];
  for (let i = 0; i < n; i++) {
    contour.push(new THREE.Vector2(pts[i * 2], pts[i * 2 + 1]));
  }
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const f of faces) {
    const a = contour[f[0]];
    const b2 = contour[f[1]];
    const c = contour[f[2]];
    // Check winding for +Y normal: (b-a) x (c-a) has y = (b.z-a.z)*(c.x-a.x) - (b.x-a.x)*(c.z-a.z)
    const crossY = (b2.y - a.y) * (c.x - a.x) - (b2.x - a.x) * (c.y - a.y);
    if (crossY >= 0) {
      pushTri(b, a.x, y, a.y, a.x * uvScale, a.y * uvScale, b2.x, y, b2.y, b2.x * uvScale, b2.y * uvScale, c.x, y, c.y, c.x * uvScale, c.y * uvScale, 0, 1, 0);
    } else {
      pushTri(b, a.x, y, a.y, a.x * uvScale, a.y * uvScale, c.x, y, c.y, c.x * uvScale, c.y * uvScale, b2.x, y, b2.y, b2.x * uvScale, b2.y * uvScale, 0, 1, 0);
    }
  }
}

const AWNING_PALETTE: [number, number, number][] = [
  [0.78, 0.22, 0.18], // warm red
  [0.14, 0.45, 0.32], // emerald green
  [0.15, 0.35, 0.58], // navy blue
  [0.84, 0.46, 0.14], // warm amber
  [0.58, 0.22, 0.26], // maroon
];

interface ChunkDetailBuckets {
  shopfront: GeomBucket;
  roof: GeomBucket;
  tileRoof: GeomBucket;
  cornice: GeomBucket;
  awning: GeomBucket;
  sign: GeomBucket;
  waterTanksBlue: Array<[number, number, number]>;
  waterTanksOrange: Array<[number, number, number]>;
}

function isLandmarkFootprint(cx: number, cz: number): boolean {
  // Gedung Siola (WAY 358689843)
  if (cx >= -66 && cx <= 8 && cz >= 1130 && cz <= 1185) return true;
  // Hotel Majapahit (WAY 880729296)
  if (cx >= 150 && cx <= 216 && cz >= 1500 && cz <= 1566) return true;
  // Museum Sepuluh Nopember (WAY 35600960)
  if (cx >= -28 && cx <= 46 && cz >= -72 && cz <= -20) return true;
  return false;
}

function appendBuilding(
  wallBucket: GeomBucket,
  detail: ChunkDetailBuckets | null,
  pts: number[],
  h: number,
  seed: number,
  isLod: boolean
) {
  const n = pts.length / 2;
  if (n < 3) return;

  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    cx += pts[i * 2];
    cz += pts[i * 2 + 1];
  }
  cx /= n;
  cz /= n;
  if (!isLod && isLandmarkFootprint(cx, cz)) return;

  // Deterministic subtle tint per building
  const tint = 0.88 + ((seed % 19) / 19) * 0.16;
  const rTop = tint;
  const gTop = tint * (0.97 + ((seed % 7) / 7) * 0.04);
  const bTop = tint * (0.94 + ((seed % 11) / 11) * 0.06);
  const aoBot = 0.72;
  const cTop: [number, number, number] = [rTop, gTop, bTop];
  const cBot: [number, number, number] = [rTop * aoBot, gTop * aoBot, bTop * aoBot];

  const hasShopfront = !isLod && detail !== null && h >= 5.2 && (seed % 5) !== 0;
  const shopH = hasShopfront ? 3.5 : 0;
  const pitchedRoof = !isLod && detail !== null && h <= 9.6 && (seed % 3) === 0;
  const awnCol = AWNING_PALETTE[seed % AWNING_PALETTE.length];
  const signIdx = seed % 8;
  const sCol = signIdx % 2;
  const sRow = Math.floor(signIdx / 2);
  const su0 = sCol * 0.5 + 0.01;
  const su1 = (sCol + 1) * 0.5 - 0.01;
  const sv1 = 1 - sRow * 0.25 - 0.01;
  const sv0 = 1 - (sRow + 1) * 0.25 + 0.01;

  let uAcc = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x0 = pts[i * 2];
    const z0 = pts[i * 2 + 1];
    const x1 = pts[j * 2];
    const z1 = pts[j * 2 + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.1) continue;
    const nx = dz / len;
    const nz = -dx / len;

    const u0 = uAcc / 14.0;
    const u1 = (uAcc + len) / 14.0;
    uAcc += len;

    // Ground-floor shopfront band (rolling doors + glass display)
    if (hasShopfront && detail) {
      const sfU1 = len / 14.0;
      pushTri(detail.shopfront, x0, 0, z0, 0, 0, x1, shopH, z1, sfU1, 1, x1, 0, z1, sfU1, 0, nx, 0, nz);
      pushTri(detail.shopfront, x0, 0, z0, 0, 0, x0, shopH, z0, 0, 1, x1, shopH, z1, sfU1, 1, nx, 0, nz);

      // Sloped 3D awning / kanopi & colorful Indonesian shop sign on wide facades (len >= 5m)
      if (len >= 5.0 && (i % 2 === 0 || len >= 9.0)) {
        const inset = Math.min(0.6, len * 0.08);
        const ux = dx / len, uz = dz / len;
        const ax0 = x0 + ux * inset, az0 = z0 + uz * inset;
        const ax1 = x1 - ux * inset, az1 = z1 - uz * inset;
        const depth = 1.25;
        const yBack = shopH + 0.08;
        const yFront = shopH - 0.52;
        const fx0 = ax0 + nx * depth, fz0 = az0 + nz * depth;
        const fx1 = ax1 + nx * depth, fz1 = az1 + nz * depth;

        // Top sloped awning quad
        pushTri(detail.awning, ax0, yBack, az0, 0, 0, fx1, yFront, fz1, 1, 1, fx0, yFront, fz0, 0, 1, nx * 0.4, 0.9, nz * 0.4, awnCol, awnCol, awnCol);
        pushTri(detail.awning, ax0, yBack, az0, 0, 0, ax1, yBack, az1, 1, 0, fx1, yFront, fz1, 1, 1, nx * 0.4, 0.9, nz * 0.4, awnCol, awnCol, awnCol);
        // Front valance lip
        pushTri(detail.awning, fx0, yFront - 0.24, fz0, 0, 0, fx1, yFront, fz1, 1, 1, fx1, yFront - 0.24, fz1, 1, 0, nx, 0, nz, awnCol, awnCol, awnCol);
        pushTri(detail.awning, fx0, yFront - 0.24, fz0, 0, 0, fx0, yFront, fz0, 0, 1, fx1, yFront, fz1, 1, 1, nx, 0, nz, awnCol, awnCol, awnCol);

        // Colorful Indonesian shop sign board mounted right above the awning
        if (len >= 5.8 && (seed + i) % 3 !== 0) {
          const signW = Math.min(len - 1.2, 5.2);
          const midX = (x0 + x1) * 0.5 + nx * 0.22;
          const midZ = (z0 + z1) * 0.5 + nz * 0.22;
          const sx0 = midX - ux * (signW * 0.5), sz0 = midZ - uz * (signW * 0.5);
          const sx1 = midX + ux * (signW * 0.5), sz1 = midZ + uz * (signW * 0.5);
          const sy0 = shopH + 0.24;
          const sy1 = sy0 + 1.15;
          pushTri(detail.sign, sx0, sy0, sz0, su1, sv0, sx1, sy1, sz1, su0, sv1, sx1, sy0, sz1, su0, sv0, nx, 0, nz);
          pushTri(detail.sign, sx0, sy0, sz0, su1, sv0, sx0, sy1, sz0, su1, sv1, sx1, sy1, sz1, su0, sv1, nx, 0, nz);
        }
      }
    }

    // Upper facade walls (from shopH to h)
    const wallH = Math.max(0.5, h - shopH);
    const vTop = wallH / 13.5;
    pushTri(wallBucket, x0, shopH, z0, u0, 0, x1, h, z1, u1, vTop, x1, shopH, z1, u1, 0, nx, 0, nz, cBot, cTop, cBot);
    pushTri(wallBucket, x0, shopH, z0, u0, 0, x0, h, z0, u0, vTop, x1, h, z1, u1, vTop, nx, 0, nz, cBot, cTop, cTop);

    // 3D protruding roof cornice / parapet band + occasional upper balcony ledge
    if (!isLod && detail && len >= 3.0) {
      const cOut = 0.34;
      const cx0 = x0 + nx * cOut, cz0 = z0 + nz * cOut;
      const cx1 = x1 + nx * cOut, cz1 = z1 + nz * cOut;
      const cy0 = h - 0.32;
      const cy1 = h + 0.38;
      // Front face of cornice parapet
      pushTri(detail.cornice, cx0, cy0, cz0, 0, 0, cx1, cy1, cz1, 1, 1, cx1, cy0, cz1, 1, 0, nx, 0, nz);
      pushTri(detail.cornice, cx0, cy0, cz0, 0, 0, cx0, cy1, cz0, 0, 1, cx1, cy1, cz1, 1, 1, nx, 0, nz);
      // Top cap of cornice
      pushTri(detail.cornice, x0, cy1, z0, 0, 0, cx1, cy1, cz1, 1, 1, cx0, cy1, cz0, 0, 1, 0, 1, 0);
      pushTri(detail.cornice, x0, cy1, z0, 0, 0, x1, cy1, z1, 1, 0, cx1, cy1, cz1, 1, 1, 0, 1, 0);

      // 3D Balcony slab on floor 2 for 3+ story ruko
      if (h >= 10.5 && len >= 6.0 && i === 0 && (seed % 2 === 0)) {
        const by = 6.9;
        const bOut = 0.95;
        const bx0 = x0 + nx * bOut, bz0 = z0 + nz * bOut;
        const bx1 = x1 + nx * bOut, bz1 = z1 + nz * bOut;
        pushTri(detail.cornice, x0, by, z0, 0, 0, bx1, by, bz1, 1, 1, bx0, by, bz0, 0, 1, 0, 1, 0);
        pushTri(detail.cornice, x0, by, z0, 0, 0, x1, by, z1, 1, 0, bx1, by, bz1, 1, 1, 0, 1, 0);
        // Balcony railing parapet
        pushTri(detail.cornice, bx0, by, bz0, 0, 0, bx1, by + 0.85, bz1, 1, 1, bx1, by, bz1, 1, 0, nx, 0, nz);
        pushTri(detail.cornice, bx0, by, bz0, 0, 0, bx0, by + 0.85, bz0, 0, 1, bx1, by + 0.85, bz1, 1, 1, nx, 0, nz);
      }
    }
  }

  // Roof: either pitched terracotta tile roof (for ~33% of 1-2 story buildings) or flat concrete roof
  if (pitchedRoof && detail) {
    const apexY = h + Math.min(3.2, Math.max(1.6, h * 0.28));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const x0 = pts[i * 2], z0 = pts[i * 2 + 1];
      const x1 = pts[j * 2], z1 = pts[j * 2 + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const ex = (x0 + x1) * 0.5 - cx;
      const ez = (z0 + z1) * 0.5 - cz;
      const d = Math.hypot(ex, ez) || 1;
      const nx = (ex / d) * 0.55;
      const nz = (ez / d) * 0.55;
      pushTri(detail.tileRoof, x0, h + 0.25, z0, 0, 0, x1, h + 0.25, z1, len * 0.25, 0, cx, apexY, cz, len * 0.125, 1.2, nx, 0.83, nz);
    }
  } else {
    const targetRoof = isLod ? wallBucket : (detail ? detail.roof : null);
    if (targetRoof) {
      const contour: THREE.Vector2[] = [];
      for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(pts[i * 2], pts[i * 2 + 1]));
      const faces = THREE.ShapeUtils.triangulateShape(contour, []);
      const rc: [number, number, number] = [rTop * 0.85, gTop * 0.85, bTop * 0.85];
      for (const f of faces) {
        const a = contour[f[0]];
        const b2 = contour[f[1]];
        const c = contour[f[2]];
        const crossY = (b2.y - a.y) * (c.x - a.x) - (b2.x - a.x) * (c.y - a.y);
        if (crossY >= 0) {
          pushTri(targetRoof, a.x, h, a.y, a.x * 0.1, a.y * 0.1, b2.x, h, b2.y, b2.x * 0.1, b2.y * 0.1, c.x, h, c.y, c.x * 0.1, c.y * 0.1, 0, 1, 0, rc, rc, rc);
        } else {
          pushTri(targetRoof, a.x, h, a.y, a.x * 0.1, a.y * 0.1, c.x, h, c.y, c.x * 0.1, c.y * 0.1, b2.x, h, b2.y, b2.x * 0.1, b2.y * 0.1, 0, 1, 0, rc, rc, rc);
        }
      }
      // Occasional Indonesian rooftop water tank (toren biru/oranye) on flat roofs
      if (!isLod && detail && h >= 6.5 && (seed % 7) === 0) {
        if (seed % 2 === 0) detail.waterTanksBlue.push([cx, h, cz]);
        else detail.waterTanksOrange.push([cx, h, cz]);
      }
    }
  }
}

// Building polygon spatial hash for fast O(1) collision
interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  pts: number[];
}

function createSpatialCollision(buildings: SurabayaBuilding[], bounds: SurabayaMapData['meta']['bounds']) {
  const CELL = 24;
  const grid = new Map<string, BuildingCollider[]>();
  const key = (cx: number, cz: number) => cx + ',' + cz;

  for (const b of buildings) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) {
      const x = b.p[i];
      const z = b.p[i + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const col: BuildingCollider = { minX, maxX, minZ, maxZ, pts: b.p };
    const x0 = Math.floor(minX / CELL);
    const x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL);
    const z1 = Math.floor(maxZ / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = key(cx, cz);
        let arr = grid.get(k);
        if (!arr) {
          arr = [];
          grid.set(k, arr);
        }
        arr.push(col);
      }
    }
  }

  const resolveCircle = (x: number, z: number, radius: number): { x: number; z: number } => {
    let rx = Math.max(bounds.minX + 6, Math.min(bounds.maxX - 6, x));
    let rz = Math.max(bounds.minZ + 6, Math.min(bounds.maxZ - 6, z));

    const cx = Math.floor(rx / CELL);
    const cz = Math.floor(rz / CELL);
    const seen = new Set<BuildingCollider>();

    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = grid.get(key(cx + ox, cz + oz));
        if (!list) continue;
        for (const b of list) {
          if (seen.has(b)) continue;
          seen.add(b);
          if (rx + radius < b.minX || rx - radius > b.maxX || rz + radius < b.minZ || rz - radius > b.maxZ) {
            continue;
          }
          // Push out against each polygon edge
          const pts = b.pts;
          const n = pts.length / 2;
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const ax = pts[i * 2], az = pts[i * 2 + 1];
            const bx = pts[j * 2], bz = pts[j * 2 + 1];
            const abx = bx - ax, abz = bz - az;
            const abLenSq = abx * abx + abz * abz;
            if (abLenSq < 1e-4) continue;
            const t = Math.max(0, Math.min(1, ((rx - ax) * abx + (rz - az) * abz) / abLenSq));
            const px = ax + abx * t;
            const pz = az + abz * t;
            const dx = rx - px;
            const dz = rz - pz;
            const distSq = dx * dx + dz * dz;
            if (distSq < radius * radius && distSq > 1e-8) {
              const dist = Math.sqrt(distSq);
              const push = radius - dist;
              rx += (dx / dist) * push;
              rz += (dz / dist) * push;
            }
          }
        }
      }
    }

    // Keep out of Tugu Pahlawan central plinth
    const td = Math.hypot(rx, rz);
    const minTuguR = 11.8 + radius;
    if (td < minTuguR && td > 0.001) {
      rx = (rx / td) * minTuguR;
      rz = (rz / td) * minTuguR;
    }

    return { x: rx, z: rz };
  };

  // How far along a -> b the first building wall is, as a fraction (1 = nothing in the way)
  const castToWall = (ax: number, az: number, bx: number, bz: number): number => {
    const dx = bx - ax;
    const dz = bz - az;
    let nearest = 1;
    const x0 = Math.floor(Math.min(ax, bx) / CELL);
    const x1 = Math.floor(Math.max(ax, bx) / CELL);
    const z0 = Math.floor(Math.min(az, bz) / CELL);
    const z1 = Math.floor(Math.max(az, bz) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        for (const b of grid.get(key(cx, cz)) ?? []) {
          const pts = b.pts;
          const n = pts.length / 2;
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const ex = pts[j * 2] - pts[i * 2];
            const ez = pts[j * 2 + 1] - pts[i * 2 + 1];
            const det = dx * ez - dz * ex;
            if (Math.abs(det) < 1e-9) continue;
            const ox = pts[i * 2] - ax;
            const oz = pts[i * 2 + 1] - az;
            const t = (ox * ez - oz * ex) / det;
            const u = (ox * dz - oz * dx) / det;
            if (t >= 0 && t < nearest && u >= 0 && u <= 1) nearest = t;
          }
        }
      }
    }
    return nearest;
  };

  const isInsideBuilding = (x: number, z: number): boolean =>
    (grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).some((b) => isInsidePolygon(x, z, b.pts));

  return { resolveCircle, castToWall, isInsideBuilding };
}

function isInsidePolygon(x: number, z: number, pts: number[]): boolean {
  let inside = false;
  const n = pts.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const zi = pts[i * 2 + 1];
    const zj = pts[j * 2 + 1];
    if (zi > z !== zj > z && x < ((pts[j * 2] - pts[i * 2]) * (z - zi)) / (zj - zi) + pts[i * 2]) inside = !inside;
  }
  return inside;
}

// True when a spot lies on a street's asphalt
function isOnStreet(x: number, z: number, roads: SurabayaRoad[]): boolean {
  for (const r of roads) {
    if (r.t > 2) continue; // alleys are too narrow to matter
    for (let i = 0; i < r.p.length - 2; i += 2) {
      const dx = r.p[i + 2] - r.p[i];
      const dz = r.p[i + 3] - r.p[i + 1];
      const lenSq = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - r.p[i]) * dx + (z - r.p[i + 1]) * dz) / lenSq));
      if (Math.hypot(x - r.p[i] - dx * t, z - r.p[i + 1] - dz * t) < r.w * 0.5) return true;
    }
  }
  return false;
}

interface ChunkData {
  cx: number;
  cz: number;
  centerX: number;
  centerZ: number;
  roads: SurabayaRoad[];
  buildings: SurabayaBuilding[];
  nearGroup: THREE.Group | null;
  farGroup: THREE.Group | null;
  state: 'none' | 'far' | 'near';
}

export function buildSurabayaWorld(mapData: SurabayaMapData): SurabayaWorld {
  const group = new THREE.Group();
  const mats = createSurabayaMaterials();
  const { resolveCircle, castToWall, isInsideBuilding } = createSpatialCollision(mapData.buildings, mapData.meta.bounds);
  // Trees and lamps may not stand on the asphalt or inside a building
  const isBlockedSpot = (x: number, z: number) => isOnStreet(x, z, mapData.roads) || isInsideBuilding(x, z);

  // Large neutral ground plane covering the entire Surabaya basin
  const groundMat = new THREE.MeshStandardMaterial({ color: 0xbcb8ae, roughness: 0.94, metalness: 0.0 });
  // Split into 60 m tiles: two kilometre-long triangles lose depth precision and flicker over the roads
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600, 60, 60), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(130, 0, 790);
  ground.receiveShadow = true;
  group.add(ground);

  // Static merged parks & waters (very small count: 29 parks, 5 waters -> 2 draw calls!)
  const parkBucket = makeBucket(false);
  for (const pk of mapData.parks) appendFlatPolygon(parkBucket, pk.p, 0.02, 0.04);
  const parkGeo = bucketToGeometry(parkBucket);
  if (parkGeo) {
    const parkMesh = new THREE.Mesh(parkGeo, mats.parkGrass);
    parkMesh.receiveShadow = true;
    group.add(parkMesh);
  }

  const waterBucket = makeBucket(false);
  for (const wt of mapData.waters) appendFlatPolygon(waterBucket, wt.p, 0.012, 0.02);
  const waterGeo = bucketToGeometry(waterBucket);
  if (waterGeo) {
    const waterMesh = new THREE.Mesh(waterGeo, mats.water);
    group.add(waterMesh);
  }

  // Recognizable Surabaya Landmarks (Tugu Pahlawan + Plaza + Museum 10 Nov + Gedung Siola + Hotel Majapahit)
  const landmarks = createSurabayaLandmarks(mats.tileRoof);
  group.add(landmarks.group);

  // Intersections (zebra crossings, animated traffic lights) & gentle kid-friendly NPC traffic
  const traffic = createSurabayaTraffic();
  group.add(traffic.group);

  // Shared materials for trees & street lamps
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.9 });
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.85 });
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x2c333d, roughness: 0.45, metalness: 0.65 });
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xf4f4f0,
    emissive: new THREE.Color(0xffdfa0),
    emissiveIntensity: 0.1,
    roughness: 0.25,
  });

  // Partition roads and buildings into 200m x 200m chunks
  const CHUNK_SIZE = 200;
  const chunks = new Map<string, ChunkData>();
  const getChunk = (cx: number, cz: number): ChunkData => {
    const k = cx + ',' + cz;
    let c = chunks.get(k);
    if (!c) {
      c = {
        cx,
        cz,
        centerX: (cx + 0.5) * CHUNK_SIZE,
        centerZ: (cz + 0.5) * CHUNK_SIZE,
        roads: [],
        buildings: [],
        nearGroup: null,
        farGroup: null,
        state: 'none',
      };
      chunks.set(k, c);
    }
    return c;
  };

  for (const r of mapData.roads) {
    const mx = r.p[Math.floor(r.p.length / 4) * 2];
    const mz = r.p[Math.floor(r.p.length / 4) * 2 + 1];
    getChunk(Math.floor(mx / CHUNK_SIZE), Math.floor(mz / CHUNK_SIZE)).roads.push(r);
  }
  for (const b of mapData.buildings) {
    let sx = 0, sz = 0;
    const n = b.p.length / 2;
    for (let i = 0; i < n; i++) {
      sx += b.p[i * 2];
      sz += b.p[i * 2 + 1];
    }
    getChunk(Math.floor(sx / n / CHUNK_SIZE), Math.floor(sz / n / CHUNK_SIZE)).buildings.push(b);
  }

  // Reusable small geometries for chunk instanced trees & lamps
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 2.8, 7);
  trunkGeo.translate(0, 1.4, 0);
  const lobe1 = new THREE.IcosahedronGeometry(1.75, 1);
  lobe1.scale(1.35, 0.72, 1.25);
  lobe1.translate(0, 4.1, 0);
  const lobe2 = new THREE.IcosahedronGeometry(1.35, 1);
  lobe2.scale(1.2, 0.68, 1.15);
  lobe2.translate(1.25, 3.65, 0.55);
  const lobe3 = new THREE.IcosahedronGeometry(1.3, 1);
  lobe3.scale(1.15, 0.7, 1.2);
  lobe3.translate(-1.15, 3.75, -0.65);
  const foliageGeo = mergeGeometries([lobe1, lobe2, lobe3], false)!;
  lobe1.dispose(); lobe2.dispose(); lobe3.dispose();
  const tankGeo = new THREE.CylinderGeometry(0.62, 0.62, 1.35, 9);
  tankGeo.translate(0, 0.68, 0);

  const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 6.2, 6);
  poleGeo.translate(0, 3.1, 0);
  const headGeo = new THREE.BoxGeometry(0.55, 0.14, 0.32);
  headGeo.translate(0.55, 6.15, 0);

  const buildNearChunk = (c: ChunkData): THREE.Group => {
    const cg = new THREE.Group();
    const sidewalkBucket = makeBucket(false);
    const roadBucket = makeBucket(false);
    const laneBucket = makeBucket(false);
    const wallBuckets = mats.facades.map(() => makeBucket(true));
    const detail: ChunkDetailBuckets = {
      shopfront: makeBucket(false),
      roof: makeBucket(true),
      tileRoof: makeBucket(false),
      cornice: makeBucket(false),
      awning: makeBucket(true),
      sign: makeBucket(false),
      waterTanksBlue: [],
      waterTanksOrange: [],
    };

    const treePositions: Array<[number, number, number]> = [];
    const lampPositions: Array<[number, number, number]> = [];

    for (const r of c.roads) {
      const yRoad = 0.032 + (3 - r.t) * 0.004;
      if (r.t <= 2) {
        appendRibbon(sidewalkBucket, r.p, r.w + (r.t <= 1 ? 3.2 : 1.6), 0.018, 0.2, false);
      }
      appendRibbon(roadBucket, r.p, r.w, yRoad, 0.14, r.t <= 2);
      if (r.t <= 1) {
        appendLaneMarkings(laneBucket, r.p, r.w, yRoad + 0.015);
        // Place roadside street lamps & tropical trees along primary/secondary boulevards
        const nPts = r.p.length / 2;
        let stepAcc = 0;
        for (let i = 0; i < nPts - 1; i++) {
          const x0 = r.p[i * 2], z0 = r.p[i * 2 + 1];
          const x1 = r.p[(i + 1) * 2], z1 = r.p[(i + 1) * 2 + 1];
          const dx = x1 - x0, dz = z1 - z0;
          const len = Math.hypot(dx, dz);
          if (len < 2) continue;
          const ux = dx / len, uz = dz / len;
          const px = -uz, pz = ux;
          const ang = Math.atan2(dx, dz);
          let d = 8 - (stepAcc % 24);
          if (d < 0) d += 24;
          while (d < len) {
            const bx = x0 + ux * d;
            const bz = z0 + uz * d;
            const side = ((Math.floor((stepAcc + d) / 24) % 2) === 0) ? 1 : -1;
            const off = (r.w * 0.5 + 1.0) * side;
            const lampX = bx + px * off;
            const lampZ = bz + pz * off;
            if (!isBlockedSpot(lampX, lampZ)) {
              lampPositions.push([lampX, lampZ, ang + (side > 0 ? Math.PI : 0)]);
            }
            if (r.t === 0 && treePositions.length < 40) {
              const tOff = (r.w * 0.5 + 2.6) * (-side);
              const treeX = bx + px * tOff;
              const treeZ = bz + pz * tOff;
              if (!isBlockedSpot(treeX, treeZ)) {
                treePositions.push([treeX, treeZ, 0.85 + ((Math.abs(Math.floor(bx + bz)) % 5) * 0.1)]);
              }
            }
            d += 24;
          }
          stepAcc += len;
        }
      }
    }

    // Extra park trees in Komplek Tugu Pahlawan (chunk 0,0 / -1,0)
    if (Math.abs(c.centerX) < 150 && Math.abs(c.centerZ) < 150) {
      const parkTrees: Array<[number, number, number]> = [
        [-38, -28, 1.3], [-45, 18, 1.2], [-34, 52, 1.35], [-18, 72, 1.15],
        [24, 68, 1.25], [44, 48, 1.3], [48, -24, 1.2], [28, -48, 1.15],
        [-22, -46, 1.2], [54, 12, 1.1], [54, 82, 1.2], [-52, 68, 1.15],
      ];
      for (const pt of parkTrees) treePositions.push(pt);
    }

    for (const b of c.buildings) {
      const st = Math.abs(b.id) % Math.min(5, mats.facades.length);
      appendBuilding(wallBuckets[st], detail, b.p, b.h, b.id, false);
    }

    const swGeo = bucketToGeometry(sidewalkBucket);
    if (swGeo) {
      const m = new THREE.Mesh(swGeo, mats.sidewalk);
      m.receiveShadow = true;
      cg.add(m);
    }
    const rdGeo = bucketToGeometry(roadBucket);
    if (rdGeo) {
      const m = new THREE.Mesh(rdGeo, mats.asphalt);
      m.receiveShadow = true;
      cg.add(m);
    }
    const lnGeo = bucketToGeometry(laneBucket);
    if (lnGeo) {
      cg.add(new THREE.Mesh(lnGeo, mats.laneMarking));
    }
    wallBuckets.forEach((wb, idx) => {
      const g = bucketToGeometry(wb);
      if (g) {
        const m = new THREE.Mesh(g, mats.facades[idx]);
        m.castShadow = true;
        m.receiveShadow = true;
        cg.add(m);
      }
    });
    const rfGeo = bucketToGeometry(detail.roof);
    if (rfGeo) {
      const m = new THREE.Mesh(rfGeo, mats.roof);
      m.receiveShadow = true;
      cg.add(m);
    }
    const trGeo = bucketToGeometry(detail.tileRoof);
    if (trGeo) {
      const m = new THREE.Mesh(trGeo, mats.tileRoof);
      m.castShadow = true;
      m.receiveShadow = true;
      cg.add(m);
    }
    const sfGeo = bucketToGeometry(detail.shopfront);
    if (sfGeo) {
      const m = new THREE.Mesh(sfGeo, mats.shopfront);
      m.receiveShadow = true;
      cg.add(m);
    }
    const cnGeo = bucketToGeometry(detail.cornice);
    if (cnGeo) {
      const m = new THREE.Mesh(cnGeo, mats.cornice);
      m.castShadow = true;
      cg.add(m);
    }
    const awGeo = bucketToGeometry(detail.awning);
    if (awGeo) {
      const m = new THREE.Mesh(awGeo, mats.awningMat);
      m.castShadow = true;
      cg.add(m);
    }
    const sgGeo = bucketToGeometry(detail.sign);
    if (sgGeo) {
      cg.add(new THREE.Mesh(sgGeo, mats.shopSignAtlas));
    }
    if (detail.waterTanksBlue.length > 0) {
      const inst = new THREE.InstancedMesh(tankGeo, mats.waterTankBlue, detail.waterTanksBlue.length);
      const d = new THREE.Object3D();
      detail.waterTanksBlue.forEach(([x, y, z], i) => {
        d.position.set(x, y, z); d.rotation.set(0, 0, 0); d.scale.setScalar(1); d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);
      });
      cg.add(inst);
    }
    if (detail.waterTanksOrange.length > 0) {
      const inst = new THREE.InstancedMesh(tankGeo, mats.waterTankOrange, detail.waterTanksOrange.length);
      const d = new THREE.Object3D();
      detail.waterTanksOrange.forEach(([x, y, z], i) => {
        d.position.set(x, y, z); d.rotation.set(0, 0, 0); d.scale.setScalar(1); d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);
      });
      cg.add(inst);
    }

    // Instanced trees for this chunk (2 draw calls)
    if (treePositions.length > 0) {
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
      const canopies = new THREE.InstancedMesh(foliageGeo, foliageMat, treePositions.length);
      const dummy = new THREE.Object3D();
      treePositions.forEach(([tx, tz, sc], i) => {
        dummy.position.set(tx, 0, tz);
        dummy.rotation.set(0, (tx * 0.7 + tz * 0.3) % 6.28, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        canopies.setMatrixAt(i, dummy.matrix);
      });
      trunks.castShadow = true;
      canopies.castShadow = true;
      cg.add(trunks, canopies);
    }

    // Instanced street lamps for this chunk (2 draw calls)
    if (lampPositions.length > 0) {
      const poles = new THREE.InstancedMesh(poleGeo, lampPoleMat, lampPositions.length);
      const heads = new THREE.InstancedMesh(headGeo, lampHeadMat, lampPositions.length);
      const dummy = new THREE.Object3D();
      lampPositions.forEach(([lx, lz, rot], i) => {
        dummy.position.set(lx, 0, lz);
        dummy.rotation.set(0, rot, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);
        heads.setMatrixAt(i, dummy.matrix);
      });
      cg.add(poles, heads);
    }

    return cg;
  };

  const buildFarChunk = (c: ChunkData): THREE.Group => {
    const cg = new THREE.Group();
    const lodBucket = makeBucket(true);
    for (const b of c.buildings) {
      appendBuilding(lodBucket, null, b.p, b.h, b.id, true);
    }
    const g = bucketToGeometry(lodBucket);
    if (g) {
      cg.add(new THREE.Mesh(g, mats.lodBlock));
    }
    const roadBucket = makeBucket(false);
    for (const r of c.roads) {
      if (r.t <= 1) appendRibbon(roadBucket, r.p, r.w, 0.032, 0.1, false);
    }
    const rg = bucketToGeometry(roadBucket);
    if (rg) cg.add(new THREE.Mesh(rg, mats.asphalt));
    return cg;
  };

  // === 12 COLLECTIBLE STARS along Tugu Pahlawan -> Jl. Pahlawan -> Jl. Gemblongan -> Jl. Tunjungan ===
  const starCoords: Array<[number, number]> = [
    [62, 16],     // Tugu Pahlawan East Plaza
    [85, 65],     // Jalan Pahlawan North
    [86, 130],    // Jalan Pahlawan Mid
    [55, 270],    // Jalan Pahlawan South
    [-25, 425],   // Jalan Pahlawan Bend
    [-115, 610],  // Jalan Pahlawan -> Gemblongan
    [-110, 860],  // Jalan Gemblongan
    [-85, 1110],  // Gedung Siola / Tunjungan North
    [-25, 1235],  // Jalan Tunjungan Heritage
    [45, 1365],   // Jalan Tunjungan Mid
    [125, 1510],  // Near Hotel Majapahit
    [205, 1645],  // Jalan Tunjungan South
  ];

  const stars: StarCollectible[] = [];
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffd13b,
    emissive: new THREE.Color(0xff9f1c),
    emissiveIntensity: 0.75,
    roughness: 0.22,
    metalness: 0.45,
  });
  const starRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
  const starGeo = new THREE.OctahedronGeometry(0.95, 0);
  const ringGeo = new THREE.TorusGeometry(1.3, 0.07, 8, 20);

  for (const [sx, sz] of starCoords) {
    const sg = new THREE.Group();
    const core = new THREE.Mesh(starGeo, starMat);
    const ring = new THREE.Mesh(ringGeo, starRingMat);
    ring.rotation.x = Math.PI / 2;
    sg.add(core, ring);
    sg.position.set(sx, 1.85, sz);
    group.add(sg);
    stars.push({ mesh: sg, position: new THREE.Vector3(sx, 1.85, sz), collected: false, baseY: 1.85 });
  }

  // Dynamic wet-road planar reflection plane that follows the player at night
  const wetRoadReflection = createWetRoadReflection();
  wetRoadReflection.mesh.position.y = 0.048;
    group.add(wetRoadReflection.mesh);

  let currentQuality: GraphicsQuality = 'medium';
  const focusPos = new THREE.Vector3(64, 0, 18);
  let lastChunkX = 9999;
  let lastChunkZ = 9999;
  let nearCount = 0;
  let farCount = 0;

  const updateChunks = (focusX: number, focusZ: number, force = false) => {
    const pcx = Math.floor(focusX / CHUNK_SIZE);
    const pcz = Math.floor(focusZ / CHUNK_SIZE);
    if (!force && pcx === lastChunkX && pcz === lastChunkZ) return;
    lastChunkX = pcx;
    lastChunkZ = pcz;

    const nearR = 1;
    const farR = currentQuality === 'low' ? 2 : 3;

    nearCount = 0;
    farCount = 0;

    for (const c of chunks.values()) {
      const dist = Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz));
      const targetState: ChunkData['state'] = dist <= nearR ? 'near' : dist <= farR ? 'far' : 'none';
      if (targetState === 'near') {
        if (!c.nearGroup) {
          c.nearGroup = buildNearChunk(c);
          group.add(c.nearGroup);
        }
        c.nearGroup.visible = true;
        if (c.farGroup) c.farGroup.visible = false;
        nearCount++;
      } else if (targetState === 'far') {
        if (!c.farGroup) {
          c.farGroup = buildFarChunk(c);
          group.add(c.farGroup);
        }
        c.farGroup.visible = true;
        if (c.nearGroup) c.nearGroup.visible = false;
        farCount++;
      } else {
        if (c.nearGroup) c.nearGroup.visible = false;
        if (c.farGroup) c.farGroup.visible = false;
      }
      c.state = targetState;
    }
  };

  // Pre-warm chunks around spawn (Tugu Pahlawan / Jl. Pahlawan)
  updateChunks(80, 35, true);

  return {
    group,
    mapData,
    stars,
    resolveCircle,
    castToWall,
    setNightMode(isNight: boolean) {
      mats.setNight(isNight);
      landmarks.setNight(isNight);
      traffic.setNight(isNight);
      wetRoadReflection.setNightMode(isNight);
      lampHeadMat.emissiveIntensity = isNight ? 2.6 : 0.1;
      groundMat.color.setHex(isNight ? 0x2a3140 : 0xbcb8ae);
    },
    setQuality(q: GraphicsQuality) {
      currentQuality = q;
      wetRoadReflection.setQuality(q);
      updateChunks(lastChunkX * CHUNK_SIZE, lastChunkZ * CHUNK_SIZE, true);
    },
    setReflectionQuality(q: ReflectionQuality) {
      wetRoadReflection.setQuality(q);
    },
    update(dt: number, elapsed: number, focusX: number, focusZ: number) {
      updateChunks(focusX, focusZ, false);
      // Keep wet-road reflector centered under player (snapped to 4m to avoid shimmer)
      wetRoadReflection.mesh.position.x = Math.round(focusX / 4) * 4;
      wetRoadReflection.mesh.position.z = Math.round(focusZ / 4) * 4;
      wetRoadReflection.update(elapsed);
      focusPos.set(focusX, 0, focusZ);
      traffic.update(dt, elapsed, focusPos);

      for (const s of stars) {
        if (!s.collected) {
          s.mesh.rotation.y += dt * 1.9;
          s.mesh.position.y = s.baseY + Math.sin(elapsed * 2.6 + s.position.x * 0.1) * 0.25;
        }
      }
    },
    getChunkStats() {
      return { near: nearCount, far: farCount, total: chunks.size };
    },
  };
}
