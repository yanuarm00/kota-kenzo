import * as THREE from 'three';
import { COLORS, createCustomStudGeometry } from './palette';
import { withBottomAO } from './ao';

export interface InstancedCityExtras {
  group: THREE.Group;
  instanceCount: number;
  setNightMode: (isNight: boolean) => void;
  setBakedAO: (baked: boolean) => void;
  update: (dt: number, elapsed: number) => void;
}

// Deterministic pseudo-random generator so the city layout is stable across loads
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

interface MatrixColor {
  matrix: THREE.Matrix4;
  color: number;
}

export function buildProceduralInstancing(): InstancedCityExtras {
  const group = new THREE.Group();
  const rand = mulberry32(20270101);
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  let totalInstances = 0;

  const makeInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: MatrixColor[],
    opts: { castShadow?: boolean; receiveShadow?: boolean } = {}
  ) => {
    if (items.length === 0) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    for (let i = 0; i < items.length; i++) {
      mesh.setMatrixAt(i, items[i].matrix);
      tmpColor.setHex(items[i].color);
      mesh.setColorAt(i, tmpColor);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = opts.castShadow ?? false;
    mesh.receiveShadow = opts.receiveShadow ?? false;
    group.add(mesh);
    totalInstances += items.length;
    return mesh;
  };

  // === 1. DENSE OUTER SKYLINE & NEIGHBORHOOD RUKO (Instanced Buildings, Roofs, Windows, Studs) ===
  const towerBodies: MatrixColor[] = [];
  const towerRoofs: MatrixColor[] = [];
  const towerWindows: MatrixColor[] = [];
  const towerStuds: MatrixColor[] = [];
  const acUnits: MatrixColor[] = [];

  const wallPalette = [
    COLORS.creamWall,
    COLORS.warungYellow,
    COLORS.blueBlock,
    COLORS.redBlock,
    COLORS.offWhite,
    COLORS.angkotBlue,
    COLORS.terracotta,
    0xf59e0b,
    0x38bdf8,
  ];
  const roofPalette = [
    COLORS.terracotta,
    COLORS.yellowRoof,
    COLORS.redBlock,
    COLORS.blueBlock,
    COLORS.orangeShirt,
  ];
  const winGlowColors = [0xfff2b2, 0xffe082, 0x93e5ff, 0xffcc80, 0xffffff];

  // Three depth layers: farther layers get lighter, less saturated silhouettes.
  const hazeToward = new THREE.Color(0xd3e2ee);
  const layerHaze = [0.0, 0.3, 0.58];
  const hazeCol = new THREE.Color();
  const haze = (hex: number, layer: number) => {
    hazeCol.setHex(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    hazeCol.getHSL(hsl);
    hazeCol.setHSL(hsl.h, hsl.s * (1 - layerHaze[layer] * 0.55), hsl.l);
    hazeCol.lerp(hazeToward, layerHaze[layer]);
    return hazeCol.getHex();
  };

  // Ring of colorful toy-block skyline towers outside the playable 66-unit perimeter (70..108)
  const addSkylineTower = (x: number, z: number, w: number, h: number, d: number, layer = 0) => {
    const wc = haze(wallPalette[Math.floor(rand() * wallPalette.length)], layer);
    const rc = haze(roofPalette[Math.floor(rand() * roofPalette.length)], layer);

    dummy.position.set(x, h / 2, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    towerBodies.push({ matrix: dummy.matrix.clone(), color: wc });

    dummy.position.set(x, h + 0.35, z);
    dummy.scale.set(w + 0.5, 0.7, d + 0.5);
    dummy.updateMatrix();
    towerRoofs.push({ matrix: dummy.matrix.clone(), color: rc });

    // Roof studs (4 per tower) — skipped on the farthest, haziest layer
    if (layer < 2)
    for (const sx of [-w * 0.25, w * 0.25]) {
      for (const sz of [-d * 0.25, d * 0.25]) {
        dummy.position.set(x + sx, h + 0.78, z + sz);
        dummy.scale.set(1.4, 1.4, 1.4);
        dummy.updateMatrix();
        towerStuds.push({ matrix: dummy.matrix.clone(), color: rc });
      }
    }

    // Lit window blocks on front & back faces
    const floors = Math.max(2, Math.floor(h / 2.6));
    const cols = Math.max(2, Math.floor(w / 2.4));
    for (let fl = 0; fl < floors; fl++) {
      const wy = 2.0 + fl * 2.4;
      if (wy > h - 1.2) break;
      for (let c = 0; c < cols; c++) {
        if (rand() < 0.22) continue; // natural lit/unlit rhythm
        const wx = x - ((cols - 1) * 2.0) / 2 + c * 2.0;
        const winCol = haze(winGlowColors[Math.floor(rand() * winGlowColors.length)], layer);
        // Face inward toward city center
        const zSign = z > 0 ? -1 : 1;
        dummy.position.set(wx, wy, z + zSign * (d / 2 + 0.08));
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.1, 1.15, 0.16);
        dummy.updateMatrix();
        towerWindows.push({ matrix: dummy.matrix.clone(), color: winCol });

        // Also side face facing city
        if (Math.abs(x) > 58) {
          const xSign = x > 0 ? -1 : 1;
          dummy.position.set(x + xSign * (w / 2 + 0.08), wy, z - ((cols - 1) * 1.8) / 2 + c * 1.8);
          dummy.scale.set(0.16, 1.15, 1.1);
          dummy.updateMatrix();
          towerWindows.push({ matrix: dummy.matrix.clone(), color: winCol });
        }
      }
    }

    // AC outdoor units along side walls
    if (rand() > 0.35) {
      const xSign = x > 0 ? -1 : 1;
      dummy.position.set(x + xSign * (w / 2 + 0.35), 3.0 + rand() * Math.max(2, h - 5), z + (rand() - 0.5) * (d * 0.5));
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.65, 0.55, 0.85);
      dummy.updateMatrix();
      acUnits.push({ matrix: dummy.matrix.clone(), color: COLORS.offWhite });
    }
  };

  // Perimeter skyline grid (North, South, East, West — 3 depth layers)
  for (let side = 0; side < 4; side++) {
    for (let ring = 0; ring < 3; ring++) {
      const dist = 73 + ring * 16;
      const step = ring === 2 ? 12 : 11;
      for (let along = -84 - ring * 12; along <= 84 + ring * 12; along += step) {
        const jitter = (rand() - 0.5) * 2.5;
        const w = 6.5 + rand() * 3.2 + ring * 0.8;
        const d = 6.5 + rand() * 3.2;
        const h = (ring === 0 ? 9 : ring === 1 ? 14 : 18) + rand() * (ring === 0 ? 11 : 18);
        if (side === 0) addSkylineTower(along + jitter, -dist, w, h, d, ring);
        else if (side === 1) addSkylineTower(along + jitter, dist, w, h, d, ring);
        else if (side === 2) addSkylineTower(-dist, along + jitter, w, h, d, ring);
        else addSkylineTower(dist, along + jitter, w, h, d, ring);
      }
    }
  }

  // === 2. STREET-LEVEL SURABAYA CLUTTER & SIGNAGE (InstancedMesh) ===
  const neonSignBoards: MatrixColor[] = [];
  const neonSignFrames: MatrixColor[] = [];
  const bollards: MatrixColor[] = [];
  const planterBoxes: MatrixColor[] = [];
  const planterLeaves: MatrixColor[] = [];
  const awningSlats: MatrixColor[] = [];
  const trafficCones: MatrixColor[] = [];
  const crateProps: MatrixColor[] = [];
  const lanternBulbs: MatrixColor[] = [];
  const lanternCords: MatrixColor[] = [];

  const neonColors = [0xff4d6d, 0xffd166, 0x06d6a0, 0x38bdf8, 0xff9f1c, 0xf472b6];

  // Sidewalk bollards & potted tropical plants framing the 4 inner city blocks
  const blockCenters = [
    { x: -18, z: -18 },
    { x: 18, z: -18 },
    { x: -18, z: 18 },
    { x: 18, z: 18 },
  ];

  for (const bc of blockCenters) {
    // Edge coordinates of each 24x24 sidewalk pad are bc +- 11.4
    for (let t = -9.5; t <= 9.5; t += 3.8) {
      const edges: [number, number, number][] = [
        [bc.x + t, bc.z + 11.45, 0],
        [bc.x + t, bc.z - 11.45, 0],
        [bc.x + 11.45, bc.z + t, Math.PI / 2],
        [bc.x - 11.45, bc.z + t, Math.PI / 2],
      ];
      for (const [ex, ez, rot] of edges) {
        // Skip corners near lamp posts & crosswalks
        if (Math.abs(ex) < 7.2 && Math.abs(ez) < 7.2) continue;

        // Alternate bollards & potted tropical planters
        const pick = Math.abs(Math.round(ex * 3 + ez * 5)) % 3;
        if (pick === 0) {
          dummy.position.set(ex, 0.58, ez);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(0.24, 0.72, 0.24);
          dummy.updateMatrix();
          bollards.push({ matrix: dummy.matrix.clone(), color: COLORS.yellowRoof });
        } else if (pick === 1) {
          dummy.position.set(ex, 0.48, ez);
          dummy.rotation.set(0, rot, 0);
          dummy.scale.set(0.75, 0.52, 0.75);
          dummy.updateMatrix();
          planterBoxes.push({ matrix: dummy.matrix.clone(), color: COLORS.terracotta });

          dummy.position.set(ex, 1.0, ez);
          dummy.rotation.set(0, rand() * Math.PI, 0);
          dummy.scale.set(0.95, 0.75, 0.95);
          dummy.updateMatrix();
          planterLeaves.push({
            matrix: dummy.matrix.clone(),
            color: rand() > 0.5 ? COLORS.treeGreen : COLORS.tropicalGreen,
          });
        }
      }
    }

    // Hanging vertical neon shop signs along the sidewalk edges facing the avenues
    const signSpots: [number, number, number][] = [
      [bc.x - 6, bc.z + 10.6, 0],
      [bc.x + 6, bc.z + 10.6, 0],
      [bc.x - 6, bc.z - 10.6, Math.PI],
      [bc.x + 6, bc.z - 10.6, Math.PI],
      [bc.x + 10.6, bc.z - 6, Math.PI / 2],
      [bc.x + 10.6, bc.z + 6, Math.PI / 2],
      [bc.x - 10.6, bc.z - 6, -Math.PI / 2],
      [bc.x - 10.6, bc.z + 6, -Math.PI / 2],
    ];
    for (const [sx, sz, rot] of signSpots) {
      // Skip park interior & front of Warung Soto so main Indonesian signboards stay 100% unobstructed
      if (bc.x === 18 && bc.z === -18) continue;
      if (bc.x === -18 && bc.z === -18 && sz > -10) continue;
      const nCol = neonColors[Math.floor(rand() * neonColors.length)];
      const yBase = 3.2 + rand() * 1.0;

      // Slim support post tucked near building edge
      dummy.position.set(sx, yBase * 0.5, sz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(0.14, yBase, 0.14);
      dummy.updateMatrix();
      neonSignFrames.push({ matrix: dummy.matrix.clone(), color: COLORS.darkWheel });

      // Sleek glowing neon shop sign
      dummy.position.set(sx, yBase + 0.25, sz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(1.05, 0.52, 0.18);
      dummy.updateMatrix();
      neonSignBoards.push({ matrix: dummy.matrix.clone(), color: nCol });
    }
  }

  // Outer avenue roadside clutter: colorful awning stalls, cones, crates & AC units
  const outerAvenueCoords = [-42.5, 42.5];
  for (const fixed of outerAvenueCoords) {
    for (let along = -50; along <= 50; along += 8.5) {
      if (Math.abs(along) < 7 || Math.abs(Math.abs(along) - 36) < 7) continue;

      // Small colorful vendor awning & crates on both outer avenues
      for (const [ax, az, rot] of [
        [along, fixed, 0],
        [fixed, along, Math.PI / 2],
      ] as [number, number, number][]) {
        const colA = rand() > 0.5 ? COLORS.redBlock : COLORS.blueBlock;
        const colB = COLORS.white;
        for (let s = -1; s <= 1; s++) {
          const ox = rot === 0 ? s * 0.8 : 0;
          const oz = rot === 0 ? 0 : s * 0.8;
          dummy.position.set(ax + ox, 2.55, az + oz);
          dummy.rotation.set(0, rot, 0);
          dummy.scale.set(0.78, 0.18, 1.5);
          dummy.updateMatrix();
          awningSlats.push({ matrix: dummy.matrix.clone(), color: s % 2 === 0 ? colA : colB });
        }

        // Cute toy-block crates / stools underneath
        dummy.position.set(ax, 0.45, az);
        dummy.rotation.set(0, rand() * 0.6, 0);
        dummy.scale.set(0.85, 0.75, 0.85);
        dummy.updateMatrix();
        crateProps.push({
          matrix: dummy.matrix.clone(),
          color: wallPalette[Math.floor(rand() * wallPalette.length)],
        });

        // Occasional cheerful orange traffic cone on curb
        if (rand() > 0.55) {
          dummy.position.set(ax + 1.5, 0.42, az + (fixed > 0 ? -0.9 : 0.9));
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(0.45, 0.75, 0.45);
          dummy.updateMatrix();
          trafficCones.push({ matrix: dummy.matrix.clone(), color: COLORS.orangeShirt });
        }
      }
    }
  }

  // === 3. FESTIVE SURABAYA OVERHEAD LANTERN STRINGS ACROSS THE MAIN AVENUES ===
  // Spans across central E-W and N-S avenues at height ~6.2m (way above Angkot!)
  const lanternSpans: Array<{ x1: number; z1: number; x2: number; z2: number }> = [
    { x1: -6.2, z1: -14, x2: 6.2, z2: -14 },
    { x1: -6.2, z1: -24, x2: 6.2, z2: -24 },
    { x1: -6.2, z1: 14, x2: 6.2, z2: 14 },
    { x1: -6.2, z1: 24, x2: 6.2, z2: 24 },
    { x1: -14, z1: -6.2, x2: -14, z2: 6.2 },
    { x1: -24, z1: -6.2, x2: -24, z2: 6.2 },
    { x1: 14, z1: -6.2, x2: 14, z2: 6.2 },
    { x1: 24, z1: -6.2, x2: 24, z2: 6.2 },
  ];
  const lanternPalette = [0xffd166, 0xff595e, 0x38bdf8, 0x4ade80, 0xff9f1c];

  for (const span of lanternSpans) {
    const mx = (span.x1 + span.x2) * 0.5;
    const mz = (span.z1 + span.z2) * 0.5;
    const len = Math.hypot(span.x2 - span.x1, span.z2 - span.z1);
    const angle = Math.atan2(span.x2 - span.x1, span.z2 - span.z1);

    // Thin string cord
    dummy.position.set(mx, 6.2, mz);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(0.06, 0.06, len);
    dummy.updateMatrix();
    lanternCords.push({ matrix: dummy.matrix.clone(), color: COLORS.darkWheel });

    // 7 glowing paper/toy lanterns hanging with a gentle catenary dip
    const count = 7;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const lx = span.x1 + (span.x2 - span.x1) * u;
      const lz = span.z1 + (span.z2 - span.z1) * u;
      const sag = Math.sin(u * Math.PI) * 0.65;
      dummy.position.set(lx, 5.95 - sag, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.42, 0.48, 0.42);
      dummy.updateMatrix();
      lanternBulbs.push({
        matrix: dummy.matrix.clone(),
        color: lanternPalette[(i + Math.floor(Math.abs(mx + mz))) % lanternPalette.length],
      });
    }
  }

  // === MATERIALS ===
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const coneGeo = new THREE.ConeGeometry(0.5, 1, 6);
  const studGeo = createCustomStudGeometry();

  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.48, metalness: 0.04 });
  const roofMat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.05 });
  const propMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.06 });
  const foliageMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.02 });
  const metalMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.35 });

  // Helper so InstancedMesh emissive uses per-instance color (colorful neon & lanterns!)
  const makeInstanceEmissiveMat = (
    roughness: number,
    metalness: number,
    emissiveHex: number,
    emissiveIntensity: number
  ) => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness,
      metalness,
      emissive: new THREE.Color(emissiveHex),
      emissiveIntensity,
    });
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #ifdef USE_INSTANCING_COLOR
          totalEmissiveRadiance *= vColor;
        #endif`
      );
    };
    return mat;
  };

  // Emissive materials that brighten dramatically at night for Emissive Bloom!
  const windowMat = makeInstanceEmissiveMat(0.18, 0.25, 0xfff3c4, 0.06);
  const neonMat = makeInstanceEmissiveMat(0.25, 0.05, 0xffffff, 0.18);
  const lanternMat = makeInstanceEmissiveMat(0.3, 0.02, 0xffffff, 0.25);

  // Build InstancedMeshes
  makeInstanced(withBottomAO(boxGeo.clone(), 0.38, 0.3), bodyMat, towerBodies, { receiveShadow: true });
  makeInstanced(boxGeo, roofMat, towerRoofs);
  makeInstanced(studGeo, roofMat, towerStuds);
  makeInstanced(boxGeo, windowMat, towerWindows);
  makeInstanced(boxGeo, propMat, acUnits);

  makeInstanced(boxGeo, metalMat, neonSignFrames, { castShadow: true });
  makeInstanced(boxGeo, neonMat, neonSignBoards);
  makeInstanced(boxGeo, propMat, bollards, { castShadow: true });
  makeInstanced(boxGeo, propMat, planterBoxes, { castShadow: true });
  makeInstanced(boxGeo, foliageMat, planterLeaves, { castShadow: true });
  makeInstanced(boxGeo, propMat, awningSlats, { castShadow: true });
  makeInstanced(coneGeo, propMat, trafficCones, { castShadow: true });
  makeInstanced(boxGeo, propMat, crateProps, { castShadow: true });
  makeInstanced(boxGeo, metalMat, lanternCords);
  const lanternMesh = makeInstanced(boxGeo, lanternMat, lanternBulbs);

  // Subtle glow pulse for lanterns
  let nightActive = false;

  return {
    group,
    instanceCount: totalInstances,
    setNightMode(isNight: boolean) {
      nightActive = isNight;
      windowMat.emissiveIntensity = isNight ? 1.05 : 0.06;
      windowMat.color.setHex(isNight ? 0xffffff : 0xbbe4ff);
      neonMat.emissiveIntensity = isNight ? 1.35 : 0.16;
      lanternMat.emissiveIntensity = isNight ? 1.45 : 0.22;
    },
    setBakedAO(baked: boolean) {
      if (bodyMat.vertexColors !== baked) {
        bodyMat.vertexColors = baked;
        bodyMat.needsUpdate = true;
      }
    },
    update(_dt: number, elapsed: number) {
      if (lanternMesh && nightActive) {
        lanternMat.emissiveIntensity = 1.4 + Math.sin(elapsed * 2.4) * 0.15;
      }
    },
  };
}
