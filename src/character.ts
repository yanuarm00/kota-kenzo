import * as THREE from 'three';
import { createContactShadowMaterial } from './ao';

function createRealisticBoyFaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Warm Southeast Asian natural skin tone with subtle shading
  const skinGrad = ctx.createLinearGradient(0, 80, 0, 440);
  skinGrad.addColorStop(0, '#dfb088');
  skinGrad.addColorStop(0.55, '#e6b891');
  skinGrad.addColorStop(1, '#d39f77');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Very subtle warm cheek tone (realistic, not clown blush)
  for (const cx of [205, 307]) {
    const ch = ctx.createRadialGradient(cx, 290, 4, cx, 290, 32);
    ch.addColorStop(0, 'rgba(218, 128, 108, 0.22)');
    ch.addColorStop(1, 'rgba(218, 128, 108, 0)');
    ctx.fillStyle = ch;
    ctx.fillRect(cx - 36, 254, 72, 72);
  }

  // Natural subtle eyebrows
  ctx.strokeStyle = '#332219';
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(194, 224);
  ctx.quadraticCurveTo(214, 217, 232, 223);
  ctx.moveTo(280, 223);
  ctx.quadraticCurveTo(298, 217, 318, 224);
  ctx.stroke();

  // Natural-proportioned eyes (smaller, subtle, friendly, NOT cartoon)
  for (const ex of [214, 298]) {
    // Subtle upper eyelid crease
    ctx.strokeStyle = 'rgba(120, 75, 48, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(ex, 252, 16, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    // Sclera (soft off-white)
    ctx.fillStyle = '#f7f3ee';
    ctx.beginPath();
    ctx.ellipse(ex, 252, 15, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark brown iris
    ctx.fillStyle = '#3b2418';
    ctx.beginPath();
    ctx.arc(ex, 252, 7.6, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#140c08';
    ctx.beginPath();
    ctx.arc(ex, 252, 4.0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle specular catchlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2.6, 249, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Upper lash line
    ctx.strokeStyle = '#241610';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(ex, 251, 15.5, 9.5, 0, Math.PI * 1.06, Math.PI * 1.94);
    ctx.stroke();
  }

  // Subtle nose bridge & nostril shadow
  ctx.fillStyle = 'rgba(155, 102, 68, 0.28)';
  ctx.beginPath();
  ctx.ellipse(256, 286, 8, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gentle natural smile (subtle lips, not wide cartoon arc)
  ctx.strokeStyle = '#995544';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(234, 316);
  ctx.quadraticCurveTo(256, 330, 278, 316);
  ctx.stroke();
  ctx.fillStyle = 'rgba(195, 118, 104, 0.32)';
  ctx.beginPath();
  ctx.ellipse(256, 323, 18, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class RealisticKidPlayer {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  private headGroup = new THREE.Group();
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private leftForearm: THREE.Group;
  private rightForearm: THREE.Group;
  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;
  private leftShin: THREE.Group;
  private rightShin: THREE.Group;
  private contactShadow: THREE.Mesh;

  position = new THREE.Vector3(64, 0.04, 18);
  heading = -1.85;
  vy = 0;
  onGround = true;
  readonly radius = 0.42;
  private animPhase = 0;

  constructor() {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe3b48c, roughness: 0.62, metalness: 0.02 });
    const faceMat = new THREE.MeshStandardMaterial({
      map: createRealisticBoyFaceTexture(),
      roughness: 0.58,
      metalness: 0.02,
    });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x221914, roughness: 0.78, metalness: 0.04 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xd95836, roughness: 0.80 });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xf4efe8, roughness: 0.75 });
    const denimMat = new THREE.MeshStandardMaterial({ color: 0x2b4263, roughness: 0.86 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xc9352b, roughness: 0.62 });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0xf0eee8, roughness: 0.80 });
    const packMat = new THREE.MeshStandardMaterial({ color: 0xe0a228, roughness: 0.76 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x3b3d42, roughness: 0.82 });

    // Contact shadow
    this.contactShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 20),
      createContactShadowMaterial()
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.015;
    this.root.add(this.contactShadow);

    // Sculpted LatheGeometry torso (~6-year-old boy, total height ~1.28m)
    // Hip y=0.60 .. Shoulder y=1.00
    const torsoPts = [
      new THREE.Vector2(0.01, 0.56),
      new THREE.Vector2(0.125, 0.58),
      new THREE.Vector2(0.132, 0.68),
      new THREE.Vector2(0.122, 0.78),
      new THREE.Vector2(0.138, 0.90),
      new THREE.Vector2(0.145, 0.98),
      new THREE.Vector2(0.095, 1.02),
      new THREE.Vector2(0.048, 1.03),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 16);
    torsoGeo.scale(1.06, 1.0, 0.74);
    const torso = new THREE.Mesh(torsoGeo, shirtMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.body.add(torso);

    // Crew-neck collar trim
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.012, 8, 16), collarMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.025;
    this.body.add(collar);

    // Denim pelvis/hips section
    const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.116, 0.116, 0.12, 14), denimMat);
    hips.scale.set(1.06, 1, 0.74);
    hips.position.y = 0.57;
    hips.castShadow = true;
    this.body.add(hips);

    // Realistic neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.046, 0.08, 12), skinMat);
    neck.position.y = 1.055;
    neck.castShadow = true;
    this.body.add(neck);

    // Sculpted realistic head (~0.21m tall -> ~1:6 ratio, natural 6yo proportions)
    this.headGroup.position.set(0, 1.165, 0.008);
    const headGeo = new THREE.SphereGeometry(0.102, 22, 18);
    headGeo.scale(0.94, 1.08, 0.98);
    const headMesh = new THREE.Mesh(headGeo, faceMat);
    // Rotate sphere UV so front face (u=0.5) faces +Z
    headMesh.rotation.y = -Math.PI / 2;
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    // Subtle 3D nose bridge & ears
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.026, 8), skinMat);
    nose.rotation.x = Math.PI * 0.42;
    nose.position.set(0, -0.008, 0.102);
    this.headGroup.add(nose);

    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), skinMat);
      ear.scale.set(0.55, 1.15, 0.85);
      ear.position.set(sx * 0.094, -0.006, -0.004);
      this.headGroup.add(ear);
    }

    // Natural layered dark-brown hair mesh (back/top + sculpted sideburns + combed side-part fringe)
    const hairMain = new THREE.Mesh(
      new THREE.SphereGeometry(0.108, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairMain.scale.set(0.98, 1.08, 1.04);
    hairMain.position.set(0, 0.016, -0.012);
    hairMain.rotation.x = -0.26;
    hairMain.castShadow = true;
    this.headGroup.add(hairMain);

    // Hair back nape coverage
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.096, 14, 12), hairMat);
    hairBack.scale.set(0.95, 0.92, 0.75);
    hairBack.position.set(0, 0.004, -0.036);
    this.headGroup.add(hairBack);

    // Soft side-swept bangs above forehead (leaving eyes completely clear!)
    const bangs = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.075, 6, 10), hairMat);
    bangs.rotation.z = Math.PI / 2 - 0.16;
    bangs.position.set(0.012, 0.078, 0.068);
    this.headGroup.add(bangs);

    for (const sx of [-1, 1]) {
      const sideLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.048, 5, 8), hairMat);
      sideLock.position.set(sx * 0.088, 0.028, 0.008);
      this.headGroup.add(sideLock);
    }
    this.body.add(this.headGroup);

    // Contoured casual canvas backpack
    const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.13, 6, 12), packMat);
    pack.scale.set(1.18, 1.0, 0.65);
    pack.position.set(0, 0.80, -0.132);
    pack.castShadow = true;
    this.body.add(pack);
    const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.095, 0.035), strapMat);
    packPocket.position.set(0, 0.74, -0.184);
    this.body.add(packPocket);

    for (const sx of [-0.078, 0.078]) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.010, 6, 14, Math.PI), strapMat);
      strap.rotation.y = Math.PI / 2;
      strap.position.set(sx, 0.90, -0.055);
      this.body.add(strap);
    }

    // Articulated arms (shoulder -> upper arm -> elbow -> forearm -> hand)
    const lArm = this.buildArm(-1, shirtMat, skinMat);
    this.leftArm = lArm.upper;
    this.leftForearm = lArm.lower;
    this.leftArm.position.set(-0.158, 0.96, 0);
    this.body.add(this.leftArm);

    const rArm = this.buildArm(1, shirtMat, skinMat);
    this.rightArm = rArm.upper;
    this.rightForearm = rArm.lower;
    this.rightArm.position.set(0.158, 0.96, 0);
    this.body.add(this.rightArm);

    // Articulated legs (hip -> thigh -> knee -> shin -> sneaker)
    const lLeg = this.buildLeg(denimMat, shoeMat, soleMat);
    this.leftLeg = lLeg.upper;
    this.leftShin = lLeg.lower;
    this.leftLeg.position.set(-0.072, 0.54, 0);
    this.body.add(this.leftLeg);

    const rLeg = this.buildLeg(denimMat, shoeMat, soleMat);
    this.rightLeg = rLeg.upper;
    this.rightShin = rLeg.lower;
    this.rightLeg.position.set(0.072, 0.54, 0);
    this.body.add(this.rightLeg);

    this.root.add(this.body);
    this.syncTransform();
  }

  private buildArm(
    side: number,
    shirtMat: THREE.Material,
    skinMat: THREE.Material
  ): { upper: THREE.Group; lower: THREE.Group } {
    const upper = new THREE.Group();
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), shirtMat);
    upper.add(shoulder);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.039, 0.13, 12), shirtMat);
    sleeve.position.set(side * 0.012, -0.068, 0);
    sleeve.rotation.z = side * 0.10;
    sleeve.castShadow = true;
    upper.add(sleeve);

    const upperSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.030, 0.09, 10), skinMat);
    upperSkin.position.set(side * 0.020, -0.155, 0);
    upperSkin.castShadow = true;
    upper.add(upperSkin);

    const lower = new THREE.Group();
    lower.position.set(side * 0.022, -0.195, 0);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.145, 6, 10), skinMat);
    forearm.position.set(0, -0.088, 0.008);
    forearm.castShadow = true;
    lower.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.030, 10, 10), skinMat);
    hand.scale.set(0.85, 1.05, 1.1);
    hand.position.set(0, -0.185, 0.016);
    lower.add(hand);

    upper.add(lower);
    return { upper, lower };
  }

  private buildLeg(
    denimMat: THREE.Material,
    shoeMat: THREE.Material,
    soleMat: THREE.Material
  ): { upper: THREE.Group; lower: THREE.Group } {
    const upper = new THREE.Group();
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.049, 0.19, 6, 12), denimMat);
    thigh.position.y = -0.125;
    thigh.castShadow = true;
    upper.add(thigh);

    const lower = new THREE.Group();
    lower.position.y = -0.255;

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.041, 0.18, 6, 12), denimMat);
    shin.position.y = -0.115;
    shin.castShadow = true;
    lower.add(shin);

    // Sculpted sneaker with sole & toe cap
    const shoeUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.075, 6, 10), shoeMat);
    shoeUpper.rotation.x = Math.PI / 2;
    shoeUpper.scale.set(1.0, 1.0, 0.78);
    shoeUpper.position.set(0, -0.245, 0.035);
    shoeUpper.castShadow = true;
    lower.add(shoeUpper);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.024, 0.165), soleMat);
    sole.position.set(0, -0.268, 0.032);
    lower.add(sole);

    upper.add(lower);
    return { upper, lower };
  }

  setRidingMotorbikePose(active: boolean) {
    this.contactShadow.visible = !active;
    if (active) {
      this.leftLeg.rotation.x = -0.95;
      this.rightLeg.rotation.x = -0.95;
      this.leftShin.rotation.x = 1.05;
      this.rightShin.rotation.x = 1.05;
      this.leftArm.rotation.x = -0.82;
      this.rightArm.rotation.x = -0.82;
      this.leftForearm.rotation.x = -0.35;
      this.rightForearm.rotation.x = -0.35;
      this.body.position.y = 0;
    } else {
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
      this.leftShin.rotation.x = 0;
      this.rightShin.rotation.x = 0;
      this.leftArm.rotation.x = 0;
      this.rightArm.rotation.x = 0;
      this.leftForearm.rotation.x = -0.14;
      this.rightForearm.rotation.x = -0.14;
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
      this.leftArm.rotation.x = -1.6;
      this.rightArm.rotation.x = -1.6;
      this.leftForearm.rotation.x = -0.5;
      this.rightForearm.rotation.x = -0.5;
      this.leftLeg.rotation.x = 0.32;
      this.rightLeg.rotation.x = -0.32;
      this.leftShin.rotation.x = 0.45;
      this.rightShin.rotation.x = 0.45;
    } else if (mag > 0.08) {
      const swing = Math.sin(this.animPhase) * (running ? 0.78 : 0.52);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftShin.rotation.x = Math.max(0, -Math.cos(this.animPhase) * (running ? 0.75 : 0.45));
      this.rightShin.rotation.x = Math.max(0, Math.cos(this.animPhase) * (running ? 0.75 : 0.45));
      this.leftArm.rotation.x = -swing * 0.72;
      this.rightArm.rotation.x = swing * 0.72;
      this.leftForearm.rotation.x = -0.22 - Math.max(0, swing * 0.35);
      this.rightForearm.rotation.x = -0.22 - Math.max(0, -swing * 0.35);
      this.body.position.y = Math.abs(Math.sin(this.animPhase)) * 0.045;
    } else {
      this.leftLeg.rotation.x *= 0.82;
      this.rightLeg.rotation.x *= 0.82;
      this.leftShin.rotation.x *= 0.82;
      this.rightShin.rotation.x *= 0.82;
      this.leftArm.rotation.x *= 0.82;
      this.rightArm.rotation.x *= 0.82;
      this.leftForearm.rotation.x = -0.14;
      this.rightForearm.rotation.x = -0.14;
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
