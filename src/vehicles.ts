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
  private wheelMeshes: THREE.Object3D[] = [];
  private wheelRadius = 0.34;
  private wheelRestY: number[] = [];
  // Suspension: springs for nose dive/squat and for the body bouncing on the road
  private pitch = 0;
  private pitchVel = 0;
  private bounce = 0;
  private bounceVel = 0;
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
          : createVehicleContactShadow(2.3, 4.5);
    this.root.add(this.contactShadow);
    this.chassis.add(this.seatMount);

    if (opts.kind === 'car') this.buildRealisticRedCar();
    else if (opts.kind === 'motorbike') this.buildRealisticScooter();
    else this.buildRealisticAngkot();
    this.wheelRestY = this.wheelMeshes.map((w) => w.position.y);

    this.syncTransform();
  }

  private makeAlloyWheel(radius: number, width: number): THREE.Group {
    const wg = new THREE.Group();
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.88, metalness: 0.05 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d5dd, roughness: 0.24, metalness: 0.82 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.4, metalness: 0.6 });

    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width + 0.015, 16), rimMat);
    rim.rotation.z = Math.PI / 2;
    wg.add(rim);

    // 5 alloy spokes
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.025, radius * 0.56, radius * 0.14), hubMat);
      spoke.rotation.x = a;
      wg.add(spoke);
    }
    return wg;
  }

  private makeCarPaint(hex: number, roughness = 0.2, metalness = 0.45): THREE.MeshStandardMaterial {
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
    const paint = this.makeCarPaint(0xc81e25, 0.2, 0.48);
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1f242b, roughness: 0.68, metalness: 0.2 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e7ee, roughness: 0.18, metalness: 0.88 });
    const glass = this.makeTintedGlass();

    // Sculpted lower body (up to beltline) so tinted greenhouse windows sit cleanly above
    const shape = new THREE.Shape();
    shape.moveTo(-2.04, 0.28);
    shape.lineTo(2.04, 0.28);
    shape.lineTo(2.10, 0.62);
    shape.lineTo(1.94, 0.84);
    shape.lineTo(1.05, 0.94);  // hood
    shape.lineTo(-1.82, 0.96); // beltline
    shape.lineTo(-2.08, 0.88);
    shape.lineTo(-2.10, 0.45);
    shape.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.68,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.07,
      bevelSegments: 2,
    });
    bodyGeo.translate(0, 0, -0.84);
    bodyGeo.rotateY(-Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, paint);
    body.castShadow = true;
    body.receiveShadow = true;
    this.chassis.add(body);

    // Tinted glass greenhouse cabin (sloped front & rear)
    const gShape = new THREE.Shape();
    gShape.moveTo(-1.58, 0.92);
    gShape.lineTo(1.02, 0.92);
    gShape.lineTo(0.56, 1.46);
    gShape.lineTo(-0.98, 1.46);
    gShape.closePath();
    const gGeo = new THREE.ExtrudeGeometry(gShape, {
      depth: 1.46,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 1,
    });
    gGeo.translate(0, 0, -0.73);
    gGeo.rotateY(-Math.PI / 2);
    const cabin = new THREE.Mesh(gGeo, glass);
    cabin.castShadow = true;
    this.chassis.add(cabin);

    // Painted roof panel & rear spoiler lip
    const roofCap = new THREE.Mesh(new RoundedBoxGeometry(1.50, 0.09, 1.56, 2, 0.04), paint);
    roofCap.position.set(0, 1.48, -0.22);
    roofCap.castShadow = true;
    this.chassis.add(roofCap);

    // Side C-pillars, A-pillars, B-pillars & door handles (model-procedural-3d-cars panel detailing)
    for (const sx of [-0.75, 0.75]) {
      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.50, 0.14), darkTrim);
      bPillar.position.set(sx, 1.20, -0.10);
      this.chassis.add(bPillar);
      const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.54, 0.24), paint);
      cPillar.position.set(sx, 1.20, -1.16);
      cPillar.rotation.x = 0.52;
      this.chassis.add(cPillar);
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.54, 0.10), paint);
      aPillar.position.set(sx, 1.20, 0.78);
      aPillar.rotation.x = -0.68;
      this.chassis.add(aPillar);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.48), chrome);
      rail.position.set(sx * 0.86, 1.54, -0.22);
      this.chassis.add(rail);
      for (const hz of [0.36, -0.52]) {
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.16), chrome);
        handle.position.set(sx * 1.22, 0.82, hz);
        this.chassis.add(handle);
      }
    }

    // Rear hatch spoiler + third brake light + shark-fin antenna
    const spoiler = new THREE.Mesh(new RoundedBoxGeometry(1.48, 0.07, 0.24, 2, 0.02), paint);
    spoiler.position.set(0, 1.48, -1.08);
    spoiler.rotation.x = 0.12;
    this.chassis.add(spoiler);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 4), darkTrim);
    fin.position.set(0, 1.58, -0.78);
    fin.rotation.x = -0.45;
    this.chassis.add(fin);

    // Sculpted wheel-arch flares around all 4 wheels + dark wheel wells
    for (const [ax, az] of [[-0.88, 1.32], [0.88, 1.32], [-0.88, -1.30], [0.88, -1.30]]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.055, 8, 16, Math.PI), darkTrim);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(ax, 0.36, az);
      this.chassis.add(arch);
    }

    // Rear dark diffuser + twin chrome exhaust tips + recessed taillight housing bar
    const diffuser = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.16, 0.12, 1, 0.03), darkTrim);
    diffuser.position.set(0, 0.26, -2.14);
    this.chassis.add(diffuser);
    for (const ex of [-0.52, 0.52]) {
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10), chrome);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(ex, 0.26, -2.20);
      this.chassis.add(exhaust);
    }
    const tailHousing = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.19, 0.06), darkTrim);
    tailHousing.position.set(0, 0.76, -2.14);
    this.chassis.add(tailHousing);

    // Lower bumpers & side skirts
    const frontBumper = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.24, 0.26, 2, 0.06), darkTrim);
    frontBumper.position.set(0, 0.34, 2.02);
    this.chassis.add(frontBumper);
    const rearBumper = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.24, 0.24, 2, 0.06), darkTrim);
    rearBumper.position.set(0, 0.34, -2.02);
    this.chassis.add(rearBumper);

    // Front grille + chrome bar
    const grille = new THREE.Mesh(new RoundedBoxGeometry(1.05, 0.24, 0.08, 1, 0.03), darkTrim);
    grille.position.set(0, 0.60, 2.16);
    this.chassis.add(grille);
    const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.10), chrome);
    grilleBar.position.set(0, 0.64, 2.18);
    this.chassis.add(grilleBar);

    // Side mirrors
    for (const sx of [-0.96, 0.96]) {
      const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.20, 0.12, 0.14, 1, 0.04), paint);
      mirror.position.set(sx, 1.02, 0.68);
      this.chassis.add(mirror);
    }

    // LED Headlights & Taillights
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xfff1c8),
      emissiveIntensity: 0.7,
      roughness: 0.12,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xff2b2b,
      emissive: new THREE.Color(0xff1e1e),
      emissiveIntensity: 0.65,
      roughness: 0.18,
    });
    this.headlightMats.push(headMat);
    this.taillightMats.push(tailMat);

    for (const lx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.14, 0.10, 1, 0.03), headMat);
      hl.position.set(lx, 0.68, 2.16);
      this.chassis.add(hl);

      const tl = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.13, 0.08, 1, 0.02), tailMat);
      tl.position.set(lx, 0.76, -2.18);
      this.chassis.add(tl);
      const rev = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.09), chrome);
      rev.position.set(lx * 0.68, 0.72, -2.18);
      this.chassis.add(rev);
    }

    // License plates
    const plateMat = createSignMaterial('L 1011 KZ', '#14171c', '#f3f4f6');
    for (const pz of [2.19, -2.19]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.03), plateMat);
      plate.position.set(0, 0.42, pz);
      this.chassis.add(plate);
    }

    this.headlightBeams = buildVehicleHeadlightBeams([{ x: -0.66, y: 0.64, z: 2.15 }, { x: 0.66, y: 0.64, z: 2.15 }], 11, 2.2);
    this.chassis.add(this.headlightBeams);

    const wheelCoords: [number, number][] = [
      [-0.86, 1.32],
      [0.86, 1.32],
      [-0.86, -1.30],
      [0.86, -1.30],
    ];
    for (const [wx, wz] of wheelCoords) {
      const w = this.makeAlloyWheel(0.34, 0.24);
      w.position.set(wx, 0.34, wz);
      this.chassis.add(w);
      this.wheelMeshes.push(w);
    }
  }

  private buildRealisticScooter() {
    const paint = this.makeCarPaint(0x1f6fb8, 0.22, 0.42);
    const whiteTrim = this.makeCarPaint(0xf1f3f5, 0.26, 0.2);
    const darkPlastic = new THREE.MeshStandardMaterial({ color: 0x20252d, roughness: 0.72, metalness: 0.15 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe5e9f0, roughness: 0.18, metalness: 0.88 });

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

    const frontWheel = this.makeAlloyWheel(0.28, 0.14);
    frontWheel.position.set(0, 0.28, 0.70);
    this.chassis.add(frontWheel);
    this.wheelMeshes.push(frontWheel);

    const rearWheel = this.makeAlloyWheel(0.28, 0.16);
    rearWheel.position.set(0, 0.28, -0.72);
    this.chassis.add(rearWheel);
    this.wheelMeshes.push(rearWheel);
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

    const wheelCoords: [number, number][] = [
      [-0.84, 1.38],
      [0.84, 1.38],
      [-0.84, -1.36],
      [0.84, -1.36],
    ];
    for (const [wx, wz] of wheelCoords) {
      const w = this.makeAlloyWheel(0.34, 0.22);
      w.position.set(wx, 0.34, wz);
      this.chassis.add(w);
      this.wheelMeshes.push(w);
    }
  }

  update(
    dt: number,
    throttle: number,
    brakeReverse: number,
    steerInput: number,
    resolveCircle: (x: number, z: number, radius: number) => { x: number; z: number }
  ) {
    if (throttle > 0.05) {
      this.speed += this.accel * throttle * dt;
    } else if (brakeReverse > 0.05) {
      if (this.speed > 0.5) {
        this.speed -= 28 * brakeReverse * dt;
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

    const speedFactor = Math.min(1, Math.abs(this.speed) / 3.5);
    const reverseSign = this.speed >= -0.05 ? 1 : -1;
    const desiredSteer = -steerInput * this.turnRate * speedFactor * reverseSign;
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
    }
    this.position.x = resolved.x;
    this.position.z = resolved.z;

    const spin = (this.speed * dt) / this.wheelRadius;
    for (const w of this.wheelMeshes) w.rotation.x += spin;

    // A motorbike leans into the turn (more so at speed), a car body rolls out of it
    const pace = Math.min(1, Math.abs(this.speed) / this.maxSpeed);
    const leanTarget =
      this.kind === 'motorbike'
        ? steerInput * speedFactor * (0.2 + 0.3 * pace)
        : -steerInput * speedFactor * (0.035 + 0.035 * pace);
    this.chassis.rotation.z = THREE.MathUtils.lerp(this.chassis.rotation.z, leanTarget, Math.min(1, dt * 8));
    this.updateSuspension(dt, pace);

    this.syncTransform();
  }

  private updateSuspension(dt: number, pace: number) {
    if (dt <= 0) return;
    const accel = (this.speed - this.lastSpeed) / dt;
    this.lastSpeed = this.speed;
    this.travelled += this.speed * dt;

    // Nose lifts under gas and dives under braking
    const pitchTarget = THREE.MathUtils.clamp(-accel * 0.0022, -0.05, 0.06);
    this.pitchVel += ((pitchTarget - this.pitch) * 110 - this.pitchVel * 11) * dt;
    this.pitch += this.pitchVel * dt;

    const roadBumps = (Math.sin(this.travelled * 0.9) + Math.sin(this.travelled * 2.3) * 0.5) * 0.016 * pace;
    this.bounceVel += ((roadBumps - this.bounce) * 140 - this.bounceVel * 10) * dt;
    this.bounce += this.bounceVel * dt;

    this.applySuspension();
  }

  // Only the body moves; the wheels stay on the road
  private applySuspension() {
    this.chassis.rotation.x = this.pitch;
    this.chassis.position.y = this.bounce;
    this.wheelMeshes.forEach((w, i) => {
      w.position.y = this.wheelRestY[i] - this.bounce + w.position.z * this.pitch;
    });
  }

  // Stand level again once parked
  settle() {
    this.pitch = this.pitchVel = this.bounce = this.bounceVel = this.impact = 0;
    this.lastSpeed = this.speed;
    this.chassis.rotation.z = 0;
    this.applySuspension();
  }

  // Strength (0..1) of the last bump into a wall, reported once
  takeImpact(): number {
    const hit = this.impact;
    this.impact = 0;
    return hit;
  }

  rearWheelPoint(side: -1 | 1): { x: number; z: number } {
    const { halfW, halfL } = BODY_SIZE[this.kind];
    const across = this.kind === 'motorbike' ? 0 : side * halfW * 0.85;
    const back = -halfL * 0.7;
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    return { x: this.position.x + across * cos + back * sin, z: this.position.z - across * sin + back * cos };
  }

  // Push a walking circle out of this vehicle's body (a rectangle turned by its heading)
  pushOut(x: number, z: number, radius: number): { x: number; z: number } {
    const { halfW, halfL } = BODY_SIZE[this.kind];
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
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
    for (const m of this.headlightMats) m.emissiveIntensity = isNight ? 2.2 : 0.7;
    for (const m of this.taillightMats) m.emissiveIntensity = isNight ? 1.9 : 0.65;
    for (const m of this.roofSignMats) m.emissiveIntensity = isNight ? 1.25 : 0.15;
    if (this.headlightBeams) this.headlightBeams.visible = isNight;
  }

  syncTransform() {
    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.heading, 0);
  }
}
