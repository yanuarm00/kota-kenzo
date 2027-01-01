import * as THREE from 'three';

export class FollowCamera {
  private currentPos = new THREE.Vector3(82, 4, 30);
  private currentLook = new THREE.Vector3(74, 1.2, 28);
  private farMode = false;
  private manualOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;

  constructor(private camera: THREE.PerspectiveCamera) {}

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

  snap(targetPos: THREE.Vector3, heading: number, mode: 'foot' | 'car' | 'motorbike' | 'angkot') {
    if (this.manualOverride) return;
    const { desiredPos, desiredLook } = this.computeTargets(targetPos, heading, mode);
    this.currentPos.copy(desiredPos);
    this.currentLook.copy(desiredLook);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  update(dt: number, targetPos: THREE.Vector3, heading: number, mode: 'foot' | 'car' | 'motorbike' | 'angkot') {
    if (this.manualOverride) {
      this.camera.position.copy(this.manualOverride.pos);
      this.camera.lookAt(this.manualOverride.look);
      return;
    }
    const { desiredPos, desiredLook } = this.computeTargets(targetPos, heading, mode);
    const smoothPos = 1 - Math.exp(-6.5 * dt);
    const smoothLook = 1 - Math.exp(-10.0 * dt);
    this.currentPos.lerp(desiredPos, smoothPos);
    this.currentLook.lerp(desiredLook, smoothLook);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  private computeTargets(targetPos: THREE.Vector3, heading: number, mode: 'foot' | 'car' | 'motorbike' | 'angkot') {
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

    const camYaw = heading;
    const backX = -Math.sin(camYaw) * dist;
    const backZ = -Math.cos(camYaw) * dist;

    const desiredPos = new THREE.Vector3(
      targetPos.x + backX,
      Math.max(1.6, targetPos.y + height),
      targetPos.z + backZ
    );

    const desiredLook = new THREE.Vector3(
      targetPos.x + Math.sin(camYaw) * lookAhead,
      targetPos.y + (mode === 'foot' ? 1.25 : 1.35),
      targetPos.z + Math.cos(camYaw) * lookAhead
    );

    return { desiredPos, desiredLook };
  }
}
