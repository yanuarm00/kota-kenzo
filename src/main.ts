import './style.css';
import * as THREE from 'three';
import { COLORS, plasticMat } from './palette';
import { buildCityWorld } from './world';
import { BlockyPlayer } from './character';
import { ArcadeVehicle } from './vehicles';
import { GameControls } from './controls';
import { FollowCamera } from './camera';
import { sfx } from './audio';
import { createPostProcessing } from './postprocessing';

// Renderer: WebGLRenderer with capped pixel ratio for smooth tablet performance
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

// Scene & sunny Surabaya sky
const scene = new THREE.Scene();
scene.background = new THREE.Color(COLORS.skyBlue);
scene.fog = new THREE.Fog(COLORS.skyBlue, 75, 165);

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.3, 240);
const followCam = new FollowCamera(camera);
const post = createPostProcessing(renderer, scene, camera);

// Bright cheerful daytime lighting
const hemi = new THREE.HemisphereLight(0xdff4ff, 0x4b8f4c, 0.95);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff7e6, 1.45);
sun.position.set(42, 68, 36);
sun.castShadow = true;
sun.shadow.mapSize.width = 1024;
sun.shadow.mapSize.height = 1024;
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 180;
const d = 64;
sun.shadow.camera.left = -d;
sun.shadow.camera.right = d;
sun.shadow.camera.top = d;
sun.shadow.camera.bottom = -d;
sun.shadow.bias = -0.0005;
scene.add(sun);

// Instanced blocky toy clouds floating in the sky
const cloudGroup = new THREE.Group();
const cloudMat = plasticMat(COLORS.white, { roughness: 0.9 });
const cloudGeo = new THREE.BoxGeometry(1, 1, 1);
const cloudSpecs: [number, number, number, number, number, number][] = [
  [-45, 34, -38, 12, 3, 6],
  [-38, 36, -38, 7, 2.5, 5],
  [26, 38, -42, 14, 3.2, 7],
  [33, 40, -42, 8, 2.4, 5],
  [-22, 35, 34, 11, 2.8, 6],
  [44, 33, 24, 13, 3, 6],
  [0, 42, -12, 10, 2.5, 5],
];
const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudSpecs.length);
const cloudDummy = new THREE.Object3D();
cloudSpecs.forEach(([x, y, z, sx, sy, sz], i) => {
  cloudDummy.position.set(x, y, z);
  cloudDummy.scale.set(sx, sy, sz);
  cloudDummy.updateMatrix();
  cloudInst.setMatrixAt(i, cloudDummy.matrix);
});
cloudGroup.add(cloudInst);
scene.add(cloudGroup);

// Build City World
const world = buildCityWorld();
scene.add(world.group);

// Build Blocky Player (Kenzo)
const player = new BlockyPlayer();
scene.add(player.root);

// Build 3 Drivable Vehicles placed right around the central intersection & Warung
const vehicles: ArcadeVehicle[] = [
  new ArcadeVehicle({
    id: 'mobil-merah',
    name: 'Mobil Merah',
    emoji: '🚗',
    kind: 'car',
    x: 4.5,
    z: -4.5,
    heading: Math.PI,
  }),
  new ArcadeVehicle({
    id: 'motor-bebek',
    name: 'Motor Bebek',
    emoji: '🛵',
    kind: 'motorbike',
    x: -4.8,
    z: -2.5,
    heading: -Math.PI * 0.75,
  }),
  new ArcadeVehicle({
    id: 'angkot-biru',
    name: 'Angkot',
    emoji: '🚐',
    kind: 'angkot',
    x: -16,
    z: 0,
    heading: Math.PI / 2,
  }),
];
for (const v of vehicles) {
  scene.add(v.root);
}

// HUD elements
const modeIconEl = document.getElementById('mode-icon')!;
const modeLabelEl = document.getElementById('mode-label')!;
const speedPillEl = document.getElementById('speed-pill')!;
const speedValueEl = document.getElementById('speed-value')!;
const starCountEl = document.getElementById('star-count')!;
const toastEl = document.getElementById('toast')!;
const startOverlay = document.getElementById('start-overlay')!;
const btnStart = document.getElementById('btn-start')!;

let toastTimer = 0;
function showToast(msg: string, seconds = 2.4) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  toastTimer = seconds;
}

// Game State
let activeVehicle: ArcadeVehicle | null = null;
let starsCollected = 0;
const totalStars = world.stars.length;

function updateModeHUD() {
  if (activeVehicle) {
    modeIconEl.textContent = activeVehicle.emoji;
    modeLabelEl.textContent = activeVehicle.name;
    speedPillEl.classList.remove('hidden');
  } else {
    modeIconEl.textContent = '🚶';
    modeLabelEl.textContent = 'Jalan Kaki';
    speedPillEl.classList.add('hidden');
  }
}

function enterVehicle(v: ArcadeVehicle) {
  activeVehicle = v;
  sfx.enterVehicle();

  if (v.kind === 'motorbike') {
    // Attach Kenzo visibly onto the Motor Bebek seat!
    v.seatMount.add(player.root);
    player.root.position.set(0, 0, 0);
    player.root.rotation.set(0, 0, 0);
    player.root.visible = true;
    player.setRidingMotorbikePose(true);
  } else {
    player.root.visible = false;
  }

  updateModeHUD();
  showToast(`Naik ${v.name}! Tekan GAS untuk jalan 🚀`);
}

function exitVehicle() {
  if (!activeVehicle) return;
  const v = activeVehicle;
  sfx.exitVehicle();

  const exitPos = v.getExitPosition();
  if (v.kind === 'motorbike') {
    scene.add(player.root);
    player.setRidingMotorbikePose(false);
  }
  player.position.copy(exitPos);
  player.heading = v.heading;
  player.vy = 0;
  player.onGround = true;
  player.root.visible = true;
  player.syncTransform();

  activeVehicle = null;
  updateModeHUD();
  showToast('Turun dari kendaraan 🚶');
}

function findNearestVehicle(): ArcadeVehicle | null {
  let best: ArcadeVehicle | null = null;
  let bestDist = 4.8;
  for (const v of vehicles) {
    const dist = Math.hypot(v.position.x - player.position.x, v.position.z - player.position.z);
    if (dist < bestDist) {
      bestDist = dist;
      best = v;
    }
  }
  return best;
}

const controls = new GameControls(() => {
  sfx.unlock();
});

btnStart.addEventListener('click', () => {
  sfx.unlock();
  startOverlay.classList.add('hidden');
  showToast('Selamat datang di Kota Kenzo! 🏙️', 3.0);
});

// Snap initial camera
followCam.snap(player.position, player.heading, 'foot');
updateModeHUD();

// Resize handler
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  post.resize(window.innerWidth, window.innerHeight);
});

// Main Loop
let lastTime = performance.now();
let elapsed = 0;

function tick(now: number) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  elapsed += dt;

  const input = controls.poll();

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toastEl.classList.add('hidden');
  }

  if (input.cameraTogglePressed) {
    const far = followCam.toggleDistance();
    showToast(far ? 'Kamera: Jauh 🎥' : 'Kamera: Dekat 🎥', 1.4);
  }

  if (input.resetPressed) {
    if (activeVehicle) {
      activeVehicle.position.set(0, 0.08, 0);
      activeVehicle.speed = 0;
      activeVehicle.syncTransform();
    } else {
      player.position.set(0, 0.08, 3.5);
      player.vy = 0;
      player.syncTransform();
    }
    showToast('Kembali ke tengah kota 🏠', 1.5);
  }

  // Enter / Exit Vehicle
  if (input.enterPressed) {
    if (activeVehicle) {
      exitVehicle();
    } else {
      const near = findNearestVehicle();
      if (near) enterVehicle(near);
    }
  }

  // Horn
  if (input.hornPressed && activeVehicle) {
    sfx.horn(activeVehicle.kind === 'motorbike');
    showToast(activeVehicle.kind === 'motorbike' ? 'Tit-tit! 🛵' : 'Tin-tin! 📢', 1.0);
  }

  // Update Player or Active Vehicle
  if (activeVehicle) {
    // Allow either dedicated GAS/REM buttons OR pushing joystick up/down for throttle/brake
    const throttle = input.gas ? 1 : input.joyY < -0.25 ? -input.joyY : 0;
    const brake = input.brake ? 1 : input.joyY > 0.25 ? input.joyY : 0;

    for (const v of vehicles) {
      v.update(
        dt,
        v === activeVehicle ? { throttle, brake, steer: input.joyX } : null,
        world.colliders,
        vehicles,
        world.worldHalfSize
      );
    }

    const kmh = Math.round(Math.abs(activeVehicle.speed) * 3.6);
    speedValueEl.textContent = String(kmh);
    controls.setModeUI({ inVehicle: true });
    followCam.update(dt, activeVehicle.position, activeVehicle.heading, activeVehicle.kind);
  } else {
    player.update(
      dt,
      input.joyX,
      input.joyY,
      input.running,
      input.jumpPressed,
      world.colliders,
      world.worldHalfSize,
      () => sfx.jump()
    );

    for (const v of vehicles) {
      v.update(dt, null, world.colliders, vehicles, world.worldHalfSize);
    }

    const near = findNearestVehicle();
    controls.setModeUI({
      inVehicle: false,
      nearbyVehicle: near ? { name: near.name, emoji: near.emoji } : null,
    });
    followCam.update(dt, player.position, player.heading, 'foot');
  }

  // Check Star Collection
  const actorPos = activeVehicle ? activeVehicle.position : player.position;
  const pickRadius = activeVehicle ? 2.6 : 1.7;
  for (const s of world.stars) {
    if (s.collected) continue;
    const dist = Math.hypot(s.x - actorPos.x, s.z - actorPos.z);
    if (dist < pickRadius) {
      s.collected = true;
      s.mesh.visible = false;
      starsCollected++;
      starCountEl.textContent = `${starsCollected} / ${totalStars}`;
      sfx.star();
      if (starsCollected === totalStars) {
        showToast('HEBAT KENZO! Semua 12 bintang terkumpul! ⭐🎉', 4.5);
      } else {
        showToast(`Dapat Bintang! ⭐ (${starsCollected}/${totalStars})`, 1.6);
      }
    }
  }

  // Gentle cloud drift & world animation
  cloudGroup.position.x = Math.sin(elapsed * 0.04) * 14;
  world.update(dt, elapsed);

  post.render();
}

requestAnimationFrame(tick);

// Programmatic test/inspection hook for automated QA
(window as unknown as Record<string, unknown>).__KOTA_KENZO__ = {
  startGame() {
    startOverlay.classList.add('hidden');
  },
  getState() {
    return {
      mode: activeVehicle ? activeVehicle.id : 'foot',
      playerPos: player.position.toArray(),
      starsCollected,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      vehicles: vehicles.map((v) => ({
        id: v.id,
        pos: v.position.toArray(),
        speed: v.speed,
      })),
    };
  },
  enterVehicleById(id: string) {
    const v = vehicles.find((item) => item.id === id);
    if (!v) return false;
    if (activeVehicle) exitVehicle();
    enterVehicle(v);
    followCam.snap(v.position, v.heading, v.kind);
    return true;
  },
  exitCurrentVehicle() {
    if (!activeVehicle) return false;
    exitVehicle();
    followCam.snap(player.position, player.heading, 'foot');
    return true;
  },
  teleportPlayer(x: number, z: number, heading = Math.PI) {
    if (activeVehicle) exitVehicle();
    player.position.set(x, 0.08, z);
    player.heading = heading;
    player.syncTransform();
    followCam.snap(player.position, player.heading, 'foot');
  },
  driveActiveVehicle(x: number, z: number, heading: number, speed = 8) {
    if (!activeVehicle) return false;
    activeVehicle.position.set(x, 0.08, z);
    activeVehicle.heading = heading;
    activeVehicle.speed = speed;
    activeVehicle.syncTransform();
    followCam.snap(activeVehicle.position, activeVehicle.heading, activeVehicle.kind);
    return true;
  },
};
