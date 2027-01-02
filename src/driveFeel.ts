import * as THREE from 'three';
import type { ArcadeVehicle } from './vehicles';
import type { TimeOfDay } from './atmosphere';
import type { GraphicsQuality } from './postprocessing';

// Makes driving & drifting feel cinematic: FOV kick, subtle shake, edge speed blur,
// backlit swirling tire smoke, glistening wet water spray, and fading tire skid marks.

const BASE_FOV = 54;
const FOV_KICK = 13;
const MAX_SMOKE = 220;
const MAX_SPRAY = 200;
const MAX_SKIDS = 260;

const SmokeShader = {
  vertexShader: /* glsl */ `
    attribute float aSize;
    attribute float aAlpha;
    attribute float aRot;
    uniform float uScale;
    varying float vAlpha;
    varying float vRot;
    void main() {
      vAlpha = aAlpha;
      vRot = aRot;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aSize * uScale / max(0.6, -mv.z);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uBaseColor;
    uniform vec3 uBacklightColor;
    uniform float uBacklightStrength;
    varying float vAlpha;
    varying float vRot;
    void main() {
      vec2 uv = gl_PointCoord - 0.5;
      float c = cos(vRot);
      float s = sin(vRot);
      vec2 r = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y);

      // Soft multi-lobe cloud puff so smoke reads volumetric and swirling
      float d0 = length(r * vec2(1.0, 1.15)) * 2.0;
      float d1 = length((r - vec2(0.16, -0.08)) * 1.45) * 2.0;
      float d2 = length((r + vec2(0.15, 0.10)) * 1.55) * 2.0;
      float puff = max(
        smoothstep(1.0, 0.18, d0),
        max(smoothstep(1.0, 0.25, d1) * 0.8, smoothstep(1.0, 0.25, d2) * 0.72)
      );
      float alpha = puff * vAlpha;
      if (alpha < 0.01) discard;

      // Subtle rim / sunset / neon backlighting around cloud edges
      float rim = smoothstep(0.18, 0.85, d0) * (1.0 - smoothstep(0.85, 1.0, d0));
      float topLight = clamp(0.5 - r.y * 1.4, 0.0, 1.0);
      vec3 col = mix(uBaseColor, uBacklightColor, clamp((rim * 0.65 + topLight * 0.35) * uBacklightStrength, 0.0, 0.85));

      gl_FragColor = vec4(col, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

const SprayShader = {
  vertexShader: /* glsl */ `
    attribute float aSize;
    attribute float aAlpha;
    uniform float uScale;
    varying float vAlpha;
    void main() {
      vAlpha = aAlpha;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = clamp(aSize * uScale / max(0.5, -mv.z), 1.5, 18.0);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uSlowMoBoost;
    varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float alpha = smoothstep(1.0, 0.08, d) * vAlpha * uSlowMoBoost;
      if (alpha < 0.01) discard;
      gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.92));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

const SkidShader = {
  vertexShader: /* glsl */ `
    attribute float aAlpha;
    varying float vAlpha;
    void main() {
      vAlpha = aAlpha;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    varying float vAlpha;
    void main() {
      if (vAlpha < 0.01) discard;
      gl_FragColor = vec4(0.08, 0.09, 0.11, vAlpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

interface Particle {
  life: number;
  duration: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  vRot: number;
  baseSize: number;
}

export class DriveFeel {
  private smokeParticles: Particle[] = [];
  private smokeNext = 0;
  private smokeDebt = 0;
  private smokePos = new Float32Array(MAX_SMOKE * 3);
  private smokeSize = new Float32Array(MAX_SMOKE);
  private smokeAlpha = new Float32Array(MAX_SMOKE);
  private smokeRot = new Float32Array(MAX_SMOKE);
  private smokeGeo = new THREE.BufferGeometry();
  private smokeMat = new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(0xd8cec0) },
      uBacklightColor: { value: new THREE.Color(0xffb35c) },
      uBacklightStrength: { value: 0.65 },
      uScale: { value: 600 },
    },
    vertexShader: SmokeShader.vertexShader,
    fragmentShader: SmokeShader.fragmentShader,
    transparent: true,
    depthWrite: false,
  });

  private sprayParticles: Particle[] = [];
  private sprayNext = 0;
  private sprayDebt = 0;
  private sprayPos = new Float32Array(MAX_SPRAY * 3);
  private spraySize = new Float32Array(MAX_SPRAY);
  private sprayAlpha = new Float32Array(MAX_SPRAY);
  private sprayGeo = new THREE.BufferGeometry();
  private sprayMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xf4e8d8) },
      uSlowMoBoost: { value: 1.0 },
      uScale: { value: 600 },
    },
    vertexShader: SprayShader.vertexShader,
    fragmentShader: SprayShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Ring-buffered fading tire skid mark quads (2 triangles / 6 verts per quad)
  private skidPos = new Float32Array(MAX_SKIDS * 6 * 3);
  private skidAlpha = new Float32Array(MAX_SKIDS * 6);
  private skidAges = new Float32Array(MAX_SKIDS);
  private skidHead = 0;
  private skidGeo = new THREE.BufferGeometry();
  private skidMat = new THREE.ShaderMaterial({
    vertexShader: SkidShader.vertexShader,
    fragmentShader: SkidShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  private lastSkidLeft: { x: number; z: number } | null = null;
  private lastSkidRight: { x: number; z: number } | null = null;
  private lastSkidVehicle: ArcadeVehicle | null = null;

  private time = 0;
  private rush = 0;
  private impact = 0;
  private densityScale = 0.8;
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(
    scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private setSpeedBlur: (amount: number) => void
  ) {
    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokeParticles.push({ life: 0, duration: 1, vx: 0, vy: 0, vz: 0, rot: 0, vRot: 0, baseSize: 0.4 });
    }
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3));
    this.smokeGeo.setAttribute('aSize', new THREE.BufferAttribute(this.smokeSize, 1));
    this.smokeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.smokeAlpha, 1));
    this.smokeGeo.setAttribute('aRot', new THREE.BufferAttribute(this.smokeRot, 1));
    const smokePts = new THREE.Points(this.smokeGeo, this.smokeMat);
    smokePts.frustumCulled = false;
    smokePts.renderOrder = 6;
    scene.add(smokePts);

    for (let i = 0; i < MAX_SPRAY; i++) {
      this.sprayParticles.push({ life: 0, duration: 1, vx: 0, vy: 0, vz: 0, rot: 0, vRot: 0, baseSize: 0.14 });
    }
    this.sprayGeo.setAttribute('position', new THREE.BufferAttribute(this.sprayPos, 3));
    this.sprayGeo.setAttribute('aSize', new THREE.BufferAttribute(this.spraySize, 1));
    this.sprayGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.sprayAlpha, 1));
    const sprayPts = new THREE.Points(this.sprayGeo, this.sprayMat);
    sprayPts.frustumCulled = false;
    sprayPts.renderOrder = 6;
    scene.add(sprayPts);

    this.skidGeo.setAttribute('position', new THREE.BufferAttribute(this.skidPos, 3));
    this.skidGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.skidAlpha, 1));
    const skidMesh = new THREE.Mesh(this.skidGeo, this.skidMat);
    skidMesh.frustumCulled = false;
    skidMesh.renderOrder = 1; // Sits at y=0.0555 under wetRoadReflection (0.058, renderOrder=2)
    scene.add(skidMesh);
  }

  setTimeOfDay(mode: TimeOfDay) {
    if (mode === 'golden') {
      this.smokeMat.uniforms.uBaseColor.value.setHex(0xd8cec0);
      this.smokeMat.uniforms.uBacklightColor.value.setHex(0xffb35c);
      this.smokeMat.uniforms.uBacklightStrength.value = 0.65;
      this.sprayMat.uniforms.uColor.value.setHex(0xffe8cc);
    } else if (mode === 'night') {
      this.smokeMat.uniforms.uBaseColor.value.setHex(0x62708a);
      this.smokeMat.uniforms.uBacklightColor.value.setHex(0x99d8ff);
      this.smokeMat.uniforms.uBacklightStrength.value = 0.48;
      this.sprayMat.uniforms.uColor.value.setHex(0xcceaff);
    } else {
      this.smokeMat.uniforms.uBaseColor.value.setHex(0xd4d0c8);
      this.smokeMat.uniforms.uBacklightColor.value.setHex(0xffffff);
      this.smokeMat.uniforms.uBacklightStrength.value = 0.35;
      this.sprayMat.uniforms.uColor.value.setHex(0xf4f9ff);
    }
  }

  setNightMode(isNight: boolean) {
    this.setTimeOfDay(isNight ? 'night' : 'day');
  }

  setQuality(q: GraphicsQuality) {
    this.densityScale = q === 'low' ? 0.45 : q === 'medium' ? 0.8 : 1.0;
  }

  // Call after FollowCamera has placed the camera.
  // simDt pauses/slows smoke, water spray & skid aging during Slow Motion; realDt drives camera optics smoothly.
  update(simDt: number, realDt: number, vehicle: ArcadeVehicle | null, isWet = false, slowMo = false) {
    this.time += realDt;
    const ratio = vehicle ? Math.min(1, Math.abs(vehicle.speed) / vehicle.maxSpeed) : 0;
    const drift = vehicle ? vehicle.driftAmount : 0;
    this.rush += (ratio - this.rush) * (1 - Math.exp(-4 * realDt));
    this.impact = Math.max(this.impact * Math.exp(-7 * realDt), vehicle ? vehicle.takeImpact() : 0);

    const calm = this.reducedMotion.matches;
    const fast = this.rush * this.rush;
    const fov = BASE_FOV + (calm ? 0 : FOV_KICK * fast + drift * 3.5);
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    const baseBlur = this.rush < 0.35 ? 0 : (this.rush - 0.35) / 0.65;
    this.setSpeedBlur(calm ? 0 : Math.min(1, baseBlur + drift * 0.45));

    if (!calm) {
      const slowScale = slowMo ? 0.25 : 1.0;
      const shake = (fast * 0.022 + drift * 0.012 + this.impact * 0.16) * slowScale;
      if (shake > 0.0005) {
        const t = this.time;
        this.camera.position.x += Math.sin(t * 31) * Math.sin(t * 17.3) * shake;
        this.camera.position.y += Math.sin(t * 37.7) * Math.cos(t * 13.1) * shake;
        this.camera.rotateZ(Math.sin(t * 23.9) * Math.cos(t * 9.7) * shake * 0.12);
      }
    }

    const pxScale = window.innerHeight * window.devicePixelRatio;
    this.smokeMat.uniforms.uScale.value = pxScale;
    this.sprayMat.uniforms.uScale.value = pxScale;
    this.sprayMat.uniforms.uSlowMoBoost.value = slowMo ? 1.48 : 1.0;

    this.updateSmoke(simDt, vehicle, ratio, drift);
    this.updateSpray(simDt, vehicle, isWet, drift);
    this.updateSkids(simDt, vehicle);
  }

  private updateSmoke(dt: number, vehicle: ArcadeVehicle | null, ratio: number, drift: number) {
    if (vehicle && (drift > 0.15 || ratio > 0.26)) {
      const turning = Math.min(1, Math.abs(vehicle.steerAngle) / 1.5);
      const rate = (drift > 0.15 ? 48 * drift + 22 : 10 * ratio + 16 * turning * ratio) * this.densityScale;
      this.smokeDebt += dt * rate;
      while (this.smokeDebt >= 1) {
        this.smokeDebt -= 1;
        this.emitSmoke(vehicle, drift);
      }
    }

    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = this.smokeParticles[i];
      if (p.life <= 0) {
        this.smokeAlpha[i] = 0;
        continue;
      }
      p.life = Math.max(0, p.life - dt);
      const age = 1 - p.life / p.duration;
      this.smokePos[i * 3] += p.vx * dt;
      this.smokePos[i * 3 + 1] += p.vy * dt;
      this.smokePos[i * 3 + 2] += p.vz * dt;
      p.vx *= Math.exp(-1.4 * dt);
      p.vz *= Math.exp(-1.4 * dt);
      p.rot += p.vRot * dt;
      this.smokeRot[i] = p.rot;
      this.smokeSize[i] = p.baseSize + age * 2.15;
      const peak = p.baseSize > 0.6 ? 0.44 : 0.28;
      this.smokeAlpha[i] = peak * Math.sin(Math.min(1, age * 4.5) * Math.PI * 0.5) * (1 - age);
    }
    this.smokeGeo.attributes.position.needsUpdate = true;
    this.smokeGeo.attributes.aSize.needsUpdate = true;
    this.smokeGeo.attributes.aAlpha.needsUpdate = true;
    this.smokeGeo.attributes.aRot.needsUpdate = true;
  }

  private emitSmoke(vehicle: ArcadeVehicle, drift: number) {
    const i = this.smokeNext;
    this.smokeNext = (this.smokeNext + 1) % MAX_SMOKE;
    const wheel = vehicle.rearWheelPoint(Math.random() < 0.5 ? -1 : 1);
    this.smokePos[i * 3] = wheel.x + (Math.random() - 0.5) * 0.28;
    this.smokePos[i * 3 + 1] = 0.20 + Math.random() * 0.14;
    this.smokePos[i * 3 + 2] = wheel.z + (Math.random() - 0.5) * 0.28;
    const p = this.smokeParticles[i];
    p.duration = p.life = drift > 0.18 ? 1.05 + Math.random() * 0.65 : 0.6 + Math.random() * 0.38;
    const vh = vehicle.heading;
    p.vx = Math.sin(vh) * vehicle.speed * 0.14 + (Math.random() - 0.5) * (1.2 + drift * 1.4);
    p.vz = Math.cos(vh) * vehicle.speed * 0.14 + (Math.random() - 0.5) * (1.2 + drift * 1.4);
    p.vy = 0.65 + Math.random() * (0.75 + drift * 0.85);
    p.rot = Math.random() * Math.PI * 2;
    p.vRot = (Math.random() - 0.5) * 2.4;
    p.baseSize = drift > 0.18 ? 0.66 + Math.random() * 0.28 : 0.36;
  }

  private updateSpray(dt: number, vehicle: ArcadeVehicle | null, isWet: boolean, drift: number) {
    if (isWet && vehicle && Math.abs(vehicle.speed) > 4.5) {
      const rate = (18 + 68 * drift + 20 * Math.min(1, Math.abs(vehicle.speed) / 22)) * this.densityScale;
      this.sprayDebt += dt * rate;
      while (this.sprayDebt >= 1) {
        this.sprayDebt -= 1;
        this.emitSpray(vehicle, drift);
      }
    }

    for (let i = 0; i < MAX_SPRAY; i++) {
      const p = this.sprayParticles[i];
      if (p.life <= 0) {
        this.sprayAlpha[i] = 0;
        continue;
      }
      p.life = Math.max(0, p.life - dt);
      const age = 1 - p.life / p.duration;
      p.vy -= 9.5 * dt;
      this.sprayPos[i * 3] += p.vx * dt;
      this.sprayPos[i * 3 + 1] = Math.max(0.06, this.sprayPos[i * 3 + 1] + p.vy * dt);
      this.sprayPos[i * 3 + 2] += p.vz * dt;
      this.spraySize[i] = p.baseSize * (1.0 - age * 0.35);
      this.sprayAlpha[i] = 0.72 * (1 - age);
    }
    this.sprayGeo.attributes.position.needsUpdate = true;
    this.sprayGeo.attributes.aSize.needsUpdate = true;
    this.sprayGeo.attributes.aAlpha.needsUpdate = true;
  }

  private emitSpray(vehicle: ArcadeVehicle, drift: number) {
    const i = this.sprayNext;
    this.sprayNext = (this.sprayNext + 1) % MAX_SPRAY;
    const isRear = Math.random() < (0.65 - drift * 0.15);
    const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
    const wp = isRear ? vehicle.rearWheelPoint(side) : vehicle.frontWheelPoint(side);
    this.sprayPos[i * 3] = wp.x + (Math.random() - 0.5) * 0.22;
    this.sprayPos[i * 3 + 1] = 0.14 + Math.random() * 0.14;
    this.sprayPos[i * 3 + 2] = wp.z + (Math.random() - 0.5) * 0.22;
    const p = this.sprayParticles[i];
    p.duration = p.life = 0.34 + Math.random() * 0.36;
    const vh = vehicle.heading + vehicle.driftAngle;
    const backX = -Math.sin(vh);
    const backZ = -Math.cos(vh);
    const sideX = Math.cos(vh) * side;
    const sideZ = -Math.sin(vh) * side;
    const spd = Math.min(14, Math.abs(vehicle.speed) * 0.35);
    p.vx = backX * spd + sideX * (0.6 + drift * 2.1 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.9;
    p.vz = backZ * spd + sideZ * (0.6 + drift * 2.1 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.9;
    p.vy = 1.6 + Math.random() * (1.8 + drift * 0.9);
    p.baseSize = 0.13 + Math.random() * 0.11;
  }

  private updateSkids(dt: number, vehicle: ArcadeVehicle | null) {
    const leavingSkids =
      vehicle !== null &&
      (vehicle.driftAmount > 0.20 || (vehicle.isBraking && Math.abs(vehicle.speed) > 7));

    if (!leavingSkids || vehicle !== this.lastSkidVehicle) {
      this.lastSkidLeft = null;
      this.lastSkidRight = null;
      this.lastSkidVehicle = vehicle;
    }

    if (leavingSkids && vehicle) {
      const left = vehicle.rearWheelPoint(-1);
      const right = vehicle.rearWheelPoint(1);
      const minStep = 0.32;
      if (this.lastSkidLeft && Math.hypot(left.x - this.lastSkidLeft.x, left.z - this.lastSkidLeft.z) >= minStep) {
        this.pushSkidQuad(this.lastSkidLeft, left, vehicle.kind === 'motorbike' ? 0.14 : 0.26);
        this.lastSkidLeft = left;
      } else if (!this.lastSkidLeft) {
        this.lastSkidLeft = left;
      }
      if (vehicle.kind !== 'motorbike') {
        if (this.lastSkidRight && Math.hypot(right.x - this.lastSkidRight.x, right.z - this.lastSkidRight.z) >= minStep) {
          this.pushSkidQuad(this.lastSkidRight, right, 0.26);
          this.lastSkidRight = right;
        } else if (!this.lastSkidRight) {
          this.lastSkidRight = right;
        }
      }
    }

    // Age out old skid marks smoothly
    for (let i = 0; i < MAX_SKIDS; i++) {
      if (this.skidAges[i] <= 0) continue;
      this.skidAges[i] = Math.max(0, this.skidAges[i] - dt * 0.085);
      const a = this.skidAges[i] * 0.56;
      const base = i * 6;
      for (let v = 0; v < 6; v++) this.skidAlpha[base + v] = a;
    }
    this.skidGeo.attributes.position.needsUpdate = true;
    this.skidGeo.attributes.aAlpha.needsUpdate = true;
  }

  private pushSkidQuad(a: { x: number; z: number }, b: { x: number; z: number }, width: number) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05 || len > 5.0) return; // Reject accidental jumps
    const nx = (-dz / len) * (width * 0.5);
    const nz = (dx / len) * (width * 0.5);
    const y = 0.0555;

    const i = this.skidHead;
    this.skidHead = (this.skidHead + 1) % MAX_SKIDS;
    this.skidAges[i] = 1.0;

    const p = this.skidPos;
    const o = i * 6 * 3;
    const ax0 = a.x + nx, az0 = a.z + nz;
    const ax1 = a.x - nx, az1 = a.z - nz;
    const bx0 = b.x + nx, bz0 = b.z + nz;
    const bx1 = b.x - nx, bz1 = b.z - nz;

    // Triangle 1
    p[o + 0] = ax0; p[o + 1] = y; p[o + 2] = az0;
    p[o + 3] = bx1; p[o + 4] = y; p[o + 5] = bz1;
    p[o + 6] = ax1; p[o + 7] = y; p[o + 8] = az1;
    // Triangle 2
    p[o + 9] = ax0; p[o + 10] = y; p[o + 11] = az0;
    p[o + 12] = bx0; p[o + 13] = y; p[o + 14] = bz0;
    p[o + 15] = bx1; p[o + 16] = y; p[o + 17] = bz1;

    const ab = i * 6;
    for (let v = 0; v < 6; v++) this.skidAlpha[ab + v] = 0.56;
  }
}
