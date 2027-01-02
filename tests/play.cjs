// Plays the built game in a headless browser and checks the things that broke before.
//   npm test                     all scenarios, four at a time
//   npm test -- foot road        only these
//   npm test -- car --shots      also save screenshots to tests/shots/
// Needs a fresh `npm run build` and Playwright with Chromium (see AGENTS.md).
const fs = require('fs');
const path = require('path');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright tidak ditemukan. Pasang: npm i --no-save playwright && npx playwright install chromium');
  process.exit(2);
}

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const args = process.argv.slice(2);
const wantShots = args.includes('--shots');

// Physics advances at most 0.05 s per frame, so a slow test browser covers less ground per second.
// Wait for the outcome with `until` instead of assuming a duration.
// Each scenario gets { page, game, touch, drag, wait, until, check, shot } on a running game
const scenarios = {
  // Left side walks, right side turns the camera, both at once
  async foot({ game, touch, drag, wait, until, check, shot }) {
    const pos = async () => (await game('getState')).playerPos;
    const moved = (a, b) => Math.hypot(b[0] - a[0], b[2] - a[2]);
    const walkUp = async () => {
      const a = await pos();
      await touch('touchStart', [1, 200, 250]);
      await touch('touchMove', [1, 200, 200]);
      await until(async () => moved(a, await pos()) > 2);
      await touch('touchEnd');
      const b = await pos();
      return [b[0] - a[0], b[2] - a[2]];
    };
    await game('teleportPlayer', 93, 40, 0);
    await wait(300);
    let [dx, dz] = await walkUp();
    check('joystick ke atas berjalan ke arah kamera', dz > 1.5 && Math.abs(dx) < 0.5, [dx, dz]);

    await game('teleportPlayer', 93, 40, 0);
    await wait(300);
    await drag(500, 250, 785, 250);
    await touch('touchEnd');
    await wait(300);
    [dx, dz] = await walkUp();
    check('geser kanan 285 px memutar arah jalan 90 derajat', dx < -1.5 && Math.abs(dz) < 0.5, [dx, dz]);
    await shot('geser-kanan');

    await game('teleportPlayer', 93, 40, 0);
    await wait(300);
    const a = await pos();
    await touch('touchStart', [1, 200, 250]);
    await touch('touchMove', [1, 200, 200]);
    await drag(700, 200, 500, 200, [[1, 200, 200]]);
    await until(async () => moved(a, await pos()) > 3);
    await touch('touchEnd');
    const b = await pos();
    check('dua jempol: jalan sambil memutar kamera', b[0] - a[0] > 1 && b[2] - a[2] > 1, [b[0] - a[0], b[2] - a[2]]);
  },

  // Kenzo may not walk through a parked vehicle
  async bump({ page, game, wait, check }) {
    const car = (await game('getState')).vehicles.find((v) => v.id === 'mobil-merah').pos;
    await game('teleportPlayer', car[0], car[2] - 5, 0);
    await wait(300);
    await page.keyboard.down('w');
    // Count frames, not seconds: 60 frames are enough to walk right through an unguarded car
    const path = await page.evaluate(async () => {
      const out = [];
      for (let i = 0; i < 60; i++) {
        await new Promise(requestAnimationFrame);
        out.push(window.__KOTA_KENZO__.getState().playerPos);
      }
      return out;
    });
    const gaps = path.map((p) => [Math.abs(p[0] - car[0]), Math.abs(p[2] - car[2])]);
    const inside = gaps.filter(([dx, dz]) => dx < 0.9 && dz < 1.9).length;
    const nearest = Math.min(...gaps.map(([dx, dz]) => Math.hypot(dx, dz)));
    await page.keyboard.up('w');
    check('Kenzo sampai di mobil', nearest < 3.2, nearest);
    check('Kenzo tidak menembus mobil', inside === 0, `${inside} dari ${path.length} frame di dalam`);
  },

  // GAS keeps working while the other thumb turns the camera; FOV widens and recovers
  async car({ page, game, touch, drag, wait, until, check, shot }) {
    const car = async () => (await game('getState')).vehicles.find((v) => v.id === 'mobil-merah');
    await game('enterVehicleById', 'mobil-merah');
    // Start past the parked vehicles, on a clear stretch
    await game('driveActiveVehicle', 84, 68, 0, 0);
    await wait(400);
    const idle = (await game('getState')).fov;
    const box = await page.locator('#btn-gas').boundingBox();
    const gas = [3, box.x + box.width / 2, box.y + box.height / 2];
    await touch('touchStart', gas);
    await until(async () => (await car()).speed > 1);
    const before = (await car()).speed;
    await drag(500, 200, 560, 200, [gas]);
    await until(async () => (await car()).speed > 20 && (await game('getState')).fov > idle + 5);
    const after = (await car()).speed;
    check('GAS tetap jalan saat kamera digeser', after > before && after > 15, [before, after]);
    const fast = (await game('getState')).fov;
    check('FOV melebar saat kencang', fast > idle + 3, [idle, fast]);
    await shot('ngebut');
    await touch('touchEnd');
    await game('exitCurrentVehicle');
    await until(async () => Math.abs((await game('getState')).fov - idle) < 0.5);
    const end = (await game('getState')).fov;
    check('FOV kembali setelah turun', Math.abs(end - idle) < 0.5, [idle, end]);
  },

  // The ground plane used to flicker through the asphalt while the view moved along the road
  async road({ page, game, wait, check, shot }) {
    await page.setViewportSize({ width: 320, height: 200 });
    await game('setTimeOfDay', 'day');
    await game('setRain', false);
    await game('teleportPlayer', 70, 75, 0);
    await wait(1500);
    const frames = await page.evaluate(async () => {
      const canvas = document.querySelector('canvas');
      const gl = canvas.getContext('webgl2');
      const px = new Uint8Array(4 * 40 * 20);
      const out = [];
      for (let i = 0; i < 120; i++) {
        const z = 20 + i * 0.93;
        const x = 84 + Math.sin(i * 1.7) * 1.5;
        window.__KOTA_KENZO__.setCameraPose([x, 3.8, z - 8], [84, 1.3, z + 4]);
        await new Promise(requestAnimationFrame);
        // Same frame, right after the game has drawn: the road just right of the centre line
        const k = canvas.width / 320;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels((205 * k) | 0, (15 * k) | 0, 40, 20, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const red = [];
        for (let i = 0; i < px.length; i += 4) red.push(px[i]);
        red.sort((a, b) => a - b);
        out.push({ mid: red[400], spread: red[720] - red[80] });
      }
      return out;
    });
    await shot('aspal');
    // Bare ground is pale and perfectly even; cars and lane markings are not
    const bare = frames.filter((f) => f.mid > 130 && f.spread < 12).length;
    const mids = frames.map((f) => f.mid).sort((a, b) => a - b);
    check('aspal terlihat gelap', mids[mids.length >> 1] > 20 && mids[mids.length >> 1] < 120, mids[mids.length >> 1]);
    check('aspal tidak tertutup tanah', bare === 0, `${bare} dari ${frames.length} frame`);
  },

  // Rain, snow, clear: the button steps through them and snow makes fast turns wider
  async weather({ page, game, wait, check, shot }) {
    await page.setViewportSize({ width: 480, height: 300 });
    const seen = [];
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('u');
      await wait(200);
      seen.push((await game('getState')).weather);
    }
    check('tombol cuaca berputar', seen.join() === 'snow,clear,rain', seen);

    await game('enterVehicleById', 'mobil-merah');
    // Heading change per metre driven, with the wheel fully turned at speed
    const curve = async (weather) => {
      await game('setWeather', weather);
      await game('driveActiveVehicle', 84, 68, 0, 27);
      await page.keyboard.down('w');
      await page.keyboard.down('d');
      const turn = await page.evaluate(async () => {
        const at = () => window.__KOTA_KENZO__.getState().vehicles.find((v) => v.id === 'mobil-merah').pos;
        const path = [at()];
        for (let i = 0; i < 9; i++) {
          await new Promise(requestAnimationFrame);
          path.push(at());
        }
        const dir = (a, b) => Math.atan2(b[0] - a[0], b[2] - a[2]);
        const n = path.length;
        return Math.abs(dir(path[n - 2], path[n - 1]) - dir(path[1], path[2])) / Math.hypot(path[n - 1][0] - path[1][0], path[n - 1][2] - path[1][2]);
      });
      await page.keyboard.up('d');
      await page.keyboard.up('w');
      return turn;
    };
    const dry = await curve('clear');
    const snow = await curve('snow');
    check('belokan kencang lebih lebar di salju', snow < dry * 0.95 && snow > dry * 0.5, [dry, snow]);
    await wait(1500);
    await shot('salju');
  },

  // The ride goes round by itself, stays off walls and cars, changes the look every lap,
  // shows the whole road once, and hands over as soon as someone steers
  async ride({ page, game, wait, until, check, shot }) {
    await page.setViewportSize({ width: 740, height: 360 });
    const state = () => game('getState');
    await page.locator('#btn-ride').tap();
    await until(async () => (await state()).ride.active);
    const first = await state();
    check('tombol memulai keliling naik motor', first.ride.active && first.mode === 'motor-sport', first.mode);
    const ridden = await page.evaluate(async () => {
      const out = [];
      for (let i = 0; i < 70; i++) {
        await new Promise(requestAnimationFrame);
        const s = window.__KOTA_KENZO__.getState();
        out.push(s.vehicles.find((v) => v.id === 'motor-sport').speed);
      }
      return { top: Math.max(...out), last: out[out.length - 1], progress: window.__KOTA_KENZO__.getState().ride.progress };
    });
    check('motor melaju sendiri', ridden.last > 4 && ridden.progress > 0.01, ridden);
    await shot('jalan');

    await game('skipRideTo', 0.99);
    await until(async () => (await state()).ride.laps === 1);
    await until(async () => (await state()).timeOfDay === 'night');
    let s = await state();
    check('putaran baru berganti suasana', s.timeOfDay === 'night' && s.weather === 'rain', [s.timeOfDay, s.weather]);
    check('seluruh jalan diperlihatkan', s.ride.revealing, String(s.ride.revealing));
    if (wantShots) await wait(15000);
    await shot('dari-atas');

    await page.keyboard.down('d');
    await until(async () => !(await state()).ride.active, 5000);
    await page.keyboard.up('d');
    s = await state();
    check('setir mengambil alih', !s.ride.active && s.mode === 'motor-sport', s.ride.active ? 'masih otomatis' : s.mode);
  },

  // The city is drawn cheaply, yet nothing that should be seen is missing
  async light({ page, game, until, check, shot }) {
    await page.setViewportSize({ width: 400, height: 200 });
    await game('setQuality', 'medium');
    await game('enterVehicleById', 'motor-sport');
    await page.evaluate(() => new Promise((r) => setTimeout(r, 500)));
    const { drawCalls } = await game('getState');
    check('kurang dari 1000 perintah gambar di dekat Tugu', drawCalls < 1000, String(drawCalls));
    await shot('tugu');

    // Dry daylight: no mirror, so two pictures of one moment must be equal
    await game('setTimeOfDay', 'day');
    await game('setWeather', 'clear');
    await game('toggleRide');
    await until(async () => (await game('getState')).ride.active);
    await game('setTimeOfDay', 'day');
    const errors = [];
    let hidden = 0;
    for (const at of [0.05, 0.3, 0.55, 0.8]) {
      await game('skipRideTo', at);
      for (let i = 0; i < 3; i++) {
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        hidden = Math.max(hidden, (await game('getState')).chunks.hidden);
        errors.push(await game('cullingError'));
      }
    }
    check('blok kota yang tertutup tidak digambar', hidden > 5, String(hidden));
    check('tidak ada yang hilang dari layar', Math.max(...errors) === 0, String(Math.max(...errors)));

    await game('setAutoSharpness', true);
    await until(async () => (await game('getState')).sharpness < 1);
    const { sharpness } = await game('getState');
    check('ketajaman turun saat tersendat', sharpness < 1, String(sharpness));
  },

  // Gas loads the rear tyres, a right turn loads the left ones
  async tires({ page, game, until, check, shot }) {
    await page.setViewportSize({ width: 480, height: 300 });
    await game('enterVehicleById', 'mobil-merah');
    await game('driveActiveVehicle', 84, 68, 0, 0);
    const sum = (tires, pick) => tires.filter(pick).reduce((a, t) => a + t.load, 0);
    await page.keyboard.down('w');
    await until(async () => (await game('getState')).vehicles[0].speed > 8);
    const gas = (await game('getState')).tires;
    await shot('ban-gas');
    check('gas: beban pindah ke ban belakang', sum(gas, (t) => t.z < 0) > sum(gas, (t) => t.z > 0) + 0.2, gas.map((t) => t.load));
    await until(async () => (await game('getState')).vehicles[0].speed > 18);
    await page.keyboard.down('d');
    await until(async () => Math.abs((await game('getState')).tires[0].side) > 0.15, 5000);
    const turn = (await game('getState')).tires;
    await shot('ban-belok');
    await page.keyboard.up('d');
    await page.keyboard.up('w');
    check('belok kanan: beban pindah ke ban kiri', sum(turn, (t) => t.x > 0) > sum(turn, (t) => t.x < 0) + 0.2, turn.map((t) => t.load));
  },

  // Buttons fit and win over the touch zones; N steps to the next time of day
  async hud({ page, game, wait, check, shot }) {
    for (const [width, height] of [[1280, 800], [740, 360], [640, 360]]) {
      await page.setViewportSize({ width, height });
      await wait(300);
      const r = await page.evaluate(() => {
        const at = (x, y) => document.elementFromPoint(x, y)?.closest('[id]')?.id;
        const mid = (id) => {
          const b = document.getElementById(id).getBoundingClientRect();
          return at(b.x + b.width / 2, b.y + b.height / 2);
        };
        return {
          left: at(innerWidth * 0.3, innerHeight * 0.5),
          right: at(innerWidth * 0.6, innerHeight * 0.5),
          jump: mid('btn-jump'),
          full: mid('btn-fullscreen'),
          ride: mid('btn-ride'),
          edge: document.getElementById('btn-fullscreen').getBoundingClientRect().right,
        };
      });
      const ok =
        r.left === 'joystick-zone' && r.right === 'look-zone' && r.jump === 'btn-jump' &&
        r.full === 'btn-fullscreen' && r.ride === 'btn-ride' && r.edge <= width;
      check(`zona sentuh dan tombol di ${width}x${height}`, ok, r);
      await shot(`hud-${width}`);
    }
    const times = [];
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('n');
      await wait(300);
      times.push((await game('getState')).timeOfDay);
    }
    check('tombol N berputar lewat senja, siang, malam', new Set(times).size === 3, times);
  },
};

async function run(name, url) {
  const lines = [];
  let failed = false;
  const check = (label, ok, got) => {
    if (!ok) failed = true;
    const detail = typeof got === 'string' ? got : JSON.stringify(got, (_, v) => (typeof v === 'number' ? +v.toFixed(2) : v));
    lines.push(`  ${ok ? 'OK   ' : 'GAGAL'} ${label} (${detail})`);
  };
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 800, height: 480 }, hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(url);
    await page.waitForFunction(() => window.__KOTA_KENZO__?.isReady(), null, { timeout: 45000 });
    const game = (fn, ...a) => page.evaluate(([f, x]) => window.__KOTA_KENZO__[f](...x), [fn, a]);
    const wait = (ms) => page.waitForTimeout(ms);
    const until = async (done, ms = 20000) => {
      const end = Date.now() + ms;
      while (Date.now() < end && !(await done())) await wait(50);
    };
    const cdp = await context.newCDPSession(page);
    const touch = (type, ...points) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
    // `held` are fingers that stay down during the drag
    const drag = async (x0, y0, x1, y1, held = []) => {
      await touch('touchStart', ...held, [9, x0, y0]);
      for (let i = 1; i <= 6; i++) {
        await touch('touchMove', ...held, [9, x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6]);
        await wait(60);
      }
    };
    const shot = async (label) => {
      if (wantShots) await page.screenshot({ path: path.join(SHOTS, `${name}-${label}.png`) });
    };
    await game('startGame');
    await game('setQuality', 'low');
    await game('setAutoSharpness', false);
    await scenarios[name]({ page, game, touch, drag, wait, until, check, shot });
    check('tanpa error di konsol', errors.length === 0, errors.slice(0, 3).join(' | ') || 'bersih');
  } catch (e) {
    check('skenario selesai', false, String(e).split('\n')[0]);
  } finally {
    await browser.close();
  }
  console.log(`${failed ? 'GAGAL' : 'LULUS'} ${name}\n${lines.join('\n')}`);
  return !failed;
}

(async () => {
  const picked = args.filter((a) => !a.startsWith('--'));
  const unknown = picked.filter((n) => !scenarios[n]);
  if (unknown.length) {
    console.error(`Skenario tidak dikenal: ${unknown.join(', ')}. Pilihan: ${Object.keys(scenarios).join(', ')}`);
    process.exit(2);
  }
  if (!fs.existsSync(path.join(ROOT, 'dist/index.html'))) {
    console.error('dist/ belum ada. Jalankan dulu: npm run build');
    process.exit(2);
  }
  if (wantShots) fs.mkdirSync(SHOTS, { recursive: true });
  const { preview } = await import('vite');
  const server = await preview({ root: ROOT, logLevel: 'error', preview: { port: 4180, host: '127.0.0.1', open: false } });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  const names = picked.length ? picked : Object.keys(scenarios);
  // Four browsers at a time: more would only slow each other down
  const queue = [...names];
  const results = [];
  const worker = async () => {
    while (queue.length) results.push(await run(queue.shift(), url));
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  process.exit(results.every(Boolean) ? 0 : 1);
})();
