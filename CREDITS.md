# Credits & Licenses — Kota Kenzo

## Map Data
- **Surabaya Street & Building Data** — © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
  - License: [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
  - Preprocessed offline at build time from Overpass API data covering Tugu Pahlawan, Jl. Pahlawan, Jl. Gemblongan, Gedung Siola, Jl. Tunjungan, Hotel Majapahit, and Kali Mas, Surabaya, Indonesia. No runtime Overpass calls are made.

## 3D Models, PBR Textures & Audio
- **Building Facade PBR Textures** (Surabaya ruko plaster, heritage brick, concrete, colonial white, glass office; albedo + normal + roughness + night emissive maps) — 100% procedurally generated in-engine (`src/facades.ts`), licensed CC0 / MIT with this repository.
- **Road, Sidewalk, Park & Water Materials** — 100% procedurally generated in-engine (`src/facades.ts`, `src/reflections.ts`), licensed CC0 / MIT.
- **Vehicles** (Red Hatchback/Crossover, Indonesian Scooter/Motor Bebek, Surabaya Angkot LYN C) — 100% procedural Three.js geometry (`src/vehicles.ts`), licensed CC0 / MIT.
- **Player Character** (Kenzo, realistic-proportioned kid-friendly character) — 100% procedural Three.js geometry & canvas face texture (`src/character.ts`), licensed CC0 / MIT.
- **Surabaya Landmarks** (Tugu Pahlawan & Plaza, Museum 10 Nopember, Gedung Siola, Hotel Majapahit) — 100% procedural Three.js geometry (`src/landmarks.ts`), licensed CC0 / MIT.
- **Intersections, Traffic Lights & NPC Traffic** — 100% procedural Three.js geometry (`src/traffic.ts`), licensed CC0 / MIT.
- **Sound Effects** — 100% procedural Web Audio API synthesis (`src/audio.ts`), licensed CC0 / MIT.

## Open-Source Libraries
- **Three.js** — MIT License
- **Vite** & **TypeScript** — MIT / Apache-2.0 Licenses
