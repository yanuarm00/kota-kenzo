# Credits & Licenses — Kota Kenzo

## Map Data
- **Surabaya Street & Building Data** — © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
  - License: [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
  - Preprocessed offline at build time from Overpass API data covering Tugu Pahlawan, Jl. Pahlawan, Jl. Gemblongan, Gedung Siola, Jl. Tunjungan, Hotel Majapahit, and Kali Mas, Surabaya, Indonesia. No runtime Overpass calls are made.

## 3D Models, PBR Textures, Shaders & Audio
- **Building Facade, Weathering & Neon Atlases** (Surabaya ruko plaster, peeling paint, rust drips, old concrete, riveted rolling doors, shopfront sign atlas, 8-sign vertical Surabaya neon blade atlas, safety-yellow 4×4 tactile paving; albedo + bump + roughness + metalness + emissive maps) — 100% procedurally generated in-engine (`src/facades.ts`), licensed CC0 / MIT with this repository.
- **Road, Sidewalk, Decals, Rain & Puddle Reflection Shaders** (ground decal atlas, GPU-wrapped rain streaks & slow-mo droplets, 2-channel road/sidewalk mask with damp rims and concentric rain ripples) — 100% procedurally generated in-engine (`src/decals.ts`, `src/weather.ts`, `src/reflections.ts`), licensed CC0 / MIT.
- **Atmosphere, PMREM Environment & Volumetrics** (procedural sky dome with Mie halo, pre-baked PMREM reflections for metals/car paint, golden-hour sun shafts & dust motes, night lamp cones) — 100% procedurally generated in-engine (`src/atmosphere.ts`, `src/volumetrics.ts`), licensed CC0 / MIT.
- **Post-Processing Camera Optics** (bloom, subtle DoF, barrel distortion, corner chromatic aberration, radial speed blur, highlight halation, split-toning, vignette, sensor grain) — 100% procedural GLSL shaders (`src/postprocessing.ts`), licensed CC0 / MIT.
- **Vehicles & Drift FX** (Sculpted red supercar with carbon aero & yellow calipers, Indonesian scooter/Motor Bebek, Surabaya Angkot LYN C, backlit swirling tire smoke, glistening water spray, fading skid marks) — 100% procedural Three.js geometry & shaders (`src/vehicles.ts`, `src/driveFeel.ts`), licensed CC0 / MIT.
- **Player Character, Crowd & Biomechanical Gait** (Kenzo, articulated Surabaya pedestrians, zero-foot-slide gait solver) — 100% procedural Three.js geometry & canvas face texture (`src/character.ts`, `src/crowd.ts`, `src/gait.ts`), licensed CC0 / MIT.
- **Surabaya Landmarks, Shelters, Cables & Physics Props** (Tugu Pahlawan & Plaza, Museum 10 Nopember, Gedung Siola, Hotel Majapahit, Halte Pahlawan & Halte Siola with conduits & fluorescent tubes, overhead catenary cables & festoon string lights, interactive crates/boxes/cones/bins/balls/`HATI-HATI JALAN BASAH` signs) — 100% procedural Three.js geometry (`src/landmarks.ts`, `src/surabayaWorld.ts`, `src/physicsProps.ts`), licensed CC0 / MIT.
- **Intersections, Traffic Lights & NPC Traffic** — 100% procedural Three.js geometry (`src/traffic.ts`), licensed CC0 / MIT.
- **Sound Effects, Ambience & Synthwave Music** (kid-friendly SFX, rain ambience, soft drift hiss, 104 BPM chill city-pop/synthwave loop with Slow-Mo low-pass response) — 100% procedural Web Audio API synthesis (`src/audio.ts`), licensed CC0 / MIT.

## Open-Source Libraries
- **Three.js** — MIT License
- **Vite** & **TypeScript** — MIT / Apache-2.0 Licenses
