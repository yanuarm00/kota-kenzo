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
