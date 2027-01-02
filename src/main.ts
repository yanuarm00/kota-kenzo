import './style.css';
import * as THREE from 'three';
import { buildSurabayaWorld, type SurabayaMapData } from './surabayaWorld';
import { RealisticKidPlayer } from './character';
import { ArcadeVehicle } from './vehicles';
import { GameControls } from './controls';
import { FollowCamera } from './camera';
import { DriveFeel } from './driveFeel';
import { createSnowSystem, installSnowCover, keepSnowOff } from './snow';
import { AutoSharpness } from './autoSharpness';
import { hideFromMirror, mergeSiblings, NO_MIRROR_LAYER } from './drawSaver';
import { EndlessRide } from './endlessRide';
import { RIDE_LENGTH } from './rideRoute';
import { SurabayaMinimap } from './minimap';
import { sfx } from './audio';
import { createPostProcessing, type GraphicsQuality } from './postprocessing';
import { createSkyDome, createProceduralEnvironment, installAtmosphereFog, SKY, SUN_DIR, type TimeOfDay } from './atmosphere';
import { createRainSystem } from './weather';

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

installSnowCover();
const scene = new THREE.Scene();
const envMaps = createProceduralEnvironment(renderer);
const skyDome = createSkyDome();
skyDome.mesh.scale.setScalar(4.0); // radius 800m for 1.5x2km city
scene.add(skyDome.mesh);
const rain = createRainSystem();
scene.add(hideFromMirror(rain.mesh));
const snow = createSnowSystem();
scene.add(hideFromMirror(snow.mesh));
const atmosphereFog = installAtmosphereFog(scene);
scene.fog = new THREE.Fog(SKY.golden.horizon, 95, 560);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.3, 950);
camera.layers.enable(NO_MIRROR_LAYER);
const followCam = new FollowCamera(camera);
const post = createPostProcessing(renderer, scene, camera);
const driveFeel = new DriveFeel(scene, camera, post.setSpeedBlur);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Warm Surabaya golden-hour sun + cool sky fill
const hemi = new THREE.HemisphereLight(0x9ec5f0, 0x6b5642, 0.82);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffcf88, 2.15);
sun.shadow.radius = 3;
sun.shadow.normalBias = 0.03;
sun.position.copy(SUN_DIR.golden).multiplyScalar(115);
sun.castShadow = true;
sun.shadow.mapSize.width = 1024;
sun.shadow.mapSize.height = 1024;
sun.shadow.camera.near = 5;
sun.shadow.camera.far = 280;
const shadowSpan = 76;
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
    id: 'motor-sport',
    name: 'Motor Sport',
    emoji: '🏍️',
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
for (const v of vehicles) {
  scene.add(v.root);
  mergeSiblings(v.root);
  keepSnowOff(v.root);
}
mergeSiblings(player.root);
keepSnowOff(player.root);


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
const btnRain = document.getElementById('btn-rain') as HTMLButtonElement;
const btnRide = document.getElementById('btn-ride') as HTMLButtonElement;
const rideFade = document.getElementById('ride-fade')!;
const btnSlowMo = document.getElementById('btn-slowmo') as HTMLButtonElement;
const btnMusic = document.getElementById('btn-music') as HTMLButtonElement;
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
let timeMode: TimeOfDay = 'golden';
type Weather = 'rain' | 'snow' | 'clear';
let weather: Weather = 'rain';
let fogMode: TimeOfDay | null = null;
let manualSlowMo = false;
let autoSlowMoTimer = 0;
let autoSlowMoCooldown = 0;
let timeScale = 1.0;
let musicEnabled = true;
let currentQuality: GraphicsQuality = 'medium';
let manualQualityLocked = false;
let fpsFrames = 0;
let fpsAccum = 0;
let measuredFps = 60;
const autoSharpness = new AutoSharpness((scale) => post.setSharpness(scale));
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

const WEATHER: Record<Weather, { icon: string; label: string; notice: string; grip: number }> = {
  rain: { icon: '🌧️', label: 'Hujan', notice: 'Hujan! Jalan agak licin 🌧️', grip: 0.9 },
  snow: { icon: '❄️', label: 'Salju', notice: 'Salju ajaib di Surabaya! Jalan licin ❄️', grip: 0.72 },
  clear: { icon: '☁️', label: 'Cerah', notice: 'Cuaca cerah! ☀️', grip: 1 },
};

function applyWeather(next: Weather, showNotice = false) {
  weather = next;
  rain.setRain(next === 'rain');
  snow.setActive(next === 'snow');
  if (world) {
    world.setRain(next === 'rain');
    world.setSnow(next === 'snow');
  }
  const w = WEATHER[next];
  for (const v of vehicles) v.setGrip(w.grip);
  setIconButton(btnRain, w.icon, w.label);
  btnRain.classList.toggle('btn-rain-on', next !== 'clear');
  applyTimeOfDay(timeMode, false);
  if (showNotice) showToast(w.notice, 1.8);
}

function cycleWeather() {
  applyWeather(weather === 'rain' ? 'snow' : weather === 'snow' ? 'clear' : 'rain', true);
}

// One look per lap of the endless ride
const RIDE_MOODS: [TimeOfDay, Weather][] = [
  ['golden', 'clear'],
  ['night', 'rain'],
  ['day', 'snow'],
  ['golden', 'rain'],
  ['day', 'clear'],
  ['night', 'snow'],
];

const ride = new EndlessRide(scene, (lap) => {
  fadeThrough(() => applyRideMood(lap));
  if (lap === 1) {
    showToast(`Ternyata jalannya cuma ${RIDE_LENGTH} meter! 🤯`, 6);
    ride.reveal();
  } else {
    showToast(`Putaran ${lap + 1}! 🏍️`, 2);
  }
});

function applyRideMood(lap: number) {
  const [time, sky] = RIDE_MOODS[lap % RIDE_MOODS.length];
  timeMode = time;
  applyWeather(sky, false);
}

// A soft blink hides jumps and the moment the whole city changes its light
function fadeThrough(change: () => void) {
  rideFade.classList.add('on');
  window.setTimeout(() => {
    change();
    rideFade.classList.remove('on');
  }, 320);
}

function stopRide(notice: string) {
  ride.stop();
  btnRide.classList.remove('btn-ride-on');
  showToast(notice, 2);
}

function toggleRide() {
  if (ride.active) {
    stopRide('Sekarang Kenzo yang pegang setir! 🏍️');
    return;
  }
  const bike = vehicles.find((v) => v.kind === 'motorbike')!;
  fadeThrough(() => {
    if (!world || ride.active) return;
    if (activeVehicle !== bike) {
      if (activeVehicle) exitVehicle();
      enterVehicle(bike);
    }
    applyManualSlowMo(false);
    ride.start(bike);
    applyRideMood(0);
    followCam.setManualPose(null);
    followCam.snap(bike.position, bike.heading, bike.kind);
    btnRide.classList.add('btn-ride-on');
    showToast('Keliling tanpa ujung! Setir atau GAS untuk ambil alih 🏍️', 3.5);
  });
}

function applyManualSlowMo(active: boolean, showNotice = false) {
  manualSlowMo = active;
  if (active) autoSlowMoTimer = 0;
  btnSlowMo.classList.toggle('btn-slowmo-on', active);
  if (showNotice) showToast(active ? 'SLOW MOTION aktif! ⏱️' : 'Kecepatan normal ▶️', 1.6);
}

function applyMusic(enabled: boolean, showNotice = false) {
  musicEnabled = enabled;
  sfx.setMusicEnabled(enabled);
  setIconButton(btnMusic, enabled ? '🎵' : '🔇', enabled ? 'Musik' : 'Senyap');
  btnMusic.classList.toggle('btn-music-on', enabled);
  if (showNotice) showToast(enabled ? 'Musik synth aktif! 🎵' : 'Musik dimatikan 🔇', 1.5);
}

function applyQuality(q: GraphicsQuality, showNotice = false) {
  currentQuality = q;
  post.setQuality(q);
  rain.setQuality(q);
  snow.setQuality(q);
  driveFeel.setQuality(q);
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

function applyTimeOfDay(mode: TimeOfDay, showNotice = false) {
  timeMode = mode;
  scene.environment = envMaps.getTexture(mode);
  scene.environmentIntensity = mode === 'night' ? 0.55 : mode === 'golden' ? 0.95 : 0.85;
  if (world) world.setTimeOfDay(mode);
  post.setTimeOfDay(mode);
  rain.setTimeOfDay(mode);
  driveFeel.setTimeOfDay(mode);
  for (const v of vehicles) v.setNightMode(mode === 'night');

  skyDome.setTimeOfDay(mode);
  // Recompiles every material, so only when the time of day really changes
  if (mode !== fogMode) atmosphereFog.setTimeOfDay(mode);
  fogMode = mode;

  btnTime.classList.remove('btn-time-golden', 'btn-time-day', 'btn-time-night');

  if (mode === 'night') {
    scene.fog = new THREE.Fog(SKY.night.horizon, 65, 410);
    hemi.color.setHex(0x4b77be);
    hemi.groundColor.setHex(0x1b2436);
    hemi.intensity = 0.65;
    sun.color.setHex(0x9ec5ff);
    sun.intensity = 0.55;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 260;
    sun.shadow.camera.left = -65;
    sun.shadow.camera.right = 65;
    sun.shadow.camera.top = 65;
    sun.shadow.camera.bottom = -65;
    sun.shadow.camera.updateProjectionMatrix();
    renderer.toneMappingExposure = 0.96;
    playerFill.intensity = 12;
    nightSkyGroup.visible = true;

    setIconButton(btnTime, '🌙', 'Malam');
    btnTime.classList.add('btn-time-night');
  } else if (mode === 'golden') {
    scene.fog = new THREE.Fog(SKY.golden.horizon, 95, 560);
    hemi.color.setHex(0x9ec5f0);
    hemi.groundColor.setHex(0x6b5642);
    hemi.intensity = 0.82;
    sun.color.setHex(0xffcf88);
    sun.intensity = 2.15;
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 280;
    sun.shadow.camera.left = -76;
    sun.shadow.camera.right = 76;
    sun.shadow.camera.top = 76;
    sun.shadow.camera.bottom = -76;
    sun.shadow.camera.updateProjectionMatrix();
    renderer.toneMappingExposure = 1.06;
    playerFill.intensity = 0;
    nightSkyGroup.visible = false;

    setIconButton(btnTime, '🌇', 'Senja');
    btnTime.classList.add('btn-time-golden');
  } else {
    scene.fog = new THREE.Fog(SKY.day.horizon, 120, 640);
    hemi.color.setHex(0xcfe6ff);
    hemi.groundColor.setHex(0x5c6858);
    hemi.intensity = 1.0;
    sun.color.setHex(0xffe7c2);
    sun.intensity = 1.55;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 260;
    sun.shadow.camera.left = -65;
    sun.shadow.camera.right = 65;
    sun.shadow.camera.top = 65;
    sun.shadow.camera.bottom = -65;
    sun.shadow.camera.updateProjectionMatrix();
    renderer.toneMappingExposure = 1.05;
    playerFill.intensity = 0;
    nightSkyGroup.visible = false;

    setIconButton(btnTime, '☀️', 'Siang');
    btnTime.classList.add('btn-time-day');
  }

  if (weather === 'snow') {
    // Snowy air is whiter and closes in
    const fog = scene.fog as THREE.Fog;
    fog.color.lerp(new THREE.Color(0xe8eef7), mode === 'night' ? 0.12 : 0.6);
    fog.near *= 0.45;
    fog.far *= 0.62;
  }
  snow.setTimeOfDay(mode);

  if (showNotice) {
    showToast(
      mode === 'golden'
        ? 'Mode Senja: Sinar keemasan & jalan basah! 🌇'
        : mode === 'night'
          ? 'Mode Malam: Neon Surabaya, hujan & jalan basah! 🌙'
          : 'Mode Siang: Surabaya cerah! ☀️',
      2.0
    );
  }
}

function cycleTimeOfDay(showNotice = true) {
  const next: TimeOfDay = timeMode === 'golden' ? 'day' : timeMode === 'day' ? 'night' : 'golden';
  applyTimeOfDay(next, showNotice);
}

btnTime.addEventListener('click', () => {
  sfx.unlock();
  cycleTimeOfDay(true);
});

btnRain.addEventListener('click', () => {
  sfx.unlock();
  cycleWeather();
});

btnRide.addEventListener('click', () => {
  sfx.unlock();
  toggleRide();
});

btnSlowMo.addEventListener('click', () => {
  sfx.unlock();
  applyManualSlowMo(!manualSlowMo, true);
});

btnMusic.addEventListener('click', () => {
  sfx.unlock();
  applyMusic(!musicEnabled, true);
});

window.addEventListener('keydown', (e) => {
  // Ignore auto-repeat: holding keys must not strobe toggles
  if (e.repeat) return;
  if (e.code === 'KeyN') cycleTimeOfDay(true);
  if (e.code === 'KeyL' && started) toggleRide();
  if (e.code === 'KeyU') cycleWeather();
  if (e.code === 'KeyM') applyMusic(!musicEnabled, true);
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
  if (ride.active) stopRide('');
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
let simElapsed = 0;

function tick(now: number) {
  requestAnimationFrame(tick);
  const realDt = (now - lastTime) / 1000;
  const dt = Math.min(0.05, realDt);
  lastTime = now;
  elapsed += dt;
  frameCount++;

  if (!world) {
    post.update(elapsed);
    post.render();
    return;
  }

  if (started) autoSharpness.update(realDt);
  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 1.0) {
    measuredFps = Math.round(fpsFrames / fpsAccum);
    fpsFrames = 0;
    fpsAccum = 0;
    if (started && !manualQualityLocked && elapsed > 4) {
      if (measuredFps < 28 && currentQuality !== 'low' && autoSharpness.exhausted) {
        lowFpsStreak++;
        if (lowFpsStreak >= 3) {
          applyQuality(currentQuality === 'high' ? 'medium' : 'low', false);
          autoSharpness.set(1);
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

  if (input.slowMoPressed) {
    applyManualSlowMo(!manualSlowMo, true);
  }

  if (input.resetPressed) {
    followCam.setManualPose(null);
    if (activeVehicle) {
      activeVehicle.position.set(85.5, 0.04, 24);
      activeVehicle.heading = 0.06;
      activeVehicle.speed = 0;
      activeVehicle.settle();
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

  // Smooth Slow-Motion time dilation (manual toggle or dramatic auto-trigger on big drift)
  if (autoSlowMoTimer > 0) autoSlowMoTimer = Math.max(0, autoSlowMoTimer - dt);
  if (autoSlowMoCooldown > 0) autoSlowMoCooldown = Math.max(0, autoSlowMoCooldown - dt);
  if (
    started &&
    activeVehicle &&
    activeVehicle.driftAmount > 0.62 &&
    Math.abs(activeVehicle.speed) > 13 &&
    !reducedMotion.matches &&
    autoSlowMoCooldown <= 0 &&
    !manualSlowMo
  ) {
    autoSlowMoTimer = 1.45;
    autoSlowMoCooldown = 7.5;
    showToast('⏱️ SLOW MOTION DRIFT!', 1.5);
  }

  const targetScale = started && (manualSlowMo || autoSlowMoTimer > 0) ? 0.24 : 1.0;
  timeScale += (targetScale - timeScale) * (1 - Math.exp(-8.5 * dt));
  const simDt = dt * timeScale;
  simElapsed += simDt;
  const isSlowMo = timeScale < 0.55;

  if (started) {
    followCam.look(input.lookX, input.lookY);
    if (input.enterPressed) {
      if (activeVehicle) exitVehicle();
      else if (nearestVehicle) enterVehicle(nearestVehicle);
    }

    if (activeVehicle) {
      const gasVal = input.gas ? 1 : Math.max(0, -input.joyY);
      const brakeVal = input.brake ? 1 : Math.max(0, input.joyY);
      if (ride.active && (gasVal > 0.3 || brakeVal > 0.3 || Math.abs(input.joyX) > 0.3 || input.drift)) {
        stopRide('Sekarang Kenzo yang pegang setir! 🏍️');
      }
      if (ride.active) ride.drive(simDt, activeVehicle, world.getTrafficCars());
      else activeVehicle.update(simDt, gasVal, brakeVal, input.joyX, world.resolveCircle, input.drift);

      // Gentle bouncy collision with other parked player vehicles
      for (const other of vehicles) {
        if (other === activeVehicle || ride.active) continue;
        const dx = activeVehicle.position.x - other.position.x;
        const dz = activeVehicle.position.z - other.position.z;
        const dist = Math.hypot(dx, dz);
        const minDist = 3.1;
        if (dist > 0.001 && dist < minDist) {
          const push = minDist - dist;
          const safe = world.resolveCircle(
            activeVehicle.position.x + (dx / dist) * push,
            activeVehicle.position.z + (dz / dist) * push,
            1.4
          );
          activeVehicle.position.x = safe.x;
          activeVehicle.position.z = safe.z;
          activeVehicle.speed *= 0.55;
          activeVehicle.applyBumpImpulse(0.65, dx >= 0 ? 1 : -1);
          activeVehicle.syncTransform();
          sfx.propBump('bin', 0.65);
        }
      }

      // Gentle bouncy collision with moving NPC traffic cars & taxis
      for (const car of ride.active ? [] : world.getTrafficCars()) {
        const dx = activeVehicle.position.x - car.x;
        const dz = activeVehicle.position.z - car.z;
        const dist = Math.hypot(dx, dz);
        const minDist = 1.65 + car.radius;
        if (dist > 0.001 && dist < minDist) {
          const push = minDist - dist;
          const safe = world.resolveCircle(
            activeVehicle.position.x + (dx / dist) * push,
            activeVehicle.position.z + (dz / dist) * push,
            1.4
          );
          activeVehicle.position.x = safe.x;
          activeVehicle.position.z = safe.z;
          activeVehicle.speed *= 0.5;
          activeVehicle.applyBumpImpulse(0.75, dx >= 0 ? 1 : -1);
          activeVehicle.syncTransform();
          sfx.propBump('bin', 0.75);
        }
      }

      // Rigid body street prop interaction (crates, cones, signs, bins, balls)
      const vx = Math.sin(activeVehicle.heading) * activeVehicle.speed;
      const vz = Math.cos(activeVehicle.heading) * activeVehicle.speed;
      const propRadius = activeVehicle.kind === 'motorbike' ? 0.95 : 1.75;
      const hit = world.physicsProps.interact(
        activeVehicle.position.x,
        activeVehicle.position.z,
        vx,
        vz,
        propRadius,
        true
      );
      if (hit.hitStrength > 0.04 && hit.hitKind) {
        activeVehicle.applyBumpImpulse(Math.min(0.55, hit.hitStrength * 0.45), hit.hitSide);
        sfx.propBump(hit.hitKind, hit.hitStrength);
      }

      const kmh = Math.round(Math.abs(activeVehicle.speed) * 3.6);
      speedValue.textContent = String(kmh);
      if (input.hornPressed) sfx.horn(activeVehicle.kind === 'motorbike');
      // Real dt drives FollowCamera so it glides smoothly around slow-mo drifts
      followCam.update(
        dt,
        activeVehicle.position,
        activeVehicle.heading,
        activeVehicle.kind,
        Math.abs(activeVehicle.speed) > 1,
        activeVehicle.driftAmount,
        Math.sign(activeVehicle.driftAngle),
        isSlowMo
      );
    } else {
      // Camera-relative walking so pushing UP on joystick always moves forward into the screen
      camForward.set(Math.sin(followCam.walkYaw), 0, Math.cos(followCam.walkYaw));
      camRight.set(-camForward.z, 0, camForward.x);

      const worldMoveX = camRight.x * input.joyX + camForward.x * (-input.joyY);
      const worldMoveZ = camRight.z * input.joyX + camForward.z * (-input.joyY);

      const prevPX = player.position.x;
      const prevPZ = player.position.z;

      // Combine building collision + parked vehicles so foot stride stops immediately against cars too
      const resolveWalkCircle = (wx: number, wz: number, rad: number) => {
        let p = world!.resolveCircle(wx, wz, rad);
        for (const v of vehicles) {
          const out = v.pushOut(p.x, p.z, rad);
          if (out.x !== p.x || out.z !== p.z) {
            p = world!.resolveCircle(out.x, out.z, rad);
          }
        }
        return p;
      };

      player.update(
        simDt,
        worldMoveX,
        worldMoveZ,
        input.running,
        input.jumpPressed,
        resolveWalkCircle,
        () => sfx.jump(),
        (run) => sfx.footstep(run)
      );
      keepPlayerOutOfVehicles();

      // Kick bouncy balls & nudge crates/cones on foot
      const pvx = simDt > 1e-4 ? (player.position.x - prevPX) / simDt : 0;
      const pvz = simDt > 1e-4 ? (player.position.z - prevPZ) / simDt : 0;
      const hit = world.physicsProps.interact(
        player.position.x,
        player.position.z,
        pvx,
        pvz,
        player.radius,
        false
      );
      if (hit.hitStrength > 0.04 && hit.hitKind) {
        sfx.propBump(hit.hitKind, hit.hitStrength * 0.8);
      }

      const nextNearest = findNearestVehicle();
      if (nextNearest !== nearestVehicle) {
        nearestVehicle = nextNearest;
        updateModeHUD();
      }
      const walking = Math.hypot(input.joyX, input.joyY) > 0.08;
      followCam.update(dt, player.position, player.heading, 'foot', walking);
    }

    const isWet = weather !== 'snow' && (weather === 'rain' || timeMode !== 'day');
    driveFeel.update(simDt, dt, activeVehicle, isWet, isSlowMo);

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

    world.update(
      simDt,
      simElapsed,
      focusPos.x,
      focusPos.z,
      activeVehicle ? activeVehicle.position : null,
      activeVehicle ? activeVehicle.speed : 0
    );
    rain.update(simElapsed, timeScale, focusPos.x, focusPos.z);
    snow.update(dt, simElapsed, focusPos.x, focusPos.z);
    sfx.updateAmbience(
      weather === 'rain',
      activeVehicle ? activeVehicle.driftAmount : 0,
      activeVehicle ? Math.abs(activeVehicle.speed) / activeVehicle.maxSpeed : 0,
      timeScale,
      activeVehicle !== null
    );

    // Keep sun shadow frustum centered on player (snapped to 4m grid) & aligned to SUN_DIR
    const sx = Math.round(focusPos.x / 4) * 4;
    const sz = Math.round(focusPos.z / 4) * 4;
    const sunDist = timeMode === 'night' ? 110 : 115;
    const sd = SUN_DIR[timeMode];
    sun.target.position.set(sx, 0, sz);
    sun.position.set(sx + sd.x * sunDist, sd.y * sunDist, sz + sd.z * sunDist);

    // Update minimap every 2 frames
    if (minimap && frameCount % 2 === 0) {
      minimap.update(focusPos.x, focusPos.z, focusHeading, world.stars, vehicles);
      minimapLabel.textContent = getDistrictLabel(focusPos.x, focusPos.z);
    }
  } else {
    world.update(dt, elapsed, 45, 20, null, 0);
    rain.update(elapsed, 1.0, 45, 20);
    sfx.updateAmbience(false, 0, 0, 1.0, false);
    // Gentle scenic orbit of Tugu Pahlawan on Start Screen
    const angle = elapsed * 0.14;
    camera.position.set(Math.cos(angle) * 68, 26, Math.sin(angle) * 68);
    camera.lookAt(0, 14, 0);
  }

  ride.applyReveal(dt, camera, scene, activeVehicle);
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
  world.cull(camera, sun);
  post.update(elapsed);
  post.render();
  ride.restoreFog(scene);
}

// Bootstrap: load preprocessed Surabaya OSM map JSON
async function init() {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
  const mapUrl = base + 'data/surabaya-map.json';
  const resp = await fetch(mapUrl);
  if (!resp.ok) throw new Error('Failed to load Surabaya map: ' + resp.status);
  const mapData = (await resp.json()) as SurabayaMapData;

  const initialQ = detectInitialQuality();
  world = buildSurabayaWorld(mapData, initialQ);
  scene.add(world.group);
  keepSnowOff(world.crowd.group);
  minimap = new SurabayaMinimap(minimapCanvas, mapData);

  applyQuality(initialQ, false);
  applyTimeOfDay('golden', false);
  applyWeather('rain', false);
  applyMusic(true, false);
  starCountEl.textContent = '0 / ' + world.stars.length;
  updateModeHUD();
  followCam.snap(player.position, player.heading, 'foot');
  world.update(0.016, 0, player.position.x, player.position.z, null, 0);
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
      timeOfDay: timeMode,
      quality: currentQuality,
      raining: weather === 'rain',
      weather,
      ride: ride.getStats(),
      tires: activeVehicle ? activeVehicle.getTires() : null,
      slowMo: isSlowMoNow(),
      timeScale: Number(timeScale.toFixed(2)),
      musicEnabled,
      driftAmount: Number((activeVehicle ? activeVehicle.driftAmount : 0).toFixed(2)),
      fps: measuredFps,
      sharpness: autoSharpness.scale,
      fov: Number(camera.fov.toFixed(1)),
      chunks: world ? world.getChunkStats() : null,
      crowdCount: world ? world.crowd.getActiveCount() : 0,
      physicsProps: world ? world.physicsProps.getStats() : null,
      playerStridePhase: Number(player.getStridePhase().toFixed(3)),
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
  setTimeOfDay(mode: TimeOfDay) {
    applyTimeOfDay(mode, false);
  },
  setQuality(q: GraphicsQuality) {
    manualQualityLocked = true;
    applyQuality(q, false);
  },
  setRain(active: boolean) {
    applyWeather(active ? 'rain' : 'clear', false);
  },
  setWeather(next: Weather) {
    applyWeather(next, false);
  },
  setAutoSharpness(on: boolean) {
    autoSharpness.enabled = on;
    autoSharpness.set(1);
  },
  // Share of the picture that changes when hidden blocks are drawn after all; must stay 0
  cullingError() {
    if (!world) return 1;
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const shoot = (on: boolean) => {
      world!.setCulling(on);
      world!.cull(camera, sun);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    };
    const a = shoot(true), b = shoot(false);
    world.setCulling(true);
    let bad = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) bad++;
    }
    return bad / (w * h);
  },
  toggleRide() {
    toggleRide();
  },
  skipRideTo(share: number) {
    if (activeVehicle && ride.active) ride.skipTo(share, activeVehicle);
  },
  setSlowMo(active: boolean) {
    applyManualSlowMo(active, false);
  },
  setMusic(active: boolean) {
    applyMusic(active, false);
  },
  setCameraPose(pos: [number, number, number] | null, look?: [number, number, number]) {
    followCam.setManualPose(pos, look);
    if (pos && world) {
      world.update(0.016, simElapsed, pos[0], pos[2], null, 0);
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
    if (world) world.update(0.016, simElapsed, x, z, null, 0);
    followCam.snap(player.position, player.heading, 'foot');
  },
  driveActiveVehicle(x: number, z: number, heading: number, speed = 8) {
    if (!activeVehicle) return;
    followCam.setManualPose(null);
    activeVehicle.position.set(x, 0.04, z);
    activeVehicle.heading = heading;
    activeVehicle.speed = speed;
    activeVehicle.syncTransform();
    if (world) world.update(0.016, simElapsed, x, z, activeVehicle.position, activeVehicle.speed);
    followCam.snap(activeVehicle.position, activeVehicle.heading, activeVehicle.kind);
  },
};

function isSlowMoNow(): boolean {
  return manualSlowMo || autoSlowMoTimer > 0 || timeScale < 0.55;
}
