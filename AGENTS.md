# AGENTS.md — Kota Kenzo (Surabaya 3D)

Panduan arsitektur, batasan produk, konvensi rendering, dan checklist verifikasi untuk kontributor maupun AI coding agent di repositori **Kota Kenzo**.

## 1. Gambaran Proyek & Batasan Wajib
**Kota Kenzo** adalah mini open-world 3D ramah anak berlatar peta asli **Surabaya** (~1,5 × 2,0 km: Tugu Pahlawan → Jl. Pahlawan → Jl. Gemblongan → Gedung Siola → Jl. Tunjungan → Hotel Majapahit) berbasis **Three.js + TypeScript + Vite**.

Batasan produk yang **tidak boleh dilanggar**:
- **Peta Surabaya Asli (OSM)**: Gunakan data statis lokal `public/data/surabaya-map.json` (898 jalan, 9.687 bangunan, 29 taman, 5 perairan; `origin: Tugu Pahlawan -7.2458594, 112.7378213`, bounds `x: -620..880, z: -220..1800`).
- **Nol Panggilan Jaringan Runtime**: Semua tekstur, model 3D, shader, peta refleksi PMREM, efek suara, dan musik synth dibuat secara prosedural di klien tanpa CDN/API eksternal.
- **Ramah Anak (`ramah anak`)**: Tidak ada api, ledakan, kekerasan, *harsh strobing* (kedipan lampu tua harus halus `0.78..1.08`), atau spinout kendaraan yang membuat frustrasi. Fisika drift harus pemaaf (*arcade forgiving*), audio lembut.
- **3 Tingkat Kualitas Grafis**: Selalu dukung **`Ringan` (`low`)**, **`Sedang` (`medium`)**, dan **`Tinggi` (`high`)** tanpa merusak fungsi utama.
- **Aksesibilitas `prefers-reduced-motion`**: Hormati preferensi pengguna untuk mematikan/meredam guncangan kamera, FOV kick, motion blur, distorsi lensa, auto slow-motion, handheld drift, dan intensitas hujan.

## 2. Arsitektur Modul

### Modul Aktif (v9)
| File | Tanggung Jawab |
|---|---|
| `src/main.ts` | Bootstrap aplikasi, renderer WebGL/ACES, `envMaps` PMREM, loop simulasi (`simDt` / `timeScale` vs real `dt` kamera), HUD & keyboard (`N`, `U`, `T`, `M`, `E`, `C`, `R`, `H`, `Shift`, `Space`), serta hook QA `window.__KOTA_KENZO__`. |
| `src/surabayaWorld.ts` | Chunking 200×200 m (`near`/`far`), jalan/trotoar/tactile paving kuning, gedung & awning & neon blade vertikal, kabel utilitas + lampu gantung festoon, AC instanced, toren air, pohon/lampu jalan, 12 bintang, dan koordinasi subsistem dunia (`setRain`, `setTimeOfDay`). |
| `src/atmosphere.ts` | `TimeOfDay` (`'golden' \| 'day' \| 'night'`), `SKY`, `SUN_DIR`, sky dome berhalo Mie, directional sun-scattering fog (`installAtmosphereFog`), dan **`createProceduralEnvironment(renderer)`** (`PMREMGenerator` pre-bake 3 env map sekali saat startup). |
| `src/volumetrics.ts` | Sinar volumetrik matahari Senja (20 pita silang + 160 partikel debu), kerucut lampu jalan Malam per chunk, dan sorot lampu kendaraan. |
| `src/postprocessing.ts` | `EffectComposer`: `RenderPass` → `UnrealBloomPass` → `SubtleDofPass` → `OutputPass` → `ColorGradingShader` (barrel distortion, corner chromatic aberration, radial speed blur, highlight halation, split-toning, vignette, sensor grain). |
| `src/reflections.ts` | Refleksi planar `Reflector` (`multisample: 0`) dan fallback `LowQualityWetShader` dengan mask 2-kanal OSM (`R` aspal, `G` trotoar; `taman`, `bangunan`, dan plaza Tugu `r=25m` di-mask `#000000`), genangan cermin bertepi lembap gelap, *wet-streak blur*, kilau matahari, dan riak cincin hujan (`uRain`). |
| `src/weather.ts` | `createRainSystem()` — hujan GPU-wrapped `THREE.LineSegments` (450/1100/2000 tetes) yang berubah halus menjadi tetesan air melayang saat **Slow Motion**. |
| `src/snow.ts` | Cuaca salju: butiran (350/900/1600) dan lapisan putih pada semua permukaan yang menghadap ke atas lewat satu uniform bersama (`uSnowCover`), tanpa kompilasi ulang shader. Benda yang tidak boleh memutih: `keepSnowOff(root)`. |
| `src/endlessRide.ts` | "Keliling Tanpa Ujung" (`L` / tombol 🏍️): motor mengikuti jalur tertutup dengan gas dan setir biasa ditambah rel halus, menghindari mobil NPC, ganti suasana tiap putaran (`RIDE_MOODS` di `main.ts`), dan kamera naik sekali setelah putaran pertama. |
| `src/rideRoute.ts` | Jalur hasil `scripts/build_ride_route.py`. Jangan disunting tangan; jalankan ulang skripnya bila peta berubah. |
| `src/facades.ts` | Material prosedural PBR: 8 fasad Surabaya (cat mengelupas, karat, beton tua, kaca perkantoran), ruko/rolling door metalik ber-paku keling (`roughnessMap` + `metalnessMap`), atlas papan nama toko, **`verticalNeonAtlas`** (8 papan neon vertikal Surabaya), aspal & trotoar ber-bump/roughness, serta **`guidingBlock`** kuning taktil 4×4. |
| `src/decals.ts` | Atlas decal RGBA 1024×512 (retak aspal, tambalan bitumen, noda oli, manhole, kisi selokan, retak semen, bekas permen karet, daun gugur) tergabung 1 draw-call per chunk. |
| `src/landmarks.ts` | Tugu Pahlawan, Museum 10 Nopember, Gedung Siola, Hotel Majapahit, dan halte baja ber-paku keling **`HALTE PAHLAWAN`** (`71.8, 48.0`) & **`HALTE SIOLA`** (`-100.0, 1110.0`) lengkap dengan pipa konduit & neon/lampu tua bergetar lembut. |
| `src/traffic.ts` | Persimpangan lampu lalu lintas, zebra cross, dan 10 kendaraan NPC beveled (sedan, MPV, taksi kuning Surabaya). |
| `src/crowd.ts` | Keramaian pejalan kaki Surabaya (`low: 14 / medium: 24 / high: 36`) dengan penghindaran tabrakan dan lambaian ramah. |
| `src/gait.ts` | Solver langkah biomekanis tanpa *foot sliding* berbasis jarak tempuh pasca-kolisi. |
| `src/character.ts` | Model Kenzo berartikulasi (`upperBody`, engkel `leftFoot`/`rightFoot`, landing squash, callback `onFootstep`). |
| `src/vehicles.ts` | `ArcadeVehicle`: supercar **Mobil Merah** (*sculpted* curves, splitter karbon, spoiler GT, louvers, DRL & taillight bar, kaliper kuning), **Motor Sport**, dan **Angkot Surabaya**; `frontWheelPivots` dengan *counter-steer*, satu pegas per ban dengan perpindahan beban (`getTires()`), cengkeraman menurut cuaca (`setGrip()`), dan arcade drift ramah anak. |
| `src/drawSaver.ts` | Penghemat draw call: `InstancedView` menggambar benda bergerak yang berulang (mobil NPC, pejalan kaki, prop) sebagai instance dan melewati yang di luar pandangan; `mergeSiblings()` menggabung bagian kendaraan dan Kenzo per bahan; `hideFromMirror()` mengeluarkan benda datar/kecil dari pantulan genangan. Mesh asli tetap ada sebagai rangka tak terlihat, jadi gerakkan seperti biasa. |
| `src/occlusion.ts` | Occlusion culling: sinar di atas peta tinggi gedung menentukan blok kota yang tertutup gedung lain. Dipakai `world.cull(camera, sun)` tiap frame setelah kamera final. Benda baru setinggi lebih dari 5 m di atas gedungnya harus menaikkan `top` di `addBlock`/`addStrip`. |
| `src/autoSharpness.ts` | Menurunkan ketajaman (1 → 0.6) saat di bawah 42 fps dan menaikkannya lagi saat lancar. Kualitas baru diturunkan bila ini tidak cukup. |
| `src/sportBike.ts` | Model **Motor Sport** (`createSportBike`): bodi melengkung `loft()`, semua bagian dengan bahan sama digabung jadi satu mesh ber-warna verteks. Pakai pola ini untuk model halus baru agar draw call tetap sedikit. |
| `src/physicsProps.ts` | 75 prop rigid-body (tumpukan peti kayu, kardus, kerucut lalu lintas, tempat sampah, bola taman, dan 6 papan lipat kuning `HATI-HATI JALAN BASAH`) dengan pantulan, tidur otomatis, dan respawn senyap. |
| `src/driveFeel.ts` | 3 sistem GPU pooled: asap ban *backlit* berputar (`MAX_SMOKE = 220`), semprotan air ban (`MAX_SPRAY = 200`), dan bekas ban memudar ring-buffer (`MAX_SKIDS = 260`), ditambah FOV kick, motion blur, dan shake halus. |
| `src/camera.ts` | `FollowCamera` dengan orbit drag bebas, *handheld drift* saat jalan kaki, serta ayunan sudut samping & penurunan ketinggian dinamis saat drift/Slow Motion. |
| `src/controls.ts` | Input sentuh (virtual joystick dinamis kiri, area drag kamera kanan, tombol `GAS`/`REM`/`DRIFT`/`TIN!`/`LARI`/`LOMPAT`/`NAIK`) & keyboard. |
| `src/minimap.ts` | Minimap Surabaya dinamis berbasis Canvas 2D. |
| `src/audio.ts` | Web Audio prosedural: musik *chill synthwave/city-pop* 104 BPM (low-pass melunak saat Slow-Mo), suasana hujan lembut, desis ban drift, klakson, langkah kaki, lompat, bintang, dan bunyi prop. |
| `src/ao.ts` | Tekstur dan material bayangan kontak lembut (`alphaMap` radial). |

### Modul Legacy (Tidak Dipakai di v9 — Pertahankan Kompatibilitas Tipe)
- `src/world.ts`, `src/textures.ts`, `src/instancing.ts`, `src/streetLamps.ts` (sisa arsitektur v4).
- `src/palette.ts` — helper `createSignMaterial` **masih dipakai** oleh `src/vehicles.ts` & `src/landmarks.ts`.
- Jangan hapus parameter opsional `mapData?` maupun properti `.mesh` / `.setNightMode()` di `src/reflections.ts` atau `.setNight()` di `src/facades.ts` agar `tsc --noEmit` tetap hijau.

## 3. Pipeline Rendering & Simulasi Waktu
1. **Urutan Post-Processing** (`src/postprocessing.ts`):
   `RenderPass` → `UnrealBloomPass` → `SubtleDofPass` (mati di `Ringan`) → `OutputPass` (satu-satunya tone mapping ACES Filmic untuk RT linear HalfFloat) → `ColorGradingShader` (lensa, chromatic aberration, speed blur, halation, lift/contrast/split-tone/vignette, grain).
2. **PMREM & ShaderChunk Fog**:
   `scene.environment` memakai texture hasil pre-bake `PMREMGenerator` dari `createProceduralEnvironment(renderer)` (`environmentIntensity`: `golden 0.95`, `day 0.85`, `night 0.55`). Saat mengubah shader fog lewat `installAtmosphereFog`, pastikan `#include <tonemapping_fragment>` / `#include <colorspace_fragment>` tidak rusak di `ShaderMaterial` kustom.
3. **Pemisahan `simDt` vs Real `dt` (Slow Motion)**:
   - `simDt = dt * timeScale` (`0.24` saat Slow-Mo aktif, `1.0` normal) menggerakkan fisika kendaraan, pejalan kaki, lalu lintas, prop, hujan (`uSimTime`), riak genangan, asap, semprotan air, dan usia bekas ban.
   - Real `dt` menggerakkan `FollowCamera`, interpolasi `timeScale`, FOV kick, shake, dan timer toast agar kamera tetap meluncur mulus mengelilingi tetesan hujan yang membeku.

4. **Hemat gambar**: kamera utama melihat layer 0 dan 1, cermin genangan hanya layer 0, dan pantulan diperbarui tiap dua frame. Mesh baru yang bergerak dan berulang masuk grup `traffic`/`crowd`/`physicsProps` sebelum `InstancedView` dibuat.

## 4. Tumpukan Layer Y & `renderOrder` (Anti Z-Fighting)
| Lapisan | Elevasi Y (m) | `renderOrder` |
|---|---|---|
| Tanah dasar | `0.000` | `0` |
| Sungai / perairan | `0.012` | `0` |
| Rumput taman | `0.020` | `0` |
| Trotoar | `0.026` | `0` |
| Tactile paving kuning | `0.030` | `0` |
| Decal trotoar / daun gugur | `0.032` / `0.033` | `0` |
| Jalan aspal (`r.t` 3→0) | `0.032..0.044` | `0` |
| Decal aspal (`yRoad + 0.004`) | `0.036..0.048` | `0` |
| Marka lajur (`yRoad + 0.009`) | `0.049..0.053` | `0` |
| Zebra cross | `0.054` | `0` |
| Bekas ban drift (`skidMesh`) | `0.0555` | `1` |
| Refleksi genangan (`wetRoadReflection`) | `0.058` | `2` |
| Bayangan kontak aktor (`y=0.026` pada `0.04`) | `0.066` | `3` |
| Sinar volumetrik / kerucut lampu | — | `5` |
| Hujan (`LineSegments`), asap & semprotan air | — | `6` |

## 5. Build, Pengujian & QA Hook
- **Install & Build**: `npm ci` lalu `npm run build` (`tsc --noEmit && vite build`). Wajib exit code `0` tanpa error TypeScript maupun Vite.
- **Tes bermain otomatis**: `npm run build && npm test` memainkan hasil build di browser tanpa layar. `npm test -- road car` untuk skenario tertentu, `--shots` untuk gambar di `tests/shots/`.
  - Skenario (`tests/play.cjs`): `foot` (joystick dan kamera), `bump` (tidak menembus mobil), `car` (gas sambil geser, FOV), `road` (aspal tidak berkedip), `hud` (tombol muat, tombol `N`), `weather` (hujan/salju/cerah, belokan melebar di salju), `ride` (keliling otomatis, ganti suasana, ambil alih), `tires` (beban pindah antar ban), `light` (draw call, culling tanpa piksel hilang, ketajaman otomatis).
  - Butuh Playwright. Di Claude Code cloud sudah ada. Di tempat lain: `npm i --no-save playwright && npx playwright install chromium`.
  - FPS di browser uji tidak mewakili HP, karena berjalan tanpa GPU.
- **Dev Server**: `npx vite --port 4173 --host 127.0.0.1`
- **Hook QA Global** (`window.__KOTA_KENZO__`):
  - `isReady()`, `startGame()`, `getState()` (mencakup `mode`, `timeOfDay`, `quality`, `raining`, `slowMo`, `timeScale`, `musicEnabled`, `driftAmount`, `fps`, `fov`, `chunks`, `crowdCount`, `physicsProps`, `playerStridePhase`, `drawCalls`, `triangles`, `vehicles`).
  - `setTimeOfDay(mode)`, `setQuality(q)`, `setRain(active)`, `setWeather('rain'|'snow'|'clear')`, `toggleRide()`, `skipRideTo(0..1)`, `setAutoSharpness(on)`, `setCulling(on)`, `cullingError()` (harus 0), `setSlowMo(active)`, `setMusic(active)`.
  - `setCameraPose(pos, look)`, `enterVehicleById(id)`, `exitCurrentVehicle()`, `teleportPlayer(x, z, heading)`, `driveActiveVehicle(x, z, heading, speed)`.

## 6. Checklist Verifikasi Visual
1. Pastikan **0 error** di console & WebGL shader compilation.
2. Verifikasi **Start Screen** hangat transparan & tombol `MAIN SEKARANG ▶`.
3. Periksa **`Sedang` / `Senja`**: Halte Pahlawan (`71.8, 48.0`), tactile kuning, kabel utilitas & lampu gantung festoon, papan `HATI-HATI JALAN BASAH`, refleksi genangan **tidak meluber** ke rumput taman maupun plaza Tugu Pahlawan (`r=25m`).
4. Periksa **`Sedang` / `Malam`**: neon blade vertikal Surabaya, lampu festoon hangat, lampu neon halte, kerucut lampu jalan, hujan, dan pantulan warna neon tajam di genangan aspal.
5. Uji **`Mobil Merah` Drift & Slow-Mo** (`W` + `Shift` + `A/D`, `T` Slow-Mo): roda depan *counter-steer*, asap ban *backlit*, semprotan air, bekas ban gelap memudar, tetesan hujan tampak melayang, dan kamera mengayun mulus.
6. Saat menempatkan prop/landmark baru, selalu cek koordinat terhadap poligon jalan & gedung di `public/data/surabaya-map.json` agar tidak tertanam di dalam bangunan atau menutup jalur utama (contoh titik bersih terverifikasi: Halte Pahlawan `[71.8, 48.0]`, Halte Siola `[-100.0, 1110.0]`).

## 7. Konvensi Git
- Tulis pesan commit singkat dan jelas (contoh: `feat: ...`, `fix: ...`, `docs: ...`).
- Jangan pernah commit `node_modules/`, `dist/`, berkas sementara, atau kredensial.
- Jalankan `npm run build` dan cek `git status` sebelum push ke `main`.

## 8. Cara Kerja
- Mulai dengan `git fetch origin main`; kerjakan di branch, lalu PR. Pemilik meminta PR selalu langsung digabung ke `main` setelah build dan semua tes lulus. Push ke `main` langsung menerbitkan situs, jadi jangan gabungkan bila ada tes yang gagal.
- Bug: tunjukkan dulu masalahnya, perbaiki, lalu tambah pemeriksaan di `tests/play.cjs`. Jika hook QA berubah, perbarui tesnya.
- Perubahan kontrol: perbarui juga tips di `index.html` dan bagian Kontrol di `README.md`.
- Tombol baru harus berada di atas `#joystick-zone` dan `#look-zone`, dengan `pointer-events: auto`.
- Bidang tanah besar harus dipecah menjadi petak; dua segitiga raksasa membuat aspal berkedip.
- Hemat konteks: cari dengan grep, baca bagian yang perlu saja, potong log panjang. Jangan membaca `public/data/surabaya-map.json` utuh.
- Jawab pemilik proyek dalam bahasa Indonesia, dan katakan apa yang belum diuji, terutama di perangkat asli.
