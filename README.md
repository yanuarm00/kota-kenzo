# Kota Kenzo — Surabaya Realistis (v5)

Mini open-world 3D ramah anak berlatar peta asli **Surabaya** (Tugu Pahlawan → Jl. Pahlawan → Jl. Gemblongan → Gedung Siola → Jl. Tunjungan → Hotel Majapahit) yang ringan untuk tablet Android & desktop.

## Fitur Utama (v5)
- **Peta Asli Surabaya (OpenStreetMap)**: Area ~1,5 × 2,0 km dengan 898 segmen jalan, 9.687 tapak bangunan, 29 taman/ruang hijau, sungai Kali Mas, dan landmark **Tugu Pahlawan** di titik pusat.
- **Visual Realistis + Chunk Streaming**: Material PBR prosedural (ruko Surabaya, bata warisan, beton, kolonial, kaca kantor, aspal, trotoar, kanopi), pencahayaan **Siang / Malam** dengan jendela menyala, refleksi jalan basah, bloom, DOF, dan sistem chunk 200 m dengan LOD jarak jauh (< 500 draw calls di mode Ringan/Sedang/Tinggi).
- **Karakter & Kendaraan Realistis**: Karakter anak ramah (Kenzo) dan 3 kendaraan proporsional yang bisa dinaiki — Mobil Merah, Motor Skutik, dan Angkot Surabaya (LYN C · Tunjungan) — dengan kontrol sentuh ramah anak & kontrol keyboard.
- **Gameplay Ramah Anak**: Jalan, lari, lompat, naik/turun kendaraan, minimap interaktif, kolisi bangunan, dan 12 bintang koleksi di sepanjang rute Tugu Pahlawan hingga Hotel Majapahit. Tanpa kekerasan atau konten negatif.
- **Pengaturan Grafis**: Pilihan **Ringan / Sedang / Tinggi** serta toggle **Siang / Malam**.

## Kontrol
- **Sentuh (Tablet/HP)**: Joystick kiri untuk gerak/setir, tombol kanan untuk Lompat/Gas, Naik/Turun kendaraan, dan Klakson/Rem.
- **Keyboard**: `WASD` / Panah untuk gerak, `Spasi` lompat / rem, `E` naik/turun kendaraan, `Shift` lari, `H` klakson, `N` Siang/Malam.

## Atribusi Peta & Lisensi
Data jalan, bangunan, taman, dan perairan Surabaya berasal dari **© OpenStreetMap contributors** (lisensi [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)), diproses satu kali saat build (`scripts/build_surabaya_map.py`) menjadi aset statis `public/data/surabaya-map.json`. Lihat `CREDITS.md` untuk daftar lengkap aset & lisensi.
