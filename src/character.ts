import * as THREE from 'three';
import { createContactShadowMaterial } from './ao';

function createKidFaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#e8ba93';
  ctx.fillRect(0, 0, 256, 256);

  const cheekL = ctx.createRadialGradient(94, 152, 4, 94, 152, 20);
  cheekL.addColorStop(0, 'rgba(235, 118, 108, 0.36)');
  cheekL.addColorStop(1, 'rgba(235, 118, 108, 0)');
  ctx.fillStyle = cheekL;
  ctx.fillRect(55, 125, 60, 60);

  const cheekR = ctx.createRadialGradient(162, 152, 4, 162, 152, 20);
  cheekR.addColorStop(0, 'rgba(235, 118, 108, 0.36)');
  cheekR.addColorStop(1, 'rgba(235, 118, 108, 0)');
  ctx.fillStyle = cheekR;
  ctx.fillRect(142, 125, 60, 60);

  ctx.strokeStyle = '#33221a';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(94, 108);
  ctx.quadraticCurveTo(106, 102, 118, 108);
  ctx.moveTo(138, 108);
  ctx.quadraticCurveTo(150, 102, 162, 108);
  ctx.stroke();

  for (const ex of [106, 150]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, 128, 13, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#2d1c14';
    ctx.beginPath();
    ctx.arc(ex, 128, 8.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#120b08';
    ctx.beginPath();
    ctx.arc(ex, 128, 4.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 3, 124, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(165, 108, 72, 0.38)';
  ctx.beginPath();
  ctx.ellipse(128, 146, 6, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#7a3b2e';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(128, 158, 18, 0.16 * Math.PI, 0.84 * Math.PI);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class RealisticKidPlayer {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;
  private contactShadow: THREE.Mesh;

  // Spawn near Tugu Pahlawan on Jalan Pahlawan east promenade
  position = new THREE.Vector3(64, 0.04, 18);
  heading = -1.85;
  vy = 0;
  onGround = true;
  private animPhase = 0;
  private radius = 0.42;

  constructor() {
    this.root.add(this.body);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe8ba93, roughness: 0.62, metalness: 0.0 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x241913, roughness: 0.78, metalness: 0.02 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xea6a2a, roughness: 0.72, metalness: 0.0 });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.75 });
    const denimMat = new THREE.MeshStandardMaterial({ color: 0x2b4d78, roughness: 0.84, metalness: 0.02 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xd6342c, roughness: 0.55 });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.7 });
    const packMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.65 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.75 });

    this.leftLeg = this.makeLeg(denimMat, skinMat, shoeMat, soleMat);
    this.leftLeg.position.set(-0.11, 0.68, 0);
    this.rightLeg = this.makeLeg(denimMat, skinMat, shoeMat, soleMat);
    this.rightLeg.position.set(0.11, 0.68, 0);
    this.body.add(this.leftLeg, this.rightLeg);

    const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.155, 0.08, 6, 12), denimMat);
    hips.scale.set(1.15, 0.85, 0.82);
    hips.position.set(0, 0.70, 0);
    hips.castShadow = true;
    this.body.add(hips);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.25, 8, 14), shirtMat);
    torso.scale.set(1.12, 1.0, 0.76);
    torso.position.set(0, 0.96, 0);
    torso.castShadow = true;
    this.body.add(torso);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 8, 16), collarMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 1.15, 0);
    this.body.add(collar);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.09, 10), skinMat);
    neck.position.set(0, 1.19, 0);
    this.body.add(neck);

    const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.16, 6, 12), packMat);
    pack.scale.set(1.1, 1.05, 0.58);
    pack.position.set(0, 0.96, -0.17);
    pack.castShadow = true;
    this.body.add(pack);
    for (const sx of [-0.11, 0.11]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.28, 0.16), strapMat);
      strap.position.set(sx, 0.99, -0.02);
      this.body.add(strap);
    }

    this.leftArm = this.makeArm(shirtMat, skinMat, -1);
    this.leftArm.position.set(-0.195, 1.09, 0);
    this.rightArm = this.makeArm(shirtMat, skinMat, 1);
    this.rightArm.position.set(0.195, 1.09, 0);
    this.body.add(this.leftArm, this.rightArm);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.35, 0);

    const faceMat = new THREE.MeshStandardMaterial({
      map: createKidFaceTexture(),
      roughness: 0.6,
      metalness: 0.0,
    });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 20, 16), faceMat);
    head.scale.set(0.95, 1.04, 0.98);
    head.rotation.y = -Math.PI / 2;
    head.castShadow = true;
    headGroup.add(head);

    for (const ex of [-0.155, 0.155]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), skinMat);
      ear.scale.set(0.6, 1.1, 0.85);
      ear.position.set(ex, -0.01, -0.01);
      headGroup.add(ear);
    }

    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.172, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    hairBack.scale.set(0.97, 1.03, 1.02);
    hairBack.rotation.x = -0.35;
    hairBack.position.set(0, 0.015, -0.015);
    hairBack.castShadow = true;
    headGroup.add(hairBack);

    const hairFringe = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.11, 6, 10), hairMat);
    hairFringe.rotation.z = Math.PI / 2 + 0.15;
    hairFringe.position.set(0.01, 0.135, 0.095);
    hairFringe.scale.set(0.85, 0.55, 0.65);
    headGroup.add(hairFringe);

    const capCrown = new THREE.Mesh(new THREE.SphereGeometry(0.176, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), shoeMat);
    capCrown.position.set(0, 0.092, -0.01);
    capCrown.scale.set(1.06, 0.85, 1.06);
    capCrown.rotation.x = -0.18;
    headGroup.add(capCrown);

    const capVisor = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.155, 0.022, 14, 1, false, -0.9, 1.8), packMat);
    capVisor.position.set(0, 0.118, 0.112);
    capVisor.rotation.x = 0.15;
    headGroup.add(capVisor);

    this.body.add(headGroup);

    const shGeo = new THREE.CircleGeometry(0.42, 18);
    shGeo.rotateX(-Math.PI / 2);
    this.contactShadow = new THREE.Mesh(shGeo, createContactShadowMaterial(0.36));
    this.contactShadow.position.y = 0.02;
    this.root.add(this.contactShadow);

    this.syncTransform();
  }

  private makeLeg(
    denimMat: THREE.Material,
    skinMat: THREE.Material,
    shoeMat: THREE.Material,
    soleMat: THREE.Material
  ): THREE.Group {
    const g = new THREE.Group();
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 6, 10), denimMat);
    thigh.position.y = -0.16;
    thigh.castShadow = true;
    g.add(thigh);

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.22, 6, 10), denimMat);
    calf.position.y = -0.44;
    calf.castShadow = true;
    g.add(calf);

    const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 8), skinMat);
    ankle.position.y = -0.57;
    g.add(ankle);

    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.09, 6, 10), shoeMat);
    shoe.rotation.x = Math.PI / 2;
    shoe.position.set(0, -0.625, 0.038);
    shoe.castShadow = true;
    g.add(shoe);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.028, 0.21), soleMat);
    sole.position.set(0, -0.665, 0.035);
    g.add(sole);

    return g;
  }

  private makeArm(shirtMat: THREE.Material, skinMat: THREE.Material, side: number): THREE.Group {
    const g = new THREE.Group();
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.11, 6, 10), shirtMat);
    sleeve.position.set(side * 0.02, -0.07, 0);
    sleeve.rotation.z = side * 0.16;
    sleeve.castShadow = true;
    g.add(sleeve);

    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.043, 0.25, 6, 10), skinMat);
    arm.position.set(side * 0.035, -0.26, 0.01);
    arm.castShadow = true;
    g.add(arm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), skinMat);
    hand.position.set(side * 0.035, -0.43, 0.02);
    g.add(hand);

    return g;
  }

  setRidingMotorbikePose(active: boolean) {
    this.contactShadow.visible = !active;
    if (active) {
      this.leftLeg.rotation.x = -0.85;
      this.rightLeg.rotation.x = -0.85;
      this.leftArm.rotation.x = -1.0;
      this.rightArm.rotation.x = -1.0;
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
    resolveCircle: (x: number, z: number, radius: number) => { x: number; z: number },
    onJump?: () => void
  ) {
    const mag = Math.hypot(moveX, moveZ);
    const speed = running ? 11.5 : 6.2;

    if (mag > 0.08) {
      const nx = moveX / Math.max(1, mag);
      const nz = moveZ / Math.max(1, mag);
      const nextX = this.position.x + nx * speed * dt;
      const nextZ = this.position.z + nz * speed * dt;

      const resolved = resolveCircle(nextX, nextZ, this.radius);
      this.position.x = resolved.x;
      this.position.z = resolved.z;

      const targetHeading = Math.atan2(nx, nz);
      this.heading = lerpAngle(this.heading, targetHeading, Math.min(1, dt * 12));
      this.animPhase += dt * (running ? 13.5 : 9.2) * Math.min(1, mag);
    } else {
      this.animPhase = 0;
    }

    if (jumpPressed && this.onGround) {
      this.vy = 8.8;
      this.onGround = false;
      onJump?.();
    }
    this.vy -= 24 * dt;
    this.position.y += this.vy * dt;

    const groundY = 0.04;
    if (this.position.y <= groundY) {
      this.position.y = groundY;
      this.vy = 0;
      this.onGround = true;
    }

    if (!this.onGround) {
      this.leftArm.rotation.x = -2.1;
      this.rightArm.rotation.x = -2.1;
      this.leftLeg.rotation.x = 0.35;
      this.rightLeg.rotation.x = -0.35;
    } else if (mag > 0.08) {
      const swing = Math.sin(this.animPhase) * (running ? 0.85 : 0.58);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.78;
      this.rightArm.rotation.x = swing * 0.78;
      this.body.position.y = Math.abs(Math.sin(this.animPhase)) * 0.06;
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

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
