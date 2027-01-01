import * as THREE from 'three';
import type { ArcadeVehicle } from './vehicles';

// Makes driving feel fast without touching the real speed: FOV kick, camera shake,
// edge motion blur and tyre dust. Lean and suspension live in ArcadeVehicle.

const BASE_FOV = 54;
const FOV_KICK = 13; // extra degrees at top speed
const MAX_PARTICLES = 80;

const DustShader = {
  vertexShader: /* glsl */ `
    attribute float aSize;
    attribute float aAlpha;
    uniform float uScale;
    varying float vAlpha;
    void main() {
      vAlpha = aAlpha;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aSize * uScale / max(0.5, -mv.z);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(uColor, vAlpha * smoothstep(1.0, 0.15, d));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

interface Particle {
  life: number; // seconds left, 0 = free
  duration: number;
  vx: number;
  vy: number;
  vz: number;
}

export class DriveFeel {
  private particles: Particle[] = [];
  private next = 0;
  private emitDebt = 0;
  private time = 0;
  private rush = 0; // smoothed 0..1 share of top speed
  private impact = 0;
  private positions = new Float32Array(MAX_PARTICLES * 3);
  private sizes = new Float32Array(MAX_PARTICLES);
  private alphas = new Float32Array(MAX_PARTICLES);
  private geo = new THREE.BufferGeometry();
  private mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xb9b0a0) }, uScale: { value: 600 } },
    vertexShader: DustShader.vertexShader,
    fragmentShader: DustShader.fragmentShader,
    transparent: true,
    depthWrite: false,
  });
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(
    scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private setSpeedBlur: (amount: number) => void
  ) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ life: 0, duration: 1, vx: 0, vy: 0, vz: 0 });
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    const points = new THREE.Points(this.geo, this.mat);
    points.frustumCulled = false;
    scene.add(points);
  }

  setNightMode(isNight: boolean) {
    this.mat.uniforms.uColor.value.setHex(isNight ? 0x3a4250 : 0xb9b0a0);
  }

  // Call after the follow camera has placed the camera for this frame
  update(dt: number, vehicle: ArcadeVehicle | null) {
    this.time += dt;
    const ratio = vehicle ? Math.min(1, Math.abs(vehicle.speed) / vehicle.maxSpeed) : 0;
    this.rush += (ratio - this.rush) * (1 - Math.exp(-4 * dt));
    this.impact = Math.max(this.impact * Math.exp(-7 * dt), vehicle ? vehicle.takeImpact() : 0);

    const calm = this.reducedMotion.matches;
    const fast = this.rush * this.rush;
    const fov = BASE_FOV + (calm ? 0 : FOV_KICK * fast);
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.setSpeedBlur(calm || this.rush < 0.35 ? 0 : (this.rush - 0.35) / 0.65);

    if (!calm) {
      const shake = fast * 0.022 + this.impact * 0.16;
      if (shake > 0.0005) {
        const t = this.time;
        this.camera.position.x += Math.sin(t * 31) * Math.sin(t * 17.3) * shake;
        this.camera.position.y += Math.sin(t * 37.7) * Math.cos(t * 13.1) * shake;
        this.camera.rotateZ(Math.sin(t * 23.9) * Math.cos(t * 9.7) * shake * 0.12);
      }
    }

    this.updateDust(dt, vehicle, ratio);
  }

  private updateDust(dt: number, vehicle: ArcadeVehicle | null, ratio: number) {
    if (vehicle && ratio > 0.2) {
      const turning = Math.min(1, Math.abs(vehicle.steerAngle) / 1.5);
      this.emitDebt += dt * (18 * ratio + 30 * turning * ratio);
      while (this.emitDebt >= 1) {
        this.emitDebt -= 1;
        this.emit(vehicle);
      }
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (p.life <= 0) continue;
      p.life = Math.max(0, p.life - dt);
      const age = 1 - p.life / p.duration;
      this.positions[i * 3] += p.vx * dt;
      this.positions[i * 3 + 1] += p.vy * dt;
      this.positions[i * 3 + 2] += p.vz * dt;
      this.sizes[i] = 0.35 + age * 1.1;
      this.alphas[i] = 0.34 * (1 - age);
    }
    this.mat.uniforms.uScale.value = window.innerHeight * window.devicePixelRatio;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }

  private emit(vehicle: ArcadeVehicle) {
    const i = this.next;
    this.next = (this.next + 1) % MAX_PARTICLES;
    const wheel = vehicle.rearWheelPoint(Math.random() < 0.5 ? -1 : 1);
    this.positions[i * 3] = wheel.x + (Math.random() - 0.5) * 0.2;
    this.positions[i * 3 + 1] = 0.15;
    this.positions[i * 3 + 2] = wheel.z + (Math.random() - 0.5) * 0.2;
    const p = this.particles[i];
    p.duration = p.life = 0.6 + Math.random() * 0.4;
    // Dust is dragged along a little, then left behind
    p.vx = Math.sin(vehicle.heading) * vehicle.speed * 0.18 + (Math.random() - 0.5) * 0.9;
    p.vz = Math.cos(vehicle.heading) * vehicle.speed * 0.18 + (Math.random() - 0.5) * 0.9;
    p.vy = 0.5 + Math.random() * 0.6;
  }
}
