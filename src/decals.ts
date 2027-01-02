import * as THREE from 'three';

export interface DecalRoadLike {
  p: number[];
  w: number;
  t: number;
}

const TILE_W = 256;
const TILE_H = 256;
const ATLAS_COLS = 4;
const ATLAS_ROWS = 2;

function seeded(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

let cachedDecalMat: THREE.MeshStandardMaterial | null = null;

function drawAsphaltCracks(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const branch = (x: number, y: number, ang: number, len: number, width: number, seed: number) => {
    if (len < 12 || width < 0.7) return;
    const steps = 4;
    let cx = x;
    let cy = y;
    let ca = ang;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let i = 1; i <= steps; i++) {
      ca += (seeded(seed + i * 7.3) - 0.5) * 0.55;
      cx += Math.cos(ca) * (len / steps);
      cy += Math.sin(ca) * (len / steps);
      ctx.lineTo(cx, cy);
    }
    ctx.strokeStyle = 'rgba(20, 22, 26, 0.78)';
    ctx.lineWidth = width;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(130, 134, 140, 0.22)';
    ctx.lineWidth = width * 1.9;
    ctx.stroke();

    const sub = 1 + Math.floor(seeded(seed + 19.1) * 2);
    for (let b = 0; b < sub; b++) {
      const ba = ca + (b === 0 ? 0.55 : -0.62) * (0.6 + seeded(seed + b * 11) * 0.7);
      branch(cx, cy, ba, len * 0.62, width * 0.68, seed + 31 + b * 17);
    }
  };

  branch(128, 128, 0.3, 62, 3.2, 1);
  branch(128, 128, 2.35, 58, 3.0, 43);
  branch(128, 128, -1.65, 54, 2.8, 89);
  ctx.restore();
}

function drawTarPatch(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  ctx.save();
  ctx.translate(ox, oy);
  // Subtle irregular dark bitumen patch
  const pts: Array<[number, number]> = [
    [48, 74], [116, 48], [198, 66], [216, 136],
    [186, 198], [98, 208], [42, 162],
  ];
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(26, 28, 33, 0.58)';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(18, 20, 24, 0.76)';
  ctx.stroke();

  // Internal crack seal squiggles
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(14, 16, 20, 0.65)';
  ctx.beginPath();
  ctx.moveTo(72, 128);
  ctx.bezierCurveTo(106, 102, 146, 152, 188, 124);
  ctx.stroke();

  for (let i = 0; i < 160; i++) {
    const x = 52 + seeded(200 + i * 3) * 150;
    const y = 58 + seeded(200 + i * 3 + 1) * 140;
    ctx.fillStyle = seeded(200 + i * 5) > 0.5 ? 'rgba(65, 68, 74, 0.25)' : 'rgba(10, 11, 14, 0.3)';
    ctx.fillRect(x, y, 3, 3);
  }
  ctx.restore();
}

function drawOilStain(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  ctx.save();
  ctx.translate(ox, oy);
  const blobs = [
    { x: 128, y: 128, r: 78, col: 'rgba(28, 26, 22, 0.44)' },
    { x: 96, y: 108, r: 46, col: 'rgba(34, 30, 24, 0.34)' },
    { x: 158, y: 146, r: 44, col: 'rgba(24, 28, 34, 0.34)' },
    { x: 132, y: 124, r: 28, col: 'rgba(42, 34, 48, 0.24)' },
  ];
  for (const b of blobs) {
    const g = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, b.r);
    g.addColorStop(0, b.col);
    g.addColorStop(0.65, b.col.replace(/0\.\d+\)/, '0.18)'));
    g.addColorStop(1, 'rgba(20, 20, 20, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tiny drips around edge
  for (let i = 0; i < 16; i++) {
    const a = seeded(300 + i * 7) * Math.PI * 2;
    const d = 48 + seeded(300 + i * 9) * 52;
    const r = 3 + seeded(300 + i * 11) * 7;
    ctx.fillStyle = 'rgba(22, 22, 24, 0.35)';
    ctx.beginPath();
    ctx.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawManholeCover(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  ctx.save();
  ctx.translate(ox + 128, oy + 128);
  // Subtle grime ring on asphalt
  const grime = ctx.createRadialGradient(0, 0, 74, 0, 0, 108);
  grime.addColorStop(0, 'rgba(24, 22, 20, 0.45)');
  grime.addColorStop(1, 'rgba(24, 22, 20, 0)');
  ctx.fillStyle = grime;
  ctx.beginPath();
  ctx.arc(0, 0, 108, 0, Math.PI * 2);
  ctx.fill();

  // Outer collar
  ctx.fillStyle = '#3b3d42';
  ctx.beginPath();
  ctx.arc(0, 0, 88, 0, Math.PI * 2);
  ctx.fill();

  // Inner lid
  ctx.fillStyle = '#4e4844';
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#252629';
  ctx.stroke();

  // Radial cast-iron ribs & concentric rings
  ctx.strokeStyle = '#302c2a';
  ctx.lineWidth = 5;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 26, Math.sin(a) * 26);
    ctx.lineTo(Math.cos(a) * 70, Math.sin(a) * 70);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.stroke();

  // Lifting key holes
  ctx.fillStyle = '#18191b';
  ctx.fillRect(-10, -4, 6, 8);
  ctx.fillRect(4, -4, 6, 8);
  ctx.restore();
}

function drawSidewalkCrack(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  ctx.save();
  ctx.translate(ox, oy);
  // Subtle joint grime smear
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 100);
  g.addColorStop(0, 'rgba(62, 56, 48, 0.30)');
  g.addColorStop(1, 'rgba(62, 56, 48, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(128, 128, 100, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(28, 148);
  ctx.lineTo(74, 132);
  ctx.lineTo(118, 142);
  ctx.lineTo(156, 114);
  ctx.lineTo(198, 124);
  ctx.lineTo(226, 98);
  ctx.strokeStyle = 'rgba(42, 38, 34, 0.72)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Small side fracture & moss fleck
  ctx.beginPath();
  ctx.moveTo(118, 142);
  ctx.lineTo(126, 178);
  ctx.lineTo(148, 198);
  ctx.lineWidth = 2.6;
  ctx.stroke();

  for (let i = 0; i < 18; i++) {
    const x = 60 + seeded(500 + i * 5) * 140;
    const y = 100 + seeded(500 + i * 7) * 58;
    ctx.fillStyle = 'rgba(68, 86, 52, 0.28)';
    ctx.beginPath();
    ctx.arc(x, y, 2 + seeded(500 + i * 9) * 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGumAndScuffs(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  ctx.save();
  ctx.translate(ox, oy);
  // Dark shoe scuffs
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.translate(55 + seeded(600 + i * 5) * 145, 55 + seeded(600 + i * 7) * 145);
    ctx.rotate(seeded(600 + i * 9) * Math.PI);
    ctx.fillStyle = 'rgba(48, 44, 40, 0.26)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Old flattened chewing-gum spots
  const gumCols = ['#4f4b48', '#8d8882', '#6e5e5a', '#3c3937', '#a69fa0'];
  for (let i = 0; i < 22; i++) {
    const x = 36 + seeded(650 + i * 3) * 184;
    const y = 36 + seeded(650 + i * 3 + 1) * 184;
    const rx = 5 + seeded(650 + i * 5) * 8;
    const ry = 4 + seeded(650 + i * 7) * 6.5;
    ctx.fillStyle = gumCols[i % gumCols.length];
    ctx.globalAlpha = 0.45 + seeded(650 + i * 11) * 0.3;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, seeded(650 + i * 13) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFallenLeaves(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  ctx.save();
  ctx.translate(ox, oy);
  const colors = ['#9a6a2e', '#b57b2c', '#7c5326', '#697236', '#c28d38', '#84502b'];
  for (let i = 0; i < 34; i++) {
    const a = seeded(750 + i * 5) * Math.PI * 2;
    const r = Math.sqrt(seeded(750 + i * 7)) * 96;
    const x = 128 + Math.cos(a) * r;
    const y = 128 + Math.sin(a) * r;
    const len = 8 + seeded(750 + i * 11) * 11;
    const wid = 4 + seeded(750 + i * 13) * 4.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(seeded(750 + i * 17) * Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 16, 10, 0.25)';
    ctx.beginPath();
    ctx.ellipse(1.5, 2, len, wid, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.quadraticCurveTo(0, -wid * 1.4, len, 0);
    ctx.quadraticCurveTo(0, wid * 1.4, -len, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(50, 32, 16, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-len * 0.7, 0);
    ctx.lineTo(len * 0.7, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawStormDrainGrate(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  ctx.save();
  ctx.translate(ox, oy);
  // Dark grime frame around curb drain
  ctx.fillStyle = 'rgba(28, 26, 24, 0.42)';
  ctx.fillRect(16, 52, 224, 152);
  // Cast-iron frame
  ctx.fillStyle = '#3b3e42';
  ctx.fillRect(28, 64, 200, 128);
  // Dark drainage interior
  ctx.fillStyle = '#121518';
  ctx.fillRect(42, 76, 172, 104);
  // Parallel cast-iron grate bars
  ctx.fillStyle = '#50555c';
  for (let i = 0; i < 8; i++) {
    ctx.fillRect(46 + i * 21.5, 76, 9, 104);
  }
  // Center divider rib
  ctx.fillStyle = '#3e4248';
  ctx.fillRect(42, 122, 172, 12);
  // Curb shadow lip
  ctx.fillStyle = 'rgba(10, 10, 12, 0.55)';
  ctx.fillRect(28, 64, 200, 8);
  ctx.restore();
}

export function getDecalMaterial(): THREE.MeshStandardMaterial {
  if (cachedDecalMat) return cachedDecalMat;
  const c = document.createElement('canvas');
  c.width = TILE_W * ATLAS_COLS;
  c.height = TILE_H * ATLAS_ROWS;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  drawAsphaltCracks(ctx, 0 * TILE_W, 0 * TILE_H);
  drawTarPatch(ctx, 1 * TILE_W, 0 * TILE_H);
  drawOilStain(ctx, 2 * TILE_W, 0 * TILE_H);
  drawManholeCover(ctx, 3 * TILE_W, 0 * TILE_H);

  drawSidewalkCrack(ctx, 0 * TILE_W, 1 * TILE_H);
  drawGumAndScuffs(ctx, 1 * TILE_W, 1 * TILE_H);
  drawFallenLeaves(ctx, 2 * TILE_W, 1 * TILE_H);
  drawStormDrainGrate(ctx, 3 * TILE_W, 1 * TILE_H);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  cachedDecalMat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    roughness: 0.9,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    alphaTest: 0.02,
  });
  return cachedDecalMat;
}

function pushDecalQuad(
  pos: number[],
  norm: number[],
  uv: number[],
  cx: number,
  y: number,
  cz: number,
  sizeX: number,
  sizeZ: number,
  yaw: number,
  col: number,
  row: number
) {
  const hx = sizeX * 0.5;
  const hz = sizeZ * 0.5;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);

  const corner = (lx: number, lz: number): [number, number] => [
    cx + lx * cos + lz * sin,
    cz - lx * sin + lz * cos,
  ];
  const p0 = corner(-hx, -hz);
  const p1 = corner(hx, -hz);
  const p2 = corner(hx, hz);
  const p3 = corner(-hx, hz);

  const pad = 0.008;
  const u0 = col * 0.25 + pad;
  const u1 = (col + 1) * 0.25 - pad;
  const v0 = 1.0 - (row + 1) * 0.5 + pad;
  const v1 = 1.0 - row * 0.5 - pad;

  // Facing +Y
  pos.push(
    p0[0], y, p0[1],
    p3[0], y, p3[1],
    p2[0], y, p2[1],
    p0[0], y, p0[1],
    p2[0], y, p2[1],
    p1[0], y, p1[1]
  );
  norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
  uv.push(u0, v0, u0, v1, u1, v1, u0, v0, u1, v1, u1, v0);
}

export function buildChunkDecals(
  roads: DecalRoadLike[],
  treePositions: Array<[number, number, number]>,
  isTuguChunk: boolean,
  isLowQuality: boolean
): THREE.Mesh | null {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];

  const densitySkip = isLowQuality ? 2 : 1;
  let seq = 0;

  for (const r of roads) {
    if (r.t > 2) continue;
    const yRoad = 0.032 + (3 - r.t) * 0.004;
    const nPts = r.p.length / 2;
    let distAcc = 0;

    for (let i = 0; i < nPts - 1; i++) {
      const x0 = r.p[i * 2];
      const z0 = r.p[i * 2 + 1];
      const x1 = r.p[(i + 1) * 2];
      const z1 = r.p[(i + 1) * 2 + 1];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 4.0) continue;

      const ux = dx / len;
      const uz = dz / len;
      const px = -uz;
      const pz = ux;
      const roadYaw = Math.atan2(dx, dz);

      // Asphalt surface wear (cracks, tar patches, oil stains, manholes)
      const step = r.t === 0 ? 15 : 22;
      let d = 5 + seeded(x0 * 0.13 + z0 * 0.19) * 8;
      while (d < len - 3.5) {
        seq++;
        if (seq % densitySkip === 0) {
          const rnd = seeded(x0 * 1.7 + z0 * 2.3 + d * 3.1);
          const lat = (seeded(x0 * 3.1 + d * 7.3) - 0.5) * r.w * 0.62;
          const cx = x0 + ux * d + px * lat;
          const cz = z0 + uz * d + pz * lat;
          if (rnd < 0.34) {
            const sz = 2.0 + seeded(seq * 11) * 1.4;
            pushDecalQuad(pos, norm, uv, cx, yRoad + 0.004, cz, sz, sz, rnd * Math.PI * 2, 0, 0);
          } else if (rnd < 0.58) {
            const sx = 2.2 + seeded(seq * 13) * 1.8;
            const sz = 1.6 + seeded(seq * 17) * 1.4;
            pushDecalQuad(pos, norm, uv, cx, yRoad + 0.004, cz, sx, sz, roadYaw + (rnd - 0.4) * 0.4, 1, 0);
          } else if (rnd < 0.84) {
            const sz = 1.8 + seeded(seq * 19) * 1.6;
            pushDecalQuad(pos, norm, uv, cx, yRoad + 0.004, cz, sz, sz, rnd * Math.PI * 2, 2, 0);
          } else {
            pushDecalQuad(pos, norm, uv, cx, yRoad + 0.004, cz, 1.05, 1.05, roadYaw, 3, 0);
          }
        }
        d += step;
      }

      // Sidewalk & curb micro-detail (storm-drain grates, cracks, old gum)
      if (r.t <= 1) {
        let sd = 6 + seeded(x0 * 0.27 - z0 * 0.11) * 8;
        while (sd < len - 4) {
          seq++;
          if (seq % densitySkip === 0) {
            const side = seq % 2 === 0 ? 1 : -1;
            const swOff = (r.w * 0.5 + 0.95) * side;
            const sx = x0 + ux * sd + px * swOff;
            const sz = z0 + uz * sd + pz * swOff;
            const sr = seeded(x0 + z0 * 1.3 + sd * 5.7);
            if (sr < 0.42) {
              pushDecalQuad(pos, norm, uv, sx, 0.032, sz, 1.6, 1.6, sr * Math.PI * 2, 0, 1);
            } else {
              pushDecalQuad(pos, norm, uv, sx, 0.032, sz, 1.45, 1.45, sr * Math.PI * 2, 1, 1);
            }

            // Curb-aligned storm drain grate every ~28m
            if (Math.floor((distAcc + sd) / 28) !== Math.floor((distAcc + sd - 14) / 28)) {
              const gOff = (r.w * 0.5 - 0.18) * side;
              const gx = x0 + ux * sd + px * gOff;
              const gz = z0 + uz * sd + pz * gOff;
              pushDecalQuad(pos, norm, uv, gx, yRoad + 0.005, gz, 0.72, 1.25, roadYaw, 3, 1);
            }
          }
          sd += 14;
        }
      }
      distAcc += len;
    }
  }

  // Scattered fallen tropical leaves around street trees
  treePositions.forEach(([tx, tz, sc], idx) => {
    if (isLowQuality && idx % 2 === 1) return;
    const count = isLowQuality ? 1 : 2;
    for (let k = 0; k < count; k++) {
      const ang = seeded(idx * 17 + k * 7 + tx) * Math.PI * 2;
      const dist = 0.7 + seeded(idx * 23 + k * 11 + tz) * 1.6;
      const sz = (1.6 + seeded(idx * 29 + k * 13) * 1.2) * Math.min(1.25, sc);
      pushDecalQuad(
        pos,
        norm,
        uv,
        tx + Math.cos(ang) * dist,
        0.033,
        tz + Math.sin(ang) * dist,
        sz,
        sz,
        ang,
        2,
        1
      );
    }
  });

  // Tugu Pahlawan circular stone plaza subtle weathered cracks & fallen leaves
  if (isTuguChunk) {
    const plazaSpots = isLowQuality ? 10 : 20;
    for (let i = 0; i < plazaSpots; i++) {
      const a = (i / plazaSpots) * Math.PI * 2 + seeded(i * 31) * 0.25;
      const r = 15.5 + seeded(i * 19 + 4) * 7.2;
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      if (i % 2 === 0) {
        pushDecalQuad(pos, norm, uv, x, 0.165, z, 2.2, 2.2, a, 2, 1);
      } else {
        pushDecalQuad(pos, norm, uv, x, 0.165, z, 1.8, 1.8, a + 1.1, 0, 1);
      }
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = 30 + (i % 2) * 10;
      pushDecalQuad(pos, norm, uv, Math.sin(a) * r, 0.095, Math.cos(a) * r, 1.9, 1.9, a, 1, 1);
    }
  }

  if (pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, getDecalMaterial());
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  mesh.name = 'chunk-decals';
  return mesh;
}
