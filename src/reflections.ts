import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

export type ReflectionQuality = 'low' | 'medium' | 'high';

export interface WetRoadReflection {
  mesh: Reflector;
  setNightMode: (isNight: boolean) => void;
  setQuality: (quality: ReflectionQuality) => void;
  update: (elapsed: number) => void;
}

// Single non-overlapping coplanar BufferGeometry covering the 3x3 road grid
// Built in XY plane so Reflector (which expects XY local plane) can be rotated -PI/2 around X
function createRoadGridGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addQuad = (x0: number, y0: number, x1: number, y1: number) => {
    const base = positions.length / 3;
    positions.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0);
    uvs.push(x0 / 10, y0 / 10, x1 / 10, y0 / 10, x1 / 10, y1 / 10, x0 / 10, y1 / 10);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const roadCoords = [-36, 0, 36];
  const halfW = 5;
  const halfLen = 63;

  // 3 full horizontal road strips (y = -36, 0, +36)
  for (const ry of roadCoords) {
    addQuad(-halfLen, ry - halfW, halfLen, ry + halfW);
  }

  // 12 non-overlapping vertical road segments between the horizontal strips
  const ySegments: [number, number][] = [
    [-halfLen, -36 - halfW],
    [-36 + halfW, -halfW],
    [halfW, 36 - halfW],
    [36 + halfW, halfLen],
  ];
  for (const rx of roadCoords) {
    for (const [y0, y1] of ySegments) {
      addQuad(rx - halfW, y0, rx + halfW, y1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const WetRoadShader = {
  name: 'WetRoadReflectorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uWetness: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorldPos;

    #include <common>
    #include <logdepthbuf_pars_vertex>

    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPos.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPos;
      #include <logdepthbuf_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uWetness;
    uniform float uTime;
    varying vec4 vUv;
    varying vec3 vWorldPos;

    #include <logdepthbuf_pars_fragment>

    // Smooth procedural puddle mask + micro wet ripple
    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise2D(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    void main() {
      #include <logdepthbuf_fragment>

      vec2 wp = vWorldPos.xz;
      float puddle = noise2D(wp * 0.12) * 0.8 + noise2D(wp * 0.26) * 0.2;
      puddle = smoothstep(0.34, 0.78, puddle);

      // Subtle wet asphalt ripple distortion
      float rx = sin(wp.x * 2.4 + uTime * 1.1) * cos(wp.y * 2.1 - uTime * 0.8);
      float ry = cos(wp.x * 1.9 - uTime * 0.9) * sin(wp.y * 2.6 + uTime * 1.2);
      vec2 distort = vec2(rx, ry) * 0.0018 * (1.0 - puddle * 0.55) * vUv.w;

      vec4 projUv = vUv;
      projUv.xy += distort;
      vec4 refl = texture2DProj(tDiffuse, projUv);

      // Fresnel boost at grazing driving angles so the wet road gleams like a mirror
      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 1.85);
      float edgeFade = 1.0 - smoothstep(55.0, 88.0, length(vWorldPos.xz - cameraPosition.xz));
      float strength = uWetness * edgeFade * mix(0.32, 0.92, puddle) * mix(0.4, 1.0, fresnel);

      // Boost bright reflective highlights (lights, signs, lamps) on the wet mirror surface
      vec3 reflCol = refl.rgb * color * 1.05;
      gl_FragColor = vec4(reflCol, clamp(strength, 0.0, 0.72));

      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export function createWetRoadReflection(): WetRoadReflection {
  const geo = new THREE.PlaneGeometry(180, 180);
  const reflector = new Reflector(geo, {
    clipBias: 0.003,
    textureWidth: 512,
    textureHeight: 512,
    color: 0xdbeafe,
    shader: WetRoadShader,
  });

  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0.088;

  const mat = reflector.material as THREE.ShaderMaterial;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.blending = THREE.NormalBlending;

  let isNight = false;
  let quality: ReflectionQuality = 'medium';

  const syncVisibility = () => {
    // Low quality: disable planar reflector pass completely for smooth tablet FPS
    if (quality === 'low') {
      reflector.visible = false;
      return;
    }
    // Daytime stays dry & bright; Night activates the wet mirror planar reflection on Medium & High
    if (!isNight) {
      reflector.visible = false;
      return;
    }
    reflector.visible = true;
    mat.uniforms.uWetness.value = 0.76;
  };

  syncVisibility();

  return {
    mesh: reflector,
    setNightMode(night: boolean) {
      isNight = night;
      syncVisibility();
    },
    setQuality(q: ReflectionQuality) {
      quality = q;
      const res = q === 'high' ? 512 : 256;
      reflector.getRenderTarget().setSize(res, res);
      syncVisibility();
    },
    update(elapsed: number) {
      if (reflector.visible) {
        mat.uniforms.uTime.value = elapsed;
      }
    },
  };
}
