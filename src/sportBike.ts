import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Motor Sport. Everything that shares a finish is merged into one mesh with vertex colours, so
// the smooth bodywork costs fewer draw calls than the old scooter made of simple boxes.

const BLUE = 0x1463ff;
const WHITE = 0xf4f7fb;
const DARK = 0x191d24;
const RUBBER = 0x121418;
const STEEL = 0xb9c0ca;
const GOLD = 0xd9a032;
const SMOKE = 0x0d1826;

type Section = [z: number, y: number, halfW: number, halfH: number];
type V3 = [number, number, number];

function tint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}

// Smooth body panel: rounded cross sections along z, joined by a curve. `peak` > 0 pinches the
// top into the sharp ridge a sport fairing has.
function loft(sections: Section[], hex: number, peak = 0, around = 20, along = 18): THREE.BufferGeometry {
  const curveA = new THREE.CatmullRomCurve3(sections.map(([z, y]) => new THREE.Vector3(0, y, z)), false, 'centripetal');
  const sizeAt = (t: number, k: 2 | 3) => {
    const f = t * (sections.length - 1);
    const i = Math.min(sections.length - 2, Math.floor(f));
    const u = f - i;
    return THREE.MathUtils.lerp(sections[i][k], sections[i + 1][k], u * u * (3 - 2 * u));
  };
  const pos: number[] = [];
  const index: number[] = [];
  for (let a = 0; a <= along; a++) {
    const t = a / along;
    const c = curveA.getPoint(t);
    const w = sizeAt(t, 2), h = sizeAt(t, 3);
    for (let r = 0; r < around; r++) {
      const ang = (r / around) * Math.PI * 2;
      const sx = Math.sin(ang), sy = Math.cos(ang);
      const x = Math.sign(sx) * Math.abs(sx) ** (sy > 0 ? 0.8 + peak : 0.8) * w;
      pos.push(x, c.y + Math.sign(sy) * Math.abs(sy) ** 0.85 * h, c.z);
      if (a < along) {
        const p = a * around + r, q = a * around + ((r + 1) % around);
        index.push(p, p + around, q, q, p + around, q + around);
      }
    }
  }
  for (const end of [0, along]) {
    const c = curveA.getPoint(end / along);
    pos.push(0, c.y, c.z);
    const mid = pos.length / 3 - 1;
    for (let r = 0; r < around; r++) {
      const p = end * around + r, q = end * around + ((r + 1) % around);
      if (end === 0) index.push(mid, p, q);
      else index.push(mid, q, p);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return tint(g, hex);
}

function tube(from: V3, to: V3, radius: number, hex: number, endRadius = radius): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const dir = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(endRadius, radius, dir.length(), 12);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate(...a.add(b).multiplyScalar(0.5).toArray());
  return tint(g, hex);
}

function box(size: V3, at: V3, hex: number, rotX = 0, rotY = 0, round = 0.02): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(...size, 1, Math.min(round, Math.min(...size) * 0.45));
  g.rotateY(rotY);
  g.rotateX(rotX);
  g.translate(...at);
  return tint(g, hex);
}

// A ring standing upright and facing sideways, like a tyre
function ring(radius: number, thick: number, wide: number, hex: number, segments = 32): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(radius, thick, 10, segments);
  g.scale(1, 1, wide / thick / 2);
  g.rotateY(Math.PI / 2);
  return tint(g, hex);
}

function finish(parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(mergeGeometries(parts, false), material);
  mesh.castShadow = true;
  return mesh;
}

const mirrored = (make: (side: number) => THREE.BufferGeometry) => [make(-1), make(1)];

export function createSportBike(headlight: THREE.Material, taillight: THREE.Material) {
  const gloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.3 });
  const satin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.45 });

  const body = new THREE.Group();
  body.add(
    finish([
      // Nose and upper fairing
      loft([[0.2, 0.76, 0.12, 0.15], [0.38, 0.77, 0.19, 0.2], [0.58, 0.785, 0.175, 0.15], [0.76, 0.755, 0.125, 0.095], [0.87, 0.73, 0.04, 0.035]], BLUE, 0.35),
      // Side and belly fairing
      loft([[-0.3, 0.33, 0.07, 0.06], [-0.12, 0.39, 0.15, 0.14], [0.1, 0.48, 0.175, 0.22], [0.28, 0.58, 0.165, 0.22], [0.4, 0.7, 0.12, 0.13]], BLUE),
      // Tank
      loft([[-0.14, 0.76, 0.07, 0.05], [0, 0.8, 0.125, 0.1], [0.14, 0.83, 0.15, 0.12], [0.28, 0.83, 0.12, 0.1], [0.38, 0.82, 0.06, 0.05]], BLUE, 0.25),
      // Raised tail
      loft([[-0.08, 0.7, 0.08, 0.05], [-0.28, 0.73, 0.115, 0.065], [-0.52, 0.82, 0.105, 0.065], [-0.72, 0.9, 0.065, 0.04], [-0.86, 0.945, 0.02, 0.015]], WHITE, 0.3),
      // Racing stripes, a hair outside the fairing
      ...mirrored((s) => box([0.02, 0.05, 0.4], [s * 0.168, 0.55, 0.1], WHITE, -0.5)),
      ...mirrored((s) => box([0.02, 0.022, 0.32], [s * 0.17, 0.475, 0.09], GOLD, -0.5)),
      box([0.07, 0.012, 0.2], [0, 0.935, 0.14], WHITE, 0.02),
      // Smoked windscreen
      loft([[0.3, 0.97, 0.075, 0.075], [0.42, 0.95, 0.11, 0.07], [0.56, 0.9, 0.1, 0.045], [0.68, 0.86, 0.04, 0.02]], SMOKE, 0.3, 16, 12),
      // Front mudguard hugging the tyre
      (() => {
        const g = new THREE.TorusGeometry(0.315, 0.03, 8, 16, 1.9);
        g.scale(1, 1, 2.1);
        g.rotateZ(Math.PI / 2 - 0.75);
        g.rotateY(-Math.PI / 2);
        g.translate(0, 0.31, 0.72);
        return tint(g, BLUE);
      })(),
    ], gloss),
    finish([
      loft([[-0.52, 0.875, 0.075, 0.025], [-0.34, 0.795, 0.11, 0.04], [-0.12, 0.765, 0.085, 0.04]], DARK, 0, 16, 10),
      // Engine, swingarm, fork
      box([0.24, 0.3, 0.36], [0, 0.43, -0.06], DARK, 0, 0, 0.05),
      ...mirrored((s) => tube([s * 0.085, 0.42, -0.18], [s * 0.115, 0.31, -0.72], 0.032, STEEL, 0.022)),
      ...mirrored((s) => tube([s * 0.105, 0.31, 0.72], [s * 0.105, 0.68, 0.56], 0.024, GOLD)),
      tube([0, 0.5, -0.22], [0, 0.7, -0.34], 0.032, GOLD),
      // Clip-on bars, grips, mirrors
      ...mirrored((s) => tube([s * 0.09, 0.93, 0.33], [s * 0.3, 0.915, 0.27], 0.014, STEEL)),
      ...mirrored((s) => tube([s * 0.21, 0.921, 0.296], [s * 0.315, 0.914, 0.266], 0.022, RUBBER)),
      ...mirrored((s) => tube([s * 0.13, 0.93, 0.5], [s * 0.27, 1.02, 0.47], 0.01, DARK)),
      ...mirrored((s) => box([0.12, 0.06, 0.035], [s * 0.3, 1.03, 0.465], DARK, 0, s * 0.25)),
      // Foot pegs and short exhaust
      ...mirrored((s) => tube([s * 0.1, 0.42, -0.3], [s * 0.2, 0.42, -0.31], 0.014, STEEL)),
      tube([0.15, 0.34, -0.2], [0.175, 0.43, -0.6], 0.045, DARK, 0.06),
      tube([0.174, 0.428, -0.59], [0.177, 0.438, -0.64], 0.061, STEEL, 0.05),
      tube([0.1, 0.27, 0.1], [0.15, 0.34, -0.21], 0.03, STEEL, 0.04),
      box([0.11, 0.1, 0.015], [0, 0.66, -0.84], DARK, 0.35),
      tube([0, 0.84, -0.68], [0, 0.68, -0.83], 0.014, DARK),
    ], satin),
    finish(mirrored((s) => box([0.13, 0.045, 0.06], [s * 0.085, 0.785, 0.765], 0xffffff, 0.3, s * 0.6)), headlight),
    finish([box([0.1, 0.03, 0.03], [0, 0.925, -0.82], 0xffffff, 0.3)], taillight)
  );

  const wheel = (radius: number, width: number) => {
    const thick = radius * 0.2;
    const rim = radius * 0.68;
    const group = new THREE.Group();
    group.add(
      finish([
        ring(radius - thick, thick, width, RUBBER, 40),
        ring(rim - 0.008, 0.016, width * 0.8, BLUE),
        ring(rim * 0.62, 0.014, width * 0.95, STEEL, 28),
        tube([-width * 0.5, 0, 0], [width * 0.5, 0, 0], 0.035, DARK),
        ...Array.from({ length: 5 }, (_, i) => {
          const g = new RoundedBoxGeometry(width * 0.32, rim - 0.02, 0.03, 1, 0.01);
          g.translate(0, rim / 2, 0);
          g.rotateX((i / 5) * Math.PI * 2);
          return tint(g, DARK);
        }),
      ], satin)
    );
    return group;
  };

  return { body, frontWheel: wheel(0.31, 0.12), rearWheel: wheel(0.31, 0.17) };
}
