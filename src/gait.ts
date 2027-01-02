import * as THREE from 'three';

export interface GaitRig {
  body: THREE.Group;
  upperBody: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  leftFoot: THREE.Group;
  rightFoot: THREE.Group;
  legLength: number;
}

export interface GaitState {
  phase: number; // radians, 2*PI = full left+right stride
  moveBlend: number; // 0 = idle, 1 = full stride
  runBlend: number; // 0 = walk, 1 = run
  idleTime: number; // seconds for subtle breathing
  landSquash: number; // 0..1 landing knee absorption
  stepHalf?: number; // half-stride distance along +Z (defaults proportional to legLength)
}

const TWO_PI = Math.PI * 2;

function solveLeg(
  cyclePhase: number,
  legLength: number,
  stepHalf: number,
  runBlend: number
): { hipX: number; kneeX: number; footX: number } {
  const p = ((cyclePhase % TWO_PI) + TWO_PI) % TWO_PI;
  if (p < Math.PI) {
    // STANCE phase: planted foot sweeps linearly backward at exact ground speed (zero foot sliding!)
    const u = p / Math.PI;
    const footZ = stepHalf * (1 - 2 * u);
    const kneeAccept =
      Math.sin(Math.min(1, u * 2.5) * Math.PI) * (0.10 + runBlend * 0.24) +
      Math.pow(Math.max(0, u - 0.65) / 0.35, 1.4) * (0.06 + runBlend * 0.14);
    const hipX = -Math.atan2(footZ, legLength) - kneeAccept * 0.28;
    const kneeX = kneeAccept;

    // Ankle rolls smoothly: heel-strike toes up (-0.22) -> flat -> toe-off push (+0.34)
    const flatFoot = -(hipX + kneeX);
    let pitchOffset = 0;
    if (u < 0.22) {
      const k = 1 - u / 0.22;
      pitchOffset = -0.22 * k * k;
    } else if (u > 0.68) {
      const k = (u - 0.68) / 0.32;
      pitchOffset = (0.34 + runBlend * 0.18) * k * k;
    }
    return { hipX, kneeX, footX: flatFoot + pitchOffset };
  }

  // SWING phase: knee lifts forward cleanly to clear the asphalt and lands softly on the heel
  const u = (p - Math.PI) / Math.PI;
  const swingT = 0.5 - 0.5 * Math.cos(u * Math.PI);
  const footZ = stepHalf * (-1 + 2 * swingT);
  const kneeLift = Math.sin(u * Math.PI);
  const kneeX = kneeLift * (0.58 + runBlend * 0.62);
  const hipX = -Math.atan2(footZ, legLength) - kneeX * 0.38;
  // Slight plantarflexion leaving ground, then dorsiflexion clearing toe and preparing heel-strike
  const footX =
    -(hipX + kneeX * 0.55) +
    (u < 0.25 ? 0.24 * (1 - u / 0.25) : -0.18 * Math.sin(((u - 0.25) / 0.75) * Math.PI * 0.85));
  return { hipX, kneeX, footX };
}

export function applyGroundedGait(rig: GaitRig, state: GaitState) {
  const m = Math.max(0, Math.min(1, state.moveBlend));
  const r = Math.max(0, Math.min(1, state.runBlend));
  const ph = state.phase;
  const stepHalf = state.stepHalf ?? rig.legLength * (0.56 + r * 0.34);

  const lLeg = solveLeg(ph, rig.legLength, stepHalf, r);
  const rLeg = solveLeg(ph + Math.PI, rig.legLength, stepHalf, r);

  // Subtle idle breathing & posture
  const breath = Math.sin(state.idleTime * 2.1);
  const breathAmt = (1 - m) * 0.012;

  // Double-frequency pelvic vertical bounce:
  // walk = lowest at heel strike (double support), highest at mid-stance passing
  // run = deeper elastic bounce with slight aerial rise mid-swing
  const doubleCycle = 0.5 - 0.5 * Math.cos(2 * ph); // 0 at heel strike, 1 at mid-stance
  const walkDrop = Math.min(0.055, (stepHalf * stepHalf) / (2.4 * rig.legLength));
  const bobWalk = doubleCycle * (walkDrop * 1.15) - walkDrop * 0.75;
  const bobRun = (doubleCycle - 0.35) * (rig.legLength * 0.14);
  const bobMove = THREE.MathUtils.lerp(bobWalk, bobRun, r);

  const squash = Math.max(0, Math.min(1, state.landSquash));
  const squashDrop = squash * rig.legLength * 0.14;

  // Pelvic roll & counter-yaw
  const pelvicRoll = Math.sin(ph) * (0.048 + r * 0.032) * m;
  const pelvicYaw = Math.cos(ph) * (0.065 + r * 0.04) * m;
  const torsoTwist = -pelvicYaw * 1.35;
  const forwardLean = (0.04 + r * 0.19) * m + squash * 0.1;

  // Natural opposite arm swing with bent elbows
  const armBase = 0.42 + r * 0.48;
  const lArmX = (-Math.cos(ph) * armBase) * m + breath * 0.02 * (1 - m);
  const rArmX = (Math.cos(ph) * armBase) * m - breath * 0.02 * (1 - m);
  const lElbowX = -(0.16 * (1 - m) + (0.28 + r * 0.85 + Math.max(0, -Math.cos(ph)) * 0.35) * m);
  const rElbowX = -(0.16 * (1 - m) + (0.28 + r * 0.85 + Math.max(0, Math.cos(ph)) * 0.35) * m);

  // Subtle shoulder sway & head counter-stabilization
  rig.body.position.y = bobMove * m + breathAmt - squashDrop;
  rig.body.rotation.z = pelvicRoll;
  rig.body.rotation.y = pelvicYaw;
  rig.body.rotation.x = 0;

  rig.upperBody.rotation.y = torsoTwist;
  rig.upperBody.rotation.x = forwardLean + breath * 0.014 * (1 - m);
  rig.upperBody.rotation.z = -pelvicRoll * 0.7;

  rig.head.rotation.y = -torsoTwist * 0.48;
  rig.head.rotation.x = -forwardLean * 0.55 - breath * 0.01 * (1 - m);

  const lLegTargetHip = lLeg.hipX * m - squash * 0.38;
  const rLegTargetHip = rLeg.hipX * m - squash * 0.38;
  const lLegTargetKnee = lLeg.kneeX * m + squash * 0.74;
  const rLegTargetKnee = rLeg.kneeX * m + squash * 0.74;
  const lFootTarget = lLeg.footX * m - squash * 0.36;
  const rFootTarget = rLeg.footX * m - squash * 0.36;

  rig.leftLeg.rotation.x = lLegTargetHip;
  rig.rightLeg.rotation.x = rLegTargetHip;
  rig.leftShin.rotation.x = lLegTargetKnee;
  rig.rightShin.rotation.x = rLegTargetKnee;
  rig.leftFoot.rotation.x = lFootTarget;
  rig.rightFoot.rotation.x = rFootTarget;

  rig.leftArm.rotation.x = lArmX;
  rig.rightArm.rotation.x = rArmX;
  rig.leftArm.rotation.z = -0.06 * (1 - m) - 0.08 * m;
  rig.rightArm.rotation.z = 0.06 * (1 - m) + 0.08 * m;
  rig.leftForearm.rotation.x = lElbowX;
  rig.rightForearm.rotation.x = rElbowX;
}
