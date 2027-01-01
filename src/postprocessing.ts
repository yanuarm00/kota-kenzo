import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface PostProcessingPipeline {
  composer: EffectComposer;
  setNightMode: (isNight: boolean) => void;
  setQuality: (quality: GraphicsQuality) => void;
  resize: (width: number, height: number) => void;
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
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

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
      applySettings();
    },
    setQuality(q: GraphicsQuality) {
      quality = q;
      const dpr = window.devicePixelRatio || 1;
      const cappedDpr = q === 'low' ? 1.0 : q === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 1.75);
      renderer.setPixelRatio(cappedDpr);
      composer.setPixelRatio(cappedDpr);
      composer.setSize(lastW, lastH);
      applySettings();
    },
    resize(width: number, height: number) {
      lastW = width;
      lastH = height;
      composer.setSize(width, height);
      applySettings();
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
