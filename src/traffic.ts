import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface TrafficController {
  group: THREE.Group;
  update(dt: number, elapsed: number, playerPos: THREE.Vector3): void;
  setNight(isNight: boolean): void;
}

interface JunctionDef {
  name: string;
  x: number;
  z: number;
  angle: number; // road heading in radians
  width: number;
  phaseOffset: number;
}

const MAJOR_JUNCTIONS: JunctionDef[] = [
  { name: "Jl. Pahlawan · Tugu Utara", x: 84, z: 4, angle: 0.04, width: 13.5, phaseOffset: 0 },
  { name: "Jl. Pahlawan · Tugu Selatan", x: 84, z: 158, angle: -0.22, width: 14.0, phaseOffset: 3.5 },
  { name: "Jl. Pahlawan · Alun-Alun Contong", x: -112, z: 590, angle: 0.08, width: 13.0, phaseOffset: 1.5 },
  { name: "Jl. Gemblongan · Siola / Praban", x: -88, z: 1102, angle: 0.34, width: 14.0, phaseOffset: 5.0 },
  { name: "Jl. Tunjungan · Tengah", x: 48, z: 1368, angle: 0.49, width: 12.2, phaseOffset: 2.0 },
  { name: "Jl. Tunjungan · Hotel Majapahit", x: 145, z: 1545, angle: 0.49, width: 12.4, phaseOffset: 6.5 },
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

interface NpcCar {
  mesh: THREE.Group;
  segIndex: number;
  t: number;
  dir: 1 | -1;
  speed: number;
  baseSpeed: number;
  laneOffset: number;
  pos: THREE.Vector3;
}

function buildMiniNpcCar(colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.32, metalness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1b2b38, roughness: 0.14, metalness: 0.65 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.85 });
  const hlMat = new THREE.MeshStandardMaterial({ color: 0xfff8e0, emissive: 0xfff2c2, emissiveIntensity: 0.9 });
  const tlMat = new THREE.MeshStandardMaterial({ color: 0xd92020, emissive: 0xff2222, emissiveIntensity: 0.9 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.72, 3.85), paint);
  body.position.y = 0.62;
  body.castShadow = true;
  g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.56, 2.05), glass);
  cabin.position.set(0, 1.20, -0.15);
  g.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.08, 1.95), paint);
  roof.position.set(0, 1.50, -0.15);
  g.add(roof);

  for (const [wx, wz] of [[-0.86, 1.18], [0.86, 1.18], [-0.86, -1.18], [0.86, -1.18]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10), wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.32, wz);
    g.add(w);
  }
  for (const lx of [-0.58, 0.58]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.08), hlMat);
    hl.position.set(lx, 0.68, 1.93);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.08), tlMat);
    tl.position.set(lx, 0.70, -1.93);
    g.add(tl);
  }
  return g;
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
    const rz = -sin; // right perpendicular
    const fx = sin;
    const fz = cos; // forward along road

    // Twin zebra crossings (ahead & behind intersection) + stop lines + forward lane arrows
    for (const zOff of [-6.8, 6.8]) {
      const stripes = Math.max(5, Math.floor(j.width / 1.45));
      for (let s = 0; s < stripes; s++) {
        const u = -j.width * 0.42 + (s / (stripes - 1)) * j.width * 0.84;
        const geo = new THREE.PlaneGeometry(0.68, 3.0);
        geo.rotateX(-Math.PI / 2);
        geo.rotateY(j.angle);
        geo.translate(j.x + fx * zOff + rx * u, 0.095, j.z + fz * zOff + rz * u);
        markGeos.push(geo);
      }
      // Stop line just before zebra crossing
      const stopOff = zOff + (zOff > 0 ? 2.4 : -2.4);
      const stopGeo = new THREE.PlaneGeometry(j.width * 0.88, 0.42);
      stopGeo.rotateX(-Math.PI / 2);
      stopGeo.rotateY(j.angle);
      stopGeo.translate(j.x + fx * stopOff, 0.095, j.z + fz * stopOff);
      markGeos.push(stopGeo);

      // Painted road direction arrow
      const arrOff = zOff + (zOff > 0 ? 6.5 : -6.5);
      const stem = new THREE.PlaneGeometry(0.36, 2.4);
      stem.rotateX(-Math.PI / 2);
      stem.rotateY(j.angle);
      stem.translate(j.x + fx * arrOff + rx * (zOff > 0 ? 2.4 : -2.4), 0.095, j.z + fz * arrOff + rz * (zOff > 0 ? 2.4 : -2.4));
      markGeos.push(stem);
    }

    // Animated Traffic Light Rig on opposite corners of the junction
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
      rLens.position.set(0, 0.38, 0.20 * -side);
      box.add(rLens);
      const yLens = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), yellowMat);
      yLens.position.set(0, 0, 0.20 * -side);
      box.add(yLens);
      const gLens = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), greenMat);
      gLens.position.set(0, -0.38, 0.20 * -side);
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

  // 7 gentle kid-friendly NPC vehicles cruising Jl. Pahlawan <-> Jl. Tunjungan
  const npcColors = [0xe8ecf0, 0x3b72b8, 0x2f8f66, 0xd8a832, 0x7c8692, 0xc84e3b, 0x457b9d];
  const npcs: NpcCar[] = [];
  for (let i = 0; i < npcColors.length; i++) {
    const mesh = buildMiniNpcCar(npcColors[i]);
    group.add(mesh);
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const segIndex = (i * 2) % (CORRIDOR_WAYPOINTS.length - 1);
    npcs.push({
      mesh,
      segIndex,
      t: (i * 0.27) % 1,
      dir,
      speed: 7.5,
      baseSpeed: 6.5 + (i % 3) * 1.4,
      laneOffset: dir === 1 ? -2.8 : 2.8,
      pos: new THREE.Vector3(),
    });
  }

  let isNightMode = false;

  return {
    group,
    update(dt: number, elapsed: number, playerPos: THREE.Vector3) {
      const glowScale = isNightMode ? 2.4 : 1.4;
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

        // Stop gently for player or red light ahead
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
        car.t += ((car.speed * dt) / segLen) * car.dir;
        if (car.t >= 1) {
          if (car.segIndex < CORRIDOR_WAYPOINTS.length - 2) {
            car.segIndex++;
            car.t = 0;
          } else {
            car.dir = -1;
            car.laneOffset = 2.8;
            car.t = 1;
          }
        } else if (car.t <= 0) {
          if (car.segIndex > 0) {
            car.segIndex--;
            car.t = 1;
          } else {
            car.dir = 1;
            car.laneOffset = -2.8;
            car.t = 0;
          }
        }

        car.mesh.position.copy(car.pos);
        car.mesh.rotation.y = Math.atan2(ux, uz);
      }
    },
    setNight(isNight: boolean) {
      isNightMode = isNight;
      markMat.color.setHex(isNight ? 0x9aa4b0 : 0xeff2f5);
    },
  };
}
