import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createSignMaterial } from './palette';
import { buildVehicleHeadlightBeams } from './volumetrics';
import { createVehicleContactShadow } from './ao';

export type VehicleKind = 'car' | 'motorbike' | 'angkot';

export interface VehicleConfig {
  id: string;
  name: string;
  emoji: string;
  kind: VehicleKind;
  x: number;
  z: number;
  heading: number;
}

// Half width / half length of each body, used when Kenzo walks into it
const BODY_SIZE: Record<VehicleKind, { halfW: number; halfL: number }> = {
  car: { halfW: 1.0, halfL: 2.1 },
  motorbike: { halfW: 0.35, halfL: 0.95 },
  angkot: { halfW: 1.05, halfL: 2.25 },
};

const SPRING_TRAVEL = 0.085; // metres a spring moves when its load doubles
const CORNER_LIMIT = 80; // sideways acceleration the tyres hold on a dry road (arcade scale)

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
  speed = 0;
  steerAngle = 0;
  driftAngle = 0;
  driftAmount = 0;
  isDrifting = false;
  isBraking = false;
  private wheelMeshes: THREE.Object3D[] = [];
  private wheelMounts: THREE.Object3D[] = [];
  private frontWheelPivots: THREE.Group[] = [];
  private wheelRadius = 0.34;
  private wheelRestY: number[] = [];
  private nightMode = false;
  // Suspension: one spring per wheel
  private springs: { squash: number; vel: number; load: number }[] = [];
  private accelForward = 0;
  private accelSide = 0;
  private grip = 1;
  private travelled = 0;
  private lastSpeed = 0;
  private impact = 0;
  private radius: number;
  private headlightMats: THREE.MeshStandardMaterial[] = [];
  private taillightMats: THREE.MeshStandardMaterial[] = [];
  private roofSignMats: THREE.MeshStandardMaterial[] = [];
  private headlightBeams: THREE.Group | null = null;
  private contactShadow: THREE.Mesh | null = null;

  readonly maxSpeed: number;
  readonly maxReverse: number;
  readonly accel: number;
  readonly turnRate: number;

  constructor(opts: VehicleConfig) {
    this.id = opts.id;
    this.name = opts.name;
    this.emoji = opts.emoji;
    this.kind = opts.kind;
    this.position = new THREE.Vector3(opts.x, 0.04, opts.z);
    this.heading = opts.heading;

    if (opts.kind === 'car') {
      this.maxSpeed = 28;
      this.maxReverse = -10;
      this.accel = 17;
      this.turnRate = 2.4;
      this.radius = 1.6;
      this.wheelRadius = 0.34;
    } else if (opts.kind === 'motorbike') {
      this.maxSpeed = 26;
      this.maxReverse = -6;
      this.accel = 20;
      this.turnRate = 3.0;
      this.radius = 0.85;
      this.wheelRadius = 0.28;
    } else {
      this.maxSpeed = 24;
      this.maxReverse = -9;
      this.accel = 14;
      this.turnRate = 2.1;
      this.radius = 1.7;
      this.wheelRadius = 0.34;
    }

    this.root.add(this.chassis);
    this.contactShadow =
      opts.kind === 'motorbike'
        ? createVehicleContactShadow(1.1, 2.2)
        : opts.kind === 'angkot'
          ? createVehicleContactShadow(2.4, 4.7)
          : createVehicleContactShadow(2.3, 4.7);
    this.root.add(this.contactShadow);
    this.chassis.add(this.seatMount);

    if (opts.kind === 'car') this.buildRealisticRedCar();
    else if (opts.kind === 'motorbike') this.buildRealisticScooter();
    else this.buildRealisticAngkot();
    this.wheelRestY = this.wheelMounts.map((w) => w.position.y);
    this.springs = this.wheelMounts.map(() => ({ squash: 0, vel: 0, load: 1 }));

    this.syncTransform();
  }

  private addWheelAssembly(
    x: number,
    y: number,
    z: number,
    radius: number,
    width: number,
    isFront: boolean,
    withCaliper = false
  ) {
    const mount = new THREE.Group();
    mount.position.set(x, y, z);
    const wheel = this.makeAlloyWheel(radius, width);
    mount.add(wheel);

    if (withCaliper) {
      const caliperMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.28,
        metalness: 0.35,
      });
      const sideSign = x >= 0 ? 1 : -1;
      const caliper = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.48, radius * 0.36, radius * 0.24),
        caliperMat
      );
      caliper.position.set(sideSign * width * 0.26, radius * 0.2, -radius * 0.34);
      mount.add(caliper);
    }

    this.chassis.add(mount);
    this.wheelMounts.push(mount);
    this.wheelMeshes.push(wheel);
    if (isFront) this.frontWheelPivots.push(mount);
  }

  private makeAlloyWheel(radius: number, width: number): THREE.Group {
    const wg = new THREE.Group();
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.88, metalness: 0.05 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd8dde6, roughness: 0.20, metalness: 0.88 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.38, metalness: 0.65 });

    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 22), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width + 0.015, 18), rimMat);
    rim.rotation.z = Math.PI / 2;
    wg.add(rim);

    // 5 alloy spokes
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.028, radius * 0.58, radius * 0.13), hubMat);
      spoke.rotation.x = a;
      wg.add(spoke);
    }
    return wg;
  }

  private makeCarPaint(hex: number, roughness = 0.18, metalness = 0.52): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color: hex, roughness, metalness });
  }

  private makeTintedGlass(): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color: 0x1d3144,
      roughness: 0.08,
      metalness: 0.72,
    });
  }

  private buildRealisticRedCar() {
    const paint = this.makeCarPaint(0xd91622, 0.12, 0.62);
    const darkCarbon = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.44, metalness: 0.36 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe6ebf2, roughness: 0.12, metalness: 0.96 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x122233, roughness: 0.06, metalness: 0.80 });

    // Low-slung sculpted aerodynamic supercar body (profile in X=Z_forward, Y=up)
    const shape = new THREE.Shape();
    shape.moveTo(-2.12, 0.24);
    shape.lineTo(1.92, 0.24);
    shape.lineTo(2.26, 0.36); // low wedge nose
    shape.quadraticCurveTo(2.22, 0.62, 1.72, 0.72); // sculpted front nose curve
    shape.quadraticCurveTo(1.22, 0.82, 0.86, 0.80); // sweeping hood
    shape.lineTo(-0.98, 0.86); // waist beltline
    shape.quadraticCurveTo(-1.55, 0.94, -2.14, 0.84); // muscular rear fender deck
    shape.lineTo(-2.20, 0.44);
    shape.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.74,
      bevelEnabled: true,
      bevelThickness: 0.11,
      bevelSize: 0.07,
      bevelSegments: 3,
      curveSegments: 14,
    });
    bodyGeo.translate(0, 0, -0.87);
    bodyGeo.rotateY(-Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, paint);
    body.castShadow = true;
    body.receiveShadow = true;
    this.chassis.add(body);

    // Subtle raised fender haunches over front & rear wheels
    for (const sx of [-0.82, 0.82]) {
      const rearHaunch = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.26, 1.38, 3, 0.11), paint);
      rearHaunch.position.set(sx, 0.76, -1.16);
      rearHaunch.castShadow = true;
      this.chassis.add(rearHaunch);
      const frontFender = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.20, 1.12, 3, 0.09), paint);
      frontFender.position.set(sx * 0.99, 0.68, 1.24);
      frontFender.castShadow = true;
      this.chassis.add(frontFender);

      // Side air intake scoop behind door
      const intake = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.28, 0.62, 1, 0.03), darkCarbon);
      intake.position.set(sx * 1.11, 0.56, -0.46);
      this.chassis.add(intake);

      // Carbon side skirt
      const skirt = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.09, 2.15, 1, 0.02), darkCarbon);
      skirt.position.set(sx * 1.10, 0.23, 0.0);
      this.chassis.add(skirt);
    }

    // Teardrop wraparound dark tinted glass canopy
    const gShape = new THREE.Shape();
    gShape.moveTo(-1.38, 0.80);
    gShape.lineTo(0.92, 0.78);
    gShape.quadraticCurveTo(0.45, 1.24, -0.05, 1.26);
    gShape.quadraticCurveTo(-0.78, 1.24, -1.38, 0.80);
    const gGeo = new THREE.ExtrudeGeometry(gShape, {
      depth: 1.38,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.04,
      bevelSegments: 2,
      curveSegments: 14,
    });
    gGeo.translate(0, 0, -0.69);
    gGeo.rotateY(-Math.PI / 2);
    const cabin = new THREE.Mesh(gGeo, glass);
    cabin.castShadow = true;
    this.chassis.add(cabin);

    // Painted sleek roof spine cap
    const roofCap = new THREE.Mesh(new RoundedBoxGeometry(1.18, 0.06, 0.96, 2, 0.03), paint);
    roofCap.position.set(0, 1.25, -0.18);
    roofCap.castShadow = true;
    this.chassis.add(roofCap);

    // Slatted rear engine-bay louvers (4 angled dark blades)
    for (let i = 0; i < 4; i++) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.03, 0.14), darkCarbon);
      louver.position.set(0, 1.00 - i * 0.038, -1.04 - i * 0.19);
      louver.rotation.x = 0.24;
      this.chassis.add(louver);
    }

    // Matte carbon front splitter & aero lip
    const splitter = new THREE.Mesh(new RoundedBoxGeometry(1.94, 0.07, 0.42, 2, 0.02), darkCarbon);
    splitter.position.set(0, 0.22, 2.18);
    this.chassis.add(splitter);
    const frontIntake = new THREE.Mesh(new RoundedBoxGeometry(1.38, 0.18, 0.12, 1, 0.02), darkCarbon);
    frontIntake.position.set(0, 0.36, 2.26);
    this.chassis.add(frontIntake);

    // Twin-pylon black GT rear spoiler wing
    for (const px of [-0.48, 0.48]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.18), darkCarbon);
      pylon.position.set(px, 1.04, -1.92);
      pylon.rotation.x = 0.18;
      this.chassis.add(pylon);
    }
    const gtWing = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.06, 0.30, 2, 0.02), darkCarbon);
    gtWing.position.set(0, 1.20, -2.02);
    gtWing.rotation.x = 0.14;
    gtWing.castShadow = true;
    this.chassis.add(gtWing);
    for (const wx of [-0.94, 0.94]) {
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.36), paint);
      endplate.position.set(wx, 1.20, -2.02);
      this.chassis.add(endplate);
    }

    // Sculpted dark wheel-arch flares around all 4 wheels
    for (const [ax, az] of [[-0.90, 1.32], [0.90, 1.32], [-0.90, -1.30], [0.90, -1.30]]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.05, 8, 18, Math.PI), darkCarbon);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(ax, 0.34, az);
      this.chassis.add(arch);
    }

    // Rear dark diffuser + twin chrome exhaust tips
    const diffuser = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.20, 0.16, 1, 0.03), darkCarbon);
    diffuser.position.set(0, 0.28, -2.20);
    this.chassis.add(diffuser);
    for (const ex of [-0.46, 0.46]) {
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.16, 12), chrome);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(ex, 0.30, -2.28);
      this.chassis.add(exhaust);
    }

    // Side mirrors on sleek stalks
    for (const sx of [-0.96, 0.96]) {
      const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.20, 0.10, 0.15, 2, 0.04), paint);
      mirror.position.set(sx, 0.88, 0.56);
      this.chassis.add(mirror);
    }

    // Sleek bright white LED DRL front light strips + full-width crimson LED taillight bar
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xeef6ff),
      emissiveIntensity: 0.95,
      roughness: 0.1,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xff1e2d,
      emissive: new THREE.Color(0xff1824),
      emissiveIntensity: 0.85,
      roughness: 0.14,
    });
    this.headlightMats.push(headMat);
    this.taillightMats.push(tailMat);

    for (const lx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.075, 0.10, 1, 0.02), headMat);
      hl.position.set(lx, 0.57, 2.22);
      hl.rotation.y = lx < 0 ? -0.18 : 0.18;
      this.chassis.add(hl);
    }
    const tailHousing = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.15, 0.06), darkCarbon);
    tailHousing.position.set(0, 0.72, -2.21);
    this.chassis.add(tailHousing);
    const tailBar = new THREE.Mesh(new RoundedBoxGeometry(1.66, 0.07, 0.07, 1, 0.02), tailMat);
    tailBar.position.set(0, 0.72, -2.24);
    this.chassis.add(tailBar);

    // License plates
    const plateMat = createSignMaterial('L 1011 KZ', '#14171c', '#f3f4f6');
    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.03), plateMat);
    frontPlate.position.set(0, 0.34, 2.33);
    this.chassis.add(frontPlate);
    const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.03), plateMat);
    rearPlate.position.set(0, 0.48, -2.26);
    this.chassis.add(rearPlate);

    this.headlightBeams = buildVehicleHeadlightBeams([{ x: -0.66, y: 0.56, z: 2.24 }, { x: 0.66, y: 0.56, z: 2.24 }], 12.5, 2.3);
    this.chassis.add(this.headlightBeams);

    this.addWheelAssembly(-0.88, 0.34, 1.32, 0.34, 0.25, true, true);
    this.addWheelAssembly(0.88, 0.34, 1.32, 0.34, 0.25, true, true);
    this.addWheelAssembly(-0.88, 0.34, -1.30, 0.34, 0.27, false, true);
    this.addWheelAssembly(0.88, 0.34, -1.30, 0.34, 0.27, false, true);
  }

  private buildRealisticScooter() {
    const paint = this.makeCarPaint(0x1f6fb8, 0.22, 0.42);
    const whiteTrim = this.makeCarPaint(0xf1f3f5, 0.26, 0.2);
    const darkPlastic = new THREE.MeshStandardMaterial({ color: 0x20252d, roughness: 0.72, metalness: 0.15 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe5e9f0, roughness: 0.14, metalness: 0.95 });

    // Lower deck & rear side fairings
    const deck = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.14, 1.15, 2, 0.04), darkPlastic);
    deck.position.set(0, 0.30, -0.05);
    deck.castShadow = true;
    this.chassis.add(deck);

    const rearBody = new THREE.Mesh(new RoundedBoxGeometry(0.50, 0.38, 0.92, 2, 0.10), paint);
    rearBody.position.set(0, 0.56, -0.45);
    rearBody.castShadow = true;
    this.chassis.add(rearBody);

    // Curved leg shield / front apron
    const apron = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.72, 0.24, 2, 0.08), whiteTrim);
    apron.position.set(0, 0.68, 0.52);
    apron.rotation.x = -0.24;
    apron.castShadow = true;
    this.chassis.add(apron);

    const frontNose = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.42, 0.24, 2, 0.08), paint);
    frontNose.position.set(0, 0.78, 0.64);
    frontNose.rotation.x = -0.20;
    this.chassis.add(frontNose);

    // Front mudguard
    const mudguard = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.12, 0.42, 2, 0.05), paint);
    mudguard.position.set(0, 0.52, 0.70);
    this.chassis.add(mudguard);

    // Steering column & handlebars + mirrors
    const headCowl = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.18, 0.24, 2, 0.06), paint);
    headCowl.position.set(0, 1.06, 0.48);
    this.chassis.add(headCowl);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.78, 8), darkPlastic);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.06, 0.44);
    this.chassis.add(bar);

    for (const mx of [-0.30, 0.30]) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6), chrome);
      stem.position.set(mx, 1.15, 0.44);
      this.chassis.add(stem);
      const mir = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.07, 0.03, 1, 0.02), darkPlastic);
      mir.position.set(mx * 1.15, 1.24, 0.44);
      this.chassis.add(mir);
    }

    // Contoured leather seat
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.40, 0.14, 0.82, 2, 0.06), darkPlastic);
    seat.position.set(0, 0.78, -0.36);
    seat.castShadow = true;
    this.chassis.add(seat);

    // Chrome exhaust muffler
    const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.68, 10), chrome);
    muffler.rotation.x = Math.PI / 2 - 0.12;
    muffler.position.set(0.28, 0.34, -0.56);
    this.chassis.add(muffler);

    // Headlight & taillight
    const mbHeadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xfff1c4),
      emissiveIntensity: 0.75,
    });
    const mbTailMat = new THREE.MeshStandardMaterial({
      color: 0xff2b2b,
      emissive: new THREE.Color(0xff1e1e),
      emissiveIntensity: 0.65,
    });
    this.headlightMats.push(mbHeadMat);
    this.taillightMats.push(mbTailMat);

    const hl = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.12, 0.08, 1, 0.03), mbHeadMat);
    hl.position.set(0, 1.05, 0.60);
    this.chassis.add(hl);

    const tl = new THREE.Mesh(new RoundedBoxGeometry(0.20, 0.10, 0.06, 1, 0.02), mbTailMat);
    tl.position.set(0, 0.66, -0.92);
    this.chassis.add(tl);

    this.headlightBeams = buildVehicleHeadlightBeams([{ x: 0, y: 0.96, z: 0.68 }], 9, 1.8);
    this.chassis.add(this.headlightBeams);

    // Seat mount for Kenzo riding visibly
    this.seatMount.position.set(0, 0.50, -0.22);

    this.addWheelAssembly(0, 0.28, 0.70, 0.28, 0.14, true, false);
    this.addWheelAssembly(0, 0.28, -0.72, 0.28, 0.16, false, false);
  }

  private buildRealisticAngkot() {
    // Iconic Surabaya Angkot Mikrolet: Turquoise-Blue, Yellow stripe, White pillars
    const angkotBlue = this.makeCarPaint(0x1e88b5, 0.26, 0.35);
    const yellowStripe = this.makeCarPaint(0xf4c430, 0.32, 0.2);
    const whiteTop = this.makeCarPaint(0xf0f2f5, 0.3, 0.2);
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x20252d, roughness: 0.7 });
    const glass = this.makeTintedGlass();

    // Minivan side-profile body
    const shape = new THREE.Shape();
    shape.moveTo(-2.10, 0.30);
    shape.lineTo(2.08, 0.30);
    shape.lineTo(2.14, 0.85);
    shape.lineTo(1.86, 1.88); // sloped minivan windshield
    shape.lineTo(-1.98, 1.92);
    shape.lineTo(-2.14, 1.75);
    shape.lineTo(-2.14, 0.45);
    shape.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.62,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.07,
      bevelSegments: 2,
    });
    bodyGeo.translate(0, 0, -0.81);
    bodyGeo.rotateY(-Math.PI / 2);
    const lower = new THREE.Mesh(bodyGeo, angkotBlue);
    lower.castShadow = true;
    lower.receiveShadow = true;
    this.chassis.add(lower);

    // Yellow waist stripe
    const stripe = new THREE.Mesh(new RoundedBoxGeometry(1.80, 0.16, 4.30, 1, 0.03), yellowStripe);
    stripe.position.set(0, 1.02, -0.02);
    this.chassis.add(stripe);

    // White roof cap
    const roof = new THREE.Mesh(new RoundedBoxGeometry(1.66, 0.12, 3.85, 2, 0.05), whiteTop);
    roof.position.set(0, 1.94, -0.06);
    this.chassis.add(roof);

    // Windshield & panoramic side windows
    const frontWin = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.68, 0.10, 1, 0.03), glass);
    frontWin.position.set(0, 1.48, 2.02);
    frontWin.rotation.x = -0.26;
    this.chassis.add(frontWin);

    for (const sx of [-0.88, 0.88]) {
      const sideWin = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.60, 3.25, 1, 0.02), glass);
      sideWin.position.set(sx, 1.48, -0.10);
      this.chassis.add(sideWin);
    }

    // Illuminated Surabaya route board on roof
    const signMat = createSignMaterial('LYN C · TUNJUNGAN', '#155e75', '#fef08a');
    this.roofSignMats.push(signMat);
    const sign = new THREE.Mesh(new RoundedBoxGeometry(1.28, 0.28, 0.18, 1, 0.03), [
      angkotBlue, angkotBlue, angkotBlue, angkotBlue, signMat, signMat,
    ]);
    sign.position.set(0, 2.12, 1.45);
    this.chassis.add(sign);

    // Bumpers
    for (const bz of [2.14, -2.14]) {
      const bmp = new THREE.Mesh(new RoundedBoxGeometry(1.82, 0.22, 0.18, 1, 0.04), darkTrim);
      bmp.position.set(0, 0.36, bz);
      this.chassis.add(bmp);
    }

    // Lights
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xfff1c8),
      emissiveIntensity: 0.7,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xff2b2b,
      emissive: new THREE.Color(0xff1e1e),
      emissiveIntensity: 0.65,
    });
    this.headlightMats.push(headMat);
    this.taillightMats.push(tailMat);

    for (const lx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.18, 0.08, 1, 0.02), headMat);
      hl.position.set(lx, 0.74, 2.15);
      this.chassis.add(hl);
      const tl = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.24, 0.08, 1, 0.02), tailMat);
      tl.position.set(lx, 0.76, -2.15);
      this.chassis.add(tl);
    }

    this.headlightBeams = buildVehicleHeadlightBeams([{ x: -0.62, y: 0.72, z: 2.2 }, { x: 0.62, y: 0.72, z: 2.2 }], 11.5, 2.3);
    this.chassis.add(this.headlightBeams);

    this.addWheelAssembly(-0.84, 0.34, 1.38, 0.34, 0.22, true, false);
    this.addWheelAssembly(0.84, 0.34, 1.38, 0.34, 0.22, true, false);
    this.addWheelAssembly(-0.84, 0.34, -1.36, 0.34, 0.22, false, false);
    this.addWheelAssembly(0.84, 0.34, -1.36, 0.34, 0.22, false, false);
  }

  update(
    dt: number,
    throttle: number,
    brakeReverse: number,
    steerInput: number,
    resolveCircle: (x: number, z: number, radius: number) => { x: number; z: number },
    driftHeld = false
  ) {
    this.isBraking = brakeReverse > 0.05 && this.speed > 0.6;

    if (throttle > 0.05) {
      this.speed += this.accel * throttle * dt;
    } else if (brakeReverse > 0.05) {
      if (this.speed > 0.5) {
        this.speed -= 28 * this.grip * brakeReverse * dt;
        if (this.speed < 0) this.speed = 0;
      } else {
        this.speed -= 12 * brakeReverse * dt;
      }
    } else {
      const drag = Math.exp(-3.0 * dt);
      this.speed *= drag;
      if (Math.abs(this.speed) < 0.08) this.speed = 0;
    }

    this.speed = Math.max(this.maxReverse, Math.min(this.maxSpeed, this.speed));

    // Kid-friendly forgiving arcade drift (no uncontrollable spinouts)
    const driftEligible =
      this.speed > 8.5 &&
      Math.abs(steerInput) > 0.22 &&
      (driftHeld || (this.kind === 'car' && this.speed > 16.0 * this.grip && Math.abs(steerInput) > 0.72));

    let driftTarget = 0;
    if (driftEligible) {
      const speedRamp = Math.min(1, (this.speed - 7.0) / 14.0);
      driftTarget = -steerInput * (driftHeld ? 0.44 : 0.26) * speedRamp;
      this.speed *= Math.exp(-0.55 * dt);
    }

    const driftLerp = driftEligible ? 7.5 : 5.5;
    this.driftAngle = THREE.MathUtils.lerp(this.driftAngle, driftTarget, Math.min(1, dt * driftLerp));
    if (Math.abs(this.driftAngle) < 0.003 && !driftEligible) this.driftAngle = 0;
    this.driftAmount = THREE.MathUtils.clamp(Math.abs(this.driftAngle) / 0.34, 0, 1);
    this.isDrifting = this.driftAmount > 0.18;

    const speedFactor = Math.min(1, Math.abs(this.speed) / 3.5);
    const reverseSign = this.speed >= -0.05 ? 1 : -1;
    const turnBoost = driftEligible ? 1.26 : 1.0;
    // Tyres can only hold so much sideways push: on a slippery road a fast turn gets wider
    const gripTurn = (CORNER_LIMIT * this.grip * turnBoost) / Math.max(1, Math.abs(this.speed));
    const turn = Math.min(this.turnRate * turnBoost, gripTurn);
    const desiredSteer = -steerInput * turn * speedFactor * reverseSign;
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, desiredSteer, Math.min(1, dt * 10));
    this.heading += this.steerAngle * dt;

    const fwdX = Math.sin(this.heading);
    const fwdZ = Math.cos(this.heading);
    const nextX = this.position.x + fwdX * this.speed * dt;
    const nextZ = this.position.z + fwdZ * this.speed * dt;

    const resolved = resolveCircle(nextX, nextZ, this.radius);
    if (Math.hypot(resolved.x - nextX, resolved.z - nextZ) > 0.04) {
      this.impact = Math.max(this.impact, Math.min(1, Math.abs(this.speed) / 15));
      this.speed *= 0.45;
      this.driftAngle *= 0.4;
    }
    this.position.x = resolved.x;
    this.position.z = resolved.z;

    const spin = (this.speed * dt) / this.wheelRadius;
    for (const w of this.wheelMeshes) w.rotation.x += spin;

    // Front wheel steering & visible counter-steer into the drift
    const normalWheelYaw = -steerInput * 0.42;
    const counterYaw = -this.driftAngle * 0.80;
    const wheelYaw = THREE.MathUtils.lerp(normalWheelYaw, counterYaw, this.driftAmount);
    for (const p of this.frontWheelPivots) p.rotation.y = wheelYaw;

    // Dynamic brake / drift taillight glow
    const tailGlow = (this.nightMode ? 1.9 : 0.65) + (this.isBraking || this.isDrifting ? 1.35 : 0);
    for (const m of this.taillightMats) m.emissiveIntensity = tailGlow;

    // A motorbike leans into the turn, more so at speed; a car body rolls on its springs
    const pace = Math.min(1, Math.abs(this.speed) / this.maxSpeed);
    if (this.kind === 'motorbike') {
      // Lean with the wheel or with the corner itself, whichever asks for more
      const steerLean = steerInput * speedFactor * (0.2 + 0.3 * pace);
      const cornerLean = THREE.MathUtils.clamp(-this.accelSide / 12, -0.5, 0.5);
      const leanTarget = Math.abs(cornerLean) > Math.abs(steerLean) ? cornerLean : steerLean;
      this.chassis.rotation.z = THREE.MathUtils.lerp(this.chassis.rotation.z, leanTarget, Math.min(1, dt * 8));
    }
    this.updateSuspension(dt, pace);

    this.syncTransform();
  }

  // Every wheel has its own spring. Gas, brakes and turning shift load between the tyres,
  // and the body leans on whatever the springs do.
  private updateSuspension(dt: number, pace: number) {
    if (dt <= 0) return;
    const smooth = 1 - Math.exp(-10 * dt);
    const accel = THREE.MathUtils.clamp((this.speed - this.lastSpeed) / dt, -30, 30);
    this.accelForward += (accel - this.accelForward) * smooth;
    this.accelSide += (this.speed * this.steerAngle - this.accelSide) * smooth;
    this.lastSpeed = this.speed;
    this.travelled += this.speed * dt;

    this.wheelMounts.forEach((w, i) => {
      const spring = this.springs[i];
      const { x, z } = w.position;
      spring.load = Math.max(
        0.05,
        1 - this.accelForward * 0.02 * Math.sign(z) - this.accelSide * 0.011 * Math.sign(x)
      );
      const along = this.travelled + z;
      const bump = (Math.sin(along * 0.9 + x) + Math.sin(along * 2.3 - x) * 0.5) * 0.016 * pace;
      const target = (spring.load - 1) * SPRING_TRAVEL - bump;
      spring.vel += ((target - spring.squash) * 130 - spring.vel * 11) * dt;
      spring.squash = THREE.MathUtils.clamp(spring.squash + spring.vel * dt, -0.12, 0.12);
    });
    this.applySuspension();
  }

  // Only the body moves; the wheel mounts stay planted on the road
  private applySuspension() {
    let sum = 0, sumZ = 0, sumX = 0, zz = 0, xx = 0;
    this.wheelMounts.forEach((w, i) => {
      const { x, z } = w.position;
      const q = this.springs[i].squash;
      sum += q;
      sumZ += q * z;
      sumX += q * x;
      zz += z * z;
      xx += x * x;
    });
    const bounce = -sum / this.wheelMounts.length;
    const pitch = zz > 0 ? sumZ / zz : 0;
    this.chassis.position.y = bounce;
    this.chassis.rotation.x = pitch;
    // A motorbike has no left and right springs: it leans by itself
    const roll = xx > 0 ? -sumX / xx : 0;
    if (xx > 0) this.chassis.rotation.z = roll;
    this.wheelMounts.forEach((w, i) => {
      w.position.y = this.wheelRestY[i] - bounce + w.position.z * pitch - w.position.x * roll;
    });
  }

  // Per tyre: load (1 = its share at rest), push on the car, and how much of the grip is used
  getTires() {
    const forward = this.accelForward / 34;
    const side = this.accelSide / CORNER_LIMIT;
    const gripUse = Math.min(1, Math.hypot(forward, side) / this.grip);
    return this.wheelMounts.map((w, i) => {
      const load = this.springs[i].load;
      return { x: w.position.x, z: w.position.z, load, side: side * load, forward: forward * load, gripUse };
    });
  }

  // 1 = dry road; rain and snow give less
  setGrip(grip: number) {
    this.grip = grip;
  }

  // Stand level again once parked
  settle() {
    for (const spring of this.springs) Object.assign(spring, { squash: 0, vel: 0, load: 1 });
    this.accelForward = this.accelSide = this.impact = 0;
    this.driftAngle = 0;
    this.driftAmount = 0;
    this.isDrifting = false;
    this.isBraking = false;
    this.lastSpeed = this.speed;
    this.chassis.rotation.z = 0;
    for (const p of this.frontWheelPivots) p.rotation.y = 0;
    for (const m of this.taillightMats) m.emissiveIntensity = this.nightMode ? 1.9 : 0.65;
    this.applySuspension();
  }

  // Strength (0..1) of the last bump into a wall, reported once
  takeImpact(): number {
    const hit = this.impact;
    this.impact = 0;
    return hit;
  }

  // Gentle suspension jolt when bumping props or vehicles
  applyBumpImpulse(strength: number, rollSign = 1) {
    const s = THREE.MathUtils.clamp(strength, 0.05, 1.0);
    this.wheelMounts.forEach((w, i) => {
      const { x, z } = w.position;
      this.springs[i].vel -= s * (0.48 + 0.6 * Math.sign(z) + 0.5 * Math.sign(x) * rollSign);
    });
    if (this.kind === 'motorbike') this.chassis.rotation.z += rollSign * s * 0.09;
    this.impact = Math.max(this.impact, s * 0.72);
  }

  private wheelPoint(side: -1 | 1, fwdRatio: number): { x: number; z: number } {
    const { halfW, halfL } = BODY_SIZE[this.kind];
    const across = this.kind === 'motorbike' ? 0 : side * halfW * 0.85;
    const along = halfL * fwdRatio;
    const visHeading = this.heading + this.driftAngle;
    const sin = Math.sin(visHeading);
    const cos = Math.cos(visHeading);
    return {
      x: this.position.x + across * cos + along * sin,
      z: this.position.z - across * sin + along * cos,
    };
  }

  rearWheelPoint(side: -1 | 1): { x: number; z: number } {
    return this.wheelPoint(side, -0.62);
  }

  frontWheelPoint(side: -1 | 1): { x: number; z: number } {
    return this.wheelPoint(side, 0.63);
  }

  // Push a walking circle out of this vehicle's body (a rectangle turned by its heading)
  pushOut(x: number, z: number, radius: number): { x: number; z: number } {
    const { halfW, halfL } = BODY_SIZE[this.kind];
    const visHeading = this.heading + this.driftAngle;
    const sin = Math.sin(visHeading);
    const cos = Math.cos(visHeading);
    const dx = x - this.position.x;
    const dz = z - this.position.z;
    let side = dx * cos - dz * sin;
    let fwd = dx * sin + dz * cos;
    const nearSide = Math.max(-halfW, Math.min(halfW, side));
    const nearFwd = Math.max(-halfL, Math.min(halfL, fwd));
    const dist = Math.hypot(side - nearSide, fwd - nearFwd);
    if (dist >= radius) return { x, z };
    if (dist > 1e-4) {
      side = nearSide + ((side - nearSide) / dist) * radius;
      fwd = nearFwd + ((fwd - nearFwd) / dist) * radius;
    } else if (halfW - Math.abs(side) < halfL - Math.abs(fwd)) {
      side = (side < 0 ? -1 : 1) * (halfW + radius);
    } else {
      fwd = (fwd < 0 ? -1 : 1) * (halfL + radius);
    }
    return {
      x: this.position.x + side * cos + fwd * sin,
      z: this.position.z - side * sin + fwd * cos,
    };
  }

  // First free spot around the vehicle: usual side, other side, behind, then in front
  getExitPosition(
    radius: number,
    resolveCircle: (x: number, z: number, radius: number) => { x: number; z: number },
    castToWall: (ax: number, az: number, bx: number, bz: number) => number,
    vehicles: ArcadeVehicle[]
  ): THREE.Vector3 {
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    const sideDist = this.kind === 'motorbike' ? 1.5 : 2.5;
    const endDist = BODY_SIZE[this.kind].halfL + radius + 0.3;
    const spots: [number, number][] = [
      [sideDist, 0],
      [-sideDist, 0],
      [0, -endDist],
      [0, endDist],
    ];
    const moved = (x: number, z: number, p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z) > 0.01;
    for (const [side, fwd] of spots) {
      const x = this.position.x + cos * side + sin * fwd;
      const z = this.position.z - sin * side + cos * fwd;
      if (castToWall(this.position.x, this.position.z, x, z) < 1) continue;
      if (moved(x, z, resolveCircle(x, z, radius))) continue;
      if (vehicles.some((v) => v !== this && moved(x, z, v.pushOut(x, z, radius)))) continue;
      return new THREE.Vector3(x, 0.04, z);
    }
    // Boxed in on every side: the vehicle's own spot is at least never inside a wall
    return new THREE.Vector3(this.position.x, 0.04, this.position.z);
  }

  setBakedAO(baked: boolean) {
    if (this.contactShadow) this.contactShadow.visible = baked;
  }

  setNightMode(isNight: boolean) {
    this.nightMode = isNight;
    for (const m of this.headlightMats) m.emissiveIntensity = isNight ? 2.4 : 0.95;
    for (const m of this.taillightMats) {
      m.emissiveIntensity = (isNight ? 1.9 : 0.65) + (this.isBraking || this.isDrifting ? 1.35 : 0);
    }
    for (const m of this.roofSignMats) m.emissiveIntensity = isNight ? 1.25 : 0.15;
    if (this.headlightBeams) this.headlightBeams.visible = isNight;
  }

  syncTransform() {
    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.heading + this.driftAngle, 0);
  }
}
