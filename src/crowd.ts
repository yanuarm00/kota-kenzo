import * as THREE from 'three';
import { createContactShadowMaterial } from './ao';
import { applyGroundedGait, type GaitRig } from './gait';
import type { GraphicsQuality } from './postprocessing';
import type { SurabayaMapData } from './surabayaWorld';

export interface CrowdController {
  group: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    focusX: number,
    focusZ: number,
    vehiclePos: THREE.Vector3 | null,
    vehicleSpeed: number
  ) => void;
  setQuality: (q: GraphicsQuality) => void;
  getActiveCount: () => number;
}

interface PathDef {
  pts: Array<[number, number]>;
  loop: boolean;
  cumLen: number[];
  totalLen: number;
}

interface PedestrianAgent {
  root: THREE.Group;
  rig: GaitRig;
  pathIdx: number;
  distAlong: number;
  dir: 1 | -1;
  baseSpeed: number;
  speed: number;
  phase: number;
  moveBlend: number;
  idleTime: number;
  lateralOffset: number;
  waveBlend: number;
  stepHalf: number;
  strideLen: number;
  x: number;
  z: number;
  heading: number;
  posVec: THREE.Vector3;
  hasShadow: THREE.Mesh;
}

const TWO_PI = Math.PI * 2;
const QUALITY_COUNTS: Record<GraphicsQuality, number> = {
  low: 14,
  medium: 24,
  high: 36,
};

function makePathDef(pts: Array<[number, number]>, loop: boolean): PathDef {
  const cumLen: number[] = [0];
  let total = 0;
  const count = loop ? pts.length : pts.length - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cumLen.push(total);
  }
  return { pts, loop, cumLen, totalLen: Math.max(0.1, total) };
}

function samplePath(path: PathDef, dist: number): { x: number; z: number; tx: number; tz: number } {
  let d = dist;
  if (path.loop) {
    d = ((d % path.totalLen) + path.totalLen) % path.totalLen;
  } else {
    d = Math.max(0, Math.min(path.totalLen, d));
  }
  const segCount = path.loop ? path.pts.length : path.pts.length - 1;
  let seg = 0;
  for (let i = 0; i < segCount; i++) {
    if (d <= path.cumLen[i + 1] || i === segCount - 1) {
      seg = i;
      break;
    }
  }
  const segLen = Math.max(0.001, path.cumLen[seg + 1] - path.cumLen[seg]);
  const t = (d - path.cumLen[seg]) / segLen;
  const a = path.pts[seg];
  const b = path.pts[(seg + 1) % path.pts.length];
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  return {
    x: a[0] + dx * t,
    z: a[1] + dz * t,
    tx: dx / l,
    tz: dz / l,
  };
}

function buildSidewalkPaths(
  mapData: SurabayaMapData,
  resolveCircle: (x: number, z: number, radius: number) => { x: number; z: number }
): PathDef[] {
  const paths: PathDef[] = [];

  // 1. Scenic Tugu Pahlawan circular plaza promenade (always wide & open)
  const plazaRing: Array<[number, number]> = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TWO_PI;
    plazaRing.push([Math.sin(a) * 19.5, Math.cos(a) * 19.5]);
  }
  paths.push(makePathDef(plazaRing, true));

  // 2. East promenade connecting Tugu Pahlawan toward Jalan Pahlawan spawn area
  paths.push(
    makePathDef(
      [
        [23, 18],
        [40, 18],
        [56, 18],
        [68, 18],
      ],
      false
    )
  );

  // 3. Boulevard sidewalks derived directly from OSM named road polylines (pushed safely out of buildings)
  const targetNames = new Set(['Jalan Pahlawan', 'Jalan Gemblongan', 'Jalan Tunjungan']);
  for (const r of mapData.roads) {
    if (r.t > 1 || !targetNames.has(r.n) || r.p.length < 4) continue;
    const nPts = r.p.length / 2;
    let total = 0;
    for (let i = 0; i < nPts - 1; i++) {
      total += Math.hypot(r.p[(i + 1) * 2] - r.p[i * 2], r.p[(i + 1) * 2 + 1] - r.p[i * 2 + 1]);
    }
    if (total < 35) continue;

    for (const side of [-1, 1]) {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < nPts; i++) {
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(nPts - 1, i + 1);
        const dx = r.p[i1 * 2] - r.p[i0 * 2];
        const dz = r.p[i1 * 2 + 1] - r.p[i0 * 2 + 1];
        const len = Math.hypot(dx, dz) || 1;
        const px = -dz / len;
        const pz = dx / len;
        const off = (r.w * 0.5 + 1.35) * side;
        const rawX = r.p[i * 2] + px * off;
        const rawZ = r.p[i * 2 + 1] + pz * off;
        const safe = resolveCircle(rawX, rawZ, 0.55);
        pts.push([safe.x, safe.z]);
      }
      paths.push(makePathDef(pts, false));
    }
  }

  // 4. Hotel Majapahit forecourt stroll along Jl. Tunjungan
  paths.push(
    makePathDef(
      [
        [152, 1528],
        [162, 1546],
        [172, 1564],
      ],
      false
    )
  );

  return paths;
}

const SHIRT_COLORS = [
  0x2c6e91, // office blue
  0x9a3d2e, // warm batik maroon
  0xc98a2c, // ochre batik gold
  0x2b7a5c, // tropical emerald
  0xf2ede4, // crisp white shirt
  0x594270, // muted plum
  0x4b6376, // slate denim
  0xc85c48, // terracotta tee
  0x3b8ea5, // sky teal
  0xd9a441, // mustard
];

const PANTS_COLORS = [0x263242, 0x3b3531, 0x1f242b, 0x5c5144, 0x2f435a];
const SKIN_COLORS = [0xdfb088, 0xd4a076, 0xe7bc97, 0xc79067];
const HIJAB_COLORS = [0xf0e8dc, 0x7c9a89, 0x2e4563, 0xb87e7e, 0xd6b57c];
const HAIR_COLORS = [0x1f1814, 0x2a1f18, 0x171412];
const BAG_COLORS = [0x3d3b38, 0x8b4a2b, 0xd6a02c, 0x2e5a78];

export function createSurabayaCrowd(
  mapData: SurabayaMapData,
  resolveCircle: (x: number, z: number, radius: number) => { x: number; z: number }
): CrowdController {
  const group = new THREE.Group();
  group.name = 'surabaya-crowd';

  const paths = buildSidewalkPaths(mapData, resolveCircle);

  // Shared geometries across all 36 pedestrians (low memory & fast draw)
  const torsoGeo = new THREE.CylinderGeometry(0.145, 0.125, 0.44, 10);
  torsoGeo.scale(1.12, 1.0, 0.72);
  torsoGeo.translate(0, 0.24, 0);

  const pelvisGeo = new THREE.CylinderGeometry(0.128, 0.122, 0.14, 10);
  pelvisGeo.scale(1.08, 1.0, 0.74);

  const headGeo = new THREE.SphereGeometry(0.108, 12, 10);
  headGeo.scale(0.94, 1.06, 0.96);

  const hairGeo = new THREE.SphereGeometry(0.114, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const hijabGeo = new THREE.SphereGeometry(0.124, 12, 10);
  hijabGeo.scale(1.0, 1.12, 1.05);
  const hatBrimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.025, 12);
  const hatCrownGeo = new THREE.CylinderGeometry(0.11, 0.125, 0.09, 10);

  const packGeo = new THREE.BoxGeometry(0.22, 0.28, 0.11);
  const toteGeo = new THREE.BoxGeometry(0.12, 0.24, 0.22);

  const upperArmGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.23, 8);
  upperArmGeo.translate(0, -0.11, 0);
  const forearmGeo = new THREE.CapsuleGeometry(0.030, 0.17, 4, 8);
  forearmGeo.translate(0, -0.105, 0.008);

  const thighGeo = new THREE.CapsuleGeometry(0.056, 0.28, 4, 8);
  thighGeo.translate(0, -0.18, 0);
  const shinGeo = new THREE.CapsuleGeometry(0.046, 0.27, 4, 8);
  shinGeo.translate(0, -0.17, 0);
  const shoeGeo = new THREE.BoxGeometry(0.09, 0.06, 0.20);
  shoeGeo.translate(0, -0.03, 0.04);

  const shadowGeo = new THREE.CircleGeometry(0.38, 14);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = createContactShadowMaterial(0.38);

  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.8 });

  const shirtMats = SHIRT_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.84 }));
  const pantsMats = PANTS_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 }));
  const skinMats = SKIN_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 }));
  const hijabMats = HIJAB_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.80 }));
  const hairMats = HAIR_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 }));
  const bagMats = BAG_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.84 }));
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xd9c298, roughness: 0.88 });

  const TOTAL_POOL = 36;
  const agents: PedestrianAgent[] = [];

  for (let i = 0; i < TOTAL_POOL; i++) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const upperBody = new THREE.Group();
    upperBody.position.set(0, 0.78, 0);
    body.add(upperBody);

    const shirtMat = shirtMats[i % shirtMats.length];
    const pantsMat = pantsMats[(i * 3) % pantsMats.length];
    const skinMat = skinMats[(i * 7) % skinMats.length];
    const isKid = i % 9 === 4;
    const heightScale = isKid ? 0.78 : 0.94 + ((i * 13) % 7) * 0.022;
    root.scale.setScalar(heightScale);

    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.026;
    shadow.renderOrder = 3;
    root.add(shadow);

    const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
    pelvis.position.y = 0.78;
    pelvis.castShadow = true;
    body.add(pelvis);

    const torso = new THREE.Mesh(torsoGeo, shirtMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    upperBody.add(torso);

    const head = new THREE.Group();
    head.position.set(0, 0.60, 0);
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.castShadow = true;
    head.add(headMesh);

    const styleRoll = i % 5;
    if (styleRoll === 1 && !isKid) {
      // Hijab
      const hj = new THREE.Mesh(hijabGeo, hijabMats[(i * 2) % hijabMats.length]);
      hj.position.set(0, 0.0, -0.015);
      hj.castShadow = true;
      head.add(hj);
    } else {
      const hair = new THREE.Mesh(hairGeo, hairMats[i % hairMats.length]);
      hair.position.set(0, 0.018, -0.012);
      hair.rotation.x = -0.22;
      hair.castShadow = true;
      head.add(hair);
      if (styleRoll === 3) {
        // Tropical sun hat
        const brim = new THREE.Mesh(hatBrimGeo, hatMat);
        brim.position.y = 0.09;
        const crown = new THREE.Mesh(hatCrownGeo, hatMat);
        crown.position.y = 0.14;
        head.add(brim, crown);
      }
    }
    upperBody.add(head);

    if (i % 3 === 0) {
      const pack = new THREE.Mesh(packGeo, bagMats[i % bagMats.length]);
      pack.position.set(0, 0.25, -0.14);
      pack.castShadow = true;
      upperBody.add(pack);
    } else if (i % 3 === 1) {
      const tote = new THREE.Mesh(toteGeo, bagMats[(i + 1) % bagMats.length]);
      tote.position.set(0.20, 0.08, 0);
      upperBody.add(tote);
    }

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.19, 0.42, 0);
    const lua = new THREE.Mesh(upperArmGeo, shirtMat);
    lua.castShadow = true;
    leftArm.add(lua);
    const leftForearm = new THREE.Group();
    leftForearm.position.set(0, -0.21, 0);
    const lfa = new THREE.Mesh(forearmGeo, skinMat);
    lfa.castShadow = true;
    leftForearm.add(lfa);
    leftArm.add(leftForearm);
    upperBody.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.19, 0.42, 0);
    const rua = new THREE.Mesh(upperArmGeo, shirtMat);
    rua.castShadow = true;
    rightArm.add(rua);
    const rightForearm = new THREE.Group();
    rightForearm.position.set(0, -0.21, 0);
    const rfa = new THREE.Mesh(forearmGeo, skinMat);
    rfa.castShadow = true;
    rightForearm.add(rfa);
    rightArm.add(rightForearm);
    upperBody.add(rightArm);

    const buildLeg = (sx: number) => {
      const leg = new THREE.Group();
      leg.position.set(sx * 0.082, 0.74, 0);
      const th = new THREE.Mesh(thighGeo, pantsMat);
      th.castShadow = true;
      leg.add(th);
      const shin = new THREE.Group();
      shin.position.set(0, -0.35, 0);
      const sh = new THREE.Mesh(shinGeo, pantsMat);
      sh.castShadow = true;
      shin.add(sh);
      const foot = new THREE.Group();
      foot.position.set(0, -0.33, 0);
      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      foot.add(shoe);
      shin.add(foot);
      leg.add(shin);
      return { leg, shin, foot };
    };
    const lL = buildLeg(-1);
    const rL = buildLeg(1);
    body.add(lL.leg, rL.leg);
    root.add(body);
    group.add(root);

    // Prioritize first 14 walkers near Tugu Pahlawan & Jl. Pahlawan spawn corridor so crowd shines immediately!
    let pathIdx = 0;
    if (i < 6) pathIdx = 0; // Tugu Pahlawan plaza ring
    else if (i < 9) pathIdx = 1; // East promenade toward spawn
    else if (i < 16 && paths.length > 3) pathIdx = 2 + (i % Math.min(4, paths.length - 2));
    else pathIdx = i % paths.length;

    const pDef = paths[pathIdx];
    const distAlong = ((i * 0.31 + 0.07) % 1) * pDef.totalLen;
    const sample = samplePath(pDef, distAlong);
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const baseSpeed = (isKid ? 1.15 : 1.32) + ((i * 19) % 10) * 0.055;
    const legLength = 0.74;
    const stepHalf = legLength * 0.56;

    const agent: PedestrianAgent = {
      root,
      rig: {
        body,
        upperBody,
        head,
        leftArm,
        rightArm,
        leftForearm,
        rightForearm,
        leftLeg: lL.leg,
        rightLeg: rL.leg,
        leftShin: lL.shin,
        rightShin: rL.shin,
        leftFoot: lL.foot,
        rightFoot: rL.foot,
        legLength,
      },
      pathIdx,
      distAlong,
      dir,
      baseSpeed,
      speed: baseSpeed,
      phase: (i * 1.37) % TWO_PI,
      moveBlend: 1,
      idleTime: i * 0.8,
      lateralOffset: ((i % 3) - 1) * 0.45,
      waveBlend: 0,
      stepHalf,
      strideLen: 4 * stepHalf * heightScale,
      x: sample.x,
      z: sample.z,
      heading: Math.atan2(sample.tx * dir, sample.tz * dir),
      posVec: new THREE.Vector3(sample.x, 0.04, sample.z),
      hasShadow: shadow,
    };
    root.position.copy(agent.posVec);
    root.rotation.y = agent.heading;
    agents.push(agent);
  }

  let activeCount = QUALITY_COUNTS.medium;
  const syncCount = () => {
    for (let i = 0; i < agents.length; i++) {
      agents[i].root.visible = i < activeCount;
    }
  };
  syncCount();

  return {
    group,
    setQuality(q: GraphicsQuality) {
      activeCount = QUALITY_COUNTS[q];
      syncCount();
    },
    getActiveCount() {
      return activeCount;
    },
    update(
      dt: number,
      _elapsed: number,
      focusX: number,
      focusZ: number,
      vehiclePos: THREE.Vector3 | null,
      vehicleSpeed: number
    ) {
      const vehMoving = vehiclePos !== null && Math.abs(vehicleSpeed) > 0.6;

      for (let i = 0; i < activeCount; i++) {
        const a = agents[i];
        const distToFocus = Math.hypot(a.x - focusX, a.z - focusZ);
        if (distToFocus > 135) {
          a.root.visible = false;
          continue;
        }
        a.root.visible = true;

        const prevX = a.x;
        const prevZ = a.z;
        let yielding = false;

        // Friendly yield & wave when Kenzo's vehicle passes close by
        if (vehMoving && vehiclePos) {
          const dv = Math.hypot(a.x - vehiclePos.x, a.z - vehiclePos.z);
          if (dv < 8.5) {
            yielding = true;
          }
        }

        const targetSpeed = yielding ? 0 : a.baseSpeed;
        a.speed += (targetSpeed - a.speed) * (1 - Math.exp(-5.0 * dt));

        const path = paths[a.pathIdx];
        a.distAlong += a.speed * a.dir * dt;
        if (path.loop) {
          a.distAlong = ((a.distAlong % path.totalLen) + path.totalLen) % path.totalLen;
        } else {
          if (a.distAlong >= path.totalLen) {
            a.distAlong = path.totalLen;
            a.dir = -1;
          } else if (a.distAlong <= 0) {
            a.distAlong = 0;
            a.dir = 1;
          }
        }

        const s = samplePath(path, a.distAlong);
        // Perpendicular sidewalk lane separation
        const px = -s.tz;
        const pz = s.tx;
        let desiredX = s.x + px * a.lateralOffset;
        let desiredZ = s.z + pz * a.lateralOffset;

        // Mutual soft pedestrian avoidance
        if (distToFocus < 75) {
          for (let j = 0; j < activeCount; j++) {
            if (j === i) continue;
            const b = agents[j];
            const dx = desiredX - b.x;
            const dz = desiredZ - b.z;
            const d = Math.hypot(dx, dz);
            if (d > 0.01 && d < 1.1) {
              const push = (1.1 - d) * 0.45;
              desiredX += (dx / d) * push;
              desiredZ += (dz / d) * push;
            }
          }
        }

        const safe = resolveCircle(desiredX, desiredZ, 0.35);
        a.x += (safe.x - a.x) * Math.min(1, dt * 6.5);
        a.z += (safe.z - a.z) * Math.min(1, dt * 6.5);

        const movedDist = Math.hypot(a.x - prevX, a.z - prevZ);
        if (yielding && vehiclePos) {
          const toVehHeading = Math.atan2(vehiclePos.x - a.x, vehiclePos.z - a.z);
          a.heading = lerpAngle(a.heading, toVehHeading, Math.min(1, dt * 5));
        } else if (movedDist > 0.002) {
          const moveHeading = Math.atan2(a.x - prevX, a.z - prevZ);
          a.heading = lerpAngle(a.heading, moveHeading, Math.min(1, dt * 7));
        }

        a.root.position.set(a.x, 0.04, a.z);
        a.root.rotation.y = a.heading;

        // Animate articulated limbs only within 85m
        if (distToFocus < 85) {
          a.idleTime += dt;
          a.phase += (movedDist / a.strideLen) * TWO_PI;
          const actualSpeed = dt > 1e-4 ? movedDist / dt : 0;
          const targetBlend = actualSpeed > 0.12 ? Math.min(1, actualSpeed / 0.85) : 0;
          a.moveBlend += (targetBlend - a.moveBlend) * (1 - Math.exp(-8 * dt));
          a.waveBlend += ((yielding ? 1 : 0) - a.waveBlend) * (1 - Math.exp(-6 * dt));

          applyGroundedGait(a.rig, {
            phase: a.phase,
            moveBlend: a.moveBlend,
            runBlend: 0,
            idleTime: a.idleTime,
            landSquash: 0,
            stepHalf: a.stepHalf,
          });

          if (a.waveBlend > 0.02) {
            a.rig.rightArm.rotation.x = THREE.MathUtils.lerp(a.rig.rightArm.rotation.x, -2.55, a.waveBlend);
            a.rig.rightArm.rotation.z = THREE.MathUtils.lerp(
              a.rig.rightArm.rotation.z,
              0.38 + Math.sin(a.idleTime * 9.0) * 0.25,
              a.waveBlend
            );
            a.rig.rightForearm.rotation.x = THREE.MathUtils.lerp(a.rig.rightForearm.rotation.x, -0.35, a.waveBlend);
          }
        }
      }
    },
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % TWO_PI) - Math.PI;
  if (diff < -Math.PI) diff += TWO_PI;
  return a + diff * t;
}
