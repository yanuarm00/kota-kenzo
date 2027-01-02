import * as THREE from 'three';

// Baked fake ambient occlusion for all tiers (realtime GTAO was too costly on tablets).

// Darken the bottom of a box so blocks feel grounded. Returns a non-indexed copy.
export function withBottomAO(geo: THREE.BufferGeometry, strength = 0.32, reach = 0.28): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g !== geo) geo.dispose();
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const minY = bb.min.y;
  const span = Math.max(1e-4, bb.max.y - minY);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - minY) / span;
    const k = Math.min(1, t / reach);
    const shade = 1 - strength * (1 - k) * (1 - k);
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

let contactTex: THREE.CanvasTexture | null = null;
// Alpha map: white (opaque) center fading to black (transparent) edge.
export function getContactShadowTexture(): THREE.CanvasTexture {
  if (!contactTex) {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    contactTex = new THREE.CanvasTexture(c);
    contactTex.colorSpace = THREE.NoColorSpace;
  }
  return contactTex;
}

export function createContactShadowMaterial(opacity = 0.45): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: 0x000000,
    alphaMap: getContactShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.NormalBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
    fog: false,
  });
}

export interface ContactShadowSpot {
  x: number;
  z: number;
  sx: number;
  sz: number;
  y?: number;
}

// One instanced draw call for all static contact shadows.
export function buildContactShadows(spots: ContactShadowSpot[]): THREE.InstancedMesh {
  const geo = new THREE.CircleGeometry(0.5, 20);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, createContactShadowMaterial(0.34), spots.length);
  const dummy = new THREE.Object3D();
  spots.forEach((s, i) => {
    dummy.position.set(s.x, s.y ?? 0.1, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.sx, 1, s.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  mesh.name = 'contact-shadows';
  return mesh;
}

// Soft blob shadow that follows a vehicle.
export function createVehicleContactShadow(width: number, length: number): THREE.Mesh {
  const geo = new THREE.CircleGeometry(0.5, 24);
  geo.scale(width, length, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, createContactShadowMaterial(0.46));
  mesh.position.y = 0.026;
  mesh.renderOrder = 3;
  mesh.name = 'vehicle-contact-shadow';
  return mesh;
}
