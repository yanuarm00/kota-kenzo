# Kota Kenzo: panduan untuk agen coding

Game 3D ramah anak di Surabaya (Three.js, TypeScript, Vite). Dimainkan di HP dan tablet dengan sentuhan.
Teks di layar dan jawaban ke pemilik proyek memakai bahasa Indonesia; komentar kode memakai bahasa Inggris.

## Perintah

- `npm ci` lalu `npm run dev`: jalankan lokal.
- `npm run build`: cek tipe dan build ke `dist/`. Wajib lolos.
- `npm test`: mainkan hasil build di browser tanpa layar (sekitar 20 detik). Selalu build dulu.
- `npm test -- road car`: hanya skenario tertentu. Tambah `--shots` untuk gambar di `tests/shots/`.
- Tes butuh Playwright. Di Claude Code cloud sudah ada. Di tempat lain:
  `npm i --no-save playwright && npx playwright install chromium`.

Skenario: `foot` (joystick dan kamera), `bump` (tidak menembus mobil), `car` (gas sambil geser, FOV),
`road` (aspal tidak berkedip), `hud` (tombol muat, tombol N).

## Peta file

| Ingin mengubah | Buka |
|---|---|
| Alur game, loop, masuk/keluar kendaraan, hook uji | `src/main.ts` |
| Sentuhan, keyboard | `src/controls.ts` |
| Kamera | `src/camera.ts` |
| Gerak, suspensi, model kendaraan | `src/vehicles.ts` |
| FOV, getaran, debu, kekuatan blur | `src/driveFeel.ts` |
| Kenzo | `src/character.ts` |
| Peta, tabrakan, jalan, pohon, bintang | `src/surabayaWorld.ts` |
| Tugu Pahlawan dan bangunan khusus | `src/landmarks.ts` |
| Material gedung dan jalan | `src/facades.ts` |
| Efek layar, tingkat kualitas | `src/postprocessing.ts` |
| Jalan basah malam hari | `src/reflections.ts` |
| Lalu lintas dan peta kecil | `src/traffic.ts`, `src/minimap.ts` |
| Tombol dan tampilan | `index.html`, `src/style.css` |

`src/world.ts` dan `src/instancing.ts` adalah kota lama yang tidak dipakai. Jangan diubah untuk memperbaiki game.
`public/data/surabaya-map.json` besar dan dibuat oleh `scripts/build_surabaya_map.py`. Jangan dibaca utuh.

## Yang mudah salah

- `heading` 0 menghadap +Z; maju = `(sin(heading), cos(heading))`.
- `#joystick-zone` (45% kiri) dan `#look-zone` (kanan) menutupi layar. Tombol baru harus berada di atasnya
  dan punya `pointer-events: auto`.
- Lapisan tanah hanya berjarak beberapa sentimeter (tanah 0, trotoar 0,018, jalan sekitar 0,04). Bidang besar
  harus dipecah menjadi petak; dua segitiga raksasa membuat aspal berkedip.
- Kualitas Ringan harus tetap ringan: efek layar yang berat dimatikan di sana.
- Getaran, blur, dan FOV harus mati saat `prefers-reduced-motion`.
- FPS di browser uji tidak mewakili HP, karena berjalan tanpa GPU.
- `window.__KOTA_KENZO__` dipakai tes. Jika diubah, perbarui `tests/play.cjs`.

## Cara kerja

- Mulai dengan `git fetch origin main`; kerjakan di branch, lalu PR. Push ke `main` langsung menerbitkan situs,
  jadi gabungkan hanya bila pemilik memintanya.
- Bug: tunjukkan dulu masalahnya, perbaiki, lalu tambah pemeriksaan di `tests/play.cjs`.
- Perubahan kontrol: perbarui juga tips di `index.html` dan bagian Kontrol di `README.md`.
- Hemat konteks: cari dengan grep, baca bagian yang perlu saja, potong log panjang.
- Katakan apa yang belum diuji, terutama di perangkat asli.
