import * as THREE from 'three';
import type { ArcadeVehicle } from './vehicles';
import type { TrafficCarCollider } from './traffic';
import { RIDE_LENGTH, RIDE_ROUTE } from './rideRoute';

// "Keliling Tanpa Ujung": Kenzo rides by himself around one block of real streets. Every lap
// has another time of day and weather, so the city feels endless. After the first lap the
// camera rises and shows how short the road really is.

const CRUISE = 13; // m/s
const CORNER = 6.5;
const SIDE_GAP = 2.7; // metres kept from the middle of other cars
const REVEAL_SECONDS = 8;
const REVEAL_HEIGHT = 330;

const N = RIDE_ROUTE.length / 2;
const SPACING = RIDE_LENGTH / N;

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

// Point on the closed route, `s` in route points (may be fractional or past the end)
function routeAt(s: number) {
  const k = ((s % N) + N) % N;
  const i = Math.floor(k);
  const j = (i + 1) % N;
  const t = k - i;
  const ax = RIDE_ROUTE[i * 2], az = RIDE_ROUTE[i * 2 + 1];
  const dx = RIDE_ROUTE[j * 2] - ax, dz = RIDE_ROUTE[j * 2 + 1] - az;
  return { x: ax + dx * t, z: az + dz * t, heading: Math.atan2(dx, dz) };
}

export class EndlessRide {
  active = false;
  laps = 0;
  private s = 0; // progress in route points
  private shift = 0; // metres to the left of the route, to pass other cars
  private revealTime = -1;
  private overview = new THREE.Group();
  private marker: THREE.Mesh;
  private center = new THREE.Vector3();
  private topQuat = new THREE.Quaternion();
  private topPos = new THREE.Vector3();
  private fogRange = { near: 0, far: 0 };
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(scene: THREE.Scene, private onLap: (lap: number) => void) {
    const pos: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < N; i++) {
      const p = routeAt(i);
      this.center.x += p.x / N;
      this.center.z += p.z / N;
      const lx = Math.cos(p.heading) * 3.2, lz = -Math.sin(p.heading) * 3.2;
      pos.push(p.x + lx, 1, p.z + lz, p.x - lx, 1, p.z - lz);
      const a = i * 2, b = ((i + 1) % N) * 2;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(index);
    const flat = { depthTest: false, fog: false, transparent: true, side: THREE.DoubleSide };
    const line = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffb020, opacity: 0.9, ...flat }));
    this.marker = new THREE.Mesh(new THREE.CircleGeometry(8, 24), new THREE.MeshBasicMaterial({ color: 0xe11d48, ...flat }));
    this.marker.rotation.x = -Math.PI / 2;
    line.renderOrder = 20;
    this.marker.renderOrder = 21;
    line.frustumCulled = false;
    this.overview.add(line, this.marker);
    this.overview.visible = false;
    scene.add(this.overview);
  }

  get revealing(): boolean {
    return this.revealTime >= 0;
  }

  // Puts the vehicle on the start of the route
  start(vehicle: ArcadeVehicle) {
    this.active = true;
    this.laps = 0;
    this.s = 0;
    this.shift = 0;
    this.revealTime = -1;
    const p = routeAt(0);
    vehicle.position.set(p.x, 0.04, p.z);
    vehicle.heading = p.heading;
    vehicle.speed = 5;
    vehicle.settle();
    vehicle.syncTransform();
  }

  stop() {
    this.active = false;
    this.revealTime = -1;
    this.overview.visible = false;
  }

  reveal() {
    if (this.active && !this.revealing) this.revealTime = 0;
  }

  // Drives with the same gas, brakes and steering a player has, so lean and springs stay real
  drive(dt: number, vehicle: ArcadeVehicle, cars: readonly TrafficCarCollider[]) {
    const here = routeAt(this.s);
    let bend = 0;
    for (let m = 4; m <= 20; m += 4) {
      bend = Math.max(bend, Math.abs(wrapAngle(routeAt(this.s + m / SPACING).heading - here.heading)));
    }
    const want = THREE.MathUtils.lerp(CRUISE, CORNER, Math.min(1, bend / 1.1));
    const gas = vehicle.speed < want ? 1 : vehicle.speed < want + 0.6 ? 0.4 : 0;
    const brake = vehicle.speed > want + 2.5 ? 0.5 : 0;

    // Swing around cars close ahead or alongside: the smallest sidestep that clears them all
    const near: number[] = [];
    for (const car of cars) {
      const dx = car.x - here.x, dz = car.z - here.z;
      const ahead = dx * Math.sin(here.heading) + dz * Math.cos(here.heading);
      const left = dx * Math.cos(here.heading) - dz * Math.sin(here.heading);
      if (ahead > -5 && ahead < 26 && Math.abs(left) < 8) near.push(left);
    }
    let goal = 0;
    let best = Infinity;
    for (let side = -5; side <= 5; side += 0.5) {
      const tight = near.reduce((sum, left) => sum + Math.max(0, SIDE_GAP - Math.abs(left - side)), 0);
      const cost = tight * 20 + Math.abs(side) + Math.abs(side - this.shift) * 0.5;
      if (cost < best) [best, goal] = [cost, side];
    }
    this.shift += THREE.MathUtils.clamp(goal - this.shift, -4.5 * dt, 4.5 * dt);

    const aim = this.railPoint(this.s + (4 + vehicle.speed * 0.35) / SPACING);
    const turn = wrapAngle(Math.atan2(aim.x - vehicle.position.x, aim.z - vehicle.position.z) - vehicle.heading);
    vehicle.update(dt, gas, brake, THREE.MathUtils.clamp(-turn * 1.6, -1, 1), (x, z) => ({ x, z }));

    const before = this.s;
    this.s += (vehicle.speed * dt) / SPACING;
    // An invisible rail keeps the ride clear of walls in the narrow street
    const rail = this.railPoint(this.s);
    const pull = 1 - Math.exp(-12 * dt);
    vehicle.position.x += (rail.x - vehicle.position.x) * pull;
    vehicle.position.z += (rail.z - vehicle.position.z) * pull;
    vehicle.syncTransform();

    if (Math.floor(this.s / N) > Math.floor(before / N)) {
      this.laps++;
      this.onLap(this.laps);
    }
  }

  private railPoint(s: number) {
    const p = routeAt(s);
    return { x: p.x + Math.cos(p.heading) * this.shift, z: p.z - Math.sin(p.heading) * this.shift };
  }

  // Call last, after the follow camera and shake have placed the camera
  applyReveal(dt: number, camera: THREE.PerspectiveCamera, scene: THREE.Scene, vehicle: ArcadeVehicle | null) {
    if (!this.revealing || !vehicle) return;
    this.revealTime += dt;
    if (this.revealTime >= REVEAL_SECONDS) {
      this.revealTime = -1;
      this.overview.visible = false;
      return;
    }
    const t = this.revealTime;
    const ramp = Math.min(1, t / 2.4, (REVEAL_SECONDS - t) / 2.4);
    // No long flight for people who asked for less motion: just show the view from above
    const e = this.reducedMotion.matches ? 1 : ramp * ramp * (3 - 2 * ramp);
    this.topPos.set(this.center.x, REVEAL_HEIGHT, this.center.z + 40);
    const m = new THREE.Matrix4().lookAt(this.topPos, this.center, new THREE.Vector3(0, 0, -1));
    this.topQuat.setFromRotationMatrix(m);
    camera.position.lerp(this.topPos, e);
    camera.quaternion.slerp(this.topQuat, Math.min(1, e * 1.6));
    this.overview.visible = e > 0.35;
    this.marker.position.set(vehicle.position.x, 1.5, vehicle.position.z);
    const fog = scene.fog as THREE.Fog;
    this.fogRange = { near: fog.near, far: fog.far };
    fog.near += 420 * e;
    fog.far += 900 * e;
  }

  // Undo the clearer air of this frame so time of day and weather keep owning the fog
  restoreFog(scene: THREE.Scene) {
    if (this.fogRange.far === 0) return;
    Object.assign(scene.fog as THREE.Fog, this.fogRange);
    this.fogRange = { near: 0, far: 0 };
  }

  getStats() {
    return { active: this.active, laps: this.laps, progress: Number(((this.s % N) / N).toFixed(3)), revealing: this.revealing };
  }

  // QA: jump to a share (0..1) of the current lap
  skipTo(share: number, vehicle: ArcadeVehicle) {
    this.s = Math.floor(this.s / N) * N + share * N;
    const p = routeAt(this.s);
    vehicle.position.set(p.x, 0.04, p.z);
    vehicle.heading = p.heading;
    vehicle.syncTransform();
  }
}
