import './style.css';
import * as THREE from 'three';
import { buildSurabayaWorld, type SurabayaMapData } from './surabayaWorld';
import { RealisticKidPlayer } from './character';
import { ArcadeVehicle } from './vehicles';
import { GameControls } from './controls';
import { FollowCamera } from './camera';
import { DriveFeel } from './driveFeel';
import { SurabayaMinimap } from './minimap';
import { sfx } from './audio';
import { createPostProcessing, type GraphicsQuality } from './postprocessing';
import { createSkyDome, installAtmosphereFog, SKY } from './atmosphere';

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
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const skyDome = createSkyDome();
skyDome.mesh.scale.setScalar(4.0); // radius 800m for 1.5x2km city
scene.add(skyDome.mesh);
const atmosphereFog = installAtmosphereFog(scene);
scene.fog = new THREE.Fog(SKY.day.horizon, 120, 640);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.3, 950);
const followCam = new FollowCamera(camera);
const post = createPostProcessing(renderer, scene, camera);
const driveFeel = new DriveFeel(scene, camera, post.setSpeedBlur);

// Warm Surabaya sun + cool sky fill
const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5c6858, 1.0);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffe7c2, 1.5);
sun.shadow.radius = 3;
sun.shadow.normalBias = 0.03;
sun.position.set(60, 95, 50);
sun.castShadow = true;
sun.shadow.mapSize.width = 1024;
sun.shadow.mapSize.height = 1024;
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 260;
const shadowSpan = 65;
sun.shadow.camera.left = -shadowSpan;
sun.shadow.camera.right = shadowSpan;
sun.shadow.camera.top = shadowSpan;
sun.shadow.camera.bottom = -shadowSpan;
sun.shadow.bias = -0.0005;
scene.add(sun);
scene.add(sun.target);

// Soft fill that follows Kenzo at night so he stays readable
const playerFill = new THREE.PointLight(0xbcd4ff, 0, 9, 1.5);
scene.add(playerFill);

// Subtle night starfield
const nightSkyGroup = new THREE.Group();
nightSkyGroup.visible = false;
const skyStarGeo = new THREE.BufferGeometry();
const skyStarPos = new Float32Array(260 * 3);
for (let i = 0; i < 260; i++) {
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.random() * Math.PI * 0.42 + 0.08;
  const r = 680;
  skyStarPos[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
  skyStarPos[i * 3 + 1] = Math.sin(phi) * r + 40;
  skyStarPos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
}
skyStarGeo.setAttribute('position', new THREE.BufferAttribute(skyStarPos, 3));
const skyStars = new THREE.Points(
  skyStarGeo,
  new THREE.PointsMaterial({ color: 0xe6f0ff, size: 3.0, sizeAttenuation: true, fog: false })
);
nightSkyGroup.add(skyStars);
scene.add(nightSkyGroup);

// Player & Realistic Surabaya Vehicles (parked along Jalan Pahlawan near Tugu Pahlawan)
const player = new RealisticKidPlayer();
scene.add(player.root);

const vehicles: ArcadeVehicle[] = [
  new ArcadeVehicle({
    id: 'mobil-merah',
    name: 'Mobil Merah',
    emoji: '🚗',
    kind: 'car',
    x: 85.5,
    z: 18,
    heading: 0.06,
  }),
  new ArcadeVehicle({
    id: 'motor-bebek',
    name: 'Motor Skutik',
    emoji: '🛵',
    kind: 'motorbike',
    x: 81.0,
    z: 32,
    heading: 0.06,
  }),
  new ArcadeVehicle({
    id: 'angkot-biru',
    name: 'Angkot Surabaya',
    emoji: '🚐',
    kind: 'angkot',
    x: 86.0,
    z: 48,
    heading: 0.06,
  }),
];
for (const v of vehicles) scene.add(v.root);

// Controls & HUD elements
const controls = new GameControls(() => sfx.unlock());
const modeIcon = document.getElementById('mode-icon')!;
const modeLabel = document.getElementById('mode-label')!;
const speedPill = document.getElementById('speed-pill')!;
const speedValue = document.getElementById('speed-value')!;
const starCountEl = document.getElementById('star-count')!;
const toastEl = document.getElementById('toast')!;
const startOverlay = document.getElementById('start-overlay')!;
const btnStart = document.getElementById('btn-start')!;
const btnTime = document.getElementById('btn-time') as HTMLButtonElement;
const btnQuality = document.getElementById('btn-quality') as HTMLButtonElement;
const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const minimapLabel = document.getElementById('minimap-label')!;

let world: ReturnType<typeof buildSurabayaWorld> | null = null;
let minimap: SurabayaMinimap | null = null;
let started = false;
let activeVehicle: ArcadeVehicle | null = null;
let nearestVehicle: ArcadeVehicle | null = null;
let starsCollected = 0;
let toastTimer = 0;
let isNightMode = false;
let currentQuality: GraphicsQuality = 'medium';
let manualQualityLocked = false;
let fpsFrames = 0;
let fpsAccum = 0;
let measuredFps = 60;
let lowFpsStreak = 0;
let frameCount = 0;

function showToast(msg: string, seconds = 2.6) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  toastTimer = seconds;
}

function detectInitialQuality(): GraphicsQuality {
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;
  if (!isTouch && cores >= 6 && mem >= 8) return 'high';
  if (cores <= 4 || mem <= 3) return 'low';
  return 'medium';
}

const QUALITY_LABELS: Record<GraphicsQuality, string> = {
  low: 'Ringan',
  medium: 'Sedang',
  high: 'Tinggi',
};

// The label lives in its own span so narrow screens can show the icon alone
function setIconButton(btn: HTMLButtonElement, icon: string, label: string) {
  btn.querySelector('.icon-btn-emoji')!.textContent = icon;
  btn.querySelector('.icon-btn-label')!.textContent = label;
}

function applyQuality(q: GraphicsQuality, showNotice = false) {
  currentQuality = q;
  post.setQuality(q);
  if (world) world.setQuality(q);
  for (const v of vehicles) v.setBakedAO(true);

  const shadowSize = q === 'low' ? 512 : q === 'medium' ? 1024 : 2048;
  if (sun.shadow.mapSize.width !== shadowSize) {
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
  }
  setIconButton(btnQuality, '⚙️', QUALITY_LABELS[q]);
  if (showNotice) showToast('Grafis: ' + QUALITY_LABELS[q], 1.8);
}

function applyTimeOfDay(night: boolean, showNotice = false) {
  isNightMode = night;
  if (world) world.setNightMode(night);
  post.setNightMode(night);
  driveFeel.setNightMode(night);
  for (const v of vehicles) v.setNightMode(night);

  if (night) {
    skyDome.setNightMode(true);
    atmosphereFog.setNightMode(true);
    scene.fog = new THREE.Fog(SKY.night.horizon, 65, 410);
    hemi.color.setHex(0x4b77be);
    hemi.groundColor.setHex(0x1b2436);
    hemi.intensity = 0.65;
    sun.color.setHex(0x9ec5ff);
    sun.intensity = 0.55;
    renderer.toneMappingExposure = 0.96;
    playerFill.intensity = 12;
    nightSkyGroup.visible = true;

    setIconButton(btnTime, '🌙', 'Malam');
    btnTime.classList.remove('btn-time-day');
    btnTime.classList.add('btn-time-night');
  } else {
    skyDome.setNightMode(false);
    atmosphereFog.setNightMode(false);
    scene.fog = new THREE.Fog(SKY.day.horizon, 120, 640);
    hemi.color.setHex(0xcfe6ff);
    hemi.groundColor.setHex(0x5c6858);
    hemi.intensity = 1.0;
    sun.color.setHex(0xffe7c2);
    sun.intensity = 1.5;
    playerFill.intensity = 0;
    renderer.toneMappingExposure = 1.05;
    nightSkyGroup.visible = false;

    setIconButton(btnTime, '☀️', 'Siang');
    btnTime.classList.remove('btn-time-night');
    btnTime.classList.add('btn-time-day');
  }

  if (showNotice) {
    showToast(night ? 'Mode Malam: Lampu Surabaya & jalan basah! 🌙' : 'Mode Siang: Surabaya cerah! ☀️', 2.0);
  }
}

btnTime.addEventListener('click', () => {
  sfx.unlock();
  applyTimeOfDay(!isNightMode, true);
});

window.addEventListener('keydown', (e) => {
  // Ignore auto-repeat: holding N must not flash between day and night
  if (e.code === 'KeyN' && !e.repeat) applyTimeOfDay(!isNightMode, true);
});

btnQuality.addEventListener('click', () => {
  sfx.unlock();
  manualQualityLocked = true;
  const next: GraphicsQuality = currentQuality === 'low' ? 'medium' : currentQuality === 'medium' ? 'high' : 'low';
  applyQuality(next, true);
});

function updateModeHUD() {
  if (activeVehicle) {
    modeIcon.textContent = activeVehicle.emoji;
    modeLabel.textContent = activeVehicle.name;
    speedPill.classList.remove('hidden');
    controls.setModeUI({ inVehicle: true, nearbyVehicle: null });
  } else {
    modeIcon.textContent = '🚶';
    modeLabel.textContent = 'Jalan Kaki';
    speedPill.classList.add('hidden');
    controls.setModeUI({ inVehicle: false, nearbyVehicle: nearestVehicle });
  }
}

function enterVehicle(v: ArcadeVehicle) {
  activeVehicle = v;
  sfx.enterVehicle();
  if (v.kind === 'motorbike') {
    player.setRidingMotorbikePose(true);
    v.seatMount.add(player.root);
    player.root.position.set(0, 0, 0);
    player.root.rotation.set(0, 0, 0);
    player.root.visible = true;
  } else {
    player.root.visible = false;
  }
  updateModeHUD();
  showToast('Naik ' + v.name + '! Tekan GAS untuk jalan 🚀', 2.2);
}

function exitVehicle() {
  if (!activeVehicle || !world) return;
  const v = activeVehicle;
  v.speed *= 0.25;
  v.settle();
  const exitPos = v.getExitPosition(player.radius, world.resolveCircle, world.castToWall, vehicles);

  if (player.root.parent !== scene) scene.add(player.root);
  player.setRidingMotorbikePose(false);
  player.position.copy(exitPos);
  player.heading = v.heading;
  player.vy = 0;
  player.onGround = true;
  player.root.visible = true;
  player.syncTransform();

  activeVehicle = null;
  sfx.exitVehicle();
  updateModeHUD();
  showToast('Turun di Surabaya! 🚶', 1.6);
}

// Vehicles are solid for a walking Kenzo; walls win if he would be pushed into one
function keepPlayerOutOfVehicles() {
  if (!world) return;
  for (const v of vehicles) {
    const p = v.pushOut(player.position.x, player.position.z, player.radius);
    if (p.x === player.position.x && p.z === player.position.z) continue;
    const safe = world.resolveCircle(p.x, p.z, player.radius);
    player.position.x = safe.x;
    player.position.z = safe.z;
    player.syncTransform();
  }
}

function findNearestVehicle(): ArcadeVehicle | null {
  let best: ArcadeVehicle | null = null;
  let bestDist = 5.5;
  for (const v of vehicles) {
    const dist = Math.hypot(v.position.x - player.position.x, v.position.z - player.position.z);
    if (dist < bestDist) {
      bestDist = dist;
      best = v;
    }
  }
  return best;
}

function getDistrictLabel(x: number, z: number): string {
  if (Math.hypot(x, z) < 160) return 'Tugu Pahlawan · Surabaya';
  if (z >= 1050 && z <= 1850) {
    if (x > 130 && z > 1420 && z < 1620) return 'Hotel Majapahit · Jl. Tunjungan';
    return 'Jl. Tunjungan · Surabaya';
  }
  if (z >= 680 && z < 1050) return 'Jl. Gemblongan · Surabaya';
  if (z > 140 && z < 680) return 'Jl. Pahlawan · Surabaya';
  return 'Pusat Kota Surabaya';
}

btnStart.addEventListener('click', () => {
  sfx.unlock();
  started = true;
  startOverlay.classList.add('hidden');
  showToast('Selamat datang di Surabaya! Tugu Pahlawan di depanmu 🏛️', 3.0);
  if (document.documentElement.requestFullscreen && window.innerWidth <= 1280) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  post.resize(w, h);
});

const camForward = new THREE.Vector3();
const camRight = new THREE.Vector3();
let lastTime = performance.now();
let elapsed = 0;

function tick(now: number) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  elapsed += dt;
  frameCount++;

  if (!world) {
    post.render();
    return;
  }

  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 1.0) {
    measuredFps = Math.round(fpsFrames / fpsAccum);
    fpsFrames = 0;
    fpsAccum = 0;
    if (started && !manualQualityLocked && elapsed > 4) {
      if (measuredFps < 28 && currentQuality !== 'low') {
        lowFpsStreak++;
        if (lowFpsStreak >= 3) {
          applyQuality(currentQuality === 'high' ? 'medium' : 'low', false);
          lowFpsStreak = 0;
        }
      } else {
        lowFpsStreak = 0;
      }
    }
  }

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
    followCam.setManualPose(null);
    if (activeVehicle) {
      activeVehicle.position.set(85.5, 0.04, 24);
      activeVehicle.heading = 0.06;
      activeVehicle.speed = 0;
      activeVehicle.syncTransform();
      followCam.recenter(activeVehicle.heading);
    } else {
      player.position.set(64, 0.04, 18);
      player.heading = -1.85;
      player.syncTransform();
      followCam.recenter(player.heading);
    }
    showToast('Kembali ke Tugu Pahlawan 🏛️', 1.5);
  }

  if (started) {
    followCam.look(input.lookX, input.lookY);
    if (input.enterPressed) {
      if (activeVehicle) exitVehicle();
      else if (nearestVehicle) enterVehicle(nearestVehicle);
    }

    if (activeVehicle) {
      const gasVal = input.gas ? 1 : Math.max(0, -input.joyY);
      const brakeVal = input.brake ? 1 : Math.max(0, input.joyY);
      activeVehicle.update(dt, gasVal, brakeVal, input.joyX, world.resolveCircle);
      const kmh = Math.round(Math.abs(activeVehicle.speed) * 3.6);
      speedValue.textContent = String(kmh);
      if (input.hornPressed) sfx.horn(activeVehicle.kind === 'motorbike');
      followCam.update(dt, activeVehicle.position, activeVehicle.heading, activeVehicle.kind, Math.abs(activeVehicle.speed) > 1);
    } else {
      // Camera-relative walking so pushing UP on joystick always moves forward into the screen
      camForward.set(Math.sin(followCam.walkYaw), 0, Math.cos(followCam.walkYaw));
      camRight.set(-camForward.z, 0, camForward.x);

      const worldMoveX = camRight.x * input.joyX + camForward.x * (-input.joyY);
      const worldMoveZ = camRight.z * input.joyX + camForward.z * (-input.joyY);

      player.update(dt, worldMoveX, worldMoveZ, input.running, input.jumpPressed, world.resolveCircle, () => sfx.jump());
      keepPlayerOutOfVehicles();
      const nextNearest = findNearestVehicle();
      if (nextNearest !== nearestVehicle) {
        nearestVehicle = nextNearest;
        updateModeHUD();
      }
      const walking = Math.hypot(input.joyX, input.joyY) > 0.08;
      followCam.update(dt, player.position, player.heading, 'foot', walking);
    }

    driveFeel.update(dt, activeVehicle);

    const focusPos = activeVehicle ? activeVehicle.position : player.position;
    const focusHeading = activeVehicle ? activeVehicle.heading : player.heading;

    for (const s of world.stars) {
      if (s.collected) continue;
      const dist = Math.hypot(s.position.x - focusPos.x, s.position.z - focusPos.z);
      if (dist < (activeVehicle ? 4.2 : 2.6)) {
        s.collected = true;
        s.mesh.visible = false;
        starsCollected++;
        starCountEl.textContent = starsCollected + ' / ' + world.stars.length;
        sfx.star();
        if (starsCollected === world.stars.length) {
          showToast('HEBAT KENZO! Semua ' + world.stars.length + ' bintang Surabaya terkumpul! 🏆', 5.0);
        } else {
          showToast('⭐ Bintang ' + starsCollected + '/' + world.stars.length + '!', 1.5);
        }
      }
    }

    world.update(dt, elapsed, focusPos.x, focusPos.z);

    // Keep sun shadow frustum centered on player (snapped to 4m grid to avoid shadow shimmer)
    const sx = Math.round(focusPos.x / 4) * 4;
    const sz = Math.round(focusPos.z / 4) * 4;
    sun.target.position.set(sx, 0, sz);
    sun.position.set(sx + (isNightMode ? -50 : 60), isNightMode ? 80 : 95, sz + (isNightMode ? -45 : 50));

    // Update minimap every 2 frames
    if (minimap && frameCount % 2 === 0) {
      minimap.update(focusPos.x, focusPos.z, focusHeading, world.stars, vehicles);
      minimapLabel.textContent = getDistrictLabel(focusPos.x, focusPos.z);
    }
  } else {
    world.update(dt, elapsed, 45, 20);
    // Gentle scenic orbit of Tugu Pahlawan on Start Screen
    const angle = elapsed * 0.14;
    camera.position.set(Math.cos(angle) * 68, 26, Math.sin(angle) * 68);
    camera.lookAt(0, 14, 0);
  }

  skyDome.follow(camera);
  nightSkyGroup.position.copy(camera.position);
  if (activeVehicle) {
    playerFill.position.copy(activeVehicle.position);
    playerFill.position.lerp(camera.position, 0.32);
    playerFill.position.y += 2.2;
  } else {
    player.root.getWorldPosition(playerFill.position);
    playerFill.position.lerp(camera.position, 0.35);
    playerFill.position.y += 1.4;
  }
  post.render();
}

// Bootstrap: load preprocessed Surabaya OSM map JSON
async function init() {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
  const mapUrl = base + 'data/surabaya-map.json';
  const resp = await fetch(mapUrl);
  if (!resp.ok) throw new Error('Failed to load Surabaya map: ' + resp.status);
  const mapData = (await resp.json()) as SurabayaMapData;

  world = buildSurabayaWorld(mapData);
  scene.add(world.group);
  minimap = new SurabayaMinimap(minimapCanvas, mapData);

  applyQuality(detectInitialQuality(), false);
  applyTimeOfDay(false, false);
  starCountEl.textContent = '0 / ' + world.stars.length;
  updateModeHUD();
  followCam.snap(player.position, player.heading, 'foot');
  world.update(0.016, 0, player.position.x, player.position.z);
}

init().catch((err) => {
  console.error('Init failed:', err);
  showToast('Gagal memuat peta Surabaya', 5);
});
requestAnimationFrame(tick);

// QA & verification hook
(window as unknown as Record<string, unknown>).__KOTA_KENZO__ = {
  isReady: () => world !== null,
  startGame() {
    started = true;
    startOverlay.classList.add('hidden');
    followCam.setManualPose(null);
    followCam.snap(player.position, player.heading, 'foot');
  },
  getState() {
    const focus = activeVehicle ? activeVehicle.position : player.position;
    return {
      ready: world !== null,
      mode: activeVehicle ? activeVehicle.id : 'foot',
      timeOfDay: isNightMode ? 'night' : 'day',
      quality: currentQuality,
      fps: measuredFps,
      fov: Number(camera.fov.toFixed(1)),
      chunks: world ? world.getChunkStats() : null,
      district: getDistrictLabel(focus.x, focus.z),
      playerPos: [
        Number(player.position.x.toFixed(2)),
        Number(player.position.y.toFixed(2)),
        Number(player.position.z.toFixed(2)),
      ],
      starsCollected,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      vehicles: vehicles.map((v) => ({
        id: v.id,
        pos: [Number(v.position.x.toFixed(2)), Number(v.position.y.toFixed(2)), Number(v.position.z.toFixed(2))],
        speed: Number(v.speed.toFixed(2)),
      })),
    };
  },
  setTimeOfDay(mode: 'day' | 'night') {
    applyTimeOfDay(mode === 'night', false);
  },
  setQuality(q: GraphicsQuality) {
    manualQualityLocked = true;
    applyQuality(q, false);
  },
  setCameraPose(pos: [number, number, number] | null, look?: [number, number, number]) {
    followCam.setManualPose(pos, look);
    if (pos && world) {
      world.update(0.016, elapsed, pos[0], pos[2]);
    }
  },
  enterVehicleById(id: string) {
    const v = vehicles.find((item) => item.id === id);
    if (v) {
      enterVehicle(v);
      followCam.setManualPose(null);
      followCam.snap(v.position, v.heading, v.kind);
    }
  },
  exitCurrentVehicle() {
    exitVehicle();
    followCam.setManualPose(null);
    followCam.snap(player.position, player.heading, 'foot');
  },
  teleportPlayer(x: number, z: number, heading = -1.35) {
    followCam.setManualPose(null);
    player.position.set(x, 0.04, z);
    player.heading = heading;
    player.syncTransform();
    if (world) world.update(0.016, elapsed, x, z);
    followCam.snap(player.position, player.heading, 'foot');
  },
  driveActiveVehicle(x: number, z: number, heading: number, speed = 8) {
    if (!activeVehicle) return;
    followCam.setManualPose(null);
    activeVehicle.position.set(x, 0.04, z);
    activeVehicle.heading = heading;
    activeVehicle.speed = speed;
    activeVehicle.syncTransform();
    if (world) world.update(0.016, elapsed, x, z);
    followCam.snap(activeVehicle.position, activeVehicle.heading, activeVehicle.kind);
  },
};
