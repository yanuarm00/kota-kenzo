import * as THREE from 'three';
import { createSurabayaMaterials } from './facades';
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

function appendBuilding(
  wallBucket: GeomBucket,
  roofBucket: GeomBucket | null,
  pts: number[],
  h: number,
  seed: number,
  isLod: boolean
) {
  const n = pts.length / 2;
  if (n < 3) return;

  // Deterministic subtle tint per building
  const tint = 0.88 + ((seed % 19) / 19) * 0.16;
  const rTop = tint;
  const gTop = tint * (0.97 + ((seed % 7) / 7) * 0.04);
  const bTop = tint * (0.94 + ((seed % 11) / 11) * 0.06);
  const aoBot = 0.68;
  const cTop: [number, number, number] = [rTop, gTop, bTop];
  const cBot: [number, number, number] = [rTop * aoBot, gTop * aoBot, bTop * aoBot];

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

    const u0 = uAcc / 12.0;
    const u1 = (uAcc + len) / 12.0;
    uAcc += len;
    const vTop = h / 13.5;

    // Outward-facing wall quad
    pushTri(wallBucket, x0, 0, z0, u0, 0, x1, h, z1, u1, vTop, x1, 0, z1, u1, 0, nx, 0, nz, cBot, cTop, cBot);
    pushTri(wallBucket, x0, 0, z0, u0, 0, x0, h, z0, u0, vTop, x1, h, z1, u1, vTop, nx, 0, nz, cBot, cTop, cTop);
  }

  // Roof cap
  const targetRoof = isLod ? wallBucket : roofBucket;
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
  }
}

// Build iconic Surabaya Tugu Pahlawan obelisk monument at (0, 0)
function buildTuguPahlawanLandmark(): { group: THREE.Group; setNightMode: (n: boolean) => void } {
  const g = new THREE.Group();
  g.name = 'tugu-pahlawan';

  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf0ece3, roughness: 0.45, metalness: 0.08 });
  const graniteMat = new THREE.MeshStandardMaterial({ color: 0xc2bdb4, roughness: 0.65, metalness: 0.05 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x9b7a46, roughness: 0.35, metalness: 0.65 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.25, metalness: 0.78 });

  // Ceremonial paved plaza
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(28, 29, 0.22, 32), graniteMat);
  plaza.position.y = 0.11;
  plaza.receiveShadow = true;
  g.add(plaza);

  // Stepped octagonal plinth (3 tiers)
  const tiers = [
    { r: 11.5, h: 0.7, y: 0.55 },
    { r: 8.6, h: 0.9, y: 1.35 },
    { r: 5.8, h: 1.5, y: 2.55 },
  ];
  for (const t of tiers) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.96, t.r, t.h, 8), marbleMat);
    m.position.y = t.y;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }

  // Bronze relief collar at base of obelisk
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 2.2, 10), bronzeMat);
  collar.position.y = 4.4;
  collar.castShadow = true;
  g.add(collar);

  // Iconic fluted tapering obelisk spire (10 flutes for 10 November!)
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 2.8, 30.0, 10), marbleMat);
  spire.position.y = 20.5;
  spire.castShadow = true;
  spire.receiveShadow = true;
  g.add(spire);

  // Sculpted apex dome + flame finial
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.0, 3.2, 10), goldMat);
  cap.position.y = 37.1;
  g.add(cap);

  // Twin Indonesian Merah-Putih flagpoles flanking the east approach (facing Jl. Pahlawan)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.3, metalness: 0.75 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.6 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8f9fa, roughness: 0.6 });
  for (const fz of [-10, 10]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 12, 8), poleMat);
    pole.position.set(22, 6, fz);
    g.add(pole);
    const flagTop = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 0.06), redMat);
    flagTop.position.set(23.3, 11.4, fz);
    g.add(flagTop);
    const flagBot = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 0.06), whiteMat);
    flagBot.position.set(23.3, 10.65, fz);
    g.add(flagBot);
  }

  // Warm uplights at night
  const uplight = new THREE.PointLight(0xffe0a3, 0, 55, 1.4);
  uplight.position.set(6, 6, 6);
  g.add(uplight);

  return {
    group: g,
    setNightMode(isNight: boolean) {
      uplight.intensity = isNight ? 55 : 0;
      marbleMat.emissive.setHex(isNight ? 0x3b3224 : 0x000000);
      marbleMat.emissiveIntensity = isNight ? 0.38 : 0;
    },
  };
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

  return (x: number, z: number, radius: number): { x: number; z: number } => {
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

  // Large neutral ground plane covering the entire Surabaya basin
  const groundMat = new THREE.MeshStandardMaterial({ color: 0xbcb8ae, roughness: 0.94, metalness: 0.0 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(130, 0, 790);
  ground.receiveShadow = true;
  group.add(ground);

  // Static merged parks & waters (very small count: 29 parks, 5 waters -> 2 draw calls!)
  const parkBucket = makeBucket(false);
  for (const pk of mapData.parks) appendFlatPolygon(parkBucket, pk.p, 0.02, 0.04);
  const parkGeo = bucketToGeometry(parkBucket);
  if (parkGeo) {
    const parkMesh = new THREE.Mesh(parkGeo, mats.parkMaterial);
    parkMesh.receiveShadow = true;
    group.add(parkMesh);
  }

  const waterBucket = makeBucket(false);
  for (const wt of mapData.waters) appendFlatPolygon(waterBucket, wt.p, 0.012, 0.02);
  const waterGeo = bucketToGeometry(waterBucket);
  if (waterGeo) {
    const waterMesh = new THREE.Mesh(waterGeo, mats.waterMaterial);
    group.add(waterMesh);
  }

  // Tugu Pahlawan landmark at origin (0, 0)
  const tugu = buildTuguPahlawanLandmark();
  group.add(tugu.group);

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
  const foliageGeo = new THREE.IcosahedronGeometry(1.9, 1);
  foliageGeo.scale(1.1, 0.85, 1.1);
  foliageGeo.translate(0, 3.8, 0);

  const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 6.2, 6);
  poleGeo.translate(0, 3.1, 0);
  const headGeo = new THREE.BoxGeometry(0.55, 0.14, 0.32);
  headGeo.translate(0.55, 6.15, 0);

  const buildNearChunk = (c: ChunkData): THREE.Group => {
    const cg = new THREE.Group();
    const sidewalkBucket = makeBucket(false);
    const roadBucket = makeBucket(false);
    const laneBucket = makeBucket(false);
    const wallBuckets = mats.wallMaterials.map(() => makeBucket(true));
    const roofBucket = makeBucket(true);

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
            lampPositions.push([bx + px * off, bz + pz * off, ang + (side > 0 ? Math.PI : 0)]);
            if (r.t === 0 && treePositions.length < 40) {
              const tOff = (r.w * 0.5 + 2.6) * (-side);
              treePositions.push([bx + px * tOff, bz + pz * tOff, 0.85 + ((Math.abs(Math.floor(bx + bz)) % 5) * 0.1)]);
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
      const st = Math.max(0, Math.min(mats.wallMaterials.length - 1, b.s));
      appendBuilding(wallBuckets[st], roofBucket, b.p, b.h, b.id, false);
    }

    const swGeo = bucketToGeometry(sidewalkBucket);
    if (swGeo) {
      const m = new THREE.Mesh(swGeo, mats.sidewalkMaterial);
      m.receiveShadow = true;
      cg.add(m);
    }
    const rdGeo = bucketToGeometry(roadBucket);
    if (rdGeo) {
      const m = new THREE.Mesh(rdGeo, mats.roadMaterial);
      m.receiveShadow = true;
      cg.add(m);
    }
    const lnGeo = bucketToGeometry(laneBucket);
    if (lnGeo) {
      cg.add(new THREE.Mesh(lnGeo, mats.laneMarkingMaterial));
    }
    wallBuckets.forEach((wb, idx) => {
      const g = bucketToGeometry(wb);
      if (g) {
        const m = new THREE.Mesh(g, mats.wallMaterials[idx]);
        m.castShadow = true;
        m.receiveShadow = true;
        cg.add(m);
      }
    });
    const rfGeo = bucketToGeometry(roofBucket);
    if (rfGeo) {
      const m = new THREE.Mesh(rfGeo, mats.roofMaterial);
      m.receiveShadow = true;
      cg.add(m);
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
      cg.add(new THREE.Mesh(g, mats.lodMaterial));
    }
    const roadBucket = makeBucket(false);
    for (const r of c.roads) {
      if (r.t <= 1) appendRibbon(roadBucket, r.p, r.w, 0.032, 0.1, false);
    }
    const rg = bucketToGeometry(roadBucket);
    if (rg) cg.add(new THREE.Mesh(rg, mats.roadMaterial));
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

  const resolveCircle = createSpatialCollision(mapData.buildings, mapData.meta.bounds);

  let currentQuality: GraphicsQuality = 'medium';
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

    const nearR = currentQuality === 'low' ? 1 : 2;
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
    setNightMode(isNight: boolean) {
      mats.setNightMode(isNight);
      tugu.setNightMode(isNight);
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
