import * as THREE from 'three';
import { COLORS, createFaceMaterial, plasticMat } from './palette';
import type { ColliderBox } from './world';

export class BlockyPlayer {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;

  position = new THREE.Vector3(0, 0.08, 3.5);
  heading = Math.PI; // Facing -Z (towards the central intersection & vehicles)
  vy = 0;
  onGround = true;
  private animPhase = 0;
  private radius = 0.5;

  constructor() {
    this.root.add(this.body);

    // Legs (blue toy-block pants)
    this.leftLeg = this.makeLimb(0.34, 0.72, 0.36, COLORS.blueBlock, COLORS.darkWheel);
    this.leftLeg.position.set(-0.2, 0.72, 0);
    this.rightLeg = this.makeLimb(0.34, 0.72, 0.36, COLORS.blueBlock, COLORS.darkWheel);
    this.rightLeg.position.set(0.2, 0.72, 0);
    this.body.add(this.leftLeg, this.rightLeg);

    // Torso (bright orange shirt #F47A1F from concept board)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.86, 0.46), plasticMat(COLORS.orangeShirt));
    torso.position.set(0, 1.15, 0);
    torso.castShadow = true;
    this.body.add(torso);

    // Backpack (cheerful yellow toy block)
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.24), plasticMat(COLORS.yellowRoof));
    pack.position.set(0, 1.16, -0.32);
    pack.castShadow = true;
    this.body.add(pack);

    // Arms (orange sleeves + skin hands)
    this.leftArm = this.makeLimb(0.26, 0.72, 0.28, COLORS.orangeShirt, COLORS.skin);
    this.leftArm.position.set(-0.56, 1.5, 0);
    this.rightArm = this.makeLimb(0.26, 0.72, 0.28, COLORS.orangeShirt, COLORS.skin);
    this.rightArm.position.set(0.56, 1.5, 0);
    this.body.add(this.leftArm, this.rightArm);

    // Head (smiling face on +Z front)
    const skinMat = plasticMat(COLORS.skin);
    const faceMat = createFaceMaterial();
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.76, 0.76), [
      skinMat,
      skinMat,
      skinMat,
      skinMat,
      faceMat, // +Z front
      skinMat,
    ]);
    head.position.set(0, 1.98, 0);
    head.castShadow = true;
    this.body.add(head);

    // Red toy-block cap
    const capTop = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.26, 0.82), plasticMat(COLORS.redBlock));
    capTop.position.set(0, 2.42, 0);
    capTop.castShadow = true;
    this.body.add(capTop);

    const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.1, 0.36), plasticMat(COLORS.yellowRoof));
    capBrim.position.set(0, 2.32, 0.48);
    this.body.add(capBrim);

    this.syncTransform();
  }

  private makeLimb(w: number, h: number, d: number, topCol: number, botCol: number): THREE.Group {
    const pivot = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.75, d), plasticMat(topCol));
    upper.position.y = -h * 0.375;
    upper.castShadow = true;
    pivot.add(upper);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, h * 0.28, d * 1.04), plasticMat(botCol));
    lower.position.y = -h * 0.86;
    lower.castShadow = true;
    pivot.add(lower);
    return pivot;
  }

  setRidingMotorbikePose(active: boolean) {
    if (active) {
      this.leftLeg.rotation.x = -0.9;
      this.rightLeg.rotation.x = -0.9;
      this.leftArm.rotation.x = -1.05;
      this.rightArm.rotation.x = -1.05;
      this.body.position.y = 0;
    } else {
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
      this.leftArm.rotation.x = 0;
      this.rightArm.rotation.x = 0;
    }
  }

  update(
    dt: number,
    moveX: number,
    moveZ: number,
    running: boolean,
    jumpPressed: boolean,
    colliders: ColliderBox[],
    worldHalfSize: number,
    onJump?: () => void
  ) {
    const mag = Math.hypot(moveX, moveZ);
    const speed = running ? 11.2 : 6.6;

    if (mag > 0.08) {
      const nx = moveX / Math.max(1, mag);
      const nz = moveZ / Math.max(1, mag);
      const nextX = this.position.x + nx * speed * dt;
      const nextZ = this.position.z + nz * speed * dt;

      const resolved = resolveCircleAABBs(nextX, nextZ, this.radius, colliders, worldHalfSize - 2);
      this.position.x = resolved.x;
      this.position.z = resolved.z;

      // Smoothly turn character toward movement direction
      const targetHeading = Math.atan2(nx, nz);
      this.heading = lerpAngle(this.heading, targetHeading, Math.min(1, dt * 12));

      this.animPhase += dt * (running ? 14 : 9.5) * Math.min(1, mag);
    } else {
      this.animPhase = 0;
    }

    // Jump & Gravity
    if (jumpPressed && this.onGround) {
      this.vy = 9.4;
      this.onGround = false;
      onJump?.();
    }
    this.vy -= 25 * dt;
    this.position.y += this.vy * dt;

    const groundY = 0.08;
    if (this.position.y <= groundY) {
      this.position.y = groundY;
      this.vy = 0;
      this.onGround = true;
    }

    // Limb animation
    if (!this.onGround) {
      this.leftArm.rotation.x = -2.3;
      this.rightArm.rotation.x = -2.3;
      this.leftLeg.rotation.x = 0.35;
      this.rightLeg.rotation.x = -0.35;
    } else if (mag > 0.08) {
      const swing = Math.sin(this.animPhase) * (running ? 0.95 : 0.65);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.85;
      this.rightArm.rotation.x = swing * 0.85;
      this.body.position.y = Math.abs(Math.sin(this.animPhase)) * 0.1;
    } else {
      this.leftLeg.rotation.x *= 0.8;
      this.rightLeg.rotation.x *= 0.8;
      this.leftArm.rotation.x *= 0.8;
      this.rightArm.rotation.x *= 0.8;
      this.body.position.y = 0;
    }

    this.syncTransform();
  }

  syncTransform() {
    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.heading, 0);
  }
}

export function resolveCircleAABBs(
  x: number,
  z: number,
  radius: number,
  colliders: ColliderBox[],
  limit: number
): { x: number; z: number; hit: boolean } {
  let rx = Math.max(-limit, Math.min(limit, x));
  let rz = Math.max(-limit, Math.min(limit, z));
  let hit = rx !== x || rz !== z;

  for (const box of colliders) {
    const closestX = Math.max(box.minX, Math.min(rx, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(rz, box.maxZ));
    const dx = rx - closestX;
    const dz = rz - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      hit = true;
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
      } else {
        // Inside box: push out along nearest edge
        const dLeft = Math.abs(rx - box.minX);
        const dRight = Math.abs(box.maxX - rx);
        const dTop = Math.abs(rz - box.minZ);
        const dBot = Math.abs(box.maxZ - rz);
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dLeft) rx = box.minX - radius;
        else if (m === dRight) rx = box.maxX + radius;
        else if (m === dTop) rz = box.minZ - radius;
        else rz = box.maxZ + radius;
      }
    }
  }
  return { x: rx, z: rz, hit };
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
