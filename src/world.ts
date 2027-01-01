import * as THREE from 'three';
import { COLORS, createCustomStudGeometry, createSignMaterial, plasticMat } from './palette';
import { buildProceduralInstancing } from './instancing';
import { getAsphaltTextures } from './textures';
import { createWetRoadReflection, type ReflectionQuality } from './reflections';
import { buildStreetLampVolumetrics } from './volumetrics';
import { createStreetLampHeads } from './streetLamps';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { withBottomAO, buildContactShadows, type ContactShadowSpot } from './ao';
import type { GraphicsQuality } from './postprocessing';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface StarItem {
  mesh: THREE.Group;
  x: number;
  z: number;
  collected: boolean;
  baseY: number;
}

export interface CityWorld {
  group: THREE.Group;
  colliders: ColliderBox[];
  stars: StarItem[];
  worldHalfSize: number;
  instanceCount: number;
  lampPositions: [number, number][];
  setNightMode: (isNight: boolean) => void;
  setReflectionQuality: (q: ReflectionQuality) => void;
  setAOQuality: (q: GraphicsQuality) => void;
  update: (dt: number, elapsed: number) => void;
}

interface StudInstance {
  x: number;
  y: number;
  z: number;
  color: number;
}

export function buildCityWorld(): CityWorld {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const studs: StudInstance[] = [];
  const aoMaterials: THREE.Material[] = [];
  const signMaterials: THREE.MeshStandardMaterial[] = [];
  const buildingWindowMat = new THREE.MeshStandardMaterial({
    color: COLORS.windowGlass,
    roughness: 0.15,
    metalness: 0.18,
    emissive: new THREE.Color(0xffd479),
    emissiveIntensity: 0.0,
  });
  const worldHalfSize = 66;

  // Baseplate ground (bright toy-block lawn)
  const baseGeo = new THREE.BoxGeometry(340, 1, 340);
  const baseMesh = new THREE.Mesh(baseGeo, plasticMat(COLORS.treeGreen, { roughness: 0.55 }));
  baseMesh.position.y = -0.5;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // Road grid: 3 east-west roads & 3 north-south roads at -36, 0, +36
  const roadCoords = [-36, 0, 36];
  const roadWidth = 10;
  const roadLength = 126;
  const asphaltTex = getAsphaltTextures(1, 12);
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xbec5d0,
    map: asphaltTex.map,
    normalMap: asphaltTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 0.92,
    metalness: 0.06,
  });

  for (const z of roadCoords) {
    const road = new THREE.Mesh(new THREE.BoxGeometry(roadLength, 0.08, roadWidth), roadMat);
    road.position.set(0, 0.04, z);
    road.receiveShadow = true;
    group.add(road);
  }
  for (const x of roadCoords) {
    const road = new THREE.Mesh(new THREE.BoxGeometry(roadWidth, 0.08, roadLength), roadMat);
    road.position.set(x, 0.042, 0);
    road.receiveShadow = true;
    group.add(road);
  }

  // Instanced road center dashes & crosswalk stripes
  const dashMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  // Horizontal road dashes
  for (const z of roadCoords) {
    for (let x = -56; x <= 56; x += 5) {
      if (Math.abs(x - -36) < 6 || Math.abs(x) < 6 || Math.abs(x - 36) < 6) continue;
      dummy.position.set(x, 0.095, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(2.3, 1, 0.28);
      dummy.updateMatrix();
      dashMatrices.push(dummy.matrix.clone());
    }
  }
  // Vertical road dashes
  for (const x of roadCoords) {
    for (let z = -56; z <= 56; z += 5) {
      if (Math.abs(z - -36) < 6 || Math.abs(z) < 6 || Math.abs(z - 36) < 6) continue;
      dummy.position.set(x, 0.095, z);
      dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.scale.set(2.3, 1, 0.28);
      dummy.updateMatrix();
      dashMatrices.push(dummy.matrix.clone());
    }
  }
  // Zebra crosswalks at central intersection (0,0)
  for (let i = -3; i <= 3; i++) {
    // North & South crosswalks
    for (const zOff of [-6.8, 6.8]) {
      dummy.position.set(i * 1.15, 0.096, zOff);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.55, 1, 2.0);
      dummy.updateMatrix();
      dashMatrices.push(dummy.matrix.clone());
    }
    // West & East crosswalks
    for (const xOff of [-6.8, 6.8]) {
      dummy.position.set(xOff, 0.096, i * 1.15);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(2.0, 1, 0.55);
      dummy.updateMatrix();
      dashMatrices.push(dummy.matrix.clone());
    }
  }

  const dashGeo = new THREE.BoxGeometry(1, 0.02, 1);
  const dashInst = new THREE.InstancedMesh(dashGeo, plasticMat(COLORS.white, { roughness: 0.5 }), dashMatrices.length);
  dashMatrices.forEach((m, i) => dashInst.setMatrixAt(i, m));
  dashInst.receiveShadow = true;
  group.add(dashInst);

  // Sidewalk pads for the 4 inner city blocks (centers at +-18, +-18, size 24x24)
  const blockCenters = [
    { x: -18, z: -18 },
    { x: 18, z: -18 },
    { x: -18, z: 18 },
    { x: 18, z: 18 },
  ];
  const sidewalkGeo = new THREE.BoxGeometry(24, 0.24, 24);
  const sidewalkPadGeo = withBottomAO(sidewalkGeo, 0.22, 0.6);
  const sidewalkMat = plasticMat(COLORS.creamWall, { roughness: 0.88, pbr: 'sidewalk' }).clone();
  aoMaterials.push(sidewalkMat);
  for (const bc of blockCenters) {
    const pad = new THREE.Mesh(sidewalkPadGeo, sidewalkMat);
    pad.position.set(bc.x, 0.12, bc.z);
    pad.receiveShadow = true;
    group.add(pad);
  }

  // Helper to add a chunky toy-block building with custom roof studs + windows + collider
  function addBlockBuilding(opts: {
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    wallColor: number;
    roofColor: number;
    trimColor?: number;
    sign?: { text: string; bg: string; fg: string; side: 'south' | 'north' | 'east' | 'west' };
    awning?: { side: 'south' | 'north' | 'east' | 'west'; colorA: number; colorB: number };
    studsOnRoof?: boolean;
  }) {
    const bGroup = new THREE.Group();
    const baseY = 0.24;

    // Main wall block (brick PBR texture)
    const bodyMat = plasticMat(opts.wallColor, { roughness: 0.82, pbr: 'brick' }).clone();
    bodyMat.vertexColors = false;
    aoMaterials.push(bodyMat);
    const body = new THREE.Mesh(withBottomAO(new RoundedBoxGeometry(opts.w, opts.h, opts.d, 1, Math.min(0.16, opts.w * 0.03, opts.h * 0.05)), 0.3, 0.22), bodyMat);
    body.position.set(opts.x, baseY + opts.h / 2, opts.z);
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    // Decorative trim band
    if (opts.trimColor !== undefined) {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(opts.w + 0.22, 0.45, opts.d + 0.22),
        plasticMat(opts.trimColor)
      );
      trim.position.set(opts.x, baseY + opts.h - 0.5, opts.z);
      bGroup.add(trim);
    }

    // Chunky roof slab
    const roofH = 0.65;
    const roof = new THREE.Mesh(
      new RoundedBoxGeometry(opts.w + 0.45, roofH, opts.d + 0.45, 1, 0.12),
      plasticMat(opts.roofColor)
    );
    roof.position.set(opts.x, baseY + opts.h + roofH / 2, opts.z);
    roof.castShadow = true;
    roof.receiveShadow = true;
    bGroup.add(roof);

    // Custom octagonal-bevel studs on roof
    if (opts.studsOnRoof !== false) {
      const studY = baseY + opts.h + roofH + 0.07;
      const step = 1.6;
      for (let sx = -opts.w / 2 + 0.8; sx <= opts.w / 2 - 0.8; sx += step) {
        for (let sz = -opts.d / 2 + 0.8; sz <= opts.d / 2 - 0.8; sz += step) {
          studs.push({ x: opts.x + sx, y: studY, z: opts.z + sz, color: opts.roofColor });
        }
      }
    }

    // Door & Windows on front/back (shared night-glowing window material)
    const winMat = buildingWindowMat;
    const frameMat = plasticMat(COLORS.white);
    const floors = Math.max(1, Math.floor(opts.h / 3.2));
    for (let fl = 0; fl < floors; fl++) {
      const wy = baseY + 1.8 + fl * 3.0;
      if (wy > baseY + opts.h - 1.1) break;
      const count = Math.max(1, Math.floor((opts.w - 1.6) / 2.6));
      for (let i = 0; i < count; i++) {
        const wx = opts.x - ((count - 1) * 2.4) / 2 + i * 2.4;
        for (const zDir of [-1, 1]) {
          // Leave door opening on ground floor middle
          if (fl === 0 && i === Math.floor(count / 2) && zDir === 1) {
            const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 0.16), plasticMat(COLORS.terracotta));
            door.position.set(wx, baseY + 1.1, opts.z + opts.d / 2 + 0.04);
            bGroup.add(door);
            continue;
          }
          const frame = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.35, 0.14), frameMat);
          frame.position.set(wx, wy, opts.z + zDir * (opts.d / 2 + 0.03));
          bGroup.add(frame);
          const pane = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 0.18), winMat);
          pane.position.set(wx, wy, opts.z + zDir * (opts.d / 2 + 0.04));
          bGroup.add(pane);
        }
      }
    }

    // Striped Warung / Ruko awning
    if (opts.awning) {
      const stripeCount = 6;
      const span = opts.awning.side === 'south' || opts.awning.side === 'north' ? opts.w - 0.6 : opts.d - 0.6;
      const stripeW = span / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        const col = i % 2 === 0 ? opts.awning.colorA : opts.awning.colorB;
        const slat = new THREE.Mesh(
          new THREE.BoxGeometry(
            opts.awning.side === 'south' || opts.awning.side === 'north' ? stripeW : 1.7,
            0.22,
            opts.awning.side === 'south' || opts.awning.side === 'north' ? 1.7 : stripeW
          ),
          plasticMat(col)
        );
        const offset = -span / 2 + stripeW * (i + 0.5);
        if (opts.awning.side === 'south') {
          slat.position.set(opts.x + offset, baseY + 2.85, opts.z + opts.d / 2 + 0.8);
          slat.rotation.x = 0.22;
        } else if (opts.awning.side === 'north') {
          slat.position.set(opts.x + offset, baseY + 2.85, opts.z - opts.d / 2 - 0.8);
          slat.rotation.x = -0.22;
        } else if (opts.awning.side === 'east') {
          slat.position.set(opts.x + opts.w / 2 + 0.8, baseY + 2.85, opts.z + offset);
          slat.rotation.z = -0.22;
        } else {
          slat.position.set(opts.x - opts.w / 2 - 0.8, baseY + 2.85, opts.z + offset);
          slat.rotation.z = 0.22;
        }
        slat.castShadow = true;
        bGroup.add(slat);
      }
    }

    // Indonesian Signboard
    if (opts.sign) {
      const signMat = createSignMaterial(opts.sign.text, opts.sign.bg, opts.sign.fg);
      signMaterials.push(signMat);
      const signW = Math.min(opts.w - 0.6, 5.2);
      const signMesh = new THREE.Mesh(new THREE.BoxGeometry(signW, 1.35, 0.24), [
        plasticMat(COLORS.white),
        plasticMat(COLORS.white),
        plasticMat(COLORS.white),
        plasticMat(COLORS.white),
        signMat,
        signMat,
      ]);
      const signY = baseY + Math.min(opts.h - 0.6, 4.0);
      if (opts.sign.side === 'south') {
        signMesh.position.set(opts.x, signY, opts.z + opts.d / 2 + 0.24);
      } else if (opts.sign.side === 'north') {
        signMesh.position.set(opts.x, signY, opts.z - opts.d / 2 - 0.24);
        signMesh.rotation.y = Math.PI;
      } else if (opts.sign.side === 'east') {
        signMesh.position.set(opts.x + opts.w / 2 + 0.24, signY, opts.z);
        signMesh.rotation.y = Math.PI / 2;
      } else {
        signMesh.position.set(opts.x - opts.w / 2 - 0.24, signY, opts.z);
        signMesh.rotation.y = -Math.PI / 2;
      }
      signMesh.castShadow = true;
      bGroup.add(signMesh);
    }

    group.add(bGroup);
    colliders.push({
      minX: opts.x - opts.w / 2 - 0.25,
      maxX: opts.x + opts.w / 2 + 0.25,
      minZ: opts.z - opts.d / 2 - 0.25,
      maxZ: opts.z + opts.d / 2 + 0.25,
    });
  }

  // === BLOCK NW (-18, -18): WARUNG SURABAYA + RUKO BIRU + BECAK ===
  addBlockBuilding({
    x: -14,
    z: -13.5,
    w: 9.5,
    h: 4.4,
    d: 6.5,
    wallColor: COLORS.warungYellow,
    roofColor: COLORS.terracotta,
    trimColor: COLORS.white,
    sign: { text: 'WARUNG SOTO', bg: '#d7261e', fg: '#ffffff', side: 'south' },
    awning: { side: 'south', colorA: COLORS.redBlock, colorB: COLORS.white },
  });
  addBlockBuilding({
    x: -23.5,
    z: -21.5,
    w: 7.5,
    h: 7.6,
    d: 7.5,
    wallColor: COLORS.blueBlock,
    roofColor: COLORS.yellowRoof,
    trimColor: COLORS.white,
    sign: { text: 'ES TEBU', bg: '#2e9e44', fg: '#ffffff', side: 'east' },
  });
  addBlockBuilding({
    x: -13.5,
    z: -23.5,
    w: 7.5,
    h: 6.0,
    d: 6.0,
    wallColor: COLORS.creamWall,
    roofColor: COLORS.terracotta,
    trimColor: COLORS.warungYellow,
  });

  // Warung outdoor counter & colorful plastic stools
  const counter = new THREE.Mesh(new RoundedBoxGeometry(3.6, 1.0, 0.9, 1, 0.08), plasticMat(COLORS.creamWall));
  counter.position.set(-14, 0.74, -8.5);
  counter.castShadow = true;
  group.add(counter);
  for (let i = -1; i <= 1; i++) {
    const stool = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), plasticMat(i === 0 ? COLORS.blueBlock : COLORS.redBlock));
    stool.position.set(-14 + i * 1.15, 0.52, -7.3);
    stool.castShadow = true;
    group.add(stool);
  }

  // Decorative Parked Becak Surabaya near the Warung!
  const becak = buildBecak();
  becak.position.set(-22, 0.24, -10.5);
  becak.rotation.y = 0.55;
  group.add(becak);
  colliders.push({ minX: -23.4, maxX: -20.6, minZ: -12.0, maxZ: -9.0 });

  // === BLOCK NE (+18, -18): TAMAN KOTA KENZO (PARK + MINI TUGU FOUNTAIN) ===
  const parkLawn = new THREE.Mesh(
    new THREE.BoxGeometry(20.5, 0.14, 20.5),
    plasticMat(COLORS.treeGreen, { roughness: 0.5 })
  );
  parkLawn.position.set(18, 0.3, -18);
  parkLawn.receiveShadow = true;
  group.add(parkLawn);

  // Central Mini Tugu / Fountain in the park
  const fountainRim = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.7, 5.8), plasticMat(COLORS.offWhite));
  fountainRim.position.set(18, 0.65, -18);
  fountainRim.castShadow = true;
  fountainRim.receiveShadow = true;
  group.add(fountainRim);

  const fountainWater = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 0.5, 4.8),
    plasticMat(COLORS.waterBlue, { roughness: 0.12, metalness: 0.08 })
  );
  fountainWater.position.set(18, 0.68, -18);
  group.add(fountainWater);

  const tuguBase = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 1.8), plasticMat(COLORS.yellowRoof));
  tuguBase.position.set(18, 1.4, -18);
  tuguBase.castShadow = true;
  group.add(tuguBase);

  const tuguSpire = new THREE.Mesh(new THREE.BoxGeometry(1.0, 3.6, 1.0), plasticMat(COLORS.redBlock));
  tuguSpire.position.set(18, 3.8, -18);
  tuguSpire.castShadow = true;
  group.add(tuguSpire);

  const tuguTopMat = new THREE.MeshStandardMaterial({
    color: COLORS.yellowRoof,
    roughness: 0.22,
    metalness: 0.15,
    emissive: new THREE.Color(0xffb703),
    emissiveIntensity: 0.3,
  });
  const tuguTop = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), tuguTopMat);
  tuguTop.position.set(18, 6.2, -18);
  tuguTop.castShadow = true;
  group.add(tuguTop);

  colliders.push({ minX: 15, maxX: 21, minZ: -21, maxZ: -15 });

  // Park benches
  for (const [bx, bz, rot] of [
    [12, -18, Math.PI / 2],
    [24, -18, Math.PI / 2],
    [18, -11.5, 0],
  ] as [number, number, number][]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.6, 0.9), plasticMat(COLORS.orangeShirt));
    bench.position.set(bx, 0.65, bz);
    bench.rotation.y = rot;
    bench.castShadow = true;
    group.add(bench);
  }

  // === BLOCK SW (-18, +18): RUMAH KENZO + TOKO MAINAN ===
  addBlockBuilding({
    x: -13.5,
    z: 14,
    w: 8.5,
    h: 5.5,
    d: 7.5,
    wallColor: COLORS.redBlock,
    roofColor: COLORS.yellowRoof,
    trimColor: COLORS.white,
    sign: { text: 'RUMAH KENZO', bg: '#1f6fd1', fg: '#ffffff', side: 'north' },
  });
  addBlockBuilding({
    x: -23.5,
    z: 21.5,
    w: 7.5,
    h: 7.2,
    d: 8.5,
    wallColor: COLORS.yellowRoof,
    roofColor: COLORS.blueBlock,
    trimColor: COLORS.redBlock,
    sign: { text: 'TOKO MAINAN', bg: '#f47a1f', fg: '#ffffff', side: 'east' },
    awning: { side: 'east', colorA: COLORS.blueBlock, colorB: COLORS.white },
  });

  // === BLOCK SE (+18, +18): DERETAN RUKO SURABAYA ===
  addBlockBuilding({
    x: 13.5,
    z: 14,
    w: 8.0,
    h: 6.4,
    d: 7.0,
    wallColor: COLORS.creamWall,
    roofColor: COLORS.terracotta,
    trimColor: COLORS.angkotBlue,
    sign: { text: 'BAKSO ENAK', bg: '#c8553d', fg: '#ffffff', side: 'north' },
    awning: { side: 'north', colorA: COLORS.warungYellow, colorB: COLORS.white },
  });
  addBlockBuilding({
    x: 23.2,
    z: 15.5,
    w: 7.2,
    h: 8.8,
    d: 7.2,
    wallColor: COLORS.blueBlock,
    roofColor: COLORS.redBlock,
    trimColor: COLORS.yellowRoof,
  });
  addBlockBuilding({
    x: 18,
    z: 23.8,
    w: 11.0,
    h: 5.4,
    d: 6.2,
    wallColor: COLORS.warungYellow,
    roofColor: COLORS.terracotta,
    trimColor: COLORS.white,
    sign: { text: 'WARUNG', bg: '#2e9e44', fg: '#ffffff', side: 'south' },
  });

  // === OUTER RING SCENIC BUILDINGS (makes the city feel lush and alive) ===
  const outerSpecs: Array<[number, number, number, number, number, number, number]> = [
    [-52, -18, 9, 7, 10, COLORS.blueBlock, COLORS.yellowRoof],
    [-52, 18, 9, 5.5, 10, COLORS.creamWall, COLORS.terracotta],
    [52, -18, 9, 8.2, 10, COLORS.redBlock, COLORS.yellowRoof],
    [52, 18, 9, 6.2, 10, COLORS.warungYellow, COLORS.terracotta],
    [-18, -52, 10, 6.8, 8, COLORS.redBlock, COLORS.blueBlock],
    [18, -52, 10, 5.8, 8, COLORS.creamWall, COLORS.terracotta],
    [-18, 52, 10, 7.5, 8, COLORS.blueBlock, COLORS.yellowRoof],
    [18, 52, 10, 6.0, 8, COLORS.warungYellow, COLORS.redBlock],
  ];
  for (const [x, z, w, h, d, wc, rc] of outerSpecs) {
    addBlockBuilding({ x, z, w, h, d, wallColor: wc, roofColor: rc, trimColor: COLORS.white });
  }

  // Colorful low toy-block perimeter border fence at +-65 so Kenzo stays safely in town
  const wallColors = [COLORS.redBlock, COLORS.yellowRoof, COLORS.blueBlock, COLORS.orangeShirt];
  for (let i = -60; i <= 60; i += 8) {
    const col = wallColors[Math.abs(i / 8) % wallColors.length];
    for (const [wx, wz, rot] of [
      [i, -65, 0],
      [i, 65, 0],
      [-65, i, Math.PI / 2],
      [65, i, Math.PI / 2],
    ] as [number, number, number][]) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.3, 1.0), plasticMat(col));
      seg.position.set(wx, 0.65, wz);
      seg.rotation.y = rot;
      seg.castShadow = true;
      group.add(seg);
    }
  }

  // === INSTANCED CUSTOM ROOF STUDS (1 draw call for the whole city!) ===
  if (studs.length > 0) {
    const studGeo = createCustomStudGeometry();
    const studMat = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.05 });
    const studInst = new THREE.InstancedMesh(studGeo, studMat, studs.length);
    const col = new THREE.Color();
    studs.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      studInst.setMatrixAt(i, dummy.matrix);
      col.setHex(s.color);
      studInst.setColorAt(i, col);
    });
    studInst.instanceMatrix.needsUpdate = true;
    if (studInst.instanceColor) studInst.instanceColor.needsUpdate = true;
    group.add(studInst);
  }

  // === INSTANCED TROPICAL TREES (chunky toy-block trunks + layered canopies) ===
  const treePositions: [number, number, number][] = [
    // Park trees
    [10, -10, 1.15],
    [26, -10, 1.0],
    [10, -26, 1.1],
    [26, -26, 1.2],
    // Sidewalk & neighborhood tropical trees
    [-8.5, -8.5, 0.95],
    [-27.5, -8.5, 1.05],
    [-8.5, 8.5, 0.95],
    [-27.5, 8.5, 1.1],
    [8.5, 8.5, 1.0],
    [27.5, 8.5, 1.05],
    [-27.5, 27.5, 1.15],
    [8.5, 27.5, 1.0],
    // Outer avenue trees
    [-46, -46, 1.25],
    [46, -46, 1.2],
    [-46, 46, 1.2],
    [46, 46, 1.25],
    [-46, 0, 1.1],
    [46, 0, 1.1],
    [0, -46, 1.1],
    [0, 46, 1.1],
  ];

  const trunkInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.75, 2.8, 0.75),
    plasticMat(COLORS.trunkBrown, { roughness: 0.65 }),
    treePositions.length
  );
  const leafBottomInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.8, 1.6, 2.8),
    plasticMat(COLORS.tropicalGreen, { roughness: 0.48 }),
    treePositions.length
  );
  const leafTopInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.9, 1.3, 1.9),
    plasticMat(COLORS.treeGreen, { roughness: 0.45 }),
    treePositions.length
  );

  treePositions.forEach(([tx, tz, sc], i) => {
    dummy.position.set(tx, 1.4 * sc, tz);
    dummy.rotation.set(0, (i * 0.7) % Math.PI, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 3.1 * sc, tz);
    dummy.updateMatrix();
    leafBottomInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 4.35 * sc, tz);
    dummy.updateMatrix();
    leafTopInst.setMatrixAt(i, dummy.matrix);

    colliders.push({ minX: tx - 0.55, maxX: tx + 0.55, minZ: tz - 0.55, maxZ: tz + 0.55 });
  });
  trunkInst.castShadow = true;
  leafBottomInst.castShadow = true;
  leafTopInst.castShadow = true;
  group.add(trunkInst, leafBottomInst, leafTopInst);

  // === INSTANCED STREET LAMPS ===
  const lampPositions: [number, number][] = [
    [-6.2, -6.2],
    [6.2, -6.2],
    [-6.2, 6.2],
    [6.2, 6.2],
    [-18, -6.2],
    [18, -6.2],
    [-18, 6.2],
    [18, 6.2],
    [-6.2, -18],
    [6.2, -18],
    [-6.2, 18],
    [6.2, 18],
    [-29.5, -6.2],
    [29.5, -6.2],
    [-29.5, 6.2],
    [29.5, 6.2],
    [-6.2, -29.5],
    [6.2, -29.5],
    [-6.2, 29.5],
    [6.2, 29.5],
    [-29.5, -29.5],
    [29.5, -29.5],
    [-29.5, 29.5],
    [29.5, 29.5],
  ];
  const poleInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.28, 4.8, 0.28),
    plasticMat(COLORS.roadGrey, { roughness: 0.65, metalness: 0.45, pbr: 'weatheredMetal' }),
    lampPositions.length
  );
  const lampHeads = createStreetLampHeads(lampPositions);
  lampPositions.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 2.4, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
  });
  group.add(poleInst, ...lampHeads.meshes);

  // === 12 COLLECTIBLE BINTANG (STARS) ===
  const starCoords: [number, number][] = [
    [0, -14],
    [0, 22],
    [-18, 0],
    [18, 0],
    [-14, -7.2],
    [18, -11],
    [25, -18],
    [-36, -18],
    [-36, 18],
    [36, -18],
    [36, 18],
    [0, -36],
  ];
  const stars: StarItem[] = [];
  const starMat = new THREE.MeshStandardMaterial({
    color: COLORS.yellowRoof,
    roughness: 0.2,
    metalness: 0.15,
    emissive: new THREE.Color(0xffc300),
    emissiveIntensity: 0.35,
  });
  const starGeo = new THREE.OctahedronGeometry(0.85, 0);

  for (const [sx, sz] of starCoords) {
    const sg = new THREE.Group();
    const core = new THREE.Mesh(starGeo, starMat);
    core.castShadow = true;
    sg.add(core);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.11, 6, 16),
      plasticMat(COLORS.white, { emissive: 0xffffff, emissiveIntensity: 0.25 })
    );
    ring.rotation.x = Math.PI / 2;
    sg.add(ring);

    const baseY = 1.45;
    sg.position.set(sx, baseY, sz);
    group.add(sg);
    stars.push({ mesh: sg, x: sx, z: sz, collected: false, baseY });
  }

  // === VOLUMETRIC STREET LAMP CONES & GROUND POOLS ===
  const lampVolumetrics = buildStreetLampVolumetrics(lampPositions);
  group.add(lampVolumetrics.group);

  // === PLANAR WET ROAD REFLECTION (1 shared pass for the entire 3x3 road grid) ===
  const wetRoadReflection = createWetRoadReflection();
  group.add(wetRoadReflection.mesh);

  // === BAKED CONTACT SHADOWS (Ringan/Sedang) ===
  const shadowSpots: ContactShadowSpot[] = [];
  for (const [tx, tz, sc] of treePositions) shadowSpots.push({ x: tx, z: tz, sx: 3.2 * sc, sz: 3.2 * sc, y: 0.255 });
  for (const [lx, lz] of lampPositions) shadowSpots.push({ x: lx, z: lz, sx: 1.1, sz: 1.1, y: 0.255 });
  const contactShadows = buildContactShadows(shadowSpots);
  group.add(contactShadows);

  // === PROCEDURAL INSTANCING (Skyline, signs, awnings, planters, bollards, lanterns) ===
  const instancedExtras = buildProceduralInstancing();
  group.add(instancedExtras.group);

  const totalInstances =
    instancedExtras.instanceCount +
    dashMatrices.length +
    studs.length +
    treePositions.length * 3 +
    lampPositions.length * 3;

  return {
    group,
    colliders,
    stars,
    worldHalfSize,
    instanceCount: totalInstances,
    lampPositions,
    setNightMode(isNight: boolean) {
      instancedExtras.setNightMode(isNight);
      wetRoadReflection.setNightMode(isNight);
      lampVolumetrics.setNightMode(isNight);
      // Wet road PBR at night: darker damp asphalt, glossy puddle roughness
      roadMat.color.setHex(isNight ? 0x6f7b8e : 0xbec5d0);
      roadMat.roughness = isNight ? 0.38 : 0.92;
      roadMat.metalness = isNight ? 0.28 : 0.06;

      // Emissive bloom boosts for Night mode (balanced so signs & lamps glow crisply without washout)
      lampHeads.setNightMode(isNight);
      buildingWindowMat.emissiveIntensity = isNight ? 1.15 : 0.0;
      buildingWindowMat.color.setHex(isNight ? 0xfff3c4 : COLORS.windowGlass);
      tuguTopMat.emissiveIntensity = isNight ? 1.35 : 0.3;
      starMat.emissiveIntensity = isNight ? 1.2 : 0.35;
      for (const sm of signMaterials) {
        sm.emissiveIntensity = isNight ? 0.92 : 0.12;
      }
    },
    setReflectionQuality(q: ReflectionQuality) {
      wetRoadReflection.setQuality(q);
    },
    setAOQuality(q: GraphicsQuality) {
      const baked = true; void q;
      contactShadows.visible = baked;
      for (const m of aoMaterials) {
        if (m.vertexColors !== baked) {
          m.vertexColors = baked;
          m.needsUpdate = true;
        }
      }
      instancedExtras.setBakedAO(baked);
    },
    update(dt: number, elapsed: number) {
      tuguTop.rotation.y += dt * 1.1;
      instancedExtras.update(dt, elapsed);
      wetRoadReflection.update(elapsed);
      lampVolumetrics.update(elapsed);
      for (const s of stars) {
        if (s.collected) continue;
        s.mesh.rotation.y += dt * 2.2;
        s.mesh.position.y = s.baseY + Math.sin(elapsed * 3.0 + s.x) * 0.24;
      }
    },
  };
}

function buildBecak(): THREE.Group {
  const g = new THREE.Group();
  // Passenger cab in front
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.7, 1.1), plasticMat(COLORS.redBlock));
  seat.position.set(0, 0.75, 0.55);
  seat.castShadow = true;
  g.add(seat);

  // Striped/yellow canopy
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.25, 1.25), plasticMat(COLORS.yellowRoof));
  canopy.position.set(0, 1.75, 0.45);
  canopy.castShadow = true;
  g.add(canopy);

  // Canopy posts
  for (const px of [-0.6, 0.6]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), plasticMat(COLORS.white));
    post.position.set(px, 1.3, 0.1);
    g.add(post);
  }

  // Rear bicycle frame (weathered metal patina)
  const rearFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.5, 1.1),
    plasticMat(COLORS.blueBlock, { pbr: 'weatheredMetal', roughness: 0.72, metalness: 0.45 })
  );
  rearFrame.position.set(0, 0.65, -0.55);
  g.add(rearFrame);

  // 3 wheels (2 front, 1 rear)
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.16, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = plasticMat(COLORS.darkWheel, { roughness: 0.7 });
  for (const [wx, wz] of [
    [-0.78, 0.55],
    [0.78, 0.55],
    [0, -0.95],
  ] as [number, number][]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.38, wz);
    w.castShadow = true;
    g.add(w);
  }
  return g;
}
