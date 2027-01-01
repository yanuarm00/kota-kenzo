import * as THREE from 'three';

export class FollowCamera {
  private currentPos = new THREE.Vector3(0, 7, 13);
  private currentLook = new THREE.Vector3(0, 1.5, 0);
  private farMode = false;

  constructor(private camera: THREE.PerspectiveCamera) {}

  toggleDistance(): boolean {
    this.farMode = !this.farMode;
    return this.farMode;
  }

  snap(targetPos: THREE.Vector3, heading: number, mode: 'foot' | 'car' | 'motorbike' | 'angkot') {
    const { desiredPos, desiredLook } = this.computeTargets(targetPos, heading, mode);
    this.currentPos.copy(desiredPos);
    this.currentLook.copy(desiredLook);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  update(dt: number, targetPos: THREE.Vector3, heading: number, mode: 'foot' | 'car' | 'motorbike' | 'angkot') {
    const { desiredPos, desiredLook } = this.computeTargets(targetPos, heading, mode);
    const smoothPos = 1 - Math.exp(-6.5 * dt);
    const smoothLook = 1 - Math.exp(-10.0 * dt);
    this.currentPos.lerp(desiredPos, smoothPos);
    this.currentLook.lerp(desiredLook, smoothLook);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  private computeTargets(targetPos: THREE.Vector3, heading: number, mode: 'foot' | 'car' | 'motorbike' | 'angkot') {
    const scale = this.farMode ? 1.38 : 1.0;
    let dist = 9.0 * scale;
    let height = 5.0 * scale;
    let lookAhead = 2.0;

    if (mode === 'car') {
      dist = 10.5 * scale;
      height = 5.4 * scale;
      lookAhead = 3.2;
    } else if (mode === 'angkot') {
      dist = 11.8 * scale;
      height = 6.2 * scale;
      lookAhead = 3.4;
    } else if (mode === 'motorbike') {
      dist = 8.4 * scale;
      height = 4.5 * scale;
      lookAhead = 2.8;
    }

    // For foot mode, use a gentle fixed-angle / light-follow hybrid so joystick movement stays intuitive
    let camYaw = heading;
    if (mode === 'foot') {
      // Gentle fixed-north-west-ish angle makes twin-thumb walking super easy for a 6-year-old
      camYaw = Math.PI;
    }

    const backX = -Math.sin(camYaw) * dist;
    const backZ = -Math.cos(camYaw) * dist;

    const desiredPos = new THREE.Vector3(
      targetPos.x + backX,
      Math.max(2.2, targetPos.y + height),
      targetPos.z + backZ
    );

    const desiredLook = new THREE.Vector3(
      targetPos.x + Math.sin(camYaw) * lookAhead,
      targetPos.y + (mode === 'foot' ? 1.5 : 1.4),
      targetPos.z + Math.cos(camYaw) * lookAhead
    );

    return { desiredPos, desiredLook };
  }
}
