import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { TimeOfDay } from "./atmosphere";

function optimizeGroupByMaterial(root: THREE.Group) {
  root.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean; recv: boolean }>();
  const toRemove: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !Array.isArray(obj.material) && obj.geometry) {
      const mat = obj.material;
      let g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      g.applyMatrix4(obj.matrixWorld);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      // Keep only position, normal, uv so mergeGeometries never mismatches attributes
      for (const k of Object.keys(g.attributes)) {
        if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
      }
      let entry = byMat.get(mat);
      if (!entry) {
        entry = { geos: [], cast: obj.castShadow, recv: obj.receiveShadow };
        byMat.set(mat, entry);
      }
      entry.geos.push(g);
      entry.cast = entry.cast || obj.castShadow;
      entry.recv = entry.recv || obj.receiveShadow;
      toRemove.push(obj);
    }
  });
  for (const m of toRemove) m.parent?.remove(m);
  for (const [mat, entry] of byMat.entries()) {
    const merged = mergeGeometries(entry.geos, false);
    entry.geos.forEach((g) => g.dispose());
    if (merged) {
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = entry.cast;
      mesh.receiveShadow = entry.recv;
      root.add(mesh);
    }
  }
}

export interface LandmarksController {
  group: THREE.Group;
  setTimeOfDay(mode: TimeOfDay): void;
  setNight(isNight: boolean): void;
  update(elapsed: number): void;
}

function makeSignTexture(title: string, subtitle: string, bg: string, fg: string, border: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = border;
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = fg;
  ctx.font = "900 44px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 256, 50);
  ctx.font = "700 21px system-ui, sans-serif";
  ctx.fillStyle = border;
  ctx.fillText(subtitle, 256, 94);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeColonialWindowMat(isNightRef: { emissiveMats: THREE.MeshStandardMaterial[] }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0x1e3242,
    roughness: 0.22,
    metalness: 0.35,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
  });
  isNightRef.emissiveMats.push(m);
  return m;
}

const SHARED_PALM_TRUNK = new THREE.MeshStandardMaterial({ color: 0x7b634b, roughness: 0.92 });
const SHARED_PALM_FROND = new THREE.MeshStandardMaterial({ color: 0x3b7a36, roughness: 0.78, side: THREE.DoubleSide });
const SHARED_BENCH_WOOD = new THREE.MeshStandardMaterial({ color: 0x8b5a34, roughness: 0.82 });
const SHARED_BENCH_IRON = new THREE.MeshStandardMaterial({ color: 0x262d34, roughness: 0.55, metalness: 0.55 });

function createPalmTree(height: number): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = SHARED_PALM_TRUNK;
  const frondMat = SHARED_PALM_FROND;

  const segs = 5;
  const segH = height / segs;
  for (let i = 0; i < segs; i++) {
    const rBot = 0.28 - i * 0.03;
    const rTop = 0.25 - i * 0.03;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, segH + 0.1, 7), trunkMat);
    cyl.position.set(Math.sin(i * 0.32) * 0.22, i * segH + segH * 0.5, 0);
    cyl.rotation.z = -0.04 * i;
    cyl.castShadow = true;
    g.add(cyl);
  }

  const crown = new THREE.Group();
  crown.position.set(Math.sin((segs - 1) * 0.32) * 0.22, height, 0);
  const frondGeo = new THREE.PlaneGeometry(0.9, 3.2, 1, 3);
  const pos = frondGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + 1.6; // 0..3.2
    const t = Math.max(0, Math.min(1, y / 3.2));
    pos.setZ(i, -Math.pow(t, 1.8) * 1.15);
    pos.setX(i, pos.getX(i) * Math.sin(t * Math.PI));
  }
  frondGeo.translate(0, 1.6, 0);
  frondGeo.computeVertexNormals();

  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2;
    const f = new THREE.Mesh(frondGeo, frondMat);
    f.rotation.order = "YXZ";
    f.rotation.y = ang;
    f.rotation.x = 0.72 + (i % 2) * 0.26;
    f.castShadow = true;
    crown.add(f);
  }
  g.add(crown);
  return g;
}

function createParkBench(): THREE.Group {
  const g = new THREE.Group();
  const wood = SHARED_BENCH_WOOD;
  const iron = SHARED_BENCH_IRON;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.52), wood);
  seat.position.y = 0.46;
  seat.castShadow = true;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.38, 0.07), wood);
  back.position.set(0, 0.74, -0.22);
  back.rotation.x = -0.18;
  back.castShadow = true;
  g.add(back);
  for (const sx of [-0.72, 0.72]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.46, 0.48), iron);
    leg.position.set(sx, 0.23, 0);
    g.add(leg);
  }
  return g;
}

function buildTuguPahlawanAndPlaza(
  nightTracker: { emissiveMats: THREE.MeshStandardMaterial[]; glowMats: THREE.MeshStandardMaterial[]; lights: THREE.PointLight[] },
  tileRoofMat: THREE.MeshStandardMaterial
): THREE.Group {
  const root = new THREE.Group();
  const marble = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.38, metalness: 0.05 });
  const stonePath = new THREE.MeshStandardMaterial({ color: 0xd4cec2, roughness: 0.86 });
  const darkStone = new THREE.MeshStandardMaterial({ color: 0x6c6860, roughness: 0.85 });
  const bronze = new THREE.MeshStandardMaterial({ color: 0x6b4d2b, roughness: 0.38, metalness: 0.65 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe6b83c, roughness: 0.26, metalness: 0.82 });

  // Central circular stone plaza + radial walkways across Komplek Tugu Pahlawan
  const plazaDisc = new THREE.Mesh(new THREE.CylinderGeometry(24, 24.4, 0.22, 36), stonePath);
  plazaDisc.position.y = 0.04;
  plazaDisc.receiveShadow = true;
  root.add(plazaDisc);

  const outerRing = new THREE.Mesh(new THREE.RingGeometry(24.0, 25.4, 36), darkStone);
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.16;
  root.add(outerRing);

  // 8 radial stone paths across the park
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const len = i % 2 === 0 ? 58 : 44;
    const path = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, len), stonePath);
    path.position.set(Math.sin(ang) * (24 + len * 0.5), 0.05, Math.cos(ang) * (24 + len * 0.5));
    path.rotation.y = ang;
    path.receiveShadow = true;
    root.add(path);
  }

  // Stepped octagonal pedestal (3 tiers)
  const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 13.0, 0.9, 8), stonePath);
  tier1.position.y = 0.45;
  tier1.receiveShadow = true;
  root.add(tier1);
  const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 9.4, 1.1, 8), marble);
  tier2.position.y = 1.45;
  tier2.castShadow = true;
  root.add(tier2);
  const tier3 = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 6.2, 1.8, 10), marble);
  tier3.position.y = 2.9;
  tier3.castShadow = true;
  root.add(tier3);

  // Decorative bronze relief collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 4.1, 1.8, 10), bronze);
  collar.position.y = 4.6;
  collar.castShadow = true;
  root.add(collar);

  // Slim white fluted "Paku Terbalik" (inverted nail) 41m spire: core + 10 vertical flutes
  const spireCore = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 2.35, 35.5, 10), marble);
  spireCore.position.y = 23.2;
  spireCore.castShadow = true;
  spireCore.receiveShadow = true;
  root.add(spireCore);

  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.34, 34.8, 6), marble);
    rib.position.set(Math.sin(ang) * 1.50, 23.0, Math.cos(ang) * 1.50);
    rib.rotation.z = -Math.sin(ang) * 0.048;
    rib.rotation.x = Math.cos(ang) * 0.048;
    root.add(rib);
  }

  // Top inverted-nail head cap + golden flame finial
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.65, 1.2, 10), marble);
  cap.position.y = 41.3;
  root.add(cap);
  const finial = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.6, 8), gold);
  finial.position.y = 43.2;
  root.add(finial);

  // Twin Indonesian Merah-Putih flagpoles
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe6eaef, metalness: 0.72, roughness: 0.25 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd91f26, roughness: 0.7, side: THREE.DoubleSide });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8f9fb, roughness: 0.7, side: THREE.DoubleSide });
  for (const fx of [-15.5, 15.5]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 14, 8), poleMat);
    pole.position.set(fx, 7, 11.5);
    root.add(pole);
    const fRed = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.9), redMat);
    fRed.position.set(fx + 1.5, 13.0, 11.5);
    root.add(fRed);
    const fWhite = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.9), whiteMat);
    fWhite.position.set(fx + 1.5, 12.1, 11.5);
    root.add(fWhite);
  }

  // Park benches & heritage lamp posts around the plaza ring
  const lampPostMat = new THREE.MeshStandardMaterial({ color: 0x222930, roughness: 0.5, metalness: 0.6 });
  const lampGlobeMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d4,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  nightTracker.glowMats.push(lampGlobeMat);

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const bench = createParkBench();
    bench.position.set(Math.sin(ang) * 21.5, 0.12, Math.cos(ang) * 21.5);
    bench.rotation.y = ang + Math.PI;
    root.add(bench);

    const lx = Math.sin(ang) * 25.5;
    const lz = Math.cos(ang) * 25.5;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 4.4, 7), lampPostMat);
    post.position.set(lx, 2.2, lz);
    root.add(post);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), lampGlobeMat);
    globe.position.set(lx, 4.55, lz);
    root.add(globe);
  }

  // Tropical palms framing Tugu Pahlawan park
  const palmSpots: [number, number, number][] = [
    [-28, -14, 9.5], [28, -14, 10.2], [-30, 18, 9.0], [30, 18, 9.8],
    [-20, 38, 10.5], [20, 38, 9.2], [-42, 4, 10.0], [42, 4, 9.6],
    [-16, -34, 8.8], [26, -34, 9.4],
  ];
  for (const [px, pz, ph] of palmSpots) {
    const palm = createPalmTree(ph);
    palm.position.set(px, 0.04, pz);
    root.add(palm);
  }

  // Museum Sepuluh Nopember (distinctive pyramidal sloped monument pavilion at (5, -48))
  const museum = new THREE.Group();
  museum.position.set(6, 0.04, -48);
  const musBase = new THREE.Mesh(new THREE.BoxGeometry(36, 4.2, 24), marble);
  musBase.position.y = 2.1;
  musBase.castShadow = true;
  musBase.receiveShadow = true;
  museum.add(musBase);
  const musRoof = new THREE.Mesh(new THREE.ConeGeometry(21, 7.5, 4), tileRoofMat);
  musRoof.rotation.y = Math.PI / 4;
  musRoof.position.y = 7.9;
  musRoof.castShadow = true;
  museum.add(musRoof);
  const musSignTex = makeSignTexture("MUSEUM 10 NOPEMBER", "TUGU PAHLAWAN · SURABAYA", "#2c3e50", "#ffffff", "#f0c850");
  const musSign = new THREE.Mesh(
    new THREE.PlaneGeometry(11, 2.5),
    new THREE.MeshStandardMaterial({ map: musSignTex, roughness: 0.4 })
  );
  musSign.position.set(0, 3.0, 12.15);
  museum.add(musSign);
  root.add(museum);

  // Night uplight on the Tugu spire
  const uplight = new THREE.PointLight(0xffdfb0, 0, 55, 1.5);
  uplight.position.set(5, 8, 8);
  root.add(uplight);
  nightTracker.lights.push(uplight);

  return root;
}

function buildGedungSiola(
  nightTracker: { emissiveMats: THREE.MeshStandardMaterial[]; glowMats: THREE.MeshStandardMaterial[]; lights: THREE.PointLight[] }
): THREE.Group {
  // Located on exact OSM footprint WAY 358689843: cx=-37.9, cz=1154.7 at corner of Jl. Tunjungan & Jl. Gemblongan
  const root = new THREE.Group();
  root.position.set(-34, 0.04, 1156);
  root.rotation.y = -0.34; // Align corner toward Jl. Tunjungan / Jl. Gemblongan junction

  const whiteDeco = new THREE.MeshStandardMaterial({ color: 0xf4f2eb, roughness: 0.72, metalness: 0.04 });
  const creamTrim = new THREE.MeshStandardMaterial({ color: 0xe3dccb, roughness: 0.75 });
  const darkRoof = new THREE.MeshStandardMaterial({ color: 0x5c636b, roughness: 0.85 });
  const winMat = makeColonialWindowMat(nightTracker);

  // Main L-shaped Art Deco wings (4 floors = ~17m tall)
  const wingA = new THREE.Mesh(new THREE.BoxGeometry(36, 16.5, 18), whiteDeco);
  wingA.position.set(6, 8.25, 0);
  wingA.castShadow = true;
  wingA.receiveShadow = true;
  root.add(wingA);

  const wingB = new THREE.Mesh(new THREE.BoxGeometry(18, 16.5, 34), whiteDeco);
  wingB.position.set(-10, 8.25, 8);
  wingB.castShadow = true;
  wingB.receiveShadow = true;
  root.add(wingB);

  // Horizontal Art Deco relief cornices at each floor
  for (const hy of [4.6, 8.8, 12.8, 16.6]) {
    const bandA = new THREE.Mesh(new THREE.BoxGeometry(37.2, 0.55, 19.2), creamTrim);
    bandA.position.set(6, hy, 0);
    root.add(bandA);
    const bandB = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.55, 35.2), creamTrim);
    bandB.position.set(-10, hy, 8);
    root.add(bandB);
  }

  // Iconic rounded/octagonal corner tower at the NW corner facing the intersection (-16, -6)
  const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 20.5, 12), whiteDeco);
  towerBase.position.set(-15, 10.25, -5);
  towerBase.castShadow = true;
  towerBase.receiveShadow = true;
  root.add(towerBase);

  // Tower horizontal rings & parapet
  for (const ty of [4.6, 9.2, 13.8, 18.2, 20.5]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 7.8, 0.55, 12), creamTrim);
    ring.position.set(-15, ty, -5);
    root.add(ring);
  }

  // Signature Siola ribbed Art Deco dome + cupola + finial spire
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(6.4, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    whiteDeco
  );
  dome.position.set(-15, 20.6, -5);
  dome.castShadow = true;
  root.add(dome);
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.9, 2.6, 10), creamTrim);
  cupola.position.set(-15, 27.6, -5);
  root.add(cupola);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 4.2, 8), darkRoof);
  spire.position.set(-15, 30.8, -5);
  root.add(spire);

  // Recessed Art Deco windows along Wing B west facade (facing Jl. Tunjungan) & Wing A north facade
  for (let floor = 1; floor <= 3; floor++) {
    const wy = floor * 4.1 + 1.8;
    for (let i = 0; i < 6; i++) {
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.3, 2.8), winMat);
      wMesh.position.set(-19.05, wy, -3 + i * 4.8);
      root.add(wMesh);
    }
    for (let i = 0; i < 5; i++) {
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.3, 0.4), winMat);
      wMesh.position.set(-4 + i * 6.0, wy, -9.05);
      root.add(wMesh);
    }
  }

  // Ground-floor arched colonial colonnade openings along Jl. Tunjungan side
  for (let i = 0; i < 6; i++) {
    const arch = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.6, 3.2), winMat);
    arch.position.set(-19.05, 1.85, -3 + i * 4.8);
    root.add(arch);
  }

  // Iconic "SIOLA · MUSEUM SURABAYA" facade signage
  const siolaTex = makeSignTexture("GEDUNG SIOLA", "MUSEUM SURABAYA · TUNJUNGAN", "#1c2d42", "#ffffff", "#f0c954");
  const signMat = new THREE.MeshStandardMaterial({
    map: siolaTex,
    emissiveMap: siolaTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.2,
    roughness: 0.35,
  });
  nightTracker.glowMats.push(signMat);

  const sign1 = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 2.7), signMat);
  sign1.position.set(-20.4, 15.2, -10.2);
  sign1.rotation.y = -Math.PI * 0.75;
  root.add(sign1);

  const sign2 = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 2.7), signMat);
  sign2.position.set(-19.4, 5.8, 10.5);
  sign2.rotation.y = -Math.PI / 2;
  root.add(sign2);

  const siolaLight = new THREE.PointLight(0xffe0a8, 0, 42, 1.6);
  siolaLight.position.set(-24, 12, -12);
  root.add(siolaLight);
  nightTracker.lights.push(siolaLight);

  return root;
}

function buildHotelMajapahit(
  nightTracker: { emissiveMats: THREE.MeshStandardMaterial[]; glowMats: THREE.MeshStandardMaterial[]; lights: THREE.PointLight[] },
  tileRoofMat: THREE.MeshStandardMaterial
): THREE.Group {
  // Exact OSM location WAY 880729296: cx=188.3, cz=1525.6 on the east side of Jl. Tunjungan
  // Jl. Tunjungan runs SE at angle atan2(299, 545) ≈ 0.502 rad; front facade faces SW onto Jl. Tunjungan
  const root = new THREE.Group();
  root.position.set(182, 0.04, 1528);
  root.rotation.y = -1.07; // Local +Z faces SW directly toward Jl. Tunjungan!

  const whiteCol = new THREE.MeshStandardMaterial({ color: 0xf7f4ec, roughness: 0.70 });
  const trimCol = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.75 });
  const shutterGreen = new THREE.MeshStandardMaterial({ color: 0x26523b, roughness: 0.78 });
  const driveStone = new THREE.MeshStandardMaterial({ color: 0xd5cec2, roughness: 0.85 });
  const winMat = makeColonialWindowMat(nightTracker);

  // Tropical forecourt driveway & lawn apron
  const apron = new THREE.Mesh(new THREE.BoxGeometry(58, 0.14, 18), driveStone);
  apron.position.set(0, 0.07, 17);
  apron.receiveShadow = true;
  root.add(apron);

  // Long stately 2-story white Dutch-colonial main wing (54m wide x 18m deep x 9.6m tall)
  const mainWing = new THREE.Mesh(new THREE.BoxGeometry(54, 9.6, 18), whiteCol);
  mainWing.position.set(0, 4.8, 0);
  mainWing.castShadow = true;
  mainWing.receiveShadow = true;
  root.add(mainWing);

  // Classic hipped/pitched red terracotta roof over main wing
  const mainRoof = new THREE.Mesh(new THREE.ConeGeometry(34, 6.2, 4), tileRoofMat);
  mainRoof.rotation.y = Math.PI / 4;
  mainRoof.scale.set(1.18, 1.0, 0.44);
  mainRoof.position.set(0, 12.6, 0);
  mainRoof.castShadow = true;
  root.add(mainRoof);

  // Symmetrical projecting side pavilions
  for (const sx of [-23, 23]) {
    const pav = new THREE.Mesh(new THREE.BoxGeometry(10, 10.6, 22), whiteCol);
    pav.position.set(sx, 5.3, 2.5);
    pav.castShadow = true;
    root.add(pav);
    const pavRoof = new THREE.Mesh(new THREE.ConeGeometry(9.2, 4.6, 4), tileRoofMat);
    pavRoof.rotation.y = Math.PI / 4;
    pavRoof.scale.set(0.85, 1, 1.65);
    pavRoof.position.set(sx, 12.8, 2.5);
    root.add(pavRoof);
  }

  // Iconic central arched & gabled entrance portico (porte-cochère)
  const portico = new THREE.Mesh(new THREE.BoxGeometry(14, 11.2, 8.5), whiteCol);
  portico.position.set(0, 5.6, 11.5);
  portico.castShadow = true;
  root.add(portico);

  // Triangular Dutch-colonial gable pediment above the entrance
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-7.4, 0);
  gableShape.lineTo(7.4, 0);
  gableShape.lineTo(0, 4.8);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 8.8, bevelEnabled: false });
  gableGeo.translate(0, 0, -4.4);
  const gable = new THREE.Mesh(gableGeo, whiteCol);
  gable.position.set(0, 11.2, 11.5);
  gable.castShadow = true;
  root.add(gable);

  // Portico pitched roof eaves
  const porticoRoof = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.5, 9.4), tileRoofMat);
  porticoRoof.position.set(0, 11.3, 11.5);
  root.add(porticoRoof);

  // Arched grand entrance doorway + white colonial columns
  const entryArch = new THREE.Mesh(new THREE.BoxGeometry(5.8, 4.6, 0.6), winMat);
  entryArch.position.set(0, 2.3, 15.8);
  root.add(entryArch);
  for (const cx of [-5.8, -3.2, 3.2, 5.8]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 10.6, 10), trimCol);
    col.position.set(cx, 5.3, 15.9);
    col.castShadow = true;
    root.add(col);
  }

  // Colonnaded veranda & shuttered colonial windows along both wings
  for (const wx of [-17, -12.5, -8.5, 8.5, 12.5, 17]) {
    for (const wy of [2.5, 6.8]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.6, 0.35), winMat);
      w.position.set(wx, wy, 9.05);
      root.add(w);
      for (const sOff of [-1.25, 1.25]) {
        const sh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.6, 0.22), shutterGreen);
        sh.position.set(wx + sOff, wy, 9.15);
        root.add(sh);
      }
    }
    const verCol = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 9.2, 8), trimCol);
    verCol.position.set(wx, 4.6, 10.4);
    root.add(verCol);
  }

  // Heritage "HOTEL MAJAPAHIT" sign & iconic rooftop Merah-Putih flagpole
  const majTex = makeSignTexture("HOTEL MAJAPAHIT", "JL. TUNJUNGAN · SURABAYA", "#1d352a", "#fff7e2", "#e2b857");
  const majSignMat = new THREE.MeshStandardMaterial({
    map: majTex,
    emissiveMap: majTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.2,
    roughness: 0.35,
  });
  nightTracker.glowMats.push(majSignMat);
  const majSign = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 2.4), majSignMat);
  majSign.position.set(0, 9.8, 16.32);
  root.add(majSign);

  // Historic flagpole on top of the central gable
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.11, 8.5, 8),
    new THREE.MeshStandardMaterial({ color: 0xe8edf2, metalness: 0.7, roughness: 0.25 })
  );
  pole.position.set(0, 19.6, 11.5);
  root.add(pole);
  const fRed = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.8), new THREE.MeshStandardMaterial({ color: 0xd91f26, side: THREE.DoubleSide }));
  fRed.position.set(1.3, 23.0, 11.5);
  root.add(fRed);
  const fWhite = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.8), new THREE.MeshStandardMaterial({ color: 0xfafafa, side: THREE.DoubleSide }));
  fWhite.position.set(1.3, 22.2, 11.5);
  root.add(fWhite);

  // Palms flanking the grand hotel forecourt
  for (const [px, pz] of [[-14, 21], [14, 21], [-24, 19], [24, 19]]) {
    const p = createPalmTree(8.5);
    p.position.set(px, 0.04, pz);
    root.add(p);
  }

  const majLight = new THREE.PointLight(0xffe0a0, 0, 44, 1.5);
  majLight.position.set(0, 7.5, 19);
  root.add(majLight);
  nightTracker.lights.push(majLight);

  return root;
}

function buildHalteSurabaya(
  title: string,
  subtitle: string,
  x: number,
  z: number,
  rotY: number,
  nightTracker: {
    emissiveMats: THREE.MeshStandardMaterial[];
    glowMats: THREE.MeshStandardMaterial[];
    neonMats: THREE.MeshStandardMaterial[];
    flickerMats: THREE.MeshStandardMaterial[];
    lights: THREE.PointLight[];
  },
  guidingBlockMat: THREE.MeshStandardMaterial
): THREE.Group {
  const root = new THREE.Group();
  root.position.set(x, 0.04, z);
  root.rotation.y = rotY;

  const steelGreen = new THREE.MeshStandardMaterial({ color: 0x254038, roughness: 0.42, metalness: 0.72 });
  const boltMat = new THREE.MeshStandardMaterial({ color: 0x5c646c, roughness: 0.32, metalness: 0.88 });
  const pipeRed = new THREE.MeshStandardMaterial({ color: 0x8f2d24, roughness: 0.46, metalness: 0.58 });
  const pipeIron = new THREE.MeshStandardMaterial({ color: 0x2e343b, roughness: 0.48, metalness: 0.76 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa6a196, roughness: 0.90, metalness: 0.02 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x3b4846, roughness: 0.52, metalness: 0.62 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1b303e,
    roughness: 0.10,
    metalness: 0.68,
    transparent: true,
    opacity: 0.55,
  });

  // Concrete platform slab + safety yellow tactile edge facing the road (+Z local)
  const plat = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.14, 2.5), concrete);
  plat.position.set(0, 0.07, 0);
  plat.receiveShadow = true;
  root.add(plat);

  const tactile = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.04, 0.42), guidingBlockMat);
  tactile.position.set(0, 0.145, 1.02);
  tactile.receiveShadow = true;
  root.add(tactile);

  // 4 riveted green steel I-beam columns with bolted base flanges (+ NUTS & BOLTS, + REAL METAL)
  for (const px of [-3.3, -1.1, 1.1, 3.3]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.1, 0.18), steelGreen);
    col.position.set(px, 1.68, -0.78);
    col.castShadow = true;
    root.add(col);
    const flange = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.36), steelGreen);
    flange.position.set(px, 0.17, -0.78);
    root.add(flange);
    for (const bx of [-0.12, 0.12]) {
      for (const bz of [-0.12, 0.12]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.04, 6), boltMat);
        bolt.position.set(px + bx, 0.21, -0.78 + bz);
        root.add(bolt);
      }
    }
    // Roof bracket gusset with rivet dots
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 2.35), steelGreen);
    arm.position.set(px, 3.16, 0.22);
    arm.castShadow = true;
    root.add(arm);
  }

  // Back tinted windscreen panel
  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.95, 0.06), glassMat);
  backGlass.position.set(0, 1.38, -0.78);
  root.add(backGlass);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.10, 0.12), steelGreen);
  rail.position.set(0, 2.40, -0.78);
  root.add(rail);

  // Corrugated steel canopy roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.16, 2.95), canopyMat);
  roof.position.set(0, 3.30, 0.25);
  roof.rotation.x = 0.05;
  roof.castShadow = true;
  roof.receiveShadow = true;
  root.add(roof);

  // Exposed overhead red & dark-iron conduit pipes underneath canopy (+ PIPES & CABLES)
  const rPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 7.6, 8), pipeRed);
  rPipe.rotation.z = Math.PI / 2;
  rPipe.position.set(0, 3.04, -0.45);
  root.add(rPipe);

  const iPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 7.6, 8), pipeIron);
  iPipe.rotation.z = Math.PI / 2;
  iPipe.position.set(0, 3.02, 0.65);
  root.add(iPipe);

  // Vertical conduit down the left pillar
  const vPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 2.9, 8), pipeIron);
  vPipe.position.set(-3.46, 1.62, -0.78);
  root.add(vPipe);
  const jBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.30, 0.16), steelGreen);
  jBox.position.set(-3.46, 1.35, -0.66);
  root.add(jBox);

  // 3 suspended fluorescent light housings: 2 cool white + 1 older warm amber (+ NEON LIGHTS, + BAD LIGHTS)
  const coolTubeMat = new THREE.MeshStandardMaterial({
    color: 0xeef8ff,
    emissive: new THREE.Color(0xdcf3ff),
    emissiveIntensity: 0.4,
    roughness: 0.15,
  });
  const agingTubeMat = new THREE.MeshStandardMaterial({
    color: 0xffe4b5,
    emissive: new THREE.Color(0xffc96b),
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });
  nightTracker.neonMats.push(coolTubeMat);
  nightTracker.flickerMats.push(agingTubeMat);

  [-2.2, 0, 2.2].forEach((tx, idx) => {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.26), pipeIron);
    housing.position.set(tx, 3.04, 0.12);
    root.add(housing);
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.038, 1.28, 8),
      idx === 2 ? agingTubeMat : coolTubeMat
    );
    tube.rotation.z = Math.PI / 2;
    tube.position.set(tx, 2.98, 0.12);
    root.add(tube);
  });

  // Hanging dark metal destination sign
  const signTex = makeSignTexture(title, subtitle, "#171d24", "#ffffff", "#f2c938");
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissiveMap: signTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  nightTracker.glowMats.push(signMat);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.68, 0.08), signMat);
  sign.position.set(0, 2.72, 1.18);
  root.add(sign);

  // Transit bench inside shelter
  const bench = createParkBench();
  bench.position.set(-0.2, 0.14, -0.25);
  root.add(bench);

  // Warm soft glow light under shelter
  const shelterLight = new THREE.PointLight(0xffe9c2, 0, 14, 1.8);
  shelterLight.position.set(0, 2.7, 0.4);
  root.add(shelterLight);
  nightTracker.lights.push(shelterLight);

  return root;
}

export function createSurabayaLandmarks(
  tileRoofMat: THREE.MeshStandardMaterial,
  guidingBlockMat?: THREE.MeshStandardMaterial
): LandmarksController {
  const group = new THREE.Group();
  const nightTracker = {
    emissiveMats: [] as THREE.MeshStandardMaterial[],
    glowMats: [] as THREE.MeshStandardMaterial[],
    neonMats: [] as THREE.MeshStandardMaterial[],
    flickerMats: [] as THREE.MeshStandardMaterial[],
    lights: [] as THREE.PointLight[],
  };

  group.add(buildTuguPahlawanAndPlaza(nightTracker, tileRoofMat));
  group.add(buildGedungSiola(nightTracker));
  group.add(buildHotelMajapahit(nightTracker, tileRoofMat));

  const tactileMat = guidingBlockMat ?? new THREE.MeshStandardMaterial({ color: 0xe6b822, roughness: 0.72 });
  // Verified clear OSM sidewalk coordinates facing east onto Jl. Pahlawan & Jl. Tunjungan
  group.add(buildHalteSurabaya("HALTE PAHLAWAN", "JL. PAHLAWAN · SURABAYA", 71.8, 48.0, Math.PI / 2, nightTracker, tactileMat));
  group.add(buildHalteSurabaya("HALTE SIOLA", "JL. TUNJUNGAN · SURABAYA", -100.0, 1110.0, Math.PI / 2, nightTracker, tactileMat));

  optimizeGroupByMaterial(group);

  let mode: TimeOfDay = "golden";

  const setTimeOfDay = (nextMode: TimeOfDay) => {
    mode = nextMode;
    const isNight = mode === "night";
    const isGolden = mode === "golden";
    for (const m of nightTracker.emissiveMats) {
      m.emissive.setHex(isNight ? 0xffcf82 : isGolden ? 0xffcf82 : 0x000000);
      m.emissiveIntensity = isNight ? 1.15 : isGolden ? 0.32 : 0;
    }
    for (const m of nightTracker.glowMats) {
      m.emissive.setHex(isNight ? 0xffe4a8 : isGolden ? 0xffdfa0 : 0x000000);
      m.emissiveIntensity = isNight ? 1.25 : isGolden ? 0.55 : 0.12;
    }
    for (const m of nightTracker.neonMats) {
      m.emissiveIntensity = isNight ? 2.1 : isGolden ? 1.35 : 0.18;
    }
    for (const m of nightTracker.flickerMats) {
      m.emissiveIntensity = isNight ? 1.65 : isGolden ? 1.15 : 0.15;
    }
    for (const l of nightTracker.lights) {
      l.intensity = isNight ? 26 : isGolden ? 7 : 0;
    }
  };

  setTimeOfDay("golden");

  return {
    group,
    setTimeOfDay,
    setNight(isNight: boolean) {
      setTimeOfDay(isNight ? "night" : "day");
    },
    update(elapsed: number) {
      if (mode === "day") return;
      // Gentle, kid-safe aging fluorescent hum (0.78..1.08, no harsh strobing)
      const hum =
        0.93 +
        0.09 * Math.sin(elapsed * 5.2) +
        0.06 * Math.sin(elapsed * 13.7 + 1.3) * Math.sin(elapsed * 2.1);
      const base = mode === "night" ? 1.65 : 1.15;
      for (const m of nightTracker.flickerMats) {
        m.emissiveIntensity = base * hum;
      }
    },
  };
}
