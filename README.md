# Kota Kenzo — Surabaya Realistis (v6)

Mini open-world 3D ramah anak berlatar peta asli **Surabaya** (Tugu Pahlawan → Jl. Pahlawan → Jl. Gemblongan → Gedung Siola → Jl. Tunjungan → Hotel Majapahit) yang ringan untuk tablet Android & desktop.

## Fitur Utama (v6)
- **Peta Asli Surabaya (OpenStreetMap)**: Area ~1,5 × 2,0 km dengan 898 segmen jalan, 9.687 tapak bangunan, 29 taman/ruang hijau, sungai Kali Mas, dan landmark **Tugu Pahlawan** di titik pusat.
- **Ruko & Landmark Surabaya Realistis**: Ruko lantai dasar dengan *rolling door*, etalase kaca, kanopi warna-warni, papan nama toko Indonesia generik, balkon, unit AC, lis atap, genteng terakota, dan toren air. Landmark ikonik **Tugu Pahlawan** (paku terbalik beralur + plaza radial + Museum 10 Nopember), **Gedung Siola** (menara sudut Art Deco berkubah), dan **Hotel Majapahit** (fasad kolonial putih + portiko pelana + bendera Merah-Putih) dibangun di tapak asli OSM.
- **Persimpangan, Lampu Lalu Lintas & Vegetasi Tropis**: Zebra cross, garis henti, lampu lalu lintas animasi (merah/kuning/hijau menyala saat malam), lalu lintas NPC ramah anak, pohon angsana berkanopi lebar, palem tropis, serta rumput taman bertekstur.
- **Karakter & Kendaraan Realistis**: Karakter anak ramah (Kenzo) dan 3 kendaraan proporsional yang bisa dinaiki — Mobil Merah, Motor Skutik, dan Angkot Surabaya (LYN C · Tunjungan) — dengan kontrol sentuh ramah anak & kontrol keyboard.
- **Gameplay Ramah Anak**: Jalan, lari, lompat, naik/turun kendaraan, minimap interaktif, kolisi bangunan, dan 12 bintang koleksi di sepanjang rute Tugu Pahlawan hingga Hotel Majapahit. Tanpa kekerasan atau konten negatif.
- **Rasa Ngebut tanpa Menambah Kecepatan**: motor rebah saat belok, suspensi, FOV melebar, blur tepi layar (Sedang/Tinggi), getaran kamera halus, dan debu ban. Getaran, blur, dan FOV mati otomatis bila perangkat memakai mode kurangi gerakan.
- **Pengaturan Grafis**: Pilihan **Ringan / Sedang / Tinggi** serta toggle **Siang / Malam**.

## Kontrol
- **Sentuh (Tablet/HP)**: Separuh kiri layar untuk gerak/setir (joystick muncul di posisi jempol), separuh kanan digeser untuk arah kamera, tombol kanan untuk Lompat/Gas, Naik/Turun kendaraan, dan Klakson/Rem.
- **Keyboard**: `WASD` / Panah untuk gerak, seret mouse di separuh kanan layar untuk arah kamera, `Spasi` lompat / rem, `E` naik/turun kendaraan, `Shift` lari, `H` klakson, `N` Siang/Malam.

## Atribusi Peta & Lisensi
Data jalan, bangunan, taman, dan perairan Surabaya berasal dari **© OpenStreetMap contributors** (lisensi [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)), diproses satu kali saat build (`scripts/build_surabaya_map.py`) menjadi aset statis `public/data/surabaya-map.json`. Lihat `CREDITS.md` untuk daftar lengkap aset & lisensi.
