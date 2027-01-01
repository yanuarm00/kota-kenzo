import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface PostProcessingPipeline {
  composer: EffectComposer;
  setNightMode: (isNight: boolean) => void;
  setQuality: (quality: GraphicsQuality) => void;
  resize: (width: number, height: number) => void;
  render: () => void;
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
    0.22, // strength (day default: gentle bright glow)
    0.38, // radius
    0.9 // threshold
  );
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  let isNight = false;
  let quality: GraphicsQuality = 'medium';
  let lastW = window.innerWidth;
  let lastH = window.innerHeight;

  const applyBloomSettings = () => {
    const scale = quality === 'low' ? 0.5 : quality === 'medium' ? 0.75 : 1.0;
    bloomPass.resolution.set(Math.max(128, Math.floor(lastW * scale)), Math.max(128, Math.floor(lastH * scale)));
    bloomPass.setSize(Math.max(128, Math.floor(lastW * scale)), Math.max(128, Math.floor(lastH * scale)));

    if (isNight) {
      bloomPass.threshold = 0.56;
      bloomPass.strength = quality === 'low' ? 0.65 : 0.85;
      bloomPass.radius = 0.55;
    } else {
      bloomPass.threshold = 0.92;
      bloomPass.strength = quality === 'low' ? 0.14 : 0.22;
      bloomPass.radius = 0.35;
    }
  };

  applyBloomSettings();

  return {
    composer,
    setNightMode(night: boolean) {
      isNight = night;
      applyBloomSettings();
    },
    setQuality(q: GraphicsQuality) {
      quality = q;
      const dpr = window.devicePixelRatio || 1;
      const cappedDpr = q === 'low' ? 1.0 : q === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 1.75);
      renderer.setPixelRatio(cappedDpr);
      composer.setPixelRatio(cappedDpr);
      composer.setSize(lastW, lastH);
      applyBloomSettings();
    },
    resize(width: number, height: number) {
      lastW = width;
      lastH = height;
      composer.setSize(width, height);
      applyBloomSettings();
    },
    render() {
      composer.render();
    },
  };
}
