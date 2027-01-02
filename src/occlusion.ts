// Which city blocks can the camera see at all? Rays walk outwards over a height map of the
// real buildings. A block that stays below the roofs in front of it is not drawn.

const FINE = 2; // metres between height samples; the gaps are alleys, so stay small
const COARSE = 8;
const PHASES = 8; // a share of the directions per frame
const RAYS = 360;
const KEEP_FRAMES = PHASES * 2;
const REACH = 850;

export interface OcclusionCuller {
  // Things of `owner` stand in this polygon or along this line, up to `top` metres high
  addBlock: (owner: number, pts: number[], top: number) => void;
  addStrip: (owner: number, pts: number[], halfWidth: number, top: number) => void;
  update: (x: number, y: number, z: number) => void;
  isVisible: (owner: number) => boolean;
}

export function createOcclusionCuller(
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  buildings: readonly { p: number[]; h: number }[],
  owners: number
): OcclusionCuller {
  const x0 = bounds.minX - 100, z0 = bounds.minZ - 100;
  const fw = Math.ceil((bounds.maxX + 100 - x0) / FINE), fh = Math.ceil((bounds.maxZ + 100 - z0) / FINE);
  const cw = Math.ceil((fw * FINE) / COARSE), ch = Math.ceil((fh * FINE) / COARSE);
  const height = new Float32Array(fw * fh);
  const cells: (number[] | undefined)[] = new Array(cw * ch); // owner, top, owner, top, ...
  const seen = new Int32Array(owners).fill(-1000);
  let frame = 0;
  let lastX = Infinity, lastZ = Infinity;
  let allVisible = true;
  let highest = 0;

  for (const b of buildings) {
    // Scanlines: fill the samples between each pair of wall crossings
    const p = b.p;
    let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < p.length; i += 2) {
      lo = Math.min(lo, p[i]);
      hi = Math.max(hi, p[i]);
    }
    for (let j = Math.max(0, Math.ceil((lo - z0) / FINE)); j < fh && z0 + j * FINE <= hi; j++) {
      const z = z0 + j * FINE;
      const cuts: number[] = [];
      for (let i = 0; i < p.length; i += 2) {
        const k = (i + 2) % p.length;
        if (p[i + 1] > z !== p[k + 1] > z) cuts.push(p[i] + ((z - p[i + 1]) / (p[k + 1] - p[i + 1])) * (p[k] - p[i]));
      }
      cuts.sort((a, c) => a - c);
      for (let c = 0; c + 1 < cuts.length; c += 2) {
        for (let i = Math.max(0, Math.ceil((cuts[c] - x0) / FINE)); i < fw && x0 + i * FINE <= cuts[c + 1]; i++) {
          height[j * fw + i] = Math.max(height[j * fw + i], b.h);
        }
      }
    }
  }

  const stamp = (owner: number, minX: number, maxX: number, minZ: number, maxZ: number, top: number) => {
    highest = Math.max(highest, top);
    const i1 = Math.min(cw - 1, Math.floor((maxX - x0) / COARSE)), j1 = Math.min(ch - 1, Math.floor((maxZ - z0) / COARSE));
    for (let j = Math.max(0, Math.floor((minZ - z0) / COARSE)); j <= j1; j++) {
      for (let i = Math.max(0, Math.floor((minX - x0) / COARSE)); i <= i1; i++) {
        const cell = (cells[j * cw + i] ??= []);
        let k = 0;
        while (k < cell.length && cell[k] !== owner) k += 2;
        if (k === cell.length) cell.push(owner, top);
        else cell[k + 1] = Math.max(cell[k + 1], top);
      }
    }
  };

  const castRay = (x: number, y: number, z: number, angle: number) => {
    const dx = Math.sin(angle), dz = Math.cos(angle);
    let horizon = -Infinity; // steepest roof edge so far
    const sx = dx / FINE, sz = dz / FINE;
    const fx = (x - x0) / FINE, fz = (z - z0) / FINE;
    let lastCell = -1;
    for (let d = 0; d < REACH; d += d < 150 ? FINE : FINE * 2) {
      const i = (fx + sx * d) | 0, j = (fz + sz * d) | 0;
      if (i <= 0 || j <= 0 || i >= fw - 1 || j >= fh - 1) return;
      const ci = ((j * FINE / COARSE) | 0) * cw + ((i * FINE / COARSE) | 0);
      if (ci !== lastCell) {
        lastCell = ci;
        const cell = cells[ci];
        if (cell) {
          for (let k = 0; k < cell.length; k += 2) {
            const up = cell[k + 1] - y;
            if (d < COARSE * 2 || up / (up > 0 ? d - COARSE : d + COARSE) > horizon) seen[cell[k]] = frame;
          }
        }
      }
      if (d < 4) continue;
      // Not even the tallest building could rise above the roofs already passed
      if (d > COARSE * 2 && highest - y < horizon * (d - COARSE)) return;
      const f = j * fw + i;
      const roof = Math.min(height[f], height[f + 1], height[f + fw], height[f + fw + 1]) - 0.5;
      if (roof > y) horizon = Math.max(horizon, (roof - y) / (d + FINE));
    }
  };

  return {
    addBlock(owner, pts, top) {
      const xs = pts.filter((_, i) => i % 2 === 0), zs = pts.filter((_, i) => i % 2 === 1);
      stamp(owner, Math.min(...xs) - 2, Math.max(...xs) + 2, Math.min(...zs) - 2, Math.max(...zs) + 2, top);
    },
    addStrip(owner, pts, halfWidth, top) {
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const ax = pts[i], az = pts[i + 1], bx = pts[i + 2] - ax, bz = pts[i + 3] - az;
        const n = Math.max(1, Math.ceil(Math.hypot(bx, bz) / COARSE));
        for (let s = 0; s <= n; s++) {
          const x = ax + (bx * s) / n, z = az + (bz * s) / n;
          stamp(owner, x - halfWidth, x + halfWidth, z - halfWidth, z + halfWidth, top);
        }
      }
    },
    update(x, y, z) {
      frame++;
      const gx = Math.round((x - x0) / FINE), gz = Math.round((z - z0) / FINE);
      const inside = gx >= 0 && gz >= 0 && gx < fw && gz < fh;
      // High up, outside the map or with the lens inside a wall: draw everything
      allVisible = !inside || y > 60 || height[gz * fw + gx] > y;
      if (allVisible) return;
      const jumped = Math.hypot(x - lastX, z - lastZ) > 3;
      lastX = x;
      lastZ = z;
      for (let i = jumped ? 0 : frame % PHASES; i < RAYS; i += jumped ? 1 : PHASES) {
        castRay(x, y, z, (i / RAYS) * Math.PI * 2);
      }
    },
    isVisible: (owner) => allVisible || frame - seen[owner] <= KEEP_FRAMES,
  };
}
