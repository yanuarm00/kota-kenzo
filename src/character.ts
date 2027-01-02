import * as THREE from 'three';
import { createContactShadowMaterial } from './ao';
import { applyGroundedGait, type GaitRig } from './gait';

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
    ctx.strokeStyle = 'rgba(120, 75, 48, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(ex, 252, 16, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    ctx.fillStyle = '#f7f3ee';
    ctx.beginPath();
    ctx.ellipse(ex, 252, 15, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#3b2418';
    ctx.beginPath();
    ctx.arc(ex, 252, 7.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#140c08';
    ctx.beginPath();
    ctx.arc(ex, 252, 4.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2.6, 249, 2.2, 0, Math.PI * 2);
    ctx.fill();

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

  // Gentle natural smile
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

const TWO_PI = Math.PI * 2;
const LEG_LENGTH = 0.535;
const STEP_HALF_WALK = 0.30; // stride = 1.20m
const STEP_HALF_RUN = 0.44;  // stride = 1.76m (+ slight aerial gain -> effective ~2.25m)

export class RealisticKidPlayer {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  private upperBody = new THREE.Group();
  private headGroup = new THREE.Group();
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private leftForearm: THREE.Group;
  private rightForearm: THREE.Group;
  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;
  private leftShin: THREE.Group;
  private rightShin: THREE.Group;
  private leftFoot: THREE.Group;
  private rightFoot: THREE.Group;
  private contactShadow: THREE.Mesh;
  private gaitRig: GaitRig;

  position = new THREE.Vector3(64, 0.04, 18);
  heading = -1.85;
  vy = 0;
  onGround = true;
  readonly radius = 0.42;

  private stridePhase = 0;
  private lastStepHalfIdx = 0;
  private moveBlend = 0;
  private runBlend = 0;
  private idleTime = 0;
  private landSquash = 0;
  private ridingMotorbike = false;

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

    // Soft feathered contact shadow above wet road plane
    this.contactShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 20),
      createContactShadowMaterial(0.45)
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.026;
    this.contactShadow.renderOrder = 3;
    this.root.add(this.contactShadow);

    // Denim pelvis/hips section (directly on body)
    const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.116, 0.116, 0.12, 14), denimMat);
    hips.scale.set(1.06, 1, 0.74);
    hips.position.y = 0.57;
    hips.castShadow = true;
    this.body.add(hips);

    // Upper body pivot at waist (y = 0.56) for natural counter-twist & run lean
    this.upperBody.position.set(0, 0.56, 0);
    this.body.add(this.upperBody);

    const torsoPts = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.125, 0.02),
      new THREE.Vector2(0.132, 0.12),
      new THREE.Vector2(0.122, 0.22),
      new THREE.Vector2(0.138, 0.34),
      new THREE.Vector2(0.145, 0.42),
      new THREE.Vector2(0.095, 0.46),
      new THREE.Vector2(0.048, 0.47),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 16);
    torsoGeo.scale(1.06, 1.0, 0.74);
    const torso = new THREE.Mesh(torsoGeo, shirtMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.upperBody.add(torso);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.012, 8, 16), collarMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.465;
    this.upperBody.add(collar);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.046, 0.08, 12), skinMat);
    neck.position.y = 0.495;
    neck.castShadow = true;
    this.upperBody.add(neck);

    this.headGroup.position.set(0, 0.605, 0.008);
    const headGeo = new THREE.SphereGeometry(0.102, 22, 18);
    headGeo.scale(0.94, 1.08, 0.98);
    const headMesh = new THREE.Mesh(headGeo, faceMat);
    headMesh.rotation.y = -Math.PI / 2;
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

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

    const hairMain = new THREE.Mesh(
      new THREE.SphereGeometry(0.108, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairMain.scale.set(0.98, 1.08, 1.04);
    hairMain.position.set(0, 0.016, -0.012);
    hairMain.rotation.x = -0.26;
    hairMain.castShadow = true;
    this.headGroup.add(hairMain);

    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.096, 14, 12), hairMat);
    hairBack.scale.set(0.95, 0.92, 0.75);
    hairBack.position.set(0, 0.004, -0.036);
    this.headGroup.add(hairBack);

    const bangs = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.075, 6, 10), hairMat);
    bangs.rotation.z = Math.PI / 2 - 0.16;
    bangs.position.set(0.012, 0.078, 0.068);
    this.headGroup.add(bangs);

    for (const sx of [-1, 1]) {
      const sideLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.048, 5, 8), hairMat);
      sideLock.position.set(sx * 0.088, 0.028, 0.008);
      this.headGroup.add(sideLock);
    }
    this.upperBody.add(this.headGroup);

    const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.13, 6, 12), packMat);
    pack.scale.set(1.18, 1.0, 0.65);
    pack.position.set(0, 0.24, -0.132);
    pack.castShadow = true;
    this.upperBody.add(pack);
    const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.095, 0.035), strapMat);
    packPocket.position.set(0, 0.18, -0.184);
    this.upperBody.add(packPocket);

    for (const sx of [-0.078, 0.078]) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.010, 6, 14, Math.PI), strapMat);
      strap.rotation.y = Math.PI / 2;
      strap.position.set(sx, 0.34, -0.055);
      this.upperBody.add(strap);
    }

    const lArm = this.buildArm(-1, shirtMat, skinMat);
    this.leftArm = lArm.upper;
    this.leftForearm = lArm.lower;
    this.leftArm.position.set(-0.158, 0.40, 0);
    this.upperBody.add(this.leftArm);

    const rArm = this.buildArm(1, shirtMat, skinMat);
    this.rightArm = rArm.upper;
    this.rightForearm = rArm.lower;
    this.rightArm.position.set(0.158, 0.40, 0);
    this.upperBody.add(this.rightArm);

    const lLeg = this.buildLeg(denimMat, shoeMat, soleMat);
    this.leftLeg = lLeg.upper;
    this.leftShin = lLeg.lower;
    this.leftFoot = lLeg.foot;
    this.leftLeg.position.set(-0.072, 0.54, 0);
    this.body.add(this.leftLeg);

    const rLeg = this.buildLeg(denimMat, shoeMat, soleMat);
    this.rightLeg = rLeg.upper;
    this.rightShin = rLeg.lower;
    this.rightFoot = rLeg.foot;
    this.rightLeg.position.set(0.072, 0.54, 0);
    this.body.add(this.rightLeg);

    this.gaitRig = {
      body: this.body,
      upperBody: this.upperBody,
      head: this.headGroup,
      leftArm: this.leftArm,
      rightArm: this.rightArm,
      leftForearm: this.leftForearm,
      rightForearm: this.rightForearm,
      leftLeg: this.leftLeg,
      rightLeg: this.rightLeg,
      leftShin: this.leftShin,
      rightShin: this.rightShin,
      leftFoot: this.leftFoot,
      rightFoot: this.rightFoot,
      legLength: LEG_LENGTH,
    };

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
  ): { upper: THREE.Group; lower: THREE.Group; foot: THREE.Group } {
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

    // Articulated ankle pivot for realistic heel-strike / mid-stance / toe-off
    const foot = new THREE.Group();
    foot.position.set(0, -0.23, 0);

    const shoeUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.075, 6, 10), shoeMat);
    shoeUpper.rotation.x = Math.PI / 2;
    shoeUpper.scale.set(1.0, 1.0, 0.78);
    shoeUpper.position.set(0, -0.015, 0.035);
    shoeUpper.castShadow = true;
    foot.add(shoeUpper);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.024, 0.165), soleMat);
    sole.position.set(0, -0.038, 0.032);
    foot.add(sole);

    lower.add(foot);
    upper.add(lower);
    return { upper, lower, foot };
  }

  getStridePhase(): number {
    return this.stridePhase;
  }

  setRidingMotorbikePose(active: boolean) {
    this.ridingMotorbike = active;
    this.contactShadow.visible = !active;
    this.upperBody.rotation.set(active ? 0.6 : 0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.body.position.y = 0;
    // Sport riding: chest low, eyes on the road
    this.headGroup.rotation.set(active ? -0.5 : 0, 0, 0);
    this.leftFoot.rotation.set(0, 0, 0);
    this.rightFoot.rotation.set(0, 0, 0);
    if (active) {
      this.leftLeg.rotation.set(-1.15, 0, -0.3);
      this.rightLeg.rotation.set(-1.15, 0, 0.3);
      this.leftShin.rotation.x = 1.65;
      this.rightShin.rotation.x = 1.65;
      this.leftFoot.rotation.x = -0.3;
      this.rightFoot.rotation.x = -0.3;
      this.leftArm.rotation.set(-1.25, 0, -0.18);
      this.rightArm.rotation.set(-1.25, 0, 0.18);
      this.leftForearm.rotation.x = -0.4;
      this.rightForearm.rotation.x = -0.4;
    } else {
      this.leftLeg.rotation.set(0, 0, 0);
      this.rightLeg.rotation.set(0, 0, 0);
      this.leftShin.rotation.x = 0;
      this.rightShin.rotation.x = 0;
      this.leftArm.rotation.set(0, 0, -0.05);
      this.rightArm.rotation.set(0, 0, 0.05);
      this.leftForearm.rotation.x = -0.14;
      this.rightForearm.rotation.x = -0.14;
      this.moveBlend = 0;
      this.runBlend = 0;
      this.landSquash = 0;
    }
  }

  update(
    dt: number,
    moveX: number,
    moveZ: number,
    running: boolean,
    jumpPressed: boolean,
    resolveCircle: (x: number, z: number, radius: number) => { x: number; z: number },
    onJump?: () => void,
    onFootstep?: (running: boolean) => void
  ) {
    if (this.ridingMotorbike) return;

    this.idleTime += dt;
    const prevX = this.position.x;
    const prevZ = this.position.z;
    const mag = Math.hypot(moveX, moveZ);
    const speed = running ? 8.0 : 3.8;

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
    }

    // Actual post-collision horizontal distance moved -> zero foot sliding!
    const movedDist = Math.hypot(this.position.x - prevX, this.position.z - prevZ);
    const actualSpeed = dt > 1e-4 ? movedDist / dt : 0;

    const targetMoveBlend = actualSpeed > 0.25 ? Math.min(1, actualSpeed / 2.6) : 0;
    const targetRunBlend = running && actualSpeed > 4.2 ? Math.min(1, (actualSpeed - 3.8) / 3.2) : 0;
    this.moveBlend += (targetMoveBlend - this.moveBlend) * (1 - Math.exp(-10 * dt));
    this.runBlend += (targetRunBlend - this.runBlend) * (1 - Math.exp(-8 * dt));

    const strideLength = THREE.MathUtils.lerp(4 * STEP_HALF_WALK, 4 * STEP_HALF_RUN + 0.45, this.runBlend);
    const stepHalf = THREE.MathUtils.lerp(STEP_HALF_WALK, STEP_HALF_RUN, this.runBlend);

    const wasOnGround = this.onGround;
    if (jumpPressed && this.onGround) {
      this.vy = 8.4;
      this.onGround = false;
      onJump?.();
    }
    this.vy -= 24 * dt;
    this.position.y += this.vy * dt;

    const groundY = 0.04;
    if (this.position.y <= groundY) {
      if (!wasOnGround && this.vy < -3.0) {
        this.landSquash = Math.min(1, Math.abs(this.vy) / 10.0);
        onFootstep?.(true);
      }
      this.position.y = groundY;
      this.vy = 0;
      this.onGround = true;
    }
    this.landSquash *= Math.exp(-12 * dt);

    if (this.onGround && movedDist > 1e-4) {
      this.stridePhase += (movedDist / strideLength) * TWO_PI;
      const halfIdx = Math.floor(this.stridePhase / Math.PI);
      if (halfIdx !== this.lastStepHalfIdx) {
        this.lastStepHalfIdx = halfIdx;
        if (this.moveBlend > 0.35) onFootstep?.(this.runBlend > 0.45);
      }
    }

    if (!this.onGround) {
      this.body.rotation.set(0, 0, 0);
      this.body.position.y = 0;
      this.upperBody.rotation.set(0.08, 0, 0);
      this.headGroup.rotation.set(-0.08, 0, 0);
      this.leftArm.rotation.set(-1.55, 0, -0.18);
      this.rightArm.rotation.set(-1.55, 0, 0.18);
      this.leftForearm.rotation.x = -0.45;
      this.rightForearm.rotation.x = -0.45;
      this.leftLeg.rotation.x = 0.28;
      this.rightLeg.rotation.x = -0.34;
      this.leftShin.rotation.x = 0.48;
      this.rightShin.rotation.x = 0.48;
      this.leftFoot.rotation.x = 0.18;
      this.rightFoot.rotation.x = 0.18;
    } else {
      applyGroundedGait(this.gaitRig, {
        phase: this.stridePhase,
        moveBlend: this.moveBlend,
        runBlend: this.runBlend,
        idleTime: this.idleTime,
        landSquash: this.landSquash,
        stepHalf,
      });
    }

    this.syncTransform();
  }

  syncTransform() {
    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.heading, 0);
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % TWO_PI) - Math.PI;
  if (diff < -Math.PI) diff += TWO_PI;
  return a + diff * t;
}

