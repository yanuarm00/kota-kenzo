import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createVehicleContactShadow } from './ao';
import type { TimeOfDay } from './atmosphere';

export interface TrafficCarCollider {
  x: number;
  z: number;
  radius: number;
}

export interface TrafficController {
  group: THREE.Group;
  update(dt: number, elapsed: number, playerPos: THREE.Vector3): void;
  setTimeOfDay(mode: TimeOfDay): void;
  setNight(isNight: boolean): void;
  getCars(): TrafficCarCollider[];
}

interface JunctionDef {
  name: string;
  x: number;
  z: number;
  angle: number;
  width: number;
  phaseOffset: number;
}

const MAJOR_JUNCTIONS: JunctionDef[] = [
  { name: 'Jl. Pahlawan · Tugu Utara', x: 84, z: 4, angle: 0.04, width: 13.5, phaseOffset: 0 },
  { name: 'Jl. Pahlawan · Tugu Selatan', x: 84, z: 158, angle: -0.22, width: 14.0, phaseOffset: 3.5 },
  { name: 'Jl. Pahlawan · Alun-Alun Contong', x: -112, z: 590, angle: 0.08, width: 13.0, phaseOffset: 1.5 },
  { name: 'Jl. Gemblongan · Siola / Praban', x: -88, z: 1102, angle: 0.34, width: 14.0, phaseOffset: 5.0 },
  { name: 'Jl. Tunjungan · Tengah', x: 48, z: 1368, angle: 0.49, width: 12.2, phaseOffset: 2.0 },
  { name: 'Jl. Tunjungan · Hotel Majapahit', x: 145, z: 1545, angle: 0.49, width: 12.4, phaseOffset: 6.5 },
];

// Gentle, kid-friendly NPC route along Jl. Pahlawan -> Jl. Gemblongan -> Jl. Tunjungan
const CORRIDOR_WAYPOINTS: [number, number][] = [
  [83, -60],
  [84, 155],
  [-12, 395],
  [-59, 480],
  [-120, 590],
  [-112, 740],
  [-92, 1095],
  [-81, 1120],
  [48, 1368],
  [145, 1545],
  [217, 1663],
];

interface TrafficLightRig {
  x: number;
  z: number;
  phaseOffset: number;
  redMat: THREE.MeshStandardMaterial;
  yellowMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
  isRed: boolean;
}

type NpcKind = 'sedan' | 'mpv' | 'taxi';

interface NpcCar {
  mesh: THREE.Group;
  wheels: THREE.Object3D[];
  segIndex: number;
  t: number;
  dir: 1 | -1;
  speed: number;
  baseSpeed: number;
  laneOffset: number;
  pos: THREE.Vector3;
  radius: number;
}

function makeSedanBodyGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.95, 0.28);
  s.lineTo(1.95, 0.28);
  s.lineTo(2.02, 0.62);
  s.lineTo(1.86, 0.84);
  s.lineTo(1.02, 0.92);
  s.lineTo(-1.74, 0.94);
  s.lineTo(-1.98, 0.84);
  s.lineTo(-2.0, 0.44);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  g.translate(0, 0, -0.78);
  g.rotateY(-Math.PI / 2);
  return g;
}

function makeSedanCabinGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.38, 0.9);
  s.lineTo(0.95, 0.9);
  s.lineTo(0.45, 1.42);
  s.lineTo(-0.88, 1.42);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 1.38,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  g.translate(0, 0, -0.69);
  g.rotateY(-Math.PI / 2);
  return g;
}

function makeMpvBodyGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-2.05, 0.30);
  s.lineTo(2.04, 0.30);
  s.lineTo(2.08, 0.72);
  s.lineTo(1.82, 0.98);
  s.lineTo(-1.96, 1.0);
  s.lineTo(-2.08, 0.84);
  s.lineTo(-2.08, 0.45);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 1.62,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  g.translate(0, 0, -0.81);
  g.rotateY(-Math.PI / 2);
  return g;
}

function makeMpvCabinGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.82, 0.95);
  s.lineTo(1.16, 0.95);
  s.lineTo(0.76, 1.66);
  s.lineTo(-1.66, 1.66);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 1.46,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  g.translate(0, 0, -0.73);
  g.rotateY(-Math.PI / 2);
  return g;
}

function makeTaxiSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff3a1';
  ctx.fillRect(0, 0, 128, 48);
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 44);
  ctx.fillStyle = '#111827';
  ctx.font = '900 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TAXI', 64, 25);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSurabayaTraffic(): TrafficController {
  const group = new THREE.Group();
  const markGeos: THREE.BufferGeometry[] = [];
  const poleGeos: THREE.BufferGeometry[] = [];
  const lights: TrafficLightRig[] = [];

  const markMat = new THREE.MeshStandardMaterial({
    color: 0xeff2f5,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x353c45, roughness: 0.55, metalness: 0.55 });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.65 });

  for (const j of MAJOR_JUNCTIONS) {
    const cos = Math.cos(j.angle);
    const sin = Math.sin(j.angle);
    const rx = cos;
    const rz = -sin;
    const fx = sin;
    const fz = cos;

    // Twin zebra crossings at y=0.054 (cleanly below wet road reflection at 0.058, above lanes)
    for (const zOff of [-6.8, 6.8]) {
      const stripes = Math.max(5, Math.floor(j.width / 1.45));
      for (let s = 0; s < stripes; s++) {
        const u = -j.width * 0.42 + (s / (stripes - 1)) * j.width * 0.84;
        const geo = new THREE.PlaneGeometry(0.68, 3.0);
        geo.rotateX(-Math.PI / 2);
        geo.rotateY(j.angle);
        geo.translate(j.x + fx * zOff + rx * u, 0.054, j.z + fz * zOff + rz * u);
        markGeos.push(geo);
      }
      const stopOff = zOff + (zOff > 0 ? 2.4 : -2.4);
      const stopGeo = new THREE.PlaneGeometry(j.width * 0.88, 0.42);
      stopGeo.rotateX(-Math.PI / 2);
      stopGeo.rotateY(j.angle);
      stopGeo.translate(j.x + fx * stopOff, 0.054, j.z + fz * stopOff);
      markGeos.push(stopGeo);

      const arrOff = zOff + (zOff > 0 ? 6.5 : -6.5);
      const stem = new THREE.PlaneGeometry(0.36, 2.4);
      stem.rotateX(-Math.PI / 2);
      stem.rotateY(j.angle);
      stem.translate(
        j.x + fx * arrOff + rx * (zOff > 0 ? 2.4 : -2.4),
        0.054,
        j.z + fz * arrOff + rz * (zOff > 0 ? 2.4 : -2.4)
      );
      markGeos.push(stem);
    }

    const redMat = new THREE.MeshStandardMaterial({ color: 0x551111, emissive: 0xff2222, emissiveIntensity: 0 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0x554400, emissive: 0xffcc22, emissiveIntensity: 0 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x0d4422, emissive: 0x22ee66, emissiveIntensity: 1.6 });

    for (const side of [-1, 1]) {
      const px = j.x + rx * (j.width * 0.5 + 1.4) * side + fx * 5.2 * side;
      const pz = j.z + rz * (j.width * 0.5 + 1.4) * side + fz * 5.2 * side;

      const post = new THREE.CylinderGeometry(0.11, 0.14, 5.6, 7);
      post.translate(px, 2.8, pz);
      poleGeos.push(post);

      const arm = new THREE.BoxGeometry(3.4, 0.14, 0.14);
      arm.rotateY(j.angle);
      arm.translate(px - rx * 1.5 * side, 5.45, pz - rz * 1.5 * side);
      poleGeos.push(arm);

      const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.35, 0.45), housingMat);
      box.position.set(px - rx * 2.5 * side, 5.0, pz - rz * 2.5 * side);
      box.rotation.y = j.angle;
      group.add(box);

      const rLens = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), redMat);
      rLens.position.set(0, 0.38, 0.2 * -side);
      box.add(rLens);
      const yLens = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), yellowMat);
      yLens.position.set(0, 0, 0.2 * -side);
      box.add(yLens);
      const gLens = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), greenMat);
      gLens.position.set(0, -0.38, 0.2 * -side);
      box.add(gLens);
    }

    lights.push({ x: j.x, z: j.z, phaseOffset: j.phaseOffset, redMat, yellowMat, greenMat, isRed: false });
  }

  if (markGeos.length > 0) {
    const merged = mergeGeometries(markGeos, false);
    if (merged) {
      const m = new THREE.Mesh(merged, markMat);
      m.receiveShadow = true;
      group.add(m);
    }
    markGeos.forEach((g) => g.dispose());
  }
  if (poleGeos.length > 0) {
    const merged = mergeGeometries(poleGeos, false);
    if (merged) {
      const m = new THREE.Mesh(merged, poleMat);
      m.castShadow = true;
      group.add(m);
    }
    poleGeos.forEach((g) => g.dispose());
  }

  // Shared sculpted NPC geometries & materials
  const sedanBodyGeo = makeSedanBodyGeo();
  const sedanCabinGeo = makeSedanCabinGeo();
  const sedanRoofGeo = new THREE.BoxGeometry(1.38, 0.08, 1.32);
  const mpvBodyGeo = makeMpvBodyGeo();
  const mpvCabinGeo = makeMpvCabinGeo();
  const mpvRoofGeo = new THREE.BoxGeometry(1.48, 0.08, 2.38);

  const wheelTireGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);
  wheelTireGeo.rotateZ(Math.PI / 2);
  const wheelRimGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.24, 10);
  wheelRimGeo.rotateZ(Math.PI / 2);
  const archGeo = new THREE.TorusGeometry(0.37, 0.045, 6, 12, Math.PI);
  archGeo.rotateY(Math.PI / 2);
  const lampGeo = new THREE.BoxGeometry(0.36, 0.14, 0.08);
  const bumperGeo = new THREE.BoxGeometry(1.70, 0.18, 0.18);
  const taxiSignGeo = new THREE.BoxGeometry(0.56, 0.18, 0.22);

  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2d3d, roughness: 0.10, metalness: 0.72 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd2db, roughness: 0.25, metalness: 0.82 });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1e232a, roughness: 0.72 });
  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e0,
    emissive: new THREE.Color(0xfff1c4),
    emissiveIntensity: 1.2,
  });
  const tlMat = new THREE.MeshStandardMaterial({
    color: 0xe62020,
    emissive: new THREE.Color(0xff2222),
    emissiveIntensity: 1.2,
  });
  const taxiTex = makeTaxiSignTexture();
  const taxiSignMat = new THREE.MeshStandardMaterial({
    map: taxiTex,
    emissiveMap: taxiTex,
    emissive: new THREE.Color(0xffe066),
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });

  // 10 gentle kid-friendly NPC vehicles including 3 iconic yellow Surabaya taxis
  const npcSpecs: Array<{ kind: NpcKind; color: number; seg: number; t: number; dir: 1 | -1 }> = [
    { kind: 'taxi', color: 0xf2b705, seg: 0, t: 0.34, dir: 1 },  // Right ahead on Jl. Pahlawan!
    { kind: 'sedan', color: 0xe8ecf0, seg: 0, t: 0.52, dir: -1 },
    { kind: 'mpv', color: 0x3b72b8, seg: 0, t: 0.78, dir: 1 },
    { kind: 'sedan', color: 0x2f8f66, seg: 1, t: 0.35, dir: -1 },
    { kind: 'taxi', color: 0xf2b705, seg: 2, t: 0.45, dir: 1 },
    { kind: 'mpv', color: 0x7c8692, seg: 4, t: 0.25, dir: -1 },
    { kind: 'sedan', color: 0xc84e3b, seg: 5, t: 0.55, dir: 1 },
    { kind: 'taxi', color: 0xf2b705, seg: 7, t: 0.40, dir: -1 },
    { kind: 'mpv', color: 0x457b9d, seg: 8, t: 0.30, dir: 1 },
    { kind: 'sedan', color: 0xd8d0c4, seg: 9, t: 0.65, dir: -1 },
  ];

  const npcs: NpcCar[] = [];
  const contactShadow = createVehicleContactShadow(2.2, 4.3);
  npcSpecs.forEach((spec, i) => {
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.20, metalness: 0.48 });

    const shadow = contactShadow.clone();
    g.add(shadow);

    const isMpv = spec.kind === 'mpv';
    const body = new THREE.Mesh(isMpv ? mpvBodyGeo : sedanBodyGeo, paint);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const cabin = new THREE.Mesh(isMpv ? mpvCabinGeo : sedanCabinGeo, glassMat);
    cabin.castShadow = true;
    g.add(cabin);

    const roof = new THREE.Mesh(isMpv ? mpvRoofGeo : sedanRoofGeo, paint);
    roof.position.set(0, isMpv ? 1.68 : 1.44, isMpv ? -0.45 : -0.22);
    roof.castShadow = true;
    g.add(roof);

    if (spec.kind === 'taxi') {
      const topper = new THREE.Mesh(taxiSignGeo, taxiSignMat);
      topper.position.set(0, 1.56, -0.15);
      g.add(topper);
    }

    for (const bz of [isMpv ? 2.08 : 1.98, isMpv ? -2.08 : -1.98]) {
      const bmp = new THREE.Mesh(bumperGeo, darkTrim);
      bmp.position.set(0, 0.34, bz);
      g.add(bmp);
    }

    const wheels: THREE.Object3D[] = [];
    for (const [wx, wz] of [[-0.82, 1.24], [0.82, 1.24], [-0.82, -1.22], [0.82, -1.22]]) {
      const arch = new THREE.Mesh(archGeo, darkTrim);
      arch.position.set(wx * 1.01, 0.34, wz);
      g.add(arch);

      const wg = new THREE.Group();
      wg.position.set(wx, 0.32, wz);
      wg.add(new THREE.Mesh(wheelTireGeo, tireMat));
      wg.add(new THREE.Mesh(wheelRimGeo, rimMat));
      g.add(wg);
      wheels.push(wg);
    }

    const lampZFront = isMpv ? 2.12 : 2.02;
    const lampZRear = isMpv ? -2.12 : -2.02;
    for (const lx of [-0.58, 0.58]) {
      const hl = new THREE.Mesh(lampGeo, hlMat);
      hl.position.set(lx, 0.68, lampZFront);
      g.add(hl);
      const tl = new THREE.Mesh(lampGeo, tlMat);
      tl.position.set(lx, 0.72, lampZRear);
      g.add(tl);
    }

    group.add(g);
    npcs.push({
      mesh: g,
      wheels,
      segIndex: spec.seg,
      t: spec.t,
      dir: spec.dir,
      speed: 6.8,
      baseSpeed: 6.0 + (i % 4) * 1.15,
      laneOffset: spec.dir === 1 ? -3.1 : 3.1,
      pos: new THREE.Vector3(),
      radius: 1.75,
    });
  });

  let mode: TimeOfDay = 'golden';

  const setTimeOfDay = (nextMode: TimeOfDay) => {
    mode = nextMode;
    if (mode === 'night') {
      markMat.color.setHex(0x9aa4b0);
      hlMat.emissiveIntensity = 2.4;
      tlMat.emissiveIntensity = 2.3;
      taxiSignMat.emissiveIntensity = 1.6;
    } else if (mode === 'golden') {
      markMat.color.setHex(0xeae6dc);
      hlMat.emissiveIntensity = 1.45;
      tlMat.emissiveIntensity = 1.6;
      taxiSignMat.emissiveIntensity = 0.75;
    } else {
      markMat.color.setHex(0xeff2f5);
      hlMat.emissiveIntensity = 0.55;
      tlMat.emissiveIntensity = 0.75;
      taxiSignMat.emissiveIntensity = 0.15;
    }
  };

  setTimeOfDay('golden');

  return {
    group,
    update(dt: number, elapsed: number, playerPos: THREE.Vector3) {
      const glowScale = mode === 'night' ? 2.4 : mode === 'golden' ? 1.8 : 1.4;
      for (const l of lights) {
        const cycle = (elapsed + l.phaseOffset) % 14;
        if (cycle < 7) {
          l.isRed = false;
          l.greenMat.emissiveIntensity = glowScale;
          l.yellowMat.emissiveIntensity = 0.05;
          l.redMat.emissiveIntensity = 0.05;
        } else if (cycle < 9) {
          l.isRed = false;
          l.greenMat.emissiveIntensity = 0.05;
          l.yellowMat.emissiveIntensity = glowScale;
          l.redMat.emissiveIntensity = 0.05;
        } else {
          l.isRed = true;
          l.greenMat.emissiveIntensity = 0.05;
          l.yellowMat.emissiveIntensity = 0.05;
          l.redMat.emissiveIntensity = glowScale;
        }
      }

      for (const car of npcs) {
        const a = CORRIDOR_WAYPOINTS[car.segIndex];
        const b = CORRIDOR_WAYPOINTS[car.segIndex + 1];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const segLen = Math.hypot(dx, dz) || 1;
        const ux = (dx / segLen) * car.dir;
        const uz = (dz / segLen) * car.dir;
        const rx = -uz;
        const rz = ux;

        const cx = a[0] + dx * car.t + rx * car.laneOffset;
        const cz = a[1] + dz * car.t + rz * car.laneOffset;
        car.pos.set(cx, 0.04, cz);

        let targetSpeed = car.baseSpeed;
        const distPlayer = Math.hypot(playerPos.x - cx, playerPos.z - cz);
        if (distPlayer < 9.5) targetSpeed = 0;
        for (const l of lights) {
          if (!l.isRed) continue;
          const lx = l.x - cx;
          const lz = l.z - cz;
          const ahead = lx * ux + lz * uz;
          const side = Math.abs(lx * rx + lz * rz);
          if (ahead > 4 && ahead < 16 && side < 8) {
            targetSpeed = 0;
            break;
          }
        }

        car.speed += (targetSpeed - car.speed) * Math.min(1, dt * 4.5);
        const stepDist = car.speed * dt;
        car.t += (stepDist / segLen) * car.dir;
        if (car.t >= 1) {
          if (car.segIndex < CORRIDOR_WAYPOINTS.length - 2) {
            car.segIndex++;
            car.t = 0;
          } else {
            car.dir = -1;
            car.laneOffset = 3.1;
            car.t = 1;
          }
        } else if (car.t <= 0) {
          if (car.segIndex > 0) {
            car.segIndex--;
            car.t = 1;
          } else {
            car.dir = 1;
            car.laneOffset = -3.1;
            car.t = 0;
          }
        }

        const wheelSpin = stepDist / 0.32;
        for (const w of car.wheels) w.rotation.x += wheelSpin;

        car.mesh.position.copy(car.pos);
        car.mesh.rotation.y = Math.atan2(ux, uz);
      }
    },
    setTimeOfDay,
    setNight(isNight: boolean) {
      setTimeOfDay(isNight ? 'night' : 'day');
    },
    getCars() {
      return npcs.map((c) => ({ x: c.pos.x, z: c.pos.z, radius: c.radius }));
    },
  };
}

