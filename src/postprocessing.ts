import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface PostProcessingPipeline {
  composer: EffectComposer;
  setNightMode: (isNight: boolean) => void;
  setQuality: (quality: GraphicsQuality) => void;
  resize: (width: number, height: number) => void;
  setSpeedBlur: (amount: number) => void;
  render: () => void;
  getFrameStats: () => { drawCalls: number; triangles: number };
}

// Technique 6: Filmic Color Grading (contrast S-curve, saturation, warm/cool split toning, vignette)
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
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Motion blur streaming from the vanishing point; the vehicle in the middle stays sharp
      if (uSpeedBlur > 0.001) {
        vec2 away = vUv - vec2(0.5, 0.52);
        vec2 stepUv = -away * smoothstep(0.16, 0.62, length(away)) * uSpeedBlur * 0.022;
        for (int i = 1; i <= 5; i++) col += texture2D(tDiffuse, vUv + stepUv * float(i)).rgb;
        col /= 6.0;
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
      vec2 centered = vUv - 0.5;
      float dist = dot(centered, centered);
      float vig = 1.0 - smoothstep(0.18, 0.72, dist) * uVignette;
      col *= vig;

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

  setNightMode(night: boolean) {
    this.compMat.uniforms.uAmount.value = night ? 0.42 : 0.55;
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

  let isNight = false;
  let quality: GraphicsQuality = 'medium';
  let lastW = window.innerWidth;
  let lastH = window.innerHeight;

  const applySettings = () => {
    const scale = quality === 'low' ? 0.5 : quality === 'medium' ? 0.75 : 1.0;
    const bw = Math.max(128, Math.floor(lastW * scale));
    const bh = Math.max(128, Math.floor(lastH * scale));
    bloomPass.resolution.set(bw, bh);
    bloomPass.setSize(bw, bh);

    if (isNight) {
      bloomPass.threshold = 0.85;
      bloomPass.strength = quality === 'low' ? 0.28 : 0.34;
      bloomPass.radius = 0.32;

      gradingPass.uniforms.uContrast.value = 1.12;
      gradingPass.uniforms.uSaturation.value = 1.18;
      gradingPass.uniforms.uLift.value = 0.015;
      gradingPass.uniforms.uShadowTint.value.set(0.82, 0.94, 1.18);
      gradingPass.uniforms.uHighlightTint.value.set(1.1, 1.01, 0.88);
      gradingPass.uniforms.uVignette.value = 0.32;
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

  return {
    composer,
    setNightMode(night: boolean) {
      isNight = night;
      dofPass.setNightMode(night);
      applySettings();
    },
    setQuality(q: GraphicsQuality) {
      quality = q;
      const dpr = window.devicePixelRatio || 1;
      const cappedDpr = q === 'low' ? 1.0 : q === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 1.75);
      renderer.setPixelRatio(cappedDpr);
      composer.setPixelRatio(cappedDpr);
      composer.setSize(lastW, lastH);
      dofPass.enabled = q !== 'low';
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
    setSpeedBlur(amount: number) {
      // Extra texture reads per pixel, so Ringan goes without
      gradingPass.uniforms.uSpeedBlur.value = quality === 'low' ? 0 : amount;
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
