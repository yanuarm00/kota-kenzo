import * as THREE from 'three';

type CameraMode = 'foot' | 'car' | 'motorbike' | 'angkot';

const LOOK_SPEED = 0.0055; // radians per dragged pixel
const MIN_PITCH = -0.3;
const MAX_PITCH = 1.2;
const LOOK_HOLD = 1.5; // seconds a chosen view is kept before the camera drifts back behind

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export class FollowCamera {
  // On foot the view direction is free; in a vehicle it is an offset from straight behind
  private yaw = 0;
  private yawOffset = 0;
  private pitchOffset = 0;
  private lookIdle = Infinity;
  private lastMode: CameraMode = 'foot';
  private currentPos = new THREE.Vector3(82, 4, 30);
  private currentLook = new THREE.Vector3(74, 1.2, 28);
  private farMode = false;
  private manualOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;

  constructor(private camera: THREE.PerspectiveCamera) {}

  // Direction "joystick up" walks towards
  get walkYaw(): number {
    return this.yaw;
  }

  // Drag right looks right, drag up looks up
  look(dx: number, dy: number) {
    if (dx === 0 && dy === 0) return;
    this.yaw -= dx * LOOK_SPEED;
    this.yawOffset = wrapAngle(this.yawOffset - dx * LOOK_SPEED);
    this.pitchOffset += dy * LOOK_SPEED;
    this.lookIdle = 0;
  }

  recenter(heading: number) {
    this.yaw = heading;
    this.yawOffset = 0;
    this.pitchOffset = 0;
    this.lookIdle = Infinity;
  }

  // While moving, ease the view back behind Kenzo or the vehicle
  private driftBehind(dt: number, heading: number, mode: CameraMode, moving: boolean) {
    if (mode !== this.lastMode) {
      if (mode === 'foot') this.yaw = heading + this.yawOffset;
      else if (this.lastMode === 'foot') this.yawOffset = 0;
      this.lastMode = mode;
    }
    this.lookIdle += dt;
    if (!moving || this.lookIdle < LOOK_HOLD) return;
    if (mode === 'foot') {
      const diff = wrapAngle(heading - this.yaw);
      // Walking towards the camera must not spin the view around
      if (Math.abs(diff) < 2.2) this.yaw += diff * (1 - Math.exp(-0.9 * dt));
    } else {
      this.yawOffset *= Math.exp(-3 * dt);
    }
    this.pitchOffset *= Math.exp(-1.2 * dt);
  }

  toggleDistance(): boolean {
    this.farMode = !this.farMode;
    this.manualOverride = null;
    return this.farMode;
  }

  setManualPose(pos: [number, number, number] | null, look?: [number, number, number]) {
    if (!pos || !look) {
      this.manualOverride = null;
      return;
    }
    this.manualOverride = {
      pos: new THREE.Vector3(...pos),
      look: new THREE.Vector3(...look),
    };
    this.currentPos.copy(this.manualOverride.pos);
    this.currentLook.copy(this.manualOverride.look);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  snap(targetPos: THREE.Vector3, heading: number, mode: CameraMode) {
    if (this.manualOverride) return;
    this.recenter(heading);
    this.lastMode = mode;
    const { desiredPos, desiredLook } = this.computeTargets(targetPos, heading, mode);
    this.currentPos.copy(desiredPos);
    this.currentLook.copy(desiredLook);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  update(dt: number, targetPos: THREE.Vector3, heading: number, mode: CameraMode, moving: boolean) {
    if (this.manualOverride) {
      this.camera.position.copy(this.manualOverride.pos);
      this.camera.lookAt(this.manualOverride.look);
      return;
    }
    this.driftBehind(dt, heading, mode, moving);
    const { desiredPos, desiredLook } = this.computeTargets(targetPos, heading, mode);
    // Follow the finger tightly while looking around, glide otherwise
    const looking = this.lookIdle < 0.4;
    const smoothPos = 1 - Math.exp(-(looking ? 20 : 6.5) * dt);
    const smoothLook = 1 - Math.exp(-(looking ? 20 : 10) * dt);
    this.currentPos.lerp(desiredPos, smoothPos);
    this.currentLook.lerp(desiredLook, smoothLook);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  private computeTargets(targetPos: THREE.Vector3, heading: number, mode: CameraMode) {
    const scale = this.farMode ? 1.45 : 1.0;
    let dist = 5.6 * scale;
    let height = 2.6 * scale;
    let lookAhead = 2.2;

    if (mode === 'car') {
      dist = 8.4 * scale;
      height = 3.8 * scale;
      lookAhead = 4.0;
    } else if (mode === 'angkot') {
      dist = 9.4 * scale;
      height = 4.5 * scale;
      lookAhead = 4.2;
    } else if (mode === 'motorbike') {
      dist = 6.2 * scale;
      height = 3.0 * scale;
      lookAhead = 3.2;
    }

    const camYaw = mode === 'foot' ? this.yaw : heading + this.yawOffset;
    const focusY = targetPos.y + (mode === 'foot' ? 1.25 : 1.35);

    // Orbit around the target. Once the camera is down at ground level it stays there and
    // tilts up instead, so tall landmarks can be looked at from the street.
    const rise = height - (focusY - targetPos.y);
    const radius = Math.hypot(dist, rise);
    const pitch = THREE.MathUtils.clamp(Math.atan2(rise, dist) + this.pitchOffset, MIN_PITCH, MAX_PITCH);
    this.pitchOffset = pitch - Math.atan2(rise, dist);
    const orbit = Math.max(0, pitch);
    const tiltUp = Math.max(0, -pitch);
    const flat = Math.cos(orbit) * radius;

    const desiredPos = new THREE.Vector3(
      targetPos.x - Math.sin(camYaw) * flat,
      focusY + Math.sin(orbit) * radius,
      targetPos.z - Math.cos(camYaw) * flat
    );

    const desiredLook = new THREE.Vector3(
      targetPos.x + Math.sin(camYaw) * lookAhead,
      focusY + Math.tan(tiltUp) * (flat + lookAhead),
      targetPos.z + Math.cos(camYaw) * lookAhead
    );

    return { desiredPos, desiredLook };
  }
}
