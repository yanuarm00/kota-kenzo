import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { SKY, SUN_DIR, type TimeOfDay } from './atmosphere';
import type { SurabayaMapData } from './surabayaWorld';

export type ReflectionQuality = 'low' | 'medium' | 'high';

export interface WetRoadReflection {
  group: THREE.Group;
  mesh: Reflector;
  setTimeOfDay: (mode: TimeOfDay) => void;
  setNightMode: (isNight: boolean) => void;
  setRain: (active: boolean) => void;
  setSnow: (active: boolean) => void;
  setQuality: (quality: ReflectionQuality) => void;
  setCenter: (x: number, z: number) => void;
  update: (elapsed: number) => void;
}

export function createRoadMaskTexture(mapData: SurabayaMapData): THREE.CanvasTexture {
  const W = 768;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);

  const { minX, maxX, minZ, maxZ } = mapData.meta.bounds;
  const sizeX = Math.max(1, maxX - minX);
  const sizeZ = Math.max(1, maxZ - minZ);
  const scaleAvg = (W / sizeX + H / sizeZ) * 0.5;
  const toU = (x: number) => ((x - minX) / sizeX) * W;
  const toV = (z: number) => ((z - minZ) / sizeZ) * H;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Channel G = adjacent concrete sidewalks (r.t <= 1) for crisp sidewalk puddles
  ctx.strokeStyle = '#00ff00';
  for (const r of mapData.roads) {
    if (r.t > 1 || r.p.length < 4) continue;
    ctx.lineWidth = Math.max(2.0, (r.w + 3.4) * scaleAvg);
    ctx.beginPath();
    for (let i = 0; i < r.p.length; i += 2) {
      if (i === 0) ctx.moveTo(toU(r.p[i]), toV(r.p[i + 1]));
      else ctx.lineTo(toU(r.p[i]), toV(r.p[i + 1]));
    }
    ctx.stroke();
  }

  // Channel R = asphalt road surface (overwrites G inside road width)
  ctx.strokeStyle = '#ff0000';
  for (const r of mapData.roads) {
    if (r.t > 2 || r.p.length < 4) continue;
    ctx.lineWidth = Math.max(1.5, r.w * 0.96 * scaleAvg);
    ctx.beginPath();
    for (let i = 0; i < r.p.length; i += 2) {
      if (i === 0) ctx.moveTo(toU(r.p[i]), toV(r.p[i + 1]));
      else ctx.lineTo(toU(r.p[i]), toV(r.p[i + 1]));
    }
    ctx.stroke();
  }

  // Strictly mask out green parks, building footprints, and Tugu Pahlawan central plaza
  ctx.fillStyle = '#000000';
  const maskPolys = (areas: Array<{ p: number[] }>) => {
    for (const a of areas) {
      if (a.p.length < 6) continue;
      ctx.beginPath();
      for (let i = 0; i < a.p.length; i += 2) {
        if (i === 0) ctx.moveTo(toU(a.p[i]), toV(a.p[i + 1]));
        else ctx.lineTo(toU(a.p[i]), toV(a.p[i + 1]));
      }
      ctx.closePath();
      ctx.fill();
    }
  };
  maskPolys(mapData.parks);
  maskPolys(mapData.buildings);
  ctx.beginPath();
  ctx.arc(toU(0), toV(0), 25 * scaleAvg, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWhiteFallbackTexture(): THREE.DataTexture {
  const data = new Uint8Array([255, 0, 0, 255]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.needsUpdate = true;
  return tex;
}

const NOISE_GLSL = /* glsl */ `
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

  float fbm3(vec2 p) {
    return noise2D(p) * 0.56 + noise2D(p * 2.55) * 0.30 + noise2D(p * 6.1) * 0.14;
  }

  // Lightweight 2-layer concentric rain-ring ripple returning (dx, dy, crestSparkle)
  vec3 rainRippleLayer(vec2 p, float t, float seed) {
    vec2 cell = floor(p);
    vec2 f = fract(p) - 0.5;
    float h = hash21(cell + seed);
    float phase = fract(t * (0.95 + h * 0.45) + h * 6.2831);
    vec2 center = (vec2(hash21(cell + seed + 3.1), hash21(cell + seed + 7.7)) - 0.5) * 0.46;
    vec2 d = f - center;
    float dist = length(d) + 1e-4;
    float rad = phase * 0.42;
    float wave = exp(-abs(dist - rad) * 28.0) * (1.0 - phase);
    float slope = sin((dist - rad) * 65.0) * wave;
    return vec3((d / dist) * slope, wave * smoothstep(0.0, 0.25, 1.0 - phase));
  }

  vec3 rainRipple(vec2 wp, float t) {
    vec3 a = rainRippleLayer(wp * 0.85, t, 1.7);
    vec3 b = rainRippleLayer(wp * 1.32 + vec2(4.3, 9.1), t * 1.15, 11.3);
    return (a + b * 0.72) * 0.58;
  }
`;

const WetRoadShader = {
  name: 'WetRoadReflectorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uWetness: { value: 0.0 },
    uRain: { value: 1.0 },
    uTime: { value: 0.0 },
    uRoadMask: { value: null },
    uBoundsMin: { value: new THREE.Vector2(-620, -220) },
    uBoundsSize: { value: new THREE.Vector2(1500, 2020) },
    uUseMask: { value: 0.0 },
    uSunDir: { value: SUN_DIR.golden.clone() },
    uSunColor: { value: new THREE.Color(SKY.golden.sunColor) },
    uSunGlint: { value: 0.0 },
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
    uniform sampler2D uRoadMask;
    uniform vec2 uBoundsMin;
    uniform vec2 uBoundsSize;
    uniform float uUseMask;
    uniform float uWetness;
    uniform float uRain;
    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform float uSunGlint;
    varying vec4 vUv;
    varying vec3 vWorldPos;

    #include <logdepthbuf_pars_fragment>
    ${NOISE_GLSL}

    void main() {
      #include <logdepthbuf_fragment>

      vec2 wp = vWorldPos.xz;
      float roadMask = 1.0;
      float sidewalkMask = 0.0;
      if (uUseMask > 0.5) {
        vec2 maskUv = (wp - uBoundsMin) / uBoundsSize;
        if (maskUv.x < 0.0 || maskUv.x > 1.0 || maskUv.y < 0.0 || maskUv.y > 1.0) discard;
        vec2 ms = texture2D(uRoadMask, maskUv).rg;
        roadMask = ms.r;
        sidewalkMask = ms.g * (1.0 - smoothstep(0.08, 0.25, ms.r));
        if (max(roadMask, sidewalkMask) < 0.03) discard;
      }

      // 3-octave organic puddles with crisp standing-water mirror & darkened damp rim collar
      float pf = fbm3(wp * 0.09);
      float roadPool = smoothstep(0.47, 0.54, pf);
      float roadRim = smoothstep(0.32, 0.49, pf) * (1.0 - roadPool);

      float swPool = smoothstep(0.61, 0.67, pf);
      float swRim = smoothstep(0.50, 0.62, pf) * (1.0 - swPool);

      float mirrorPool = max(roadMask * roadPool, sidewalkMask * swPool);
      float dampRim = max(roadMask * roadRim, sidewalkMask * swRim);
      float activeArea = max(roadMask * 0.9, sidewalkMask * (swPool + swRim * 0.9));
      if (activeArea < 0.02) discard;

      // Minimal wind ripple inside standing-water mirrors + concentric rain rings when raining
      float rx = sin(wp.x * 2.4 + uTime * 1.0) * cos(wp.y * 2.1 - uTime * 0.75);
      float ry = cos(wp.x * 1.9 - uTime * 0.85) * sin(wp.y * 2.6 + uTime * 1.15);
      vec2 distort = vec2(rx, ry) * mix(0.0014, 0.00035, mirrorPool) * vUv.w;
      float rippleSparkle = 0.0;
      if (uRain > 0.01 && mirrorPool > 0.15) {
        vec3 rip = rainRipple(wp, uTime);
        distort += rip.xy * (0.0022 * uRain * mirrorPool) * vUv.w;
        rippleSparkle = rip.z * uRain * mirrorPool;
      }

      // Razor-crisp pool reflection vs soft vertical wet streaks on damp asphalt
      float streak = mix(0.011, 0.0012, mirrorPool) * vUv.w;
      vec4 projUv = vUv;
      projUv.xy += distort;
      vec3 reflRgb =
        texture2DProj(tDiffuse, projUv).rgb * 0.34 +
        texture2DProj(tDiffuse, projUv + vec4(0.0, streak, 0.0, 0.0)).rgb * 0.19 +
        texture2DProj(tDiffuse, projUv - vec4(0.0, streak, 0.0, 0.0)).rgb * 0.19 +
        texture2DProj(tDiffuse, projUv + vec4(0.0, streak * 2.2, 0.0, 0.0)).rgb * 0.14 +
        texture2DProj(tDiffuse, projUv - vec4(0.0, streak * 2.2, 0.0, 0.0)).rgb * 0.14;

      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 1.85);
      float edgeFade = 1.0 - smoothstep(55.0, 88.0, length(wp - cameraPosition.xz));

      float roadSheen = roadMask * mix(0.22, 0.96, roadPool) * mix(0.32, 1.0, fresnel);
      float swSheen = sidewalkMask * swPool * mix(0.45, 0.95, fresnel);
      float reflStrength = uWetness * edgeFade * max(roadSheen, swSheen);

      // Golden sun-glint specular streak across wet asphalt & sidewalk puddles
      vec3 sunDir = normalize(uSunDir);
      vec3 microN = normalize(vec3(rx * 0.025 * (1.0 - mirrorPool * 0.8), 1.0, ry * 0.025 * (1.0 - mirrorPool * 0.8)));
      vec3 halfVec = normalize(viewDir + sunDir);
      float ndh = max(dot(microN, halfVec), 0.0);
      float specWide = pow(ndh, mix(24.0, 96.0, mirrorPool)) * 0.44;
      float specTight = pow(ndh, mix(90.0, 320.0, mirrorPool)) * 1.25;
      float glintMask = max(roadMask * mix(0.28, 1.0, roadPool), sidewalkMask * swPool);
      float glintAmt = (specWide + specTight) * uSunGlint * glintMask * edgeFade;
      vec3 sunSpec = uSunColor * glintAmt;

      // Darkened damp rim collar surrounding standing-water edges
      vec3 dampCol = vec3(0.035, 0.04, 0.048);
      float rimAlpha = dampRim * edgeFade * uWetness * 0.56;
      vec3 reflCol = reflRgb * color + sunSpec + vec3(0.85, 0.92, 1.0) * rippleSparkle * 0.22 * edgeFade;

      float reflAlpha = clamp(max(reflStrength, min(0.82, glintAmt * 0.55)), 0.0, 0.84);
      float totalAlpha = max(reflAlpha, rimAlpha);
      vec3 outCol = mix(dampCol, reflCol, clamp(reflAlpha / max(totalAlpha, 1e-4), 0.0, 1.0));
      gl_FragColor = vec4(outCol, totalAlpha);

      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

const LowQualityWetShader = {
  uniforms: {
    uWetness: { value: 0.0 },
    uRain: { value: 1.0 },
    uTime: { value: 0.0 },
    uRoadMask: { value: null },
    uBoundsMin: { value: new THREE.Vector2(-620, -220) },
    uBoundsSize: { value: new THREE.Vector2(1500, 2020) },
    uUseMask: { value: 0.0 },
    uSkyColor: { value: new THREE.Color(SKY.golden.horizon) },
    uSunDir: { value: SUN_DIR.golden.clone() },
    uSunColor: { value: new THREE.Color(SKY.golden.sunColor) },
    uSunGlint: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec3 vWorldPos;
    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPos.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D uRoadMask;
    uniform vec2 uBoundsMin;
    uniform vec2 uBoundsSize;
    uniform float uUseMask;
    uniform float uWetness;
    uniform float uTime;
    uniform vec3 uSkyColor;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform float uSunGlint;
    varying vec3 vWorldPos;
    ${NOISE_GLSL}

    void main() {
      vec2 wp = vWorldPos.xz;
      float roadMask = 1.0;
      float sidewalkMask = 0.0;
      if (uUseMask > 0.5) {
        vec2 maskUv = (wp - uBoundsMin) / uBoundsSize;
        if (maskUv.x < 0.0 || maskUv.x > 1.0 || maskUv.y < 0.0 || maskUv.y > 1.0) discard;
        vec2 ms = texture2D(uRoadMask, maskUv).rg;
        roadMask = ms.r;
        sidewalkMask = ms.g * (1.0 - smoothstep(0.08, 0.25, ms.r));
        if (max(roadMask, sidewalkMask) < 0.03) discard;
      }
      float pf = fbm3(wp * 0.09);
      float roadPool = smoothstep(0.47, 0.54, pf);
      float swPool = smoothstep(0.61, 0.67, pf);
      float rim = max(
        roadMask * smoothstep(0.32, 0.49, pf) * (1.0 - roadPool),
        sidewalkMask * smoothstep(0.50, 0.62, pf) * (1.0 - swPool)
      );
      float pool = max(roadMask * roadPool, sidewalkMask * swPool);
      if (pool + rim < 0.02) discard;
      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 2.1);
      float edgeFade = 1.0 - smoothstep(50.0, 88.0, length(wp - cameraPosition.xz));
      vec3 halfVec = normalize(viewDir + normalize(uSunDir));
      float glint = pow(max(dot(vec3(0.0, 1.0, 0.0), halfVec), 0.0), mix(28.0, 110.0, pool)) * uSunGlint * pool;
      vec3 reflCol = uSkyColor * 0.58 + uSunColor * glint * 0.95;
      float poolAlpha = clamp(uWetness * edgeFade * pool * (0.30 + 0.52 * fresnel) + glint * 0.28 * edgeFade, 0.0, 0.60);
      float rimAlpha = rim * edgeFade * uWetness * 0.46;
      float alpha = max(poolAlpha, rimAlpha);
      vec3 col = mix(vec3(0.04, 0.045, 0.055), reflCol, clamp(poolAlpha / max(alpha, 1e-4), 0.0, 1.0));
      gl_FragColor = vec4(col, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export function createWetRoadReflection(mapData?: SurabayaMapData): WetRoadReflection {
  const group = new THREE.Group();
  group.name = 'wet-road-reflection';

  const maskTex = mapData ? createRoadMaskTexture(mapData) : createWhiteFallbackTexture();
  const boundsMin = mapData
    ? new THREE.Vector2(mapData.meta.bounds.minX, mapData.meta.bounds.minZ)
    : new THREE.Vector2(-1000, -1000);
  const boundsSize = mapData
    ? new THREE.Vector2(
        Math.max(1, mapData.meta.bounds.maxX - mapData.meta.bounds.minX),
        Math.max(1, mapData.meta.bounds.maxZ - mapData.meta.bounds.minZ)
      )
    : new THREE.Vector2(2000, 2000);
  const useMask = mapData ? 1.0 : 0.0;

  const geo = new THREE.PlaneGeometry(180, 180);
  const reflector = new Reflector(geo, {
    clipBias: 0.003,
    textureWidth: 512,
    textureHeight: 512,
    color: 0xdbeafe,
    shader: WetRoadShader,
    multisample: 0,
  });
  reflector.rotation.x = -Math.PI / 2;

  // Every second frame is enough for a blurred, rippling puddle. The old picture keeps its own
  // projection, so it stays in place while the camera moves on.
  const renderMirror = reflector.onBeforeRender;
  let mirrorAge = Infinity;
  reflector.onBeforeRender = (...args) => {
    if (++mirrorAge < 2) return;
    mirrorAge = 0;
    renderMirror.apply(reflector, args);
  };
  reflector.renderOrder = 2;

  const mat = reflector.material as THREE.ShaderMaterial;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.blending = THREE.NormalBlending;
  mat.uniforms.uRoadMask.value = maskTex;
  mat.uniforms.uBoundsMin.value.copy(boundsMin);
  mat.uniforms.uBoundsSize.value.copy(boundsSize);
  mat.uniforms.uUseMask.value = useMask;

  // Lightweight zero-pass wet sheen plane for Low quality
  const lowMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(LowQualityWetShader.uniforms),
    vertexShader: LowQualityWetShader.vertexShader,
    fragmentShader: LowQualityWetShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  lowMat.uniforms.uRoadMask.value = maskTex;
  lowMat.uniforms.uBoundsMin.value.copy(boundsMin);
  lowMat.uniforms.uBoundsSize.value.copy(boundsSize);
  lowMat.uniforms.uUseMask.value = useMask;

  const lowWetMesh = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), lowMat);
  lowWetMesh.rotation.x = -Math.PI / 2;
  lowWetMesh.renderOrder = 2;

  group.add(reflector, lowWetMesh);

  let mode: TimeOfDay = 'golden';
  let quality: ReflectionQuality = 'medium';
  let raining = true;
  let snowing = false;

  const syncVisibility = () => {
    const isWet = !snowing && (mode === 'golden' || mode === 'night' || raining);
    if (!isWet) {
      reflector.visible = false;
      lowWetMesh.visible = false;
      mat.uniforms.uWetness.value = 0;
      lowMat.uniforms.uWetness.value = 0;
      mat.uniforms.uRain.value = 0;
      lowMat.uniforms.uRain.value = 0;
      return;
    }

    const wetness = raining
      ? mode === 'night' ? 0.92 : mode === 'golden' ? 0.78 : 0.66
      : mode === 'night' ? 0.80 : 0.62;
    const glint = mode === 'golden' ? 0.88 : mode === 'day' ? 0.42 : 0.0;
    const reflColor = mode === 'golden' ? 0xffe9cf : 0xdbeafe;

    mat.uniforms.uWetness.value = wetness;
    mat.uniforms.uRain.value = raining ? 1.0 : 0.0;
    mat.uniforms.uSunGlint.value = glint;
    mat.uniforms.uSunDir.value.copy(SUN_DIR[mode]);
    mat.uniforms.uSunColor.value.setHex(SKY[mode].sunColor);
    mat.uniforms.color.value.setHex(reflColor);

    lowMat.uniforms.uWetness.value = wetness;
    lowMat.uniforms.uRain.value = raining ? 1.0 : 0.0;
    lowMat.uniforms.uSunGlint.value = glint * 0.85;
    lowMat.uniforms.uSkyColor.value.setHex(SKY[mode].horizon);
    lowMat.uniforms.uSunDir.value.copy(SUN_DIR[mode]);
    lowMat.uniforms.uSunColor.value.setHex(SKY[mode].sunColor);

    if (quality === 'low') {
      reflector.visible = false;
      lowWetMesh.visible = true;
    } else {
      reflector.visible = true;
      lowWetMesh.visible = false;
    }
  };

  syncVisibility();

  const setTimeOfDay = (nextMode: TimeOfDay) => {
    mode = nextMode;
    syncVisibility();
  };

  return {
    group,
    mesh: reflector,
    setTimeOfDay,
    setNightMode(isNight: boolean) {
      setTimeOfDay(isNight ? 'night' : 'day');
    },
    setSnow(active: boolean) {
      snowing = active;
      syncVisibility();
    },
    setRain(active: boolean) {
      raining = active;
      syncVisibility();
    },
    setQuality(q: ReflectionQuality) {
      quality = q;
      const res = q === 'high' ? 512 : 256;
      reflector.getRenderTarget().setSize(res, res);
      mirrorAge = Infinity;
      syncVisibility();
    },
    setCenter(x: number, z: number) {
      const sx = Math.round(x / 4) * 4;
      const sz = Math.round(z / 4) * 4;
      group.position.x = sx;
      group.position.z = sz;
    },
    update(elapsed: number) {
      if (reflector.visible) {
        mat.uniforms.uTime.value = elapsed;
      }
      if (lowWetMesh.visible) {
        lowMat.uniforms.uTime.value = elapsed;
      }
    },
  };
}

