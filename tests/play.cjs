// Plays the built game in a headless browser and checks the things that broke before.
//   npm test                     all scenarios, in parallel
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

// Each scenario gets { page, game, touch, drag, wait, check, shot } on a running game
const scenarios = {
  // Left side walks, right side turns the camera, both at once
  async foot({ game, touch, drag, wait, check, shot }) {
    const pos = async () => (await game('getState')).playerPos;
    const walkUp = async (ms) => {
      const a = await pos();
      await touch('touchStart', [1, 200, 250]);
      await touch('touchMove', [1, 200, 200]);
      await wait(ms);
      await touch('touchEnd');
      const b = await pos();
      return [b[0] - a[0], b[2] - a[2]];
    };
    await game('teleportPlayer', 93, 40, 0);
    await wait(300);
    let [dx, dz] = await walkUp(1200);
    check('joystick ke atas berjalan ke arah kamera', dz > 1.5 && Math.abs(dx) < 0.5, [dx, dz]);

    await game('teleportPlayer', 93, 40, 0);
    await wait(300);
    await drag(500, 250, 785, 250);
    await touch('touchEnd');
    await wait(300);
    [dx, dz] = await walkUp(1000);
    check('geser kanan 285 px memutar arah jalan 90 derajat', dx < -1.5 && Math.abs(dz) < 0.5, [dx, dz]);
    await shot('geser-kanan');

    await game('teleportPlayer', 93, 40, 0);
    await wait(300);
    const a = await pos();
    await touch('touchStart', [1, 200, 250]);
    await touch('touchMove', [1, 200, 200]);
    await drag(700, 200, 500, 200, [[1, 200, 200]]);
    await wait(600);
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
    let inside = 0;
    let nearest = Infinity;
    for (let i = 0; i < 25; i++) {
      const p = (await game('getState')).playerPos;
      const dx = Math.abs(p[0] - car[0]);
      const dz = Math.abs(p[2] - car[2]);
      if (dx < 0.9 && dz < 1.9) inside++;
      nearest = Math.min(nearest, Math.hypot(dx, dz));
      await wait(100);
    }
    await page.keyboard.up('w');
    check('Kenzo sampai di mobil', nearest < 3.2, nearest);
    check('Kenzo tidak menembus mobil', inside === 0, `${inside} dari 25 sampel di dalam`);
  },

  // GAS keeps working while the other thumb turns the camera; FOV widens and recovers
  async car({ page, game, touch, drag, wait, check, shot }) {
    const car = async () => (await game('getState')).vehicles.find((v) => v.id === 'mobil-merah');
    await game('enterVehicleById', 'mobil-merah');
    await game('driveActiveVehicle', 84, 20, 0, 0);
    await wait(400);
    const idle = (await game('getState')).fov;
    const box = await page.locator('#btn-gas').boundingBox();
    const gas = [3, box.x + box.width / 2, box.y + box.height / 2];
    await touch('touchStart', gas);
    await wait(500);
    const before = (await car()).speed;
    await drag(500, 200, 560, 200, [gas]);
    await wait(2000);
    const after = (await car()).speed;
    check('GAS tetap jalan saat kamera digeser', after > before && after > 15, [before, after]);
    const fast = (await game('getState')).fov;
    check('FOV melebar saat kencang', fast > idle + 3, [idle, fast]);
    await shot('ngebut');
    await touch('touchEnd');
    await game('exitCurrentVehicle');
    await wait(1800);
    const end = (await game('getState')).fov;
    check('FOV kembali setelah turun', Math.abs(end - idle) < 0.5, [idle, end]);
  },

  // The ground plane used to flicker through the asphalt while moving
  async road({ page, game, wait, check, shot }) {
    await page.setViewportSize({ width: 320, height: 200 });
    await page.addStyleTag({ content: '#top-hud,#touch-ui,#minimap-wrap,#toast{display:none!important}' });
    await game('enterVehicleById', 'mobil-merah');
    await game('driveActiveVehicle', 86, 20, 0, 0);
    await wait(400);
    // Read the road beside the car right after the game has drawn each frame
    await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      const gl = canvas.getContext('webgl2');
      const px = new Uint8Array(4 * 40 * 20);
      window.__roadRed = [];
      const loop = () => {
        requestAnimationFrame(loop);
        const k = canvas.width / 320;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels((205 * k) | 0, (15 * k) | 0, 40, 20, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let sum = 0;
        for (let i = 0; i < px.length; i += 4) sum += px[i];
        const car = window.__KOTA_KENZO__.getState().vehicles.find((v) => v.id === 'mobil-merah');
        if (car.pos[2] < 150) window.__roadRed.push(Math.round(sum / 800));
      };
      requestAnimationFrame(loop);
    });
    await page.keyboard.down('w');
    await wait(7000);
    await page.keyboard.up('w');
    const red = await page.evaluate(() => window.__roadRed);
    const pale = red.filter((r) => r > 130).length;
    check('cukup frame terukur', red.length >= 30 && Math.max(...red) > 20, red.length);
    check('aspal tidak berkedip krem', pale === 0, `${pale} dari ${red.length} frame`);
    await shot('aspal');
  },

  // Buttons fit and win over the touch zones; N toggles night once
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
          edge: document.getElementById('btn-fullscreen').getBoundingClientRect().right,
        };
      });
      const ok =
        r.left === 'joystick-zone' && r.right === 'look-zone' && r.jump === 'btn-jump' &&
        r.full === 'btn-fullscreen' && r.edge <= width;
      check(`zona sentuh dan tombol di ${width}x${height}`, ok, r);
      await shot(`hud-${width}`);
    }
    await page.keyboard.press('n');
    await wait(300);
    const time = (await game('getState')).timeOfDay;
    check('tombol N mengganti ke malam', time === 'night', time);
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
    await scenarios[name]({ page, game, touch, drag, wait, check, shot });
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
  const results = await Promise.all(names.map((n) => run(n, url)));
  process.exit(results.every(Boolean) ? 0 : 1);
})();
