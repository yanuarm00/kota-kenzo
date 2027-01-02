import * as THREE from 'three';

export type PropKind = 'crate' | 'cone' | 'ball' | 'bin' | 'sign';

export interface PropHitResult {
  hitStrength: number;
  hitSide: number;
  hitKind: PropKind | null;
}

export interface PhysicsPropsSystem {
  group: THREE.Group;
  update: (dt: number, focusX: number, focusZ: number) => void;
  interact: (
    x: number,
    z: number,
    vx: number,
    vz: number,
    actorRadius: number,
    isVehicle: boolean
  ) => PropHitResult;
  getStats: () => { total: number; awake: number };
}

interface RigidProp {
  mesh: THREE.Object3D;
  kind: PropKind;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  angVel: THREE.Vector3;
  half: THREE.Vector3;
  radius: number;
  mass: number;
  restitution: number;
  friction: number;
  sleeping: boolean;
  sleepTimer: number;
  awayTimer: number;
  homePos: THREE.Vector3;
  homeQuat: THREE.Quaternion;
}

function makeCrateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c4935a';
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal wooden slats
  for (let i = 0; i < 4; i++) {
    const y = i * 64;
    ctx.fillStyle = i % 2 === 0 ? '#bc894f' : '#c9975e';
    ctx.fillRect(0, y + 3, 256, 58);
    ctx.fillStyle = '#6f4c26';
    ctx.fillRect(0, y, 256, 4);
  }
  // Diagonal brace & border frame
  ctx.strokeStyle = '#9e6e39';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, 234, 234);
  ctx.beginPath();
  ctx.moveTo(24, 24);
  ctx.lineTo(232, 232);
  ctx.lineWidth = 18;
  ctx.strokeStyle = '#a87640';
  ctx.stroke();

  // Corner nail dots
  ctx.fillStyle = '#3b2b1d';
  for (const [nx, ny] of [[16, 16], [240, 16], [16, 240], [240, 240], [16, 128], [240, 128]]) {
    ctx.beginPath();
    ctx.arc(nx, ny, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCardboardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c8a374';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle fiber speckles
  for (let i = 0; i < 320; i++) {
    const x = (Math.sin(i * 19.3) * 0.5 + 0.5) * 256;
    const y = (Math.cos(i * 31.7) * 0.5 + 0.5) * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(95,68,38,0.12)' : 'rgba(255,240,210,0.12)';
    ctx.fillRect(x, y, 5, 2);
  }
  // Packing tape cross
  ctx.fillStyle = 'rgba(218, 198, 148, 0.85)';
  ctx.fillRect(108, 0, 40, 256);
  ctx.fillRect(0, 114, 256, 28);
  // Shipping label icon
  ctx.fillStyle = '#f5f2eb';
  ctx.fillRect(26, 28, 66, 46);
  ctx.fillStyle = '#2b2d30';
  ctx.fillRect(34, 38, 48, 6);
  ctx.fillRect(34, 50, 32, 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeConeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f25c16';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#f6f7f9';
  ctx.fillRect(0, 34, 128, 22);
  ctx.fillRect(0, 74, 128, 18);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBallTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect((i * 256) / 6, 0, 256 / 6 + 1, 128);
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 56, 256, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCautionSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 240;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2c11d';
  ctx.fillRect(0, 0, 160, 240);
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 148, 228);
  // Caution triangle with wet puddle icon
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.moveTo(80, 28);
  ctx.lineTo(132, 118);
  ctx.lineTo(28, 118);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2c11d';
  ctx.beginPath();
  ctx.moveTo(80, 46);
  ctx.lineTo(116, 108);
  ctx.lineTo(44, 108);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#18181b';
  ctx.fillRect(76, 66, 8, 24);
  ctx.beginPath();
  ctx.arc(80, 98, 4.5, 0, Math.PI * 2);
  ctx.fill();
  // Text labels
  ctx.fillStyle = '#18181b';
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HATI-HATI', 80, 156);
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('JALAN', 80, 186);
  ctx.fillText('BASAH', 80, 212);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const GROUND_Y = 0.04;
const GRAVITY = 21.0;

export function createPhysicsPropsSystem(
  resolveCircle: (x: number, z: number, radius: number) => { x: number; z: number }
): PhysicsPropsSystem {
  const group = new THREE.Group();
  group.name = 'physics-props';

  const woodCrateMat = new THREE.MeshStandardMaterial({ map: makeCrateTexture(), roughness: 0.82 });
  const boxMat = new THREE.MeshStandardMaterial({ map: makeCardboardTexture(), roughness: 0.88 });
  const coneMat = new THREE.MeshStandardMaterial({ map: makeConeTexture(), roughness: 0.48 });
  const coneBaseMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.8 });
  const binGreenMat = new THREE.MeshStandardMaterial({ color: 0x22864b, roughness: 0.46 });
  const binYellowMat = new THREE.MeshStandardMaterial({ color: 0xdca418, roughness: 0.44 });
  const binLidMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.65 });
  const ballMatA = new THREE.MeshStandardMaterial({ map: makeBallTexture('#e63946', '#fff8ee'), roughness: 0.28 });
  const ballMatB = new THREE.MeshStandardMaterial({ map: makeBallTexture('#2a9d8f', '#f4d35e'), roughness: 0.28 });
  const signYellowMat = new THREE.MeshStandardMaterial({ color: 0xf2c11d, roughness: 0.44 });
  const signFaceMat = new THREE.MeshStandardMaterial({ map: makeCautionSignTexture(), roughness: 0.42 });

  const crateGeo = new THREE.BoxGeometry(0.76, 0.76, 0.76);
  const cardGeo = new THREE.BoxGeometry(0.66, 0.56, 0.62);
  const coneBodyGeo = new THREE.ConeGeometry(0.24, 0.72, 12);
  const coneBaseGeo = new THREE.BoxGeometry(0.50, 0.08, 0.50);
  const binBodyGeo = new THREE.CylinderGeometry(0.28, 0.24, 0.82, 10);
  const binLidGeo = new THREE.CylinderGeometry(0.30, 0.30, 0.09, 10);
  const ballGeo = new THREE.SphereGeometry(0.38, 16, 12);
  const signPanelGeo = new THREE.BoxGeometry(0.42, 0.68, 0.04);

  const props: RigidProp[] = [];

  const addProp = (
    kind: PropKind,
    x: number,
    y: number,
    z: number,
    variant = 0
  ) => {
    let mesh: THREE.Object3D;
    let half: THREE.Vector3;
    let radius: number;
    let mass: number;
    let restitution: number;
    let friction: number;

    if (kind === 'crate') {
      const isCard = variant % 2 === 1;
      mesh = new THREE.Mesh(isCard ? cardGeo : crateGeo, isCard ? boxMat : woodCrateMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      half = isCard ? new THREE.Vector3(0.33, 0.28, 0.31) : new THREE.Vector3(0.38, 0.38, 0.38);
      radius = isCard ? 0.36 : 0.42;
      mass = isCard ? 0.65 : 1.15;
      restitution = 0.28;
      friction = 0.68;
    } else if (kind === 'cone') {
      const cg = new THREE.Group();
      const base = new THREE.Mesh(coneBaseGeo, coneBaseMat);
      base.position.y = -0.34;
      base.castShadow = true;
      const body = new THREE.Mesh(coneBodyGeo, coneMat);
      body.position.y = 0.04;
      body.castShadow = true;
      cg.add(base, body);
      mesh = cg;
      half = new THREE.Vector3(0.25, 0.38, 0.25);
      radius = 0.28;
      mass = 0.52;
      restitution = 0.42;
      friction = 0.62;
    } else if (kind === 'sign') {
      const sg = new THREE.Group();
      const panelMats = [signYellowMat, signYellowMat, signYellowMat, signYellowMat, signFaceMat, signFaceMat];
      const front = new THREE.Mesh(signPanelGeo, panelMats);
      front.position.set(0, 0, 0.13);
      front.rotation.x = -0.22;
      front.castShadow = true;
      const back = new THREE.Mesh(signPanelGeo, panelMats);
      back.position.set(0, 0, -0.13);
      back.rotation.x = 0.22;
      back.castShadow = true;
      sg.add(front, back);
      mesh = sg;
      half = new THREE.Vector3(0.22, 0.33, 0.22);
      radius = 0.26;
      mass = 0.48;
      restitution = 0.44;
      friction = 0.60;
    } else if (kind === 'bin') {
      const bg = new THREE.Group();
      const body = new THREE.Mesh(binBodyGeo, variant % 2 === 0 ? binGreenMat : binYellowMat);
      body.castShadow = true;
      body.receiveShadow = true;
      const lid = new THREE.Mesh(binLidGeo, binLidMat);
      lid.position.y = 0.42;
      lid.castShadow = true;
      bg.add(body, lid);
      mesh = bg;
      half = new THREE.Vector3(0.28, 0.46, 0.28);
      radius = 0.32;
      mass = 1.1;
      restitution = 0.32;
      friction = 0.65;
    } else {
      mesh = new THREE.Mesh(ballGeo, variant % 2 === 0 ? ballMatA : ballMatB);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      half = new THREE.Vector3(0.38, 0.38, 0.38);
      radius = 0.38;
      mass = 0.45;
      restitution = 0.78;
      friction = 0.35;
    }

    const pos = new THREE.Vector3(x, y, z);
    const quat = new THREE.Quaternion();
    if (kind === 'crate') {
      quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (variant * 0.19) % 0.5);
    } else if (kind === 'sign') {
      quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2 + ((variant % 3) - 1) * 0.22);
    }
    mesh.position.copy(pos);
    mesh.quaternion.copy(quat);
    group.add(mesh);

    props.push({
      mesh,
      kind,
      pos,
      vel: new THREE.Vector3(),
      quat,
      angVel: new THREE.Vector3(),
      half,
      radius,
      mass,
      restitution,
      friction,
      sleeping: true,
      sleepTimer: 0,
      awayTimer: 0,
      homePos: pos.clone(),
      homeQuat: quat.clone(),
    });
  };

  const addCratePyramid = (cx: number, cz: number, layers = 2, baseVariant = 0) => {
    const gap = 0.80;
    const hOf = (v: number) => (v % 2 === 1 ? 0.56 : 0.76);
    if (layers >= 3) {
      // 3-2-1 stack (6 wooden crates so every layer seats flush)
      const h = 0.76;
      for (let i = 0; i < 3; i++) addProp('crate', cx + (i - 1) * gap, GROUND_Y + h * 0.5, cz, 0);
      for (let i = 0; i < 2; i++) addProp('crate', cx + (i - 0.5) * gap, GROUND_Y + h * 1.5, cz, 0);
      addProp('crate', cx, GROUND_Y + h * 2.5, cz, 0);
    } else {
      // 2-1 stack seated flush on GROUND_Y
      const bh = hOf(baseVariant);
      const th = hOf(baseVariant + 1);
      addProp('crate', cx - 0.42, GROUND_Y + bh * 0.5, cz, baseVariant);
      addProp('crate', cx + 0.42, GROUND_Y + bh * 0.5, cz, baseVariant);
      addProp('crate', cx, GROUND_Y + bh + th * 0.5, cz, baseVariant + 1);
    }
  };

  // --- Spawn Area & Jl. Pahlawan (right in view on frame 1!) ---
  // Bouncy park balls on Tugu Pahlawan East Plaza (for Kenzo on foot)
  addProp('ball', 56, GROUND_Y + 0.38, 17, 0);
  addProp('ball', 49, GROUND_Y + 0.38, 19, 1);
  addProp('ball', 30, GROUND_Y + 0.38, 16, 0);
  addProp('ball', 22, GROUND_Y + 0.38, 20, 1);

  // Delivery crate stacks along Jl. Pahlawan west curb & open plaza edge
  addCratePyramid(70.5, 22, 3, 0);   // 6-box stack near Kenzo & Mobil Merah
  addCratePyramid(73.2, 40, 2, 1);   // 3-box stack near Motor Skutik
  addCratePyramid(74.0, 62, 3, 0);   // 6-box stack along Jl. Pahlawan
  addCratePyramid(73.2, 12, 2, 0);   // 3-box stack north side

  // Playful orange-white traffic cones right along the parking lane (fun to scatter with Mobil Merah!)
  const coneSpots: Array<[number, number]> = [
    [84.6, 26.5], [86.0, 27.6], [85.2, 29.0], [83.8, 28.2],
    [85.0, 39.5], [86.4, 41.0],
    [84.5, 58.0], [86.2, 59.5],
    [84.2, 82.0], [85.8, 83.2],
    [-92.0, 1114.0], [-90.5, 1116.5],
    [41.0, 1361.0], [42.8, 1363.0],
    [154.0, 1538.0], [156.0, 1540.5],
  ];
  for (const [cx, cz] of coneSpots) addProp('cone', cx, GROUND_Y + 0.38, cz);

  // Yellow A-frame wet-floor / caution signs (HATI-HATI JALAN BASAH)
  const signSpots: Array<[number, number]> = [
    [73.2, 46.5],
    [73.2, 51.0],
    [69.0, 20.5],
    [74.2, 74.0],
    [-97.8, 1111.5],
    [155.0, 1544.0],
  ];
  signSpots.forEach(([sx, sz], i) => addProp('sign', sx, GROUND_Y + 0.33, sz, i));

  // Surabaya green/yellow recycling bin pairs
  const binPairs: Array<[number, number]> = [
    [68.0, 15.0],
    [72.4, 54.0],
    [73.5, 88.0],
    [-95.5, 1118.0],
    [149.0, 1532.0],
  ];
  for (const [bx, bz] of binPairs) {
    addProp('bin', bx, GROUND_Y + 0.46, bz, 0);
    addProp('bin', bx + 0.72, GROUND_Y + 0.46, bz + 0.15, 1);
  }

  // More stacks further down the Surabaya corridor (Jl. Pahlawan mid, Siola, Jl. Tunjungan, Majapahit)
  addCratePyramid(76.0, 122, 2, 1);
  addCratePyramid(52.0, 178, 3, 0);
  addCratePyramid(-96.0, 1122, 3, 0);
  addCratePyramid(158.0, 1548, 2, 1);
  addCratePyramid(36.0, 1356, 2, 0);

  // Scratch math objects (zero allocations per frame)
  const rotMat = new THREE.Matrix4();
  const deltaQ = new THREE.Quaternion();
  const axisVec = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const targetQuat = new THREE.Quaternion();

  const wakeNearby = (x: number, z: number, dist: number) => {
    for (const p of props) {
      if (!p.sleeping) continue;
      if (Math.hypot(p.pos.x - x, p.pos.z - z) < dist) {
        p.sleeping = false;
        p.sleepTimer = 0;
      }
    }
  };

  const resolvePropGroundAndWalls = (p: RigidProp, dt: number) => {
    rotMat.makeRotationFromQuaternion(p.quat);
    const e = rotMat.elements;
    const supportY =
      p.kind === 'ball'
        ? p.radius
        : Math.abs(e[1]) * p.half.x + Math.abs(e[5]) * p.half.y + Math.abs(e[9]) * p.half.z;

    const minY = GROUND_Y + supportY;
    if (p.pos.y <= minY) {
      const pen = minY - p.pos.y;
      p.pos.y = minY;
      if (p.vel.y < -0.55) {
        p.vel.y = -p.vel.y * p.restitution;
        // Random-feeling subtle horizontal kick on uneven box corner bounce
        p.angVel.x += (p.vel.z * 0.25 - p.angVel.x * 0.15);
        p.angVel.z += (-p.vel.x * 0.25 - p.angVel.z * 0.15);
      } else {
        p.vel.y = 0;
      }

      // Coulomb friction + rolling coupling
      const drag = Math.exp(-p.friction * (p.kind === 'ball' ? 1.8 : 4.8) * dt);
      p.vel.x *= drag;
      p.vel.z *= drag;
      if (p.kind === 'ball') {
        p.angVel.x = p.vel.z / p.radius;
        p.angVel.z = -p.vel.x / p.radius;
        p.angVel.y *= Math.exp(-2.0 * dt);
      } else {
        p.angVel.multiplyScalar(Math.exp(-4.2 * dt));
        // Gentle settling toward nearest upright/flat orientation when nearly resting
        const spd = p.vel.length();
        if (spd < 0.85 && pen >= 0 && p.angVel.length() < 1.8) {
          const curUp = upVec.set(0, 1, 0).applyQuaternion(p.quat);
          if (Math.abs(curUp.y) > 0.72) {
            targetQuat.setFromUnitVectors(curUp, new THREE.Vector3(0, Math.sign(curUp.y), 0)).multiply(p.quat);
            p.quat.slerp(targetQuat, Math.min(1, dt * 6));
          }
        }
      }
    }

    const wall = resolveCircle(p.pos.x, p.pos.z, p.radius);
    if (Math.hypot(wall.x - p.pos.x, wall.z - p.pos.z) > 0.01) {
      const nx = wall.x - p.pos.x;
      const nz = wall.z - p.pos.z;
      const nl = Math.hypot(nx, nz) || 1;
      const unx = nx / nl;
      const unz = nz / nl;
      p.pos.x = wall.x;
      p.pos.z = wall.z;
      const vn = p.vel.x * unx + p.vel.z * unz;
      if (vn < 0) {
        p.vel.x -= (1 + p.restitution) * vn * unx;
        p.vel.z -= (1 + p.restitution) * vn * unz;
      }
    }
  };

  return {
    group,
    interact(x: number, z: number, vx: number, vz: number, actorRadius: number, isVehicle: boolean): PropHitResult {
      const actorSpeed = Math.hypot(vx, vz);
      let hitStrength = 0;
      let hitSide = 1;
      let hitKind: PropKind | null = null;

      for (const p of props) {
        const dx = p.pos.x - x;
        const dz = p.pos.z - z;
        const dist = Math.hypot(dx, dz);
        const minDist = actorRadius + p.radius;
        if (dist >= minDist || dist < 1e-4) continue;
        // Skip props already soaring far above the actor
        if (p.pos.y > (isVehicle ? 2.1 : 1.65) + p.radius) continue;

        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;
        p.pos.x += nx * overlap * 1.05;
        p.pos.z += nz * overlap * 1.05;

        // Wake the prop and any crates resting on top of it
        p.sleeping = false;
        p.sleepTimer = 0;
        wakeNearby(p.pos.x, p.pos.z, 1.35);

        const pushBase = isVehicle
          ? Math.max(4.5, actorSpeed * 1.25)
          : Math.max(p.kind === 'ball' ? 4.8 : 2.1, actorSpeed * 1.15);
        const launchScale = (isVehicle ? 1.0 : 0.72) / Math.max(0.45, Math.sqrt(p.mass));

        p.vel.x += nx * pushBase * launchScale + vx * 0.38;
        p.vel.z += nz * pushBase * launchScale + vz * 0.38;
        p.vel.y = Math.max(
          p.vel.y,
          p.kind === 'ball'
            ? 2.2 + actorSpeed * 0.32
            : isVehicle
              ? 1.9 + Math.min(5.2, actorSpeed * 0.28)
              : 0.7 + actorSpeed * 0.14
        );

        // Off-center 3D tumbling spin
        const spinPower = isVehicle ? Math.min(11, 3.2 + actorSpeed * 0.48) : 2.6;
        p.angVel.x += nz * spinPower + (Math.random() - 0.5) * 1.6;
        p.angVel.z -= nx * spinPower + (Math.random() - 0.5) * 1.6;
        p.angVel.y += (Math.random() - 0.5) * spinPower * 0.7;

        const s = Math.min(1, pushBase / 16);
        if (s > hitStrength) {
          hitStrength = s;
          hitSide = nx * -vz + nz * vx >= 0 ? 1 : -1;
          hitKind = p.kind;
        }
      }

      return { hitStrength, hitSide, hitKind };
    },
    update(dt: number, focusX: number, focusZ: number) {
      // Integration & ground/wall resolution
      for (const p of props) {
        if (p.sleeping) {
          // Quiet respawn if left far away from home & player
          const homeDist = Math.hypot(p.pos.x - p.homePos.x, p.pos.z - p.homePos.z);
          if (homeDist > 24 && Math.hypot(focusX - p.pos.x, focusZ - p.pos.z) > 30) {
            p.awayTimer += dt;
            if (p.awayTimer > 10) {
              p.pos.copy(p.homePos);
              p.quat.copy(p.homeQuat);
              p.vel.set(0, 0, 0);
              p.angVel.set(0, 0, 0);
              p.awayTimer = 0;
              p.mesh.position.copy(p.pos);
              p.mesh.quaternion.copy(p.quat);
            }
          }
          continue;
        }

        p.vel.y -= GRAVITY * dt;
        p.pos.addScaledVector(p.vel, dt);

        const angSpeed = p.angVel.length();
        if (angSpeed > 0.005) {
          axisVec.copy(p.angVel).divideScalar(angSpeed);
          deltaQ.setFromAxisAngle(axisVec, angSpeed * dt);
          p.quat.premultiply(deltaQ).normalize();
        }

        resolvePropGroundAndWalls(p, dt);

        const spd = p.vel.length();
        if (spd < 0.14 && angSpeed < 0.22 && p.pos.y <= GROUND_Y + 0.9) {
          p.sleepTimer += dt;
          if (p.sleepTimer > 0.55) {
            p.sleeping = true;
            p.vel.set(0, 0, 0);
            p.angVel.set(0, 0, 0);
          }
        } else {
          p.sleepTimer = 0;
        }

        p.mesh.position.copy(p.pos);
        p.mesh.quaternion.copy(p.quat);
      }

      // Prop-vs-prop elastic impulse collisions (skip sleeping pairs)
      for (let i = 0; i < props.length; i++) {
        const a = props[i];
        for (let j = i + 1; j < props.length; j++) {
          const b = props[j];
          if (a.sleeping && b.sleeping) continue;

          const dx = b.pos.x - a.pos.x;
          const dy = b.pos.y - a.pos.y;
          const dz = b.pos.z - a.pos.z;
          const minDist = (a.radius + b.radius) * 0.92;
          const distSq = dx * dx + dy * dy + dz * dz;
          if (distSq >= minDist * minDist || distSq < 1e-6) continue;

          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const nz = dz / dist;
          const overlap = minDist - dist;

          const invA = a.sleeping ? 0.6 / a.mass : 1 / a.mass;
          const invB = b.sleeping ? 0.6 / b.mass : 1 / b.mass;
          const invSum = invA + invB;

          a.pos.x -= nx * overlap * (invA / invSum);
          a.pos.y -= ny * overlap * (invA / invSum);
          a.pos.z -= nz * overlap * (invA / invSum);
          b.pos.x += nx * overlap * (invB / invSum);
          b.pos.y += ny * overlap * (invB / invSum);
          b.pos.z += nz * overlap * (invB / invSum);

          const rvx = b.vel.x - a.vel.x;
          const rvy = b.vel.y - a.vel.y;
          const rvz = b.vel.z - a.vel.z;
          const velAlong = rvx * nx + rvy * ny + rvz * nz;
          if (velAlong < 0) {
            const e = Math.min(a.restitution, b.restitution);
            const jImp = (-(1 + e) * velAlong) / invSum;
            a.vel.x -= jImp * invA * nx;
            a.vel.y -= jImp * invA * ny;
            a.vel.z -= jImp * invA * nz;
            b.vel.x += jImp * invB * nx;
            b.vel.y += jImp * invB * ny;
            b.vel.z += jImp * invB * nz;

            if (Math.abs(jImp) > 0.35) {
              a.sleeping = false;
              b.sleeping = false;
              a.sleepTimer = 0;
              b.sleepTimer = 0;
              const spinKick = Math.min(5.0, Math.abs(jImp) * 0.9);
              a.angVel.x += nz * spinKick * 0.5;
              b.angVel.z += nx * spinKick * 0.5;
            }
          }
          a.mesh.position.copy(a.pos);
          b.mesh.position.copy(b.pos);
        }
      }
    },
    getStats() {
      let awake = 0;
      for (const p of props) if (!p.sleeping) awake++;
      return { total: props.length, awake };
    },
  };
}
