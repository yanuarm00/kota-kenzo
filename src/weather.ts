import * as THREE from 'three';
import type { TimeOfDay } from './atmosphere';
import type { GraphicsQuality } from './postprocessing';

export interface RainSystem {
  mesh: THREE.LineSegments;
  setRain: (active: boolean) => void;
  setTimeOfDay: (mode: TimeOfDay) => void;
  setQuality: (quality: GraphicsQuality) => void;
  update: (simElapsed: number, timeScale: number, focusX: number, focusZ: number) => void;
}

const MAX_DROPS = 2000;
const BOX_XZ = 48;
const BOX_Y = 24;

const RainShader = {
  vertexShader: /* glsl */ `
    attribute float aEnd;
    attribute float aSeed;
    uniform float uSimTime;
    uniform float uTimeScale;
    uniform float uSpeedScale;
    uniform vec3 uCenter;
    varying float vFade;

    void main() {
      float fallSpeed = 19.5 * aSeed * uSpeedScale;
      vec3 p = position;
      p.y = mod(p.y - uSimTime * fallSpeed, ${BOX_Y.toFixed(1)});
      p.x = mod(p.x - uCenter.x + ${(BOX_XZ * 0.5).toFixed(1)}, ${BOX_XZ.toFixed(1)}) - ${(BOX_XZ * 0.5).toFixed(1)} + uCenter.x;
      p.z = mod(p.z - uCenter.z + ${(BOX_XZ * 0.5).toFixed(1)}, ${BOX_XZ.toFixed(1)}) - ${(BOX_XZ * 0.5).toFixed(1)} + uCenter.z;

      // Smoothly shorten diagonal streaks into crisp glistening droplets during Slow Motion
      float len = mix(0.08, 0.62, smoothstep(0.18, 0.95, uTimeScale)) * aSeed;
      vec3 dir = vec3(0.07, -1.0, 0.04);
      vec3 wp = p + dir * (aEnd * len);

      // Soft top/bottom fade inside the rain box so drops never pop abruptly
      vFade = smoothstep(0.0, 2.2, p.y) * (1.0 - smoothstep(${(BOX_Y - 2.5).toFixed(1)}, ${BOX_Y.toFixed(1)}, p.y));
      vFade *= mix(0.45, 1.0, aEnd);

      gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uAlpha;
    uniform float uTimeScale;
    varying float vFade;

    void main() {
      float slowBoost = mix(1.45, 1.0, smoothstep(0.2, 0.85, uTimeScale));
      gl_FragColor = vec4(uColor, clamp(uAlpha * slowBoost * vFade, 0.0, 0.85));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export function createRainSystem(): RainSystem {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(MAX_DROPS * 2 * 3);
  const ends = new Float32Array(MAX_DROPS * 2);
  const seeds = new Float32Array(MAX_DROPS * 2);

  // Deterministic pseudo-random seeding for consistent look
  let s = 48271;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < MAX_DROPS; i++) {
    const x = (rnd() - 0.5) * BOX_XZ;
    const y = rnd() * BOX_Y;
    const z = (rnd() - 0.5) * BOX_XZ;
    const seed = 0.72 + rnd() * 0.56;

    const i0 = i * 2;
    const i1 = i0 + 1;

    positions[i0 * 3] = x;
    positions[i0 * 3 + 1] = y;
    positions[i0 * 3 + 2] = z;
    positions[i1 * 3] = x;
    positions[i1 * 3 + 1] = y;
    positions[i1 * 3 + 2] = z;

    ends[i0] = 0;
    ends[i1] = 1;
    seeds[i0] = seed;
    seeds[i1] = seed;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setDrawRange(0, 1100 * 2);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSimTime: { value: 0 },
      uTimeScale: { value: 1 },
      uSpeedScale: { value: reducedMotion.matches ? 0.5 : 1.0 },
      uCenter: { value: new THREE.Vector3(80, 0, 35) },
      uColor: { value: new THREE.Color(0xffe4c4) },
      uAlpha: { value: 0.22 },
    },
    vertexShader: RainShader.vertexShader,
    fragmentShader: RainShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.LineSegments(geo, mat);
  mesh.name = 'surabaya-rain';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;

  let active = true;
  let mode: TimeOfDay = 'golden';

  const syncLook = () => {
    mesh.visible = active;
    const calmScale = reducedMotion.matches ? 0.65 : 1.0;
    mat.uniforms.uSpeedScale.value = reducedMotion.matches ? 0.5 : 1.0;
    if (mode === 'night') {
      mat.uniforms.uColor.value.setHex(0xcce4ff);
      mat.uniforms.uAlpha.value = 0.46 * calmScale;
    } else if (mode === 'golden') {
      mat.uniforms.uColor.value.setHex(0xffe4c4);
      mat.uniforms.uAlpha.value = 0.22 * calmScale;
    } else {
      mat.uniforms.uColor.value.setHex(0xe6f2ff);
      mat.uniforms.uAlpha.value = 0.30 * calmScale;
    }
  };

  syncLook();

  return {
    mesh,
    setRain(nextActive: boolean) {
      active = nextActive;
      syncLook();
    },
    setTimeOfDay(nextMode: TimeOfDay) {
      mode = nextMode;
      syncLook();
    },
    setQuality(quality: GraphicsQuality) {
      const drops = quality === 'low' ? 450 : quality === 'medium' ? 1100 : MAX_DROPS;
      geo.setDrawRange(0, drops * 2);
      syncLook();
    },
    update(simElapsed: number, timeScale: number, focusX: number, focusZ: number) {
      if (!active) return;
      mat.uniforms.uSimTime.value = simElapsed;
      mat.uniforms.uTimeScale.value = timeScale;
      mat.uniforms.uCenter.value.set(focusX, 0, focusZ);
    },
  };
}
