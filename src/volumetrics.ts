import * as THREE from 'three';
import { getLampHeadPlacement, LAMP_LENS_Y } from './streetLamps';

export interface VolumetricSystem {
  group: THREE.Group;
  setNightMode: (isNight: boolean) => void;
  update: (elapsed: number) => void;
}

const VolumetricConeShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying vec3 vNormalView;
    varying vec3 vViewPos;

    void main() {
      vUv = uv;
      #ifdef USE_INSTANCING
        mat4 mvMat = modelViewMatrix * instanceMatrix;
      #else
        mat4 mvMat = modelViewMatrix;
      #endif
      vec4 mvPosition = mvMat * vec4(position, 1.0);
      vViewPos = -mvPosition.xyz;
      vNormalView = normalize(mat3(mvMat) * normal);
      gl_Position = projectionMatrix * mvPosition;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vNormalView;
    varying vec3 vViewPos;

    void main() {
      // Soft edge fade using view-normal alignment (no harsh cone silhouette!)
      vec3 viewDir = normalize(vViewPos);
      float ndv = abs(dot(normalize(vNormalView), viewDir));
      float edgeFade = pow(ndv, 1.45);

      // Vertical attenuation: bright near bulb (vUv.y = 1), soft fade to ground (vUv.y = 0)
      float topFade = smoothstep(1.0, 0.86, vUv.y);
      float bottomFade = smoothstep(0.0, 0.42, vUv.y);
      float coreBoost = pow(vUv.y, 1.25);

      // Subtle atmospheric mist shimmer
      float mist = 0.92 + 0.08 * sin(vUv.y * 10.0 - uTime * 1.4 + vUv.x * 6.2831);

      float alpha = uOpacity * edgeFade * topFade * bottomFade * (0.35 + 0.65 * coreBoost) * mist;
      gl_FragColor = vec4(uColor, alpha);
    }
  `,
};

const GroundPoolShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      #ifdef USE_INSTANCING
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      #else
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      #endif
      gl_Position = projectionMatrix * mvPosition;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    varying vec2 vUv;

    void main() {
      float d = length(vUv - vec2(0.5)) * 2.0;
      float falloff = pow(clamp(1.0 - d, 0.0, 1.0), 2.1);
      gl_FragColor = vec4(uColor, uOpacity * falloff);
    }
  `,
};

export function createVolumetricConeMaterial(colorHex: number, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: VolumetricConeShader.vertexShader,
    fragmentShader: VolumetricConeShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export function buildStreetLampVolumetrics(lampPositions: [number, number][]): VolumetricSystem {
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();

  // 1. Volumetric light cones starting just under the smaller lamp diffuser (uv.y = 1 at top)
  const coneHeight = LAMP_LENS_Y - 0.05;
  const coneGeo = new THREE.CylinderGeometry(0.13, 1.55, coneHeight, 20, 1, true);
  const coneMat = createVolumetricConeMaterial(0xffcf70, 0.20);

  const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, lampPositions.length);
  coneInst.frustumCulled = false;

  // 2. Soft additive warm light pools on the wet road beneath each lamp
  const poolGeo = new THREE.PlaneGeometry(4.8, 4.8);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffc966) },
      uOpacity: { value: 0.26 },
    },
    vertexShader: GroundPoolShader.vertexShader,
    fragmentShader: GroundPoolShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, lampPositions.length);
  poolInst.frustumCulled = false;

  lampPositions.forEach(([lx, lz], i) => {
    const head = getLampHeadPlacement(lx, lz);
    dummy.position.set(head.x, head.y - coneHeight / 2, head.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    coneInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(head.x, 0.106, head.z);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  });
  coneInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;

  group.add(coneInst, poolInst);

  // 3. Gentle glowing atmospheric night dust / firefly motes
  const moteCount = 160;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 90;
    motePos[i * 3 + 1] = 0.8 + Math.random() * 6.5;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 90;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0xffe49e,
    size: 0.15,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  // Hidden by default in daytime (Siang), dramatically visible at Night (Malam)
  group.visible = false;

  return {
    group,
    setNightMode(isNight: boolean) {
      group.visible = isNight;
    },
    update(elapsed: number) {
      if (!group.visible) return;
      coneMat.uniforms.uTime.value = elapsed;
      motes.position.y = Math.sin(elapsed * 0.7) * 0.25;
      motes.rotation.y = elapsed * 0.012;
    },
  };
}

// Volumetric headlight beams attached to each vehicle (+Z forward)
export function buildVehicleHeadlightBeams(
  offsets: Array<{ x: number; y: number; z: number }>,
  length = 7.2,
  radius = 1.65
): THREE.Group {
  const g = new THREE.Group();
  const mat = createVolumetricConeMaterial(0xfff1c4, 0.22);

  // ConeGeometry tip is at +Y/2, base at -Y/2. Rotate so tip is at local origin and base extends along +Z!
  const geo = new THREE.ConeGeometry(radius, length, 16, 1, true);
  geo.translate(0, -length / 2, 0);
  geo.rotateX(-Math.PI / 2 + 0.08); // point forward along +Z, angled slightly down toward road

  for (const off of offsets) {
    const beam = new THREE.Mesh(geo, mat);
    beam.position.set(off.x, off.y, off.z);
    g.add(beam);
  }

  // Soft warm road light ahead of the vehicle at night
  const roadLight = new THREE.PointLight(0xffe7ad, 5.5, 16, 1.5);
  roadLight.position.set(0, 1.2, offsets[0].z + 3.2);
  g.add(roadLight);

  g.visible = false;
  return g;
}

export interface ChunkLampVolumetricAssets {
  coneGeo: THREE.BufferGeometry;
  coneMat: THREE.ShaderMaterial;
  poolGeo: THREE.BufferGeometry;
  poolMat: THREE.ShaderMaterial;
  coneHeight: number;
  update: (elapsed: number) => void;
}

export function createChunkLampVolumetricAssets(): ChunkLampVolumetricAssets {
  const coneHeight = 6.08 - 0.05;
  const coneGeo = new THREE.CylinderGeometry(0.14, 2.0, coneHeight, 14, 1, true);
  const coneMat = createVolumetricConeMaterial(0xffcf70, 0.19);
  const poolGeo = new THREE.PlaneGeometry(5.6, 5.6);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffc966) },
      uOpacity: { value: 0.24 },
    },
    vertexShader: GroundPoolShader.vertexShader,
    fragmentShader: GroundPoolShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  return {
    coneGeo,
    coneMat,
    poolGeo,
    poolMat,
    coneHeight,
    update(elapsed: number) {
      coneMat.uniforms.uTime.value = elapsed;
    },
  };
}

// Matches Surabaya world street lamp poles (head offset +0.55 along local +X, rotated by rot around Y)
export function buildChunkLampVolumetrics(
  lampPositions: Array<[number, number, number]>,
  assets: ChunkLampVolumetricAssets
): THREE.Group {
  const g = new THREE.Group();
  const coneInst = new THREE.InstancedMesh(assets.coneGeo, assets.coneMat, lampPositions.length);
  const poolInst = new THREE.InstancedMesh(assets.poolGeo, assets.poolMat, lampPositions.length);
  coneInst.renderOrder = 4;
  poolInst.renderOrder = 3;

  const dummy = new THREE.Object3D();
  lampPositions.forEach(([lx, lz, rot], i) => {
    const headX = lx + Math.cos(rot) * 0.55;
    const headZ = lz - Math.sin(rot) * 0.55;
    dummy.position.set(headX, 6.08 - assets.coneHeight * 0.5, headZ);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    coneInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(headX, 0.062, headZ);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  });
  coneInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  g.add(coneInst, poolInst);
  g.visible = false;
  return g;
}

const SunShaftShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying vec3 vNormalView;
    varying vec3 vViewPos;
    void main() {
      vUv = uv;
      #ifdef USE_INSTANCING
        mat4 mvMat = modelViewMatrix * instanceMatrix;
      #else
        mat4 mvMat = modelViewMatrix;
      #endif
      vec4 mvPos = mvMat * vec4(position, 1.0);
      vViewPos = -mvPos.xyz;
      vNormalView = normalize(mat3(mvMat) * normal);
      gl_Position = projectionMatrix * mvPos;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vNormalView;
    varying vec3 vViewPos;
    void main() {
      float widthFade = sin(vUv.x * 3.14159265);
      widthFade *= widthFade;
      float vertFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
      float dist = length(vViewPos);
      vec3 viewDir = vViewPos / max(dist, 1e-4);
      float angleFade = pow(abs(dot(normalize(vNormalView), viewDir)), 1.3);
      float nearFade = smoothstep(5.0, 18.0, dist);
      float drift = 0.88 + 0.12 * sin(vUv.y * 7.0 - uTime * 0.45 + vUv.x * 5.0);
      float alpha = uOpacity * widthFade * vertFade * angleFade * nearFade * drift;
      gl_FragColor = vec4(uColor, alpha);
    }
  `,
};

const SunMoteShader = {
  vertexShader: /* glsl */ `
    uniform float uTime;
    uniform float uScale;
    attribute float aPhase;
    varying float vAlpha;
    void main() {
      vec3 p = position;
      p.y += sin(uTime * 0.45 + aPhase) * 0.65;
      p.x += cos(uTime * 0.32 + aPhase * 1.7) * 0.45;
      vAlpha = 0.45 + 0.55 * sin(uTime * 1.4 + aPhase * 3.1);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = clamp((0.18 * uScale) / max(1.0, -mv.z), 1.5, 9.0);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float soft = smoothstep(1.0, 0.15, d);
      gl_FragColor = vec4(uColor, uOpacity * vAlpha * soft);
    }
  `,
};

export interface SunVolumetricSystem {
  group: THREE.Group;
  setTimeOfDay: (mode: 'golden' | 'day' | 'night') => void;
  setQuality: (q: 'low' | 'medium' | 'high') => void;
  update: (elapsed: number, focusX: number, focusZ: number) => void;
}

const UP_VEC = new THREE.Vector3(0, 1, 0);

export function buildSunVolumetrics(
  sunDirs: Record<'golden' | 'day' | 'night', THREE.Vector3>
): SunVolumetricSystem {
  const group = new THREE.Group();
  group.name = 'sun-volumetrics';

  // Two orthogonal ribbons per shaft so rays stay rich from any camera azimuth (1 draw call)
  const planeA = new THREE.PlaneGeometry(14, 76);
  const planeB = new THREE.PlaneGeometry(14, 76);
  planeB.rotateY(Math.PI / 2);
  const posArr = new Float32Array(
    planeA.attributes.position.array.length + planeB.attributes.position.array.length
  );
  posArr.set(planeA.attributes.position.array as Float32Array, 0);
  posArr.set(planeB.attributes.position.array as Float32Array, planeA.attributes.position.array.length);

  const normArr = new Float32Array(
    planeA.attributes.normal.array.length + planeB.attributes.normal.array.length
  );
  normArr.set(planeA.attributes.normal.array as Float32Array, 0);
  normArr.set(planeB.attributes.normal.array as Float32Array, planeA.attributes.normal.array.length);

  const uvArr = new Float32Array(
    planeA.attributes.uv.array.length + planeB.attributes.uv.array.length
  );
  uvArr.set(planeA.attributes.uv.array as Float32Array, 0);
  uvArr.set(planeB.attributes.uv.array as Float32Array, planeA.attributes.uv.array.length);

  const idxA = planeA.getIndex()!;
  const idxB = planeB.getIndex()!;
  const vertOffset = planeA.attributes.position.count;
  const idxArr = new Uint16Array(idxA.count + idxB.count);
  for (let i = 0; i < idxA.count; i++) idxArr[i] = idxA.getX(i);
  for (let i = 0; i < idxB.count; i++) idxArr[idxA.count + i] = idxB.getX(i) + vertOffset;

  const shaftGeo = new THREE.BufferGeometry();
  shaftGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  shaftGeo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  shaftGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  shaftGeo.setIndex(new THREE.BufferAttribute(idxArr, 1));
  planeA.dispose();
  planeB.dispose();

  const shaftMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffc97d) },
      uOpacity: { value: 0.11 },
      uTime: { value: 0 },
    },
    vertexShader: SunShaftShader.vertexShader,
    fragmentShader: SunShaftShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  // Deterministic 20-shaft layout across a 36m-snapped neighborhood grid
  const SHAFT_COUNT = 20;
  const shaftOffsets: Array<[number, number, number, number]> = [];
  for (let i = 0; i < SHAFT_COUNT; i++) {
    const gx = ((i % 5) - 2) * 36 + Math.sin(i * 12.9898) * 10;
    const gz = (Math.floor(i / 5) - 1.5) * 40 + Math.cos(i * 78.233) * 10;
    const scaleW = 0.8 + ((i * 37) % 10) * 0.08;
    const yMid = 24 + ((i * 13) % 7) * 2.2;
    shaftOffsets.push([gx, yMid, gz, scaleW]);
  }
  const shaftInst = new THREE.InstancedMesh(shaftGeo, shaftMat, SHAFT_COUNT);
  shaftInst.frustumCulled = false;
  shaftInst.renderOrder = 5;
  group.add(shaftInst);

  // Floating sunlit dust motes
  const moteCount = 160;
  const motePos = new Float32Array(moteCount * 3);
  const motePhase = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const rx = Math.sin(i * 17.3 + 1.1) * 43758.5453;
    const ry = Math.sin(i * 41.7 + 2.3) * 43758.5453;
    const rz = Math.sin(i * 29.1 + 4.7) * 43758.5453;
    motePos[i * 3] = ((rx - Math.floor(rx)) - 0.5) * 110;
    motePos[i * 3 + 1] = 1.0 + (ry - Math.floor(ry)) * 16.0;
    motePos[i * 3 + 2] = ((rz - Math.floor(rz)) - 0.5) * 110;
    motePhase[i] = i * 0.73;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
  const moteMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffe1a6) },
      uOpacity: { value: 0.42 },
      uTime: { value: 0 },
      uScale: { value: 600 },
    },
    vertexShader: SunMoteShader.vertexShader,
    fragmentShader: SunMoteShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  motes.renderOrder = 5;
  group.add(motes);

  let mode: 'golden' | 'day' | 'night' = 'golden';
  let quality: 'low' | 'medium' | 'high' = 'medium';
  const dummy = new THREE.Object3D();
  const quat = new THREE.Quaternion();

  const applyShaftOrientation = () => {
    quat.setFromUnitVectors(UP_VEC, sunDirs[mode]);
    shaftOffsets.forEach(([ox, oy, oz, sw], i) => {
      dummy.position.set(ox, oy, oz);
      dummy.quaternion.copy(quat);
      dummy.scale.set(sw, 1, sw);
      dummy.updateMatrix();
      shaftInst.setMatrixAt(i, dummy.matrix);
    });
    shaftInst.instanceMatrix.needsUpdate = true;
  };

  const syncVisibility = () => {
    if (quality === 'low' || mode === 'night') {
      group.visible = false;
      return;
    }
    group.visible = true;
    if (mode === 'golden') {
      shaftMat.uniforms.uColor.value.setHex(0xffc97d);
      shaftMat.uniforms.uOpacity.value = quality === 'high' ? 0.12 : 0.10;
      moteMat.uniforms.uColor.value.setHex(0xffe1a6);
      moteMat.uniforms.uOpacity.value = 0.42;
    } else {
      shaftMat.uniforms.uColor.value.setHex(0xfff4d6);
      shaftMat.uniforms.uOpacity.value = 0.04;
      moteMat.uniforms.uColor.value.setHex(0xfff7e0);
      moteMat.uniforms.uOpacity.value = 0.22;
    }
  };

  applyShaftOrientation();
  syncVisibility();

  return {
    group,
    setTimeOfDay(nextMode: 'golden' | 'day' | 'night') {
      mode = nextMode;
      applyShaftOrientation();
      syncVisibility();
    },
    setQuality(q: 'low' | 'medium' | 'high') {
      quality = q;
      syncVisibility();
    },
    update(elapsed: number, focusX: number, focusZ: number) {
      if (!group.visible) return;
      group.position.set(Math.round(focusX / 36) * 36, 0, Math.round(focusZ / 36) * 36);
      shaftMat.uniforms.uTime.value = elapsed;
      moteMat.uniforms.uTime.value = elapsed;
      moteMat.uniforms.uScale.value = window.innerHeight * Math.min(window.devicePixelRatio || 1, 1.5);
    },
  };
}

