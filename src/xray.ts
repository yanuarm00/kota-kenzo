import * as THREE from 'three';
import type { ArcadeVehicle } from './vehicles';

// "Bongkar Gambar": takes the picture apart and builds it back up, one layer per step,
// ending with what every tyre is doing.

export const XRAY_STAGES = [
  { title: 'Gambar utuh', note: '' },
  { title: 'Kerangka', note: 'Semua benda dibuat dari segitiga' },
  { title: 'Bentuk & bayangan', note: 'Segitiga diisi, lalu diberi bayangan' },
  { title: 'Warna', note: 'Cat, aspal, dan rumput ditempel' },
  { title: 'Cahaya & langit', note: 'Matahari dan langit menyala' },
  { title: 'Gambar jadi', note: 'Pantulan, cuaca, dan kilau' },
  { title: 'Kerja ban', note: 'Batang: beban. Panah: dorongan ban' },
] as const;

const WIRE_BG = 0x0b1730;
const GOOD = new THREE.Color(0x22c55e);
const LIMIT = new THREE.Color(0xf97316);

export interface XrayHost {
  scene: THREE.Scene;
  sky: THREE.Object3D;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  setRawImage: (raw: boolean) => void;
  // Puts lights, fog and sky back to the current time of day and weather
  restoreLook: () => void;
}

export class Xray {
  stage = 0;
  private hidden: THREE.Material[] = [];
  private frames = 0;
  private wire = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, wireframe: true });
  private clay = new THREE.MeshLambertMaterial({ color: 0xc9ccd2, side: THREE.DoubleSide });
  private gauges = new THREE.Group();
  private bars: THREE.Mesh[] = [];
  private arrows: THREE.Group[] = [];
  private mats: THREE.MeshBasicMaterial[] = [];

  constructor(private host: XrayHost) {
    // The city's fog carries sunset colours; these two layers fade to the plain backdrop instead
    for (const mat of [this.wire, this.clay]) {
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <fog_fragment>',
          'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, smoothstep( fogNear, fogFar, vFogDepth ) );'
        );
      };
    }
    const bar = new THREE.BoxGeometry(0.14, 1, 0.14).translate(0, 0.5, 0);
    const shaft = new THREE.BoxGeometry(0.1, 0.03, 1).translate(0, 0, 0.5);
    const head = new THREE.ConeGeometry(0.16, 0.34, 4).rotateX(Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, opacity: 0.92, fog: false });
      const b = new THREE.Mesh(bar, mat);
      const arrow = new THREE.Group();
      arrow.add(new THREE.Mesh(shaft, mat), new THREE.Mesh(head, mat));
      b.renderOrder = 20;
      for (const part of arrow.children) part.renderOrder = 20;
      this.mats.push(mat);
      this.bars.push(b);
      this.arrows.push(arrow);
      this.gauges.add(b, arrow);
    }
    this.gauges.visible = false;
    host.scene.add(this.gauges);
  }

  next() {
    this.set((this.stage + 1) % XRAY_STAGES.length);
  }

  set(stage: number) {
    this.stage = stage;
    this.apply();
  }

  // Also call after anything that resets lights, materials or quality
  apply() {
    const { scene, sky, sun, hemi } = this.host;
    for (const m of this.hidden) m.visible = true;
    this.hidden = [];
    this.host.restoreLook();
    scene.overrideMaterial = null;
    scene.background = null;
    const taken = this.stage >= 1 && this.stage <= 4;
    this.host.setRawImage(taken);
    if (!taken) return;

    if (this.stage === 1) {
      scene.overrideMaterial = this.wire;
      scene.background = new THREE.Color(WIRE_BG);
      scene.fog = new THREE.Fog(WIRE_BG, 12, 170);
    } else if (this.stage === 2) {
      scene.overrideMaterial = this.clay;
      scene.background = new THREE.Color(0xdfe5ee);
      scene.fog = new THREE.Fog(0xdfe5ee, 60, 420);
      hemi.color.setHex(0xffffff);
      hemi.groundColor.setHex(0x8a8f99);
      hemi.intensity = 1.2;
      sun.color.setHex(0xffffff);
      sun.intensity = 1.8;
    } else if (this.stage === 3) {
      // Even white light from everywhere: only the paint is left
      scene.background = new THREE.Color(0xdfe5ee);
      scene.fog = new THREE.Fog(0xdfe5ee, 90, 560);
      scene.environmentIntensity = 0;
      sun.intensity = 0;
      hemi.color.setHex(0xffffff);
      hemi.groundColor.setHex(0xffffff);
      hemi.intensity = 2.6;
    }
    this.hideEffects();
    sky.visible = true;
  }

  // Hides through material.visible, which the game itself never touches
  private hideEffects() {
    const { scene, sky } = this.host;
    scene.traverse((obj) => {
      const m = (obj as THREE.Mesh).material;
      if (!m || (this.stage === 4 && obj === sky)) return;
      for (const mat of Array.isArray(m) ? m : [m]) {
        const effect = mat instanceof THREE.ShaderMaterial || (this.stage <= 2 && mat.transparent);
        if (effect && mat.visible) {
          mat.visible = false;
          this.hidden.push(mat);
        }
      }
    });
  }

  update(vehicle: ArcadeVehicle | null) {
    // City chunks that stream in bring new materials
    if (this.stage >= 1 && this.stage <= 4 && ++this.frames % 30 === 0) this.hideEffects();

    this.gauges.visible = this.stage === 6 && vehicle !== null;
    if (!this.gauges.visible || !vehicle) return;
    this.gauges.position.copy(vehicle.root.position);
    this.gauges.rotation.y = vehicle.root.rotation.y;
    const tires = vehicle.getTires();
    for (let i = 0; i < 4; i++) {
      const t = tires[i];
      this.bars[i].visible = this.arrows[i].visible = t !== undefined;
      if (!t) continue;
      const out = t.x === 0 ? 0.45 : t.x + Math.sign(t.x) * 0.4;
      this.bars[i].position.set(out, 0.05, t.z);
      this.bars[i].scale.y = Math.max(0.04, t.load * 0.75);
      const force = Math.hypot(t.side, t.forward);
      const len = Math.min(2.2, force * 1.9);
      const arrow = this.arrows[i];
      arrow.visible = len > 0.06;
      arrow.position.set(out, 0.08, t.z);
      arrow.rotation.y = Math.atan2(t.side, t.forward);
      arrow.children[0].scale.z = Math.max(0.01, len);
      arrow.children[1].position.z = len;
      this.mats[i].color.lerpColors(GOOD, LIMIT, THREE.MathUtils.smoothstep(t.gripUse, 0.45, 1));
    }
  }
}
