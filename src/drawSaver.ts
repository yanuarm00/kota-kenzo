import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Same picture, fewer draw calls. Moving things made of many small meshes (people, traffic,
// crates) are drawn as instances, and the parts of one vehicle are merged per material.

// Objects on this layer are seen by the camera but not by the puddle mirror
export const NO_MIRROR_LAYER = 1;

export function hideFromMirror<T extends THREE.Object3D>(root: T): T {
  root.traverse((o) => o.layers.set(NO_MIRROR_LAYER));
  return root;
}

// Colour is the only thing that sets these apart, so colour can move into the geometry
function isPlain(m: THREE.Material | THREE.Material[]): m is THREE.MeshStandardMaterial {
  return (
    m instanceof THREE.MeshStandardMaterial &&
    !(m instanceof THREE.MeshPhysicalMaterial) &&
    !m.transparent && !m.vertexColors && !m.alphaTest && !m.polygonOffset && !m.flatShading &&
    !m.map && !m.emissiveMap && !m.normalMap && !m.bumpMap && !m.roughnessMap && !m.metalnessMap && !m.alphaMap &&
    m.emissive.getHex() === 0
  );
}

const finishKey = (m: THREE.MeshStandardMaterial) =>
  `plain|${Math.round(m.roughness * 8)}|${Math.round(m.metalness * 6)}|${m.side}`;

const materialKey = (m: THREE.Material | THREE.Material[]) =>
  Array.isArray(m) ? m.map((x) => x.uuid).join() : isPlain(m) ? finishKey(m) : m.uuid;

const isSimpleMesh = (o: THREE.Object3D): o is THREE.Mesh =>
  (o as THREE.Mesh).isMesh === true &&
  !(o as THREE.InstancedMesh).isInstancedMesh &&
  !(o as THREE.SkinnedMesh).isSkinnedMesh;

// Merges meshes that share a parent, so everything that turns or bends separately still can
export function mergeSiblings(root: THREE.Object3D) {
  const parents: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.children.length > 1) parents.push(o);
  });
  for (const parent of parents) {
    const sets = new Map<string, THREE.Mesh[]>();
    for (const o of parent.children) {
      if (!isSimpleMesh(o) || o.children.length > 0 || Array.isArray(o.material) || !o.visible) continue;
      o.updateMatrix();
      if (o.matrix.determinant() < 0) continue;
      const k = materialKey(o.material) + '|' + o.renderOrder;
      sets.set(k, [...(sets.get(k) ?? []), o]);
    }
    for (const meshes of sets.values()) {
      if (meshes.length < 2) continue;
      const first = meshes[0].material as THREE.Material;
      const plain = isPlain(first);
      const parts = meshes.map((m) => {
        const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
        const n = src.attributes.position.count;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', src.attributes.position.clone());
        g.setAttribute('normal', src.attributes.normal.clone());
        if (plain) {
          const c = (m.material as THREE.MeshStandardMaterial).color;
          const colors = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
          g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        } else {
          g.setAttribute('uv', src.attributes.uv?.clone() ?? new THREE.BufferAttribute(new Float32Array(n * 2), 2));
        }
        return g.applyMatrix4(m.matrix);
      });
      const material = plain
        ? new THREE.MeshStandardMaterial({
            vertexColors: true, roughness: first.roughness, metalness: first.metalness, side: first.side,
            envMapIntensity: first.envMapIntensity,
          })
        : first;
      const merged = new THREE.Mesh(mergeGeometries(parts, false), material);
      merged.castShadow = meshes.some((m) => m.castShadow);
      merged.receiveShadow = meshes.some((m) => m.receiveShadow);
      merged.renderOrder = meshes[0].renderOrder;
      parent.remove(...meshes);
      parent.add(merged);
    }
  }
}

interface Batch {
  mesh: THREE.InstancedMesh;
  tinted: boolean;
}

// One person, car or crate: everything below one child of the group
interface Actor {
  root: THREE.Object3D;
  parts: { source: THREE.Mesh; batch: Batch }[];
}

// Draws every repeated mesh under `group` as instances. The originals stay in the scene graph as
// invisible bones, so the code that moves them does not have to know.
export class InstancedView {
  private batches: Batch[] = [];
  private actors: Actor[] = [];

  constructor(private group: THREE.Group, private range: number, inMirror = true) {
    const batchOf = new Map<THREE.Mesh, Batch>();
    const sets = new Map<string, THREE.Mesh[]>();
    group.traverse((o) => {
      if (!isSimpleMesh(o)) return;
      const k = [o.geometry.uuid, materialKey(o.material), o.renderOrder].join('|');
      sets.set(k, [...(sets.get(k) ?? []), o]);
    });
    for (const sources of sets.values()) {
      if (sources.length < 2) continue;
      const first = sources[0];
      const tinted = isPlain(first.material);
      const material = tinted ? (first.material as THREE.MeshStandardMaterial).clone() : first.material;
      if (tinted) (material as THREE.MeshStandardMaterial).color.setHex(0xffffff);
      const mesh = new THREE.InstancedMesh(first.geometry, material, sources.length);
      if (tinted) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(sources.length * 3), 3);
      mesh.castShadow = sources.some((m) => m.castShadow);
      mesh.receiveShadow = sources.some((m) => m.receiveShadow);
      mesh.renderOrder = first.renderOrder;
      mesh.frustumCulled = false; // done per instance below
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const batch = { mesh, tinted };
      for (const s of sources) {
        s.layers.disableAll();
        batchOf.set(s, batch);
      }
      this.batches.push(batch);
    }
    for (const root of group.children) {
      const parts: Actor['parts'] = [];
      root.traverse((o) => {
        const batch = batchOf.get(o as THREE.Mesh);
        if (batch) parts.push({ source: o as THREE.Mesh, batch });
      });
      this.actors.push({ root, parts });
    }
    group.updateMatrixWorld(true);
    for (const b of this.batches) group.add(b.mesh);
    if (!inMirror) hideOnlyVisible(group);
    // `sync` updates the matrices once per frame; the renderer would repeat it in every pass
    group.updateMatrixWorld = () => {};
  }

  // Call once per frame after everything has moved
  sync(view: ViewCone) {
    for (const b of this.batches) b.mesh.count = 0;
    for (const { root, parts } of this.actors) {
      // Nobody sees it: skip the matrix work too
      if (!root.visible || !view.contains(root.position.x, root.position.z, this.range)) {
        if (root.visible && parts.length === 0) root.updateMatrixWorld();
        continue;
      }
      root.updateMatrixWorld();
      for (const { source, batch } of parts) {
        if (!this.isShown(source)) continue;
        const { mesh, tinted } = batch;
        mesh.setMatrixAt(mesh.count, source.matrixWorld);
        if (tinted) mesh.setColorAt(mesh.count, (source.material as THREE.MeshStandardMaterial).color);
        mesh.count++;
      }
    }
    for (const { mesh } of this.batches) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.visible;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = mesh.visible;
    }
  }

  private isShown(o: THREE.Object3D): boolean {
    for (let p: THREE.Object3D | null = o; p && p !== this.group; p = p.parent) if (!p.visible) return false;
    return true;
  }
}

function hideOnlyVisible(group: THREE.Group) {
  group.traverse((o) => {
    if (o.layers.mask !== 0) o.layers.set(NO_MIRROR_LAYER);
  });
}

// What the camera can see, looked at from above: a wedge plus a ring around it, because
// things just behind the camera still throw shadows into the picture
export class ViewCone {
  private x = 0;
  private z = 0;
  private fx = 0;
  private fz = 1;
  private cos = -1;
  private dir = new THREE.Vector3();

  set(camera: THREE.PerspectiveCamera) {
    camera.getWorldDirection(this.dir);
    this.x = camera.position.x;
    this.z = camera.position.z;
    const flat = Math.hypot(this.dir.x, this.dir.z);
    this.fx = this.dir.x / (flat || 1);
    this.fz = this.dir.z / (flat || 1);
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    // Looking steeply down shows things on all sides
    this.cos = flat < 0.7 ? -1 : Math.cos(Math.min(Math.PI, half / flat + 0.15));
  }

  contains(x: number, z: number, range: number): boolean {
    const dx = x - this.x, dz = z - this.z;
    const d = Math.hypot(dx, dz);
    return d < 40 || (d < range && dx * this.fx + dz * this.fz > d * this.cos);
  }
}
