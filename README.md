# Kota Kenzo — Surabaya Realistis (v9)

Mini open-world 3D ramah anak berlatar peta asli **Surabaya** (Tugu Pahlawan → Jl. Pahlawan → Jl. Gemblongan → Gedung Siola → Jl. Tunjungan → Hotel Majapahit) yang ringan untuk tablet Android & desktop.

## Fitur Utama (v9)
- **Peta Asli Surabaya (OpenStreetMap)**: Area ~1,5 × 2,0 km dengan 898 segmen jalan, 9.687 tapak bangunan, 29 taman/ruang hijau, sungai Kali Mas, dan landmark **Tugu Pahlawan** di titik pusat.
- **Realisme Material PBR & PMREM Metal**: Peta refleksi lingkungan prosedural (`PMREMGenerator`) untuk cat mobil metalik dan krom, fasad ruko dengan cat mengelupas, lelehan karat, beton tua, *rolling door* metalik ber-paku keling, *bump/roughness map* aspal & trotoar, serta jalur **tactile paving** kuning 4×4.
- **Ruko, Halte Surabaya, Neon & Kabel Udara**: Seluruh 8 variasi fasad (termasuk gedung kaca), **Halte Pahlawan** & **Halte Siola** ber-baja hijau paku keling dengan pipa konduit dan lampu neon/lampu tua hangat, **8 variasi papan neon vertikal Surabaya** (`KOPI SBY`, `CAFE 24J`, `BAKSO SBY`, `ARCADE KZ`, `ESKRIM YUM`, `TOKO BUKU`, `RUJAK TOP`, `HOTEL SBY`), kabel utilitas melengkung, serta **lampu festoon hangat** yang menyala saat Senja & Malam.
- **Pencahayaan Volumetrik & Kamera Nyata**: 3 mode waktu (**Senja / Siang / Malam**) dengan *sky dome* berhalo Mie, berkas sinar volumetrik & debu keemasan, kerucut lampu jalan Malam, *handheld drift* ringan saat berjalan kaki, serta optik kamera prosedural (*barrel distortion*, *chromatic aberration* sudut, *halation* highlight hangat, dan *film grain*).
- **Hujan, Genangan Cermin & Riak Air**: Hujan GPU-wrapped yang bisa dinyalakan/dimatikan (`Hujan`/`Cerah`), genangan cermin bertepi lembap gelap terpetakan presisi ke aspal dan trotoar OSM (bebas meluber ke taman maupun plaza Tugu Pahlawan), lengkap dengan riak cincin konsentris saat hujan turun.
- **Supercar Mobil Merah, Drift Ramah Anak & Slow Motion**: Mobil Merah berlekuk aerodinamis (*carbon splitter*, *side intake*, spoiler GT, *rear louvers*, DRL LED & lampu belakang penuh, kaliper kuning), roda depan berbelok/*counter-steer*, fisika *arcade drift* pemaaf (tanpa spinout), asap ban *backlit* berputar, semprotan air ban, bekas ban gelap memudar, serta **Slow Motion** (`T` atau otomatis singkat saat drift kencang) yang membekukan tetesan hujan & percikan air di udara sementara kamera tetap meluncur mulus.
- **Ground Decals, Keramaian, Lalu Lintas & Prop Fisika**: Atlas decal 1 draw-call per chunk, pejalan kaki Surabaya tanpa *foot sliding* (hingga 36 NPC ramah), 10 mobil NPC & taksi kuning Surabaya, serta 75 prop rigid-body termasuk peti kayu, kardus, kerucut lalu lintas, tempat sampah, bola taman, dan papan lipat kuning `HATI-HATI JALAN BASAH`.
- **Audio & Musik Synth Prosedural**: Efek suara ramah anak, suara hujan lembut, desis ban drift, dan musik *chill city-pop/synthwave* 104 BPM buatan kode Web Audio (melunak otomatis saat Slow Motion, tanpa file audio eksternal).
- **Pengaturan Grafis**: Pilihan **Ringan / Sedang / Tinggi**, siklus **Senja / Siang / Malam**, toggle **Hujan**, **Slow-Mo**, dan **Musik**, serta dukungan `prefers-reduced-motion`.

## Kontrol
- **Sentuh (Tablet/HP)**: Separuh kiri layar untuk gerak/setir (joystick muncul di posisi jempol), separuh kanan digeser untuk arah kamera, tombol kanan untuk Lompat/Gas/Rem/Drift/Klakson dan Naik/Turun kendaraan.
- **Keyboard**:
  - `WASD` / Panah: Gerak / Kemudi
  - `Shift` (atau `Spasi` saat gas + belok): Lari / **Drift**
  - `Spasi`: Lompat / Rem
  - `E` / `F`: Naik / Turun kendaraan
  - `H`: Klakson
  - `N`: Ganti **Senja / Siang / Malam**
  - `U`: Ganti **Hujan / Salju / Cerah** (jalan basah dan bersalju lebih licin)
  - `L`: **Keliling Tanpa Ujung** (tombol 🏍️): motor berjalan sendiri, suasana berganti tiap putaran, setir atau gas untuk mengambil alih
  - `T`: Toggle **Slow Motion**
  - `M`: Toggle **Musik Synth**
  - `C`: Jarak kamera · `R`: Kembali ke Tugu Pahlawan

## Pengembangan & QA
Jalankan `npm ci` lalu `npm run build` (`tsc --noEmit && vite build`). Lihat [`AGENTS.md`](./AGENTS.md) untuk dokumentasi arsitektur, lapisan elevasi Y, hook `window.__KOTA_KENZO__`, dan panduan kontribusi.

## Atribusi Peta & Lisensi
Data jalan, bangunan, taman, dan perairan Surabaya berasal dari **© OpenStreetMap contributors** (lisensi [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)), diproses satu kali saat build (`scripts/build_surabaya_map.py`) menjadi aset statis `public/data/surabaya-map.json`. Lihat [`CREDITS.md`](./CREDITS.md) untuk daftar lengkap aset & lisensi.
