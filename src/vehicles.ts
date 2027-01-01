import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as THREE from 'three';
import { COLORS, createCustomStudGeometry, createSignMaterial, plasticMat } from './palette';
import { resolveCircleAABBs } from './character';
import type { ColliderBox } from './world';
import { buildVehicleHeadlightBeams } from './volumetrics';
import { createVehicleContactShadow } from './ao';

export type VehicleKind = 'car' | 'motorbike' | 'angkot';

export interface VehicleInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
}

export class ArcadeVehicle {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly kind: VehicleKind;
  readonly root = new THREE.Group();
  readonly chassis = new THREE.Group();
  readonly seatMount = new THREE.Group();

  position: THREE.Vector3;
  heading: number;
  speed = 0; // m/s (+ forward along local +Z)
  private steerAngle = 0;
  private wheelMeshes: THREE.Object3D[] = [];
  private frontWheelPivots: THREE.Object3D[] = [];
  private headlightMats: THREE.MeshStandardMaterial[] = [];
  private taillightMats: THREE.MeshStandardMaterial[] = [];
  private roofSignMats: THREE.MeshStandardMaterial[] = [];
  private headlightBeams: THREE.Group | null = null;
  private contactShadow: THREE.Mesh | null = null;

  readonly maxSpeed: number;
  readonly maxReverse: number;
  readonly accel: number;
  readonly turnRate: number;
  readonly collisionRadius: number;
  readonly exitOffsetX: number;

  constructor(opts: {
    id: string;
    name: string;
    emoji: string;
    kind: VehicleKind;
    x: number;
    z: number;
    heading: number;
  }) {
    this.id = opts.id;
    this.name = opts.name;
    this.emoji = opts.emoji;
    this.kind = opts.kind;
    this.position = new THREE.Vector3(opts.x, 0.08, opts.z);
    this.heading = opts.heading;

    if (opts.kind === 'motorbike') {
      this.maxSpeed = 20;
      this.maxReverse = 6;
      this.accel = 17;
      this.turnRate = 2.6;
      this.collisionRadius = 1.05;
      this.exitOffsetX = 1.5;
    } else if (opts.kind === 'angkot') {
      this.maxSpeed = 16.5;
      this.maxReverse = 6.5;
      this.accel = 12.5;
      this.turnRate = 1.95;
      this.collisionRadius = 1.8;
      this.exitOffsetX = 2.3;
    } else {
      this.maxSpeed = 19;
      this.maxReverse = 7;
      this.accel = 15;
      this.turnRate = 2.25;
      this.collisionRadius = 1.65;
      this.exitOffsetX = 2.2;
    }

    this.root.add(this.chassis);
    this.contactShadow =
      opts.kind === 'motorbike'
        ? createVehicleContactShadow(1.3, 2.6)
        : opts.kind === 'angkot'
          ? createVehicleContactShadow(3.2, 5.4)
          : createVehicleContactShadow(3.1, 5.1);
    this.root.add(this.contactShadow);
    this.chassis.add(this.seatMount);

    if (opts.kind === 'car') this.buildRedToyCar();
    else if (opts.kind === 'motorbike') this.buildMotorBebek();
    else this.buildAngkotSurabaya();

    this.syncTransform();
  }

  private createWheel(radius: number, width: number): THREE.Group {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 16),
      plasticMat(COLORS.darkWheel, { roughness: 0.72 })
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    g.add(tire);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 12),
      plasticMat(COLORS.rimSilver, { roughness: 0.3, metalness: 0.2 })
    );
    rim.rotation.z = Math.PI / 2;
    g.add(rim);

    // Hub spoke bar so wheel spin is clearly visible
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.05, radius * 0.85, radius * 0.2),
      plasticMat(COLORS.yellowRoof)
    );
    g.add(spoke);

    return g;
  }

  private buildRedToyCar() {
    // Lower chunky red body (Direction 1: Mobil Balok Merah beratap Kuning)
    const lower = new THREE.Mesh(
      new RoundedBoxGeometry(2.1, 0.75, 4.1, 1, 0.1),
      plasticMat(COLORS.redBlock, { pbr: 'vehiclePaint', roughness: 0.55, metalness: 0.25 })
    );
    lower.position.set(0, 0.75, 0);
    lower.castShadow = true;
    lower.receiveShadow = true;
    this.chassis.add(lower);

    // Bumpers
    const bumperMat = plasticMat(COLORS.offWhite, { pbr: 'weatheredMetal', roughness: 0.7, metalness: 0.48 });
    for (const bz of [-2.08, 2.08]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.28, 0.22), bumperMat);
      b.position.set(0, 0.45, bz);
      this.chassis.add(b);
    }

    // Cabin + Yellow Toy Roof
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.76, 2.1), plasticMat(COLORS.windowGlass, { roughness: 0.12, metalness: 0.15 }));
    cabin.position.set(0, 1.48, -0.15);
    cabin.castShadow = true;
    this.chassis.add(cabin);

    const roof = new THREE.Mesh(
      new RoundedBoxGeometry(1.96, 0.24, 2.2, 1, 0.07),
      plasticMat(COLORS.yellowRoof, { pbr: 'vehiclePaint', roughness: 0.5, metalness: 0.18 })
    );
    roof.position.set(0, 1.94, -0.15);
    roof.castShadow = true;
    this.chassis.add(roof);

    // Custom octagonal studs on roof
    const studGeo = createCustomStudGeometry();
    const studMat = plasticMat(COLORS.yellowRoof);
    for (const sx of [-0.55, 0.55]) {
      for (const sz of [-0.7, 0.4]) {
        const st = new THREE.Mesh(studGeo, studMat);
        st.position.set(sx, 2.12, sz);
        this.chassis.add(st);
      }
    }

    // Headlights (+Z front) & Taillights (-Z rear)
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      roughness: 0.2,
      emissive: new THREE.Color(0xffe999),
      emissiveIntensity: 0.7,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      roughness: 0.25,
      emissive: new THREE.Color(0xff1e1e),
      emissiveIntensity: 0.65,
    });
    this.headlightMats.push(headMat);
    this.taillightMats.push(tailMat);
    for (const lx of [-0.68, 0.68]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.12), headMat);
      hl.position.set(lx, 0.82, 2.08);
      this.chassis.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.12), tailMat);
      tl.position.set(lx, 0.82, -2.08);
      this.chassis.add(tl);
    }

    // Volumetric headlight cones (visible in Night mode)
    this.headlightBeams = buildVehicleHeadlightBeams([
      { x: -0.68, y: 0.82, z: 2.12 },
      { x: 0.68, y: 0.82, z: 2.12 },
    ]);
    this.chassis.add(this.headlightBeams);

    // 4 chunky wheels
    const wheelPositions: [number, number, boolean][] = [
      [-1.08, 1.25, true],
      [1.08, 1.25, true],
      [-1.08, -1.25, false],
      [1.08, -1.25, false],
    ];
    for (const [wx, wz, isFront] of wheelPositions) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.44, wz);
      const w = this.createWheel(0.44, 0.34);
      pivot.add(w);
      this.chassis.add(pivot);
      this.wheelMeshes.push(w);
      if (isFront) this.frontWheelPivots.push(pivot);
    }
  }

  private buildMotorBebek() {
    // Iconic Indonesian Motor Bebek in Toy-Block Blue (#1F6FD1) & Yellow (#F2C230)
    const blue = plasticMat(COLORS.blueBlock, { pbr: 'vehiclePaint', roughness: 0.52, metalness: 0.24 });
    const yellow = plasticMat(COLORS.yellowRoof);
    const white = plasticMat(COLORS.offWhite);

    // Step-through main frame
    const frame = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.38, 1.55, 1, 0.06), blue);
    frame.position.set(0, 0.58, 0);
    frame.castShadow = true;
    this.chassis.add(frame);

    // Front leg shield ("sayap bebek")
    const shield = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.82, 0.26, 1, 0.06), white);
    shield.position.set(0, 0.82, 0.62);
    shield.rotation.x = -0.18;
    shield.castShadow = true;
    this.chassis.add(shield);

    // Front fairing & headlight
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.42), blue);
    nose.position.set(0, 1.28, 0.72);
    nose.castShadow = true;
    this.chassis.add(nose);

    const mbHeadMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      roughness: 0.2,
      emissive: new THREE.Color(0xffe999),
      emissiveIntensity: 0.75,
    });
    this.headlightMats.push(mbHeadMat);
    const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.12), mbHeadMat);
    headlight.position.set(0, 1.32, 0.94);
    this.chassis.add(headlight);

    // Handlebars
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.12, 0.12), plasticMat(COLORS.darkWheel));
    bar.position.set(0, 1.44, 0.56);
    this.chassis.add(bar);

    // Seat
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.22, 0.95), plasticMat(COLORS.darkWheel));
    seat.position.set(0, 0.96, -0.32);
    seat.castShadow = true;
    this.chassis.add(seat);

    // Rear yellow fender + tail light
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.28, 0.65), yellow);
    fender.position.set(0, 0.76, -0.78);
    this.chassis.add(fender);

    const mbTailMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      roughness: 0.25,
      emissive: new THREE.Color(0xff1e1e),
      emissiveIntensity: 0.65,
    });
    this.taillightMats.push(mbTailMat);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.1), mbTailMat);
    tail.position.set(0, 0.84, -1.12);
    this.chassis.add(tail);

    // Rider seat mount (so Kenzo sits visibly on the motorbike!)
    this.seatMount.position.set(0, 0.52, -0.22);

    // Volumetric single headlight cone for Motor Bebek
    this.headlightBeams = buildVehicleHeadlightBeams([{ x: 0, y: 1.3, z: 0.98 }], 6.2, 1.35);
    this.chassis.add(this.headlightBeams);

    // 2 wheels (front steerable, rear fixed)
    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, 0.4, 0.88);
    const fw = this.createWheel(0.4, 0.22);
    frontPivot.add(fw);
    this.chassis.add(frontPivot);
    this.wheelMeshes.push(fw);
    this.frontWheelPivots.push(frontPivot);

    const rearWheel = this.createWheel(0.4, 0.24);
    rearWheel.position.set(0, 0.4, -0.82);
    this.chassis.add(rearWheel);
    this.wheelMeshes.push(rearWheel);
  }

  private buildAngkotSurabaya() {
    // Iconic Surabaya Angkot: Blue bottom (#3E7CB1), White top, Yellow stripe
    const lower = new THREE.Mesh(
      new RoundedBoxGeometry(2.2, 0.9, 4.4, 1, 0.1),
      plasticMat(COLORS.angkotBlue, { pbr: 'vehiclePaint', roughness: 0.58, metalness: 0.24 })
    );
    lower.position.set(0, 0.82, 0);
    lower.castShadow = true;
    lower.receiveShadow = true;
    this.chassis.add(lower);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.2, 4.42), plasticMat(COLORS.yellowRoof));
    stripe.position.set(0, 1.28, 0);
    this.chassis.add(stripe);

    const upper = new THREE.Mesh(new RoundedBoxGeometry(2.14, 0.96, 4.25, 1, 0.1), plasticMat(COLORS.offWhite));
    upper.position.set(0, 1.82, -0.05);
    upper.castShadow = true;
    this.chassis.add(upper);

    // Windows
    const winMat = plasticMat(COLORS.windowGlass, { roughness: 0.12, metalness: 0.15 });
    const frontWin = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.68, 0.1), winMat);
    frontWin.position.set(0, 1.82, 2.09);
    this.chassis.add(frontWin);

    for (const sx of [-1.09, 1.09]) {
      const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 3.2), winMat);
      sideWin.position.set(sx, 1.82, -0.1);
      this.chassis.add(sideWin);
    }

    // "ANGKOT" front roof sign
    const signMat = createSignMaterial('ANGKOT', '#f2c230', '#1f2937', '#1f6fd1');
    this.roofSignMats.push(signMat);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.22), [
      plasticMat(COLORS.yellowRoof),
      plasticMat(COLORS.yellowRoof),
      plasticMat(COLORS.yellowRoof),
      plasticMat(COLORS.yellowRoof),
      signMat,
      signMat,
    ]);
    sign.position.set(0, 2.48, 1.45);
    this.chassis.add(sign);

    // Roof studs
    const studGeo = createCustomStudGeometry();
    const studMat = plasticMat(COLORS.angkotBlue);
    for (const sx of [-0.6, 0.6]) {
      for (const sz of [-1.3, -0.3, 0.6]) {
        const st = new THREE.Mesh(studGeo, studMat);
        st.position.set(sx, 2.36, sz);
        this.chassis.add(st);
      }
    }

    // Headlights & Taillights
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      roughness: 0.2,
      emissive: new THREE.Color(0xffe999),
      emissiveIntensity: 0.7,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      roughness: 0.25,
      emissive: new THREE.Color(0xff1e1e),
      emissiveIntensity: 0.65,
    });
    this.headlightMats.push(headMat);
    this.taillightMats.push(tailMat);
    for (const lx of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.28, 0.12), headMat);
      hl.position.set(lx, 0.85, 2.22);
      this.chassis.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.12), tailMat);
      tl.position.set(lx, 0.85, -2.22);
      this.chassis.add(tl);
    }

    // Volumetric headlight cones for Angkot
    this.headlightBeams = buildVehicleHeadlightBeams(
      [
        { x: -0.72, y: 0.85, z: 2.26 },
        { x: 0.72, y: 0.85, z: 2.26 },
      ],
      7.8,
      1.75
    );
    this.chassis.add(this.headlightBeams);

    // 4 wheels
    const wheelPositions: [number, number, boolean][] = [
      [-1.12, 1.38, true],
      [1.12, 1.38, true],
      [-1.12, -1.38, false],
      [1.12, -1.38, false],
    ];
    for (const [wx, wz, isFront] of wheelPositions) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.44, wz);
      const w = this.createWheel(0.44, 0.34);
      pivot.add(w);
      this.chassis.add(pivot);
      this.wheelMeshes.push(w);
      if (isFront) this.frontWheelPivots.push(pivot);
    }
  }

  update(
    dt: number,
    input: VehicleInput | null,
    colliders: ColliderBox[],
    otherVehicles: ArcadeVehicle[],
    worldHalfSize: number
  ) {
    if (input) {
      if (input.throttle > 0.05) {
        this.speed += this.accel * input.throttle * dt;
      } else if (input.brake > 0.05) {
        if (this.speed > 0.6) {
          this.speed -= this.accel * 1.9 * input.brake * dt;
        } else {
          this.speed -= this.accel * 0.75 * input.brake * dt;
        }
      } else {
        // Gentle automatic roll deceleration (easy for kids!)
        const drag = 6.5 * dt;
        if (Math.abs(this.speed) <= drag) this.speed = 0;
        else this.speed -= Math.sign(this.speed) * drag;
      }

      this.speed = Math.max(-this.maxReverse, Math.min(this.maxSpeed, this.speed));

      // Smooth steering
      const targetSteer = -input.steer * 0.52;
      this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 10);

      // Turn when moving (with forgiving low-speed turn assist)
      if (Math.abs(this.speed) > 0.15) {
        const dir = this.speed >= 0 ? 1 : -1;
        const speedFactor = Math.min(1, Math.abs(this.speed) / 4.0);
        this.heading += this.steerAngle * this.turnRate * speedFactor * dir * dt;
      }
    } else {
      // Parked vehicle coasts smoothly to stop
      const drag = 10 * dt;
      if (Math.abs(this.speed) <= drag) this.speed = 0;
      else this.speed -= Math.sign(this.speed) * drag;
      this.steerAngle *= 0.85;
    }

    // Move along heading
    if (Math.abs(this.speed) > 0.01) {
      const nextX = this.position.x + Math.sin(this.heading) * this.speed * dt;
      const nextZ = this.position.z + Math.cos(this.heading) * this.speed * dt;

      const resolved = resolveCircleAABBs(nextX, nextZ, this.collisionRadius, colliders, worldHalfSize - 2.5);
      this.position.x = resolved.x;
      this.position.z = resolved.z;

      if (resolved.hit) {
        this.speed *= 0.35; // Soft bump, never harsh or stuck
      }

      // Soft separation from other vehicles
      for (const other of otherVehicles) {
        if (other === this) continue;
        const dx = this.position.x - other.position.x;
        const dz = this.position.z - other.position.z;
        const minDist = this.collisionRadius + other.collisionRadius;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const push = minDist - dist;
          this.position.x += (dx / dist) * push;
          this.position.z += (dz / dist) * push;
          this.speed *= 0.5;
        }
      }
    }

    // Animate wheels & playful motorbike bank / car suspension lean
    const wheelSpin = (this.speed * dt) / 0.42;
    for (const w of this.wheelMeshes) {
      w.rotation.x += wheelSpin;
    }
    for (const p of this.frontWheelPivots) {
      p.rotation.y = this.steerAngle * 0.85;
    }

    if (this.kind === 'motorbike') {
      // Stabilized motorbike: leans playfully into turns (max 16 deg), NEVER tips over!
      const speedRatio = Math.min(1, Math.abs(this.speed) / this.maxSpeed);
      const targetLean = -this.steerAngle * 0.55 * speedRatio;
      this.chassis.rotation.z += (targetLean - this.chassis.rotation.z) * Math.min(1, dt * 8);
    } else {
      // Subtle toy-car body roll
      const speedRatio = Math.min(1, Math.abs(this.speed) / this.maxSpeed);
      const targetRoll = this.steerAngle * 0.14 * speedRatio;
      this.chassis.rotation.z += (targetRoll - this.chassis.rotation.z) * Math.min(1, dt * 8);
    }

    this.syncTransform();
  }

  getExitPosition(): THREE.Vector3 {
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);
    return new THREE.Vector3(
      this.position.x + rightX * this.exitOffsetX,
      0.08,
      this.position.z + rightZ * this.exitOffsetX
    );
  }

  setBakedAO(baked: boolean) {
    if (this.contactShadow) this.contactShadow.visible = baked;
  }

  setNightMode(isNight: boolean) {
    for (const m of this.headlightMats) m.emissiveIntensity = isNight ? 1.9 : 0.65;
    for (const m of this.taillightMats) m.emissiveIntensity = isNight ? 1.7 : 0.6;
    for (const m of this.roofSignMats) m.emissiveIntensity = isNight ? 1.0 : 0.12;
    if (this.headlightBeams) this.headlightBeams.visible = isNight;
  }

  syncTransform() {
    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.heading, 0);
  }
}
