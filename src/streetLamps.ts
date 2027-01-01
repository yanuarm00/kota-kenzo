import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Compact street-lamp heads. Local +Z points from the pole out toward the road.
export const LAMP_ARM_REACH = 0.78;
export const LAMP_LENS_Y = 4.78;

const ROADS = [-36, 0, 36];

function nearestRoadDelta(v: number): number {
  let best = ROADS[0] - v;
  for (const r of ROADS) {
    if (Math.abs(r - v) < Math.abs(best)) best = r - v;
  }
  return best;
}

export function getLampHeadPlacement(lx: number, lz: number): { angle: number; x: number; z: number; y: number } {
  const dx = nearestRoadDelta(lx);
  const dz = nearestRoadDelta(lz);
  let dirX = 0;
  let dirZ = 0;
  if (Math.abs(dx) < 8 && Math.abs(dz) < 8) {
    const len = Math.hypot(dx, dz);
    dirX = dx / len;
    dirZ = dz / len;
  } else if (Math.abs(dx) < Math.abs(dz)) {
    dirX = Math.sign(dx);
  } else {
    dirZ = Math.sign(dz);
  }
  return {
    angle: Math.atan2(dirX, dirZ),
    x: lx + dirX * LAMP_ARM_REACH,
    z: lz + dirZ * LAMP_ARM_REACH,
    y: LAMP_LENS_Y,
  };
}

function part(geo: THREE.BufferGeometry, x: number, y: number, z: number, rotX = 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.rotateX(rotX);
  g.translate(x, y, z);
  return g;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const total = parts.reduce((n, p) => n + p.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    const arr = new Float32Array(total * size);
    let offset = 0;
    for (const p of parts) {
      arr.set(p.attributes[name].array as Float32Array, offset);
      offset += p.attributes[name].count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  for (const p of parts) p.dispose();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export function createStreetLampHeads(lampPositions: [number, number][]) {
  const z = LAMP_ARM_REACH;

  // Previous head was a 0.70 x 0.45 x 0.70 cube.
  // New head: 0.38 wide, 0.40 deep and 0.25 tall (about 43–46% smaller).
  const housing = mergeParts([
    // Main rounded housing
    part(new RoundedBoxGeometry(0.38, 0.10, 0.40, 1, 0.035), 0, 4.91, z),
    // Upper stepped cap
    part(new RoundedBoxGeometry(0.27, 0.085, 0.30, 1, 0.035), 0, 4.965, z - 0.01),
    // Slim horizontal arm
    part(new RoundedBoxGeometry(0.09, 0.08, z + 0.04, 1, 0.025), 0, 4.91, z / 2 - 0.02),
    // Cap on top of the pole
    part(new RoundedBoxGeometry(0.29, 0.08, 0.29, 1, 0.03), 0, 4.82, 0),
    // Diagonal support bracket between pole and arm
    makeBrace(),
  ]);

  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x345e6b,
    roughness: 0.36,
    metalness: 0.2,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xf3dfb5,
    roughness: 0.3,
    metalness: 0,
    emissive: new THREE.Color(0xffad3d),
    emissiveIntensity: 0.08,
  });
  // Underside diffuser, inset from the housing so the dark rim frames the glow.
  const lensGeo = new RoundedBoxGeometry(0.28, 0.085, 0.30, 1, 0.025);

  const housingInst = new THREE.InstancedMesh(housing, housingMat, lampPositions.length);
  const lensInst = new THREE.InstancedMesh(lensGeo, lensMat, lampPositions.length);
  housingInst.name = 'street-lamp-housings';
  lensInst.name = 'street-lamp-lenses';
  housingInst.castShadow = true;
  housingInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  lampPositions.forEach(([lx, lz], i) => {
    const p = getLampHeadPlacement(lx, lz);
    dummy.rotation.set(0, p.angle, 0);
    dummy.position.set(lx, 0, lz);
    dummy.updateMatrix();
    housingInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(p.x, 4.8225, p.z);
    dummy.updateMatrix();
    lensInst.setMatrixAt(i, dummy.matrix);
  });
  housingInst.instanceMatrix.needsUpdate = true;
  lensInst.instanceMatrix.needsUpdate = true;
  housingInst.computeBoundingSphere();
  lensInst.computeBoundingSphere();

  return {
    meshes: [housingInst, lensInst],
    setNightMode(isNight: boolean) {
      lensMat.color.setHex(isNight ? 0xb86b24 : 0xf3dfb5);
      lensMat.emissiveIntensity = isNight ? 1.05 : 0.08;
    },
  };
}

function makeBrace(): THREE.BufferGeometry {
  // From the pole (y=4.35, z=0.10) up to the arm (y=4.89, z=0.60)
  const dy = 0.54;
  const dz = 0.50;
  const len = Math.hypot(dy, dz);
  const geo = new THREE.BoxGeometry(0.06, len, 0.06);
  const g = geo.toNonIndexed();
  geo.dispose();
  // Rotation about X: local +Y maps to (0, cos, sin)
  g.rotateX(Math.atan2(dz, dy));
  g.translate(0, 4.62, 0.35);
  return g;
}
