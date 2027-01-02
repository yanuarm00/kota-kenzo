import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

import type { TimeOfDay } from './atmosphere';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface PostProcessingPipeline {
  composer: EffectComposer;
  setTimeOfDay: (mode: TimeOfDay) => void;
  setNightMode: (isNight: boolean) => void;
  setQuality: (quality: GraphicsQuality) => void;
  resize: (width: number, height: number) => void;
  setRawImage: (raw: boolean) => void;
  setSpeedBlur: (amount: number) => void;
  update: (elapsed: number) => void;
  render: () => void;
  getFrameStats: () => { drawCalls: number; triangles: number };
}

// Technique 6 + Real Camera Optics: barrel distortion, corner chromatic aberration,
// warm highlight halation, filmic contrast/split-toning, vignette & sensor grain.
const ColorGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.04 },
    uSaturation: { value: 1.1 },
    uLift: { value: 0.01 },
    uShadowTint: { value: new THREE.Vector3(0.98, 1.0, 1.03) },
    uHighlightTint: { value: new THREE.Vector3(1.03, 1.01, 0.96) },
    uVignette: { value: 0.12 },
    uSpeedBlur: { value: 0 },
    uTime: { value: 0 },
    uLensDistort: { value: 0.026 },
    uChromatic: { value: 0.0014 },
    uGrain: { value: 0.015 },
    uHalation: { value: 0.14 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uLift;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignette;
    uniform float uSpeedBlur;
    uniform float uTime;
    uniform float uLensDistort;
    uniform float uChromatic;
    uniform float uGrain;
    uniform float uHalation;
    varying vec2 vUv;

    float filmHash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      // Subtle wide-angle barrel distortion (+ A REAL CAMERA)
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);
      vec2 uv = vUv;
      if (uLensDistort > 0.0001) {
        uv = clamp(0.5 + centered * (1.0 + uLensDistort * r2), 0.001, 0.999);
      }

      // Corner micro chromatic aberration
      vec4 texel = texture2D(tDiffuse, uv);
      vec3 col = texel.rgb;
      if (uChromatic > 0.0001) {
        vec2 ca = centered * (uChromatic * r2 * 4.0);
        col.r = texture2D(tDiffuse, clamp(uv + ca, 0.001, 0.999)).r;
        col.b = texture2D(tDiffuse, clamp(uv - ca, 0.001, 0.999)).b;
      }

      // Motion blur streaming from the vanishing point; the vehicle in the middle stays sharp
      if (uSpeedBlur > 0.001) {
        vec2 away = uv - vec2(0.5, 0.52);
        vec2 stepUv = -away * smoothstep(0.16, 0.62, length(away)) * uSpeedBlur * 0.022;
        for (int i = 1; i <= 5; i++) col += texture2D(tDiffuse, clamp(uv + stepUv * float(i), 0.001, 0.999)).rgb;
        col /= 6.0;
      }

      // Subtle warm highlight halation around bright tubes, lamps & sunset edges
      if (uHalation > 0.001) {
        vec2 ho = vec2(0.0038, 0.0062);
        vec3 hSum =
          texture2D(tDiffuse, clamp(uv + vec2(ho.x, 0.0), 0.001, 0.999)).rgb +
          texture2D(tDiffuse, clamp(uv - vec2(ho.x, 0.0), 0.001, 0.999)).rgb +
          texture2D(tDiffuse, clamp(uv + vec2(0.0, ho.y), 0.001, 0.999)).rgb +
          texture2D(tDiffuse, clamp(uv - vec2(0.0, ho.y), 0.001, 0.999)).rgb;
        hSum *= 0.25;
        float hLuma = dot(hSum, vec3(0.2126, 0.7152, 0.0722));
        float hMask = smoothstep(0.84, 1.15, hLuma);
        col += vec3(1.0, 0.56, 0.34) * hMask * uHalation;
      }

      // Gentle shadow lift so night stays friendly & legible for kids
      col = col + vec3(uLift) * (1.0 - col);

      // Filmic contrast around mid-grey
      col = (col - 0.5) * uContrast + 0.5;
      col = clamp(col, 0.0, 1.0);

      // Warm highlights / cool shadows split toning
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 splitTint = mix(uShadowTint, uHighlightTint, smoothstep(0.18, 0.82, luma));
      col *= splitTint;

      // Vibrance / saturation balance
      float gray = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(gray), col, uSaturation);

      // Smooth cinematic vignette
      float vig = 1.0 - smoothstep(0.18, 0.72, r2) * uVignette;
      col *= vig;

      // Fine animated sensor film grain (stronger in mid-dark shadows, zero under reduced motion)
      if (uGrain > 0.0001) {
        float g = filmHash(uv * 512.0 + vec2(fract(uTime * 7.13) * 19.0, fract(uTime * 3.71) * 29.0)) - 0.5;
        col += g * uGrain * (0.45 + 0.55 * (1.0 - luma));
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};


// Subtle tilt-shift style depth of field: far background (upper screen) gets a
// gentle half-res blur, the player and near street stay sharp. Sedang/Tinggi only.
const DofBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uDir: { value: new THREE.Vector2(1, 0) },
    uTexel: { value: new THREE.Vector2(1 / 640, 1 / 400) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uDir;
    uniform vec2 uTexel;
    varying vec2 vUv;
    void main() {
      vec2 o = uDir * uTexel;
      vec4 c = texture2D(tDiffuse, vUv) * 0.227027;
      c += (texture2D(tDiffuse, vUv + o * 1.3846154) + texture2D(tDiffuse, vUv - o * 1.3846154)) * 0.3162162;
      c += (texture2D(tDiffuse, vUv + o * 3.2307692) + texture2D(tDiffuse, vUv - o * 3.2307692)) * 0.0702703;
      gl_FragColor = c;
    }
  `,
};

const DofCompositeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tBlur: { value: null as THREE.Texture | null },
    uAmount: { value: 0.55 },
    uSharpBelow: { value: 0.5 },
    uFullAbove: { value: 0.92 },
  },
  vertexShader: DofBlurShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tBlur;
    uniform float uAmount;
    uniform float uSharpBelow;
    uniform float uFullAbove;
    varying vec2 vUv;
    void main() {
      vec4 sharp = texture2D(tDiffuse, vUv);
      vec4 blur = texture2D(tBlur, vUv);
      float m = smoothstep(uSharpBelow, uFullAbove, vUv.y) * uAmount;
      gl_FragColor = mix(sharp, blur, m);
    }
  `,
};

export class SubtleDofPass extends Pass {
  private rtA: THREE.WebGLRenderTarget;
  private rtB: THREE.WebGLRenderTarget;
  private blurMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private fsQuad: FullScreenQuad;

  constructor(width: number, height: number) {
    super();
    this.needsSwap = true;
    const opts = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false };
    this.rtA = new THREE.WebGLRenderTarget(Math.max(2, width >> 1), Math.max(2, height >> 1), opts);
    this.rtB = this.rtA.clone();
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(DofBlurShader.uniforms),
      vertexShader: DofBlurShader.vertexShader,
      fragmentShader: DofBlurShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(DofCompositeShader.uniforms),
      vertexShader: DofCompositeShader.vertexShader,
      fragmentShader: DofCompositeShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.blurMat);
  }

  setTimeOfDay(mode: TimeOfDay) {
    this.compMat.uniforms.uAmount.value = mode === 'night' ? 0.42 : mode === 'golden' ? 0.48 : 0.55;
  }

  setNightMode(night: boolean) {
    this.setTimeOfDay(night ? 'night' : 'day');
  }

  setSize(width: number, height: number) {
    const w = Math.max(2, Math.floor(width / 2));
    const h = Math.max(2, Math.floor(height / 2));
    this.rtA.setSize(w, h);
    this.rtB.setSize(w, h);
    this.blurMat.uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    // Downsample + horizontal blur
    this.fsQuad.material = this.blurMat;
    this.blurMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.blurMat.uniforms.uDir.value.set(1, 0);
    renderer.setRenderTarget(this.rtA);
    this.fsQuad.render(renderer);
    // Vertical blur
    this.blurMat.uniforms.tDiffuse.value = this.rtA.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1);
    renderer.setRenderTarget(this.rtB);
    this.fsQuad.render(renderer);
    // Composite
    this.fsQuad.material = this.compMat;
    this.compMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compMat.uniforms.tBlur.value = this.rtB.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  dispose() {
    this.rtA.dispose();
    this.rtB.dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
    this.fsQuad.dispose();
  }
}

export function createPostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera
): PostProcessingPipeline {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth * 0.75, window.innerHeight * 0.75),
    0.22,
    0.38,
    0.9
  );
  composer.addPass(bloomPass);

  const dofPass = new SubtleDofPass(window.innerWidth, window.innerHeight);
  composer.addPass(dofPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const gradingPass = new ShaderPass(ColorGradingShader);
  composer.addPass(gradingPass);

  let raw = false;
  let mode: TimeOfDay = 'golden';
  let quality: GraphicsQuality = 'medium';
  let lastW = window.innerWidth;
  let lastH = window.innerHeight;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const applySettings = () => {
    const scale = quality === 'low' ? 0.5 : quality === 'medium' ? 0.75 : 1.0;
    const bw = Math.max(128, Math.floor(lastW * scale));
    const bh = Math.max(128, Math.floor(lastH * scale));
    bloomPass.resolution.set(bw, bh);
    bloomPass.setSize(bw, bh);

    const calm = reducedMotion.matches;
    const useOptics = quality !== 'low' && !calm;
    gradingPass.uniforms.uLensDistort.value = useOptics ? 0.026 : 0;
    gradingPass.uniforms.uChromatic.value = useOptics ? 0.0014 : 0;
    gradingPass.uniforms.uHalation.value = useOptics ? (mode === 'day' ? 0.06 : 0.14) : 0;
    gradingPass.uniforms.uGrain.value = calm ? 0 : quality === 'low' ? 0.007 : 0.015;

    if (mode === 'night') {
      bloomPass.threshold = 0.85;
      bloomPass.strength = quality === 'low' ? 0.28 : 0.34;
      bloomPass.radius = 0.32;

      gradingPass.uniforms.uContrast.value = 1.12;
      gradingPass.uniforms.uSaturation.value = 1.18;
      gradingPass.uniforms.uLift.value = 0.015;
      gradingPass.uniforms.uShadowTint.value.set(0.82, 0.94, 1.18);
      gradingPass.uniforms.uHighlightTint.value.set(1.1, 1.01, 0.88);
      gradingPass.uniforms.uVignette.value = 0.32;
    } else if (mode === 'golden') {
      bloomPass.threshold = 0.84;
      bloomPass.strength = quality === 'low' ? 0.2 : 0.28;
      bloomPass.radius = 0.4;

      gradingPass.uniforms.uContrast.value = 1.07;
      gradingPass.uniforms.uSaturation.value = 1.13;
      gradingPass.uniforms.uLift.value = 0.012;
      gradingPass.uniforms.uShadowTint.value.set(0.91, 0.96, 1.1);
      gradingPass.uniforms.uHighlightTint.value.set(1.09, 1.01, 0.88);
      gradingPass.uniforms.uVignette.value = 0.18;
    } else {
      bloomPass.threshold = 0.92;
      bloomPass.strength = quality === 'low' ? 0.14 : 0.22;
      bloomPass.radius = 0.35;

      gradingPass.uniforms.uContrast.value = 1.04;
      gradingPass.uniforms.uSaturation.value = 1.1;
      gradingPass.uniforms.uLift.value = 0.01;
      gradingPass.uniforms.uShadowTint.value.set(0.98, 1.0, 1.03);
      gradingPass.uniforms.uHighlightTint.value.set(1.03, 1.01, 0.96);
      gradingPass.uniforms.uVignette.value = 0.12;
    }
  };

  applySettings();

  const setTimeOfDay = (nextMode: TimeOfDay) => {
    mode = nextMode;
    dofPass.setTimeOfDay(nextMode);
    applySettings();
  };

  return {
    composer,
    setTimeOfDay,
    setNightMode(night: boolean) {
      setTimeOfDay(night ? 'night' : 'day');
    },
    setQuality(q: GraphicsQuality) {
      quality = q;
      const dpr = window.devicePixelRatio || 1;
      const cappedDpr = q === 'low' ? 1.0 : q === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 1.75);
      renderer.setPixelRatio(cappedDpr);
      composer.setPixelRatio(cappedDpr);
      composer.setSize(lastW, lastH);
      dofPass.enabled = q !== 'low' && !raw;
      applySettings();
    },
    resize(width: number, height: number) {
      lastW = width;
      lastH = height;
      composer.setSize(width, height);
      const pr = renderer.getPixelRatio();
      dofPass.setSize(width * pr, height * pr);
      applySettings();
    },
    // Only the plain render, for the step-by-step view of the picture
    setRawImage(next: boolean) {
      raw = next;
      bloomPass.enabled = gradingPass.enabled = !raw;
      dofPass.enabled = quality !== 'low' && !raw;
    },
    setSpeedBlur(amount: number) {
      // Extra texture reads per pixel, so Ringan goes without
      gradingPass.uniforms.uSpeedBlur.value = quality === 'low' ? 0 : amount;
    },
    update(elapsed: number) {
      gradingPass.uniforms.uTime.value = elapsed;
    },
    render() {
      renderer.info.autoReset = false;
      renderer.info.reset();
      composer.render();
    },
    getFrameStats() {
      return {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      };
    },
  };
}
