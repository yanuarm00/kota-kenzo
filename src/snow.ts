import * as THREE from 'three';
import type { TimeOfDay } from './atmosphere';
import type { GraphicsQuality } from './postprocessing';

// Snow weather: soft flakes around the player plus a white layer on everything that faces up.

const MAX_FLAKES = 1600;
const BOX_XZ = 44;
const BOX_Y = 18;

// One shared array is the live uniform of every standard material, so the whole city can
// whiten smoothly without recompiling a shader.
const snowCover = new Float32Array(1);

let installed = false;

// Must run before the first standard material is compiled
export function installSnowCover() {
  if (installed) return;
  installed = true;
  (THREE.ShaderLib.physical.uniforms as Record<string, THREE.IUniform>).uSnowCover = { value: snowCover };
  THREE.ShaderChunk.lights_physical_pars_fragment =
    'uniform float uSnowCover[1];\n' + THREE.ShaderChunk.lights_physical_pars_fragment;
  THREE.ShaderChunk.lights_physical_fragment =
    /* glsl */ `
#if defined( USE_FOG ) && ! defined( NO_SNOW )
	if ( uSnowCover[0] > 0.001 ) {
		float snowUp = smoothstep( 0.45, 0.85, inverseTransformDirection( normal, viewMatrix ).y );
		vec2 snowP = vFogWorldPos.xz;
		float snowPatch = 0.5 + 0.25 * sin( snowP.x * 0.61 + sin( snowP.y * 0.37 ) * 1.7 )
			+ 0.25 * sin( snowP.y * 0.53 + sin( snowP.x * 0.29 ) * 2.1 );
		// Streets stay patchy so lanes remain readable; roofs and parks get a full layer
		float snowStreet = 1.0 - smoothstep( 0.05, 0.3, vFogWorldY );
		float snowAmt = uSnowCover[0] * snowUp * mix( 0.94, 0.3 + 0.4 * snowPatch, snowStreet );
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.9, 0.96 ), snowAmt );
		roughnessFactor = mix( roughnessFactor, 0.95, snowAmt );
		metalnessFactor *= 1.0 - snowAmt;
	}
#endif
` + THREE.ShaderChunk.lights_physical_fragment;
}

// Kenzo, pedestrians and the vehicles he drives keep their own colours
export function keepSnowOff(root: THREE.Object3D) {
  root.traverse((obj) => {
    const m = (obj as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      if (!(mat instanceof THREE.MeshStandardMaterial) || mat.defines?.NO_SNOW !== undefined) continue;
      mat.defines = { ...mat.defines, NO_SNOW: '' };
      mat.needsUpdate = true;
    }
  });
}

const FlakeShader = {
  vertexShader: /* glsl */ `
    attribute float aSeed;
    uniform float uTime;
    uniform float uCalm;
    uniform float uScale;
    uniform vec3 uCenter;
    varying float vFade;
    void main() {
      vec3 p = position;
      float sway = aSeed * 6.2831;
      p.x += sin(uTime * (0.5 + aSeed * 0.5) + sway) * 0.9 * uCalm;
      p.z += cos(uTime * (0.4 + aSeed * 0.4) + sway) * 0.9 * uCalm;
      p.y = mod(p.y - uTime * (1.1 + aSeed * 1.1) * uCalm, ${BOX_Y.toFixed(1)});
      p.xz = mod(p.xz - uCenter.xz + ${(BOX_XZ / 2).toFixed(1)}, ${BOX_XZ.toFixed(1)}) - ${(BOX_XZ / 2).toFixed(1)} + uCenter.xz;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float d = max(0.5, -mv.z);
      vFade = smoothstep(0.0, 1.0, p.y) * (1.0 - smoothstep(${(BOX_Y - 3).toFixed(1)}, ${BOX_Y.toFixed(1)}, p.y)) * smoothstep(0.6, 2.5, d);
      gl_PointSize = clamp((0.05 + aSeed * 0.05) * uScale / d, 1.5, 16.0);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    varying float vFade;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(uColor, 0.85 * vFade * smoothstep(1.0, 0.35, d));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export function createSnowSystem() {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(MAX_FLAKES * 3);
  const seeds = new Float32Array(MAX_FLAKES);
  for (let i = 0; i < MAX_FLAKES; i++) {
    pos[i * 3] = (Math.random() - 0.5) * BOX_XZ;
    pos[i * 3 + 1] = Math.random() * BOX_Y;
    pos[i * 3 + 2] = (Math.random() - 0.5) * BOX_XZ;
    seeds[i] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCalm: { value: 1 },
      uScale: { value: 600 },
      uCenter: { value: new THREE.Vector3() },
      uColor: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: FlakeShader.vertexShader,
    fragmentShader: FlakeShader.fragmentShader,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Points(geo, mat);
  mesh.name = 'surabaya-snow';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let active = false;

  return {
    mesh,
    setActive(next: boolean) {
      active = next;
      mesh.visible = next;
    },
    setTimeOfDay(mode: TimeOfDay) {
      mat.uniforms.uColor.value.setHex(mode === 'night' ? 0xa9bfe0 : mode === 'golden' ? 0xfff1e2 : 0xffffff);
    },
    setQuality(q: GraphicsQuality) {
      geo.setDrawRange(0, q === 'low' ? 350 : q === 'medium' ? 900 : MAX_FLAKES);
    },
    // simElapsed slows down in Slow-Mo; the white layer builds up and melts in real time
    update(dt: number, simElapsed: number, x: number, z: number) {
      snowCover[0] += ((active ? 1 : 0) - snowCover[0]) * (1 - Math.exp(-1.6 * dt));
      if (!active) return;
      mat.uniforms.uTime.value = simElapsed;
      mat.uniforms.uCalm.value = reducedMotion.matches ? 0.5 : 1;
      mat.uniforms.uScale.value = window.innerHeight * window.devicePixelRatio;
      mat.uniforms.uCenter.value.set(x, 0, z);
    },
  };
}
