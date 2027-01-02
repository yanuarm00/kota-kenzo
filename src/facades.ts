import * as THREE from "three";
import type { TimeOfDay } from "./atmosphere";

export interface BuildingMaterialSet {
  facades: THREE.MeshStandardMaterial[];
  roof: THREE.MeshStandardMaterial;
  tileRoof: THREE.MeshStandardMaterial;
  cornice: THREE.MeshStandardMaterial;
  shopfront: THREE.MeshStandardMaterial;
  shopSignAtlas: THREE.MeshStandardMaterial;
  verticalNeonAtlas: THREE.MeshStandardMaterial;
  awningMat: THREE.MeshStandardMaterial;
  acUnit: THREE.MeshStandardMaterial;
  waterTankBlue: THREE.MeshStandardMaterial;
  waterTankOrange: THREE.MeshStandardMaterial;
  lodBlock: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  guidingBlock: THREE.MeshStandardMaterial;
  curb: THREE.MeshStandardMaterial;
  laneMarking: THREE.MeshStandardMaterial;
  parkGrass: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  groundBase: THREE.MeshStandardMaterial;
  setTimeOfDay(mode: TimeOfDay): void;
  setNight(isNight: boolean): void;
}

interface FacadePalette {
  name: string;
  wall: string;
  wallDark: string;
  wallAccent: string;
  trim: string;
  windowGlass: string;
  windowDeep: string;
  shutterColor: string;
  shopAwning: string;
  brick: boolean;
  glassTower: boolean;
  roughness: number;
}

const PALETTES: FacadePalette[] = [
  {
    name: "ruko-cream",
    wall: "#e8dcc8",
    wallDark: "#d2c1a7",
    wallAccent: "#c8b393",
    trim: "#f5efe6",
    windowGlass: "#243544",
    windowDeep: "#0f1922",
    shutterColor: "#8b6346",
    shopAwning: "#c84032",
    brick: false,
    glassTower: false,
    roughness: 0.86,
  },
  {
    name: "ruko-mint",
    wall: "#d4e4dc",
    wallDark: "#b8cec3",
    wallAccent: "#9eb8ab",
    trim: "#eff5f2",
    windowGlass: "#233742",
    windowDeep: "#101b22",
    shutterColor: "#466858",
    shopAwning: "#2b7a5c",
    brick: false,
    glassTower: false,
    roughness: 0.84,
  },
  {
    name: "ruko-peach",
    wall: "#ecd5c2",
    wallDark: "#d8b89f",
    wallAccent: "#c99f81",
    trim: "#faf1e8",
    windowGlass: "#293542",
    windowDeep: "#131a21",
    shutterColor: "#7e533d",
    shopAwning: "#d96b27",
    brick: false,
    glassTower: false,
    roughness: 0.85,
  },
  {
    name: "heritage-brick",
    wall: "#b76950",
    wallDark: "#96503a",
    wallAccent: "#7e402d",
    trim: "#e8dfd2",
    windowGlass: "#1f2e3b",
    windowDeep: "#0e161d",
    shutterColor: "#355343",
    shopAwning: "#8f2d24",
    brick: true,
    glassTower: false,
    roughness: 0.90,
  },
  {
    name: "colonial-white",
    wall: "#f1ede4",
    wallDark: "#ded8cb",
    wallAccent: "#cbc3b2",
    trim: "#ffffff",
    windowGlass: "#263a47",
    windowDeep: "#101b23",
    shutterColor: "#2f5741",
    shopAwning: "#2b5f8a",
    brick: false,
    glassTower: false,
    roughness: 0.82,
  },
  {
    name: "ruko-sky",
    wall: "#d4e1ec",
    wallDark: "#b6cadb",
    wallAccent: "#99b3c9",
    trim: "#f0f5f9",
    windowGlass: "#1e3245",
    windowDeep: "#0d1721",
    shutterColor: "#3a5670",
    shopAwning: "#1e5b94",
    brick: false,
    glassTower: false,
    roughness: 0.82,
  },
  {
    name: "concrete-commercial",
    wall: "#cfd3d6",
    wallDark: "#b3b9be",
    wallAccent: "#99a1a8",
    trim: "#e6e9ec",
    windowGlass: "#203342",
    windowDeep: "#0d1720",
    shutterColor: "#505a63",
    shopAwning: "#3a6ea5",
    brick: false,
    glassTower: false,
    roughness: 0.84,
  },
  {
    name: "glass-office",
    wall: "#5b6d7d",
    wallDark: "#455563",
    wallAccent: "#384754",
    trim: "#8899a8",
    windowGlass: "#355e7d",
    windowDeep: "#162d3f",
    shutterColor: "#2a4154",
    shopAwning: "#2c4c6b",
    brick: false,
    glassTower: true,
    roughness: 0.34,
  },
];

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function seeded(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function configureRepeat(tex: THREE.CanvasTexture, srgb = true): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildFacadeMaterial(pal: FacadePalette, seedOffset: number): THREE.MeshStandardMaterial {
  const W = 512;
  const H = 512;
  const [albedoC, aCtx] = makeCanvas(W, H);
  const [roughC, rCtx] = makeCanvas(W, H);
  const [emissC, eCtx] = makeCanvas(W, H);
  const [bumpC, bCtx] = makeCanvas(W, H);

  // Base plaster / concrete wall
  aCtx.fillStyle = pal.wall;
  aCtx.fillRect(0, 0, W, H);
  const baseR = Math.round(pal.roughness * 255);
  rCtx.fillStyle = `rgb(${baseR},${baseR},${baseR})`;
  rCtx.fillRect(0, 0, W, H);
  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, W, H);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, W, H);

  // Subtle tropical weathering / plaster speckle
  for (let i = 0; i < 1600; i++) {
    const x = seeded(seedOffset + i * 3) * W;
    const y = seeded(seedOffset + i * 3 + 1) * H;
    const s = 2 + seeded(seedOffset + i * 3 + 2) * 7;
    const dark = seeded(seedOffset + i * 7) > 0.5;
    aCtx.fillStyle = dark ? "rgba(65,52,40,0.045)" : "rgba(255,252,245,0.04)";
    aCtx.fillRect(x, y, s, s * 1.4);
  }
  // Vertical rain-streak grime & aged concrete ground skirt
  const grime = aCtx.createLinearGradient(0, 0, 0, H);
  grime.addColorStop(0, "rgba(40,35,30,0.14)");
  grime.addColorStop(0.18, "rgba(40,35,30,0.0)");
  grime.addColorStop(0.84, "rgba(30,28,25,0.0)");
  grime.addColorStop(1, "rgba(25,22,20,0.22)");
  aCtx.fillStyle = grime;
  aCtx.fillRect(0, 0, W, H);

  if (!pal.glassTower) {
    // Subtle chipped/peeling old paint patches exposing darker aged plaster
    for (let i = 0; i < 24; i++) {
      const px = seeded(seedOffset + 900 + i * 5) * W;
      const py = seeded(seedOffset + 900 + i * 7) * H;
      const pw = 10 + seeded(seedOffset + 900 + i * 11) * 24;
      const ph = 8 + seeded(seedOffset + 900 + i * 13) * 18;
      aCtx.fillStyle = pal.brick ? "rgba(92,48,36,0.28)" : "rgba(112,102,90,0.24)";
      aCtx.beginPath();
      aCtx.ellipse(px, py, pw * 0.5, ph * 0.5, seeded(i * 19) * Math.PI, 0, Math.PI * 2);
      aCtx.fill();
      bCtx.fillStyle = "#626262";
      bCtx.beginPath();
      bCtx.ellipse(px, py, pw * 0.45, ph * 0.45, seeded(i * 19) * Math.PI, 0, Math.PI * 2);
      bCtx.fill();
      rCtx.fillStyle = "rgb(245,245,245)";
      rCtx.fillRect(px - pw * 0.4, py - ph * 0.4, pw * 0.8, ph * 0.8);
    }
    // Weathered vertical rust/rain drips under ledges & AC spots
    for (let i = 0; i < 18; i++) {
      const dx = seeded(seedOffset + 1200 + i * 9) * W;
      const dy = (Math.floor(seeded(seedOffset + 1200 + i * 3) * 4) * H) / 4 + 14;
      const dl = 20 + seeded(seedOffset + 1200 + i * 11) * 52;
      const rg = aCtx.createLinearGradient(dx, dy, dx, dy + dl);
      rg.addColorStop(0, "rgba(128, 58, 28, 0.24)");
      rg.addColorStop(0.5, "rgba(112, 54, 28, 0.12)");
      rg.addColorStop(1, "rgba(95, 50, 26, 0.0)");
      aCtx.fillStyle = rg;
      aCtx.fillRect(dx - 2.5, dy, 5, dl);
    }
  }

  // Brick courses if heritage brick
  if (pal.brick) {
    aCtx.strokeStyle = "rgba(230,218,200,0.30)";
    aCtx.lineWidth = 1.5;
    bCtx.strokeStyle = "#525252";
    bCtx.lineWidth = 1.5;
    const bh = 14;
    for (let row = 0; row < H / bh; row++) {
      const y = row * bh;
      aCtx.beginPath(); aCtx.moveTo(0, y); aCtx.lineTo(W, y); aCtx.stroke();
      bCtx.beginPath(); bCtx.moveTo(0, y); bCtx.lineTo(W, y); bCtx.stroke();
      const off = (row % 2) * 18;
      for (let x = off; x < W; x += 36) {
        aCtx.beginPath(); aCtx.moveTo(x, y); aCtx.lineTo(x, y + bh); aCtx.stroke();
        bCtx.beginPath(); bCtx.moveTo(x, y); bCtx.lineTo(x, y + bh); bCtx.stroke();
      }
    }
  }

  // 4 floors x 4 bays per tile (tile = 16m wide x 14m tall)
  const floors = 4;
  const cols = 4;
  const floorH = H / floors;
  const colW = W / cols;

  // Vertical pilasters between bays for architectural depth
  for (let c = 0; c <= cols; c++) {
    const px = c * colW;
    aCtx.fillStyle = pal.trim;
    aCtx.fillRect(px - 6, 0, 12, H);
    aCtx.fillStyle = "rgba(0,0,0,0.14)";
    aCtx.fillRect(px + 6, 0, 4, H);
    bCtx.fillStyle = "#c8c8c8";
    bCtx.fillRect(px - 6, 0, 12, H);
  }

  for (let f = 0; f < floors; f++) {
    const fy = f * floorH;
    // Horizontal floor cornice + shadow underneath
    aCtx.fillStyle = pal.trim;
    aCtx.fillRect(0, fy, W, 11);
    aCtx.fillStyle = "rgba(0,0,0,0.18)";
    aCtx.fillRect(0, fy + 11, W, 5);
    bCtx.fillStyle = "#dadada";
    bCtx.fillRect(0, fy, W, 11);
    bCtx.fillStyle = "#404040";
    bCtx.fillRect(0, fy + 11, W, 5);

    // Accent spandrel band below windows
    aCtx.fillStyle = pal.wallDark;
    aCtx.fillRect(0, fy + floorH - 22, W, 22);

    for (let c = 0; c < cols; c++) {
      const cx = c * colW;
      const winX = cx + (pal.glassTower ? 10 : 22);
      const winY = fy + (pal.glassTower ? 18 : 26);
      const winW = colW - (pal.glassTower ? 20 : 44);
      const winH = floorH - (pal.glassTower ? 30 : 52);

      // Deep recessed window surround (top & side reveal shadow for 3D depth)
      aCtx.fillStyle = pal.trim;
      aCtx.fillRect(winX - 5, winY - 5, winW + 10, winH + 10);
      bCtx.fillStyle = "#b8b8b8";
      bCtx.fillRect(winX - 5, winY - 5, winW + 10, winH + 10);

      // Recessed inner reveal
      aCtx.fillStyle = "rgba(18,16,15,0.52)";
      aCtx.fillRect(winX, winY, winW, winH);
      bCtx.fillStyle = "#222222";
      bCtx.fillRect(winX, winY, winW, winH);

      // Glass pane inset 5px deeper inside reveal
      const gx = winX + 4;
      const gy = winY + 5;
      const gw = winW - 8;
      const gh = winH - 7;
      const grad = aCtx.createLinearGradient(gx, gy, gx, gy + gh);
      grad.addColorStop(0, pal.windowDeep);
      grad.addColorStop(0.55, pal.windowGlass);
      grad.addColorStop(1, pal.glassTower ? "#6ea2c4" : "#3a5568");
      aCtx.fillStyle = grad;
      aCtx.fillRect(gx, gy, gw, gh);

      // Subtle diagonal sky reflection on glass
      aCtx.fillStyle = "rgba(215,235,250,0.16)";
      aCtx.beginPath();
      aCtx.moveTo(gx, gy);
      aCtx.lineTo(gx + gw * 0.58, gy);
      aCtx.lineTo(gx + gw * 0.22, gy + gh);
      aCtx.lineTo(gx, gy + gh);
      aCtx.closePath();
      aCtx.fill();

      // Smooth specular roughness for glass
      rCtx.fillStyle = pal.glassTower ? "rgb(30,30,30)" : "rgb(52,52,52)";
      rCtx.fillRect(gx, gy, gw, gh);

      // Window mullions (crossbar + center bar)
      aCtx.fillStyle = pal.trim;
      aCtx.fillRect(gx + gw * 0.5 - 2, gy, 4, gh);
      aCtx.fillRect(gx, gy + gh * 0.48 - 1.5, gw, 3);
      bCtx.fillStyle = "#a5a5a5";
      bCtx.fillRect(gx + gw * 0.5 - 2, gy, 4, gh);

      // Protruding bottom window sill + drop shadow
      aCtx.fillStyle = pal.trim;
      aCtx.fillRect(winX - 7, winY + winH + 2, winW + 14, 7);
      aCtx.fillStyle = "rgba(0,0,0,0.24)";
      aCtx.fillRect(winX - 5, winY + winH + 9, winW + 10, 5);
      bCtx.fillStyle = "#e8e8e8";
      bCtx.fillRect(winX - 7, winY + winH + 2, winW + 14, 7);

      // Occasional louvered shutters on heritage/colonial facades
      if (!pal.glassTower && (pal.brick || pal.name === "colonial-white")) {
        aCtx.fillStyle = pal.shutterColor;
        aCtx.fillRect(winX - 11, winY, 9, winH);
        aCtx.fillRect(winX + winW + 2, winY, 9, winH);
        bCtx.fillStyle = "#c0c0c0";
        bCtx.fillRect(winX - 11, winY, 9, winH);
        bCtx.fillRect(winX + winW + 2, winY, 9, winH);
      }

      // Occasional AC outdoor unit under ruko window
      const acRand = seeded(seedOffset + f * 31 + c * 17);
      if (!pal.glassTower && acRand > 0.62) {
        const ax = winX + winW - 24;
        const ay = winY + winH + 10;
        aCtx.fillStyle = "#d9dce0";
        aCtx.fillRect(ax, ay, 24, 15);
        aCtx.fillStyle = "#485058";
        aCtx.beginPath();
        aCtx.arc(ax + 9, ay + 7.5, 5, 0, Math.PI * 2);
        aCtx.fill();
        bCtx.fillStyle = "#efefef";
        bCtx.fillRect(ax, ay, 24, 15);
      }

      // Warm night interior glow (~58% of windows)
      const lit = seeded(seedOffset + f * 19 + c * 13 + 7);
      if (lit > 0.40) {
        const warm = lit > 0.78 ? "#ffd78e" : lit > 0.58 ? "#ffb962" : "#cbe5ff";
        const gE = eCtx.createLinearGradient(gx, gy, gx, gy + gh);
        gE.addColorStop(0, warm);
        gE.addColorStop(1, "#ff9f48");
        eCtx.fillStyle = gE;
        eCtx.fillRect(gx + 2, gy + 2, gw - 4, gh - 4);
        eCtx.fillStyle = "#000000";
        eCtx.fillRect(gx + gw * 0.5 - 2, gy, 4, gh);
      }
    }
  }

  return new THREE.MeshStandardMaterial({
    map: configureRepeat(new THREE.CanvasTexture(albedoC), true),
    roughnessMap: configureRepeat(new THREE.CanvasTexture(roughC), false),
    bumpMap: configureRepeat(new THREE.CanvasTexture(bumpC), false),
    bumpScale: 0.14,
    emissiveMap: configureRepeat(new THREE.CanvasTexture(emissC), true),
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    vertexColors: true,
    roughness: pal.glassTower ? 0.35 : 0.85,
    metalness: pal.glassTower ? 0.35 : 0.04,
  });
}

function buildShopfrontMaterial(): THREE.MeshStandardMaterial {
  const W = 512;
  const H = 256;
  const [c, ctx] = makeCanvas(W, H);
  const [ec, eCtx] = makeCanvas(W, H);
  const [bc, bCtx] = makeCanvas(W, H);
  const [rc, rCtx] = makeCanvas(W, H);
  const [mc, mCtx] = makeCanvas(W, H);

  ctx.fillStyle = "#dfd7ca";
  ctx.fillRect(0, 0, W, H);
  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, W, H);
  bCtx.fillStyle = "#888888";
  bCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = "rgb(218,218,218)";
  rCtx.fillRect(0, 0, W, H);
  mCtx.fillStyle = "rgb(8,8,8)";
  mCtx.fillRect(0, 0, W, H);

  // Subtle weathered concrete dirt at pillar bases
  const baseGrime = ctx.createLinearGradient(0, H - 56, 0, H);
  baseGrime.addColorStop(0, "rgba(42,38,32,0)");
  baseGrime.addColorStop(1, "rgba(38,34,28,0.28)");
  ctx.fillStyle = baseGrime;
  ctx.fillRect(0, H - 56, W, 56);

  // 4 shop bays across 512px (each bay ~4m wide)
  const bayW = W / 4;
  for (let i = 0; i < 4; i++) {
    const bx = i * bayW;
    // Tiled pillar between bays
    ctx.fillStyle = "#e6dfd3";
    ctx.fillRect(bx, 0, 14, H);
    ctx.fillRect(bx + bayW - 10, 0, 10, H);
    bCtx.fillStyle = "#d8d8d8";
    bCtx.fillRect(bx, 0, 14, H);

    // Top lintel fascia with steel shutter box rivets
    ctx.fillStyle = "#b5afa3";
    ctx.fillRect(bx + 14, 0, bayW - 24, 34);
    ctx.fillStyle = "#484d54";
    ctx.fillRect(bx + 14, 24, bayW - 24, 12);
    mCtx.fillStyle = "rgb(145,145,145)";
    mCtx.fillRect(bx + 14, 24, bayW - 24, 12);
    rCtx.fillStyle = "rgb(120,120,120)";
    rCtx.fillRect(bx + 14, 24, bayW - 24, 12);

    // Nuts & bolts row along shutter header box
    for (let rx = bx + 20; rx < bx + bayW - 14; rx += 14) {
      ctx.fillStyle = "#2b2f35";
      ctx.beginPath();
      ctx.arc(rx, 30, 1.8, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = "#f2f2f2";
      bCtx.beginPath();
      bCtx.arc(rx, 30, 2.0, 0, Math.PI * 2);
      bCtx.fill();
    }

    if (i % 2 === 0) {
      // Open glass shopfront with bright interior display
      const gx = bx + 16;
      const gy = 38;
      const gw = bayW - 28;
      const gh = H - 46;
      const g = ctx.createLinearGradient(gx, gy, gx, gy + gh);
      g.addColorStop(0, "#26404d");
      g.addColorStop(0.6, "#466875");
      g.addColorStop(1, "#2a3f4a");
      ctx.fillStyle = g;
      ctx.fillRect(gx, gy, gw, gh);
      rCtx.fillStyle = "rgb(36,36,36)";
      rCtx.fillRect(gx, gy, gw, gh);
      mCtx.fillStyle = "rgb(95,95,95)";
      mCtx.fillRect(gx, gy, gw, gh);

      // Aluminum glass door frame & shelves silhouette
      ctx.strokeStyle = "#d8e0e6";
      ctx.lineWidth = 3;
      ctx.strokeRect(gx + 2, gy + 2, gw - 4, gh - 4);
      ctx.beginPath();
      ctx.moveTo(gx + gw * 0.5, gy);
      ctx.lineTo(gx + gw * 0.5, gy + gh);
      ctx.stroke();

      // Warm shop interior glow at night & golden hour
      eCtx.fillStyle = i === 0 ? "#ffd99a" : "#ffe8b8";
      eCtx.fillRect(gx + 4, gy + 4, gw - 8, gh - 12);
      eCtx.fillStyle = "#000000";
      eCtx.fillRect(gx + gw * 0.5 - 2, gy, 4, gh);
    } else {
      // Indonesian rolling door (corrugated steel rolling shutter with metallic sheen & rust wear)
      const rx = bx + 16;
      const ry = 38;
      const rw = bayW - 28;
      const rh = H - 42;
      const shutterBase = i === 1 ? "#677d8f" : "#557463";
      ctx.fillStyle = shutterBase;
      ctx.fillRect(rx, ry, rw, rh);
      mCtx.fillStyle = "rgb(168,168,168)";
      mCtx.fillRect(rx, ry, rw, rh);
      rCtx.fillStyle = "rgb(108,108,108)";
      rCtx.fillRect(rx, ry, rw, rh);

      for (let y = ry; y < ry + rh; y += 7) {
        ctx.fillStyle = "rgba(255,255,255,0.18)";
        ctx.fillRect(rx, y, rw, 2);
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.fillRect(rx, y + 4, rw, 2);
        bCtx.fillStyle = "#d8d8d8";
        bCtx.fillRect(rx, y, rw, 3);
        bCtx.fillStyle = "#404040";
        bCtx.fillRect(rx, y + 4, rw, 3);
      }
      // Paint wear & subtle rust patches along rolling shutter edges and bottom rail
      for (let k = 0; k < 14; k++) {
        const sx = rx + seeded(i * 51 + k * 7) * (rw - 12);
        const sy = ry + rh * 0.55 + seeded(i * 51 + k * 11) * (rh * 0.42);
        const sw = 4 + seeded(k * 13) * 14;
        const sh = 3 + seeded(k * 17) * 9;
        ctx.fillStyle = k % 2 === 0 ? "rgba(130, 62, 28, 0.34)" : "rgba(65, 58, 52, 0.28)";
        ctx.fillRect(sx, sy, sw, sh);
        rCtx.fillStyle = "rgb(230,230,230)";
        rCtx.fillRect(sx, sy, sw, sh);
        mCtx.fillStyle = "rgb(35,35,35)";
        mCtx.fillRect(sx, sy, sw, sh);
      }
      // Bottom rusted steel lock bar with corner bolts
      ctx.fillStyle = "#3c3936";
      ctx.fillRect(rx, ry + rh - 10, rw, 10);
      ctx.fillStyle = "rgba(135, 62, 26, 0.42)";
      ctx.fillRect(rx + 2, ry + rh - 10, rw - 4, 4);
      rCtx.fillStyle = "rgb(215,215,215)";
      rCtx.fillRect(rx, ry + rh - 10, rw, 10);
      mCtx.fillStyle = "rgb(60,60,60)";
      mCtx.fillRect(rx, ry + rh - 10, rw, 10);
    }
  }

  return new THREE.MeshStandardMaterial({
    map: configureRepeat(new THREE.CanvasTexture(c), true),
    bumpMap: configureRepeat(new THREE.CanvasTexture(bc), false),
    bumpScale: 0.14,
    roughnessMap: configureRepeat(new THREE.CanvasTexture(rc), false),
    metalnessMap: configureRepeat(new THREE.CanvasTexture(mc), false),
    emissiveMap: configureRepeat(new THREE.CanvasTexture(ec), true),
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 1.0,
    metalness: 1.0,
  });
}

const SHOP_SIGN_DEFS = [
  { bg: "#1b4f9c", border: "#ffd24c", fg: "#ffffff", accent: "#ffd24c", title: "TOKO BUKU SURYA", sub: "ALAT TULIS & BUKU" },
  { bg: "#147a4f", border: "#ffffff", fg: "#ffffff", accent: "#b8ffd8", title: "APOTEK SEHAT 24", sub: "OBAT & KESEHATAN" },
  { bg: "#b82924", border: "#ffe066", fg: "#fff8dc", accent: "#ffe066", title: "WARUNG SOTO CAK", sub: "SOTO AYAM & RAWON" },
  { bg: "#4a2c1d", border: "#f2c88b", fg: "#fff6e8", accent: "#f2c88b", title: "KEDAI KOPI KOTA", sub: "KOPI & JAJANAN" },
  { bg: "#d97a16", border: "#fff5d6", fg: "#ffffff", accent: "#fff1ba", title: "TOKO ROTI HARUM", sub: "ROTI & KUE SEGAR" },
  { bg: "#1b345c", border: "#e3b84f", fg: "#ffffff", accent: "#f5d37a", title: "BANK KOTA", sub: "LAYANAN UMUM" },
  { bg: "#0f6e78", border: "#d8f8fc", fg: "#ffffff", accent: "#aef0f7", title: "OPTIK CERAH", sub: "KACAMATA & LENSA" },
  { bg: "#9e1c34", border: "#ffdf70", fg: "#ffffff", accent: "#ffdf70", title: "BAKSO MANTAP", sub: "BAKSO & MIE AYAM" },
];

function buildShopSignAtlas(): THREE.MeshStandardMaterial {
  const [c, ctx] = makeCanvas(1024, 512);
  SHOP_SIGN_DEFS.forEach((def, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const ox = col * 512;
    const oy = row * 128;
    ctx.fillStyle = def.bg;
    ctx.fillRect(ox, oy, 512, 128);
    ctx.strokeStyle = def.border;
    ctx.lineWidth = 7;
    ctx.strokeRect(ox + 7, oy + 7, 498, 114);

    ctx.fillStyle = def.fg;
    ctx.font = "900 42px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(def.title, ox + 256, oy + 50);

    ctx.fillStyle = def.accent;
    ctx.font = "700 21px system-ui, -apple-system, sans-serif";
    ctx.fillText(def.sub, ox + 256, oy + 92);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.12,
    roughness: 0.42,
    metalness: 0.08,
  });
}

// 4x2 atlas of glowing vertical Surabaya/Tunjungan neon blade signs (+ NEONS, kid-friendly)
function buildVerticalNeonAtlas(): THREE.MeshStandardMaterial {
  const W = 512;
  const H = 512;
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = "#10141f";
  ctx.fillRect(0, 0, W, H);

  const signs: Array<{ top: string; bot: string; main: string; border: string; bg: string }> = [
    { top: "KOPI", bot: "SBY", main: "#ff3392", border: "#00e5ff", bg: "#1a1026" },
    { top: "CAFE", bot: "24J", main: "#00e5ff", border: "#7dd3fc", bg: "#0d1b2a" },
    { top: "BAKSO", bot: "SBY", main: "#ffd23f", border: "#ff6b4a", bg: "#241612" },
    { top: "ARCADE", bot: "KZ", main: "#c054ff", border: "#00e5ff", bg: "#19102a" },
    { top: "ESKRIM", bot: "YUM", main: "#2ef2b6", border: "#ff73b3", bg: "#0e2220" },
    { top: "TOKO", bot: "BUKU", main: "#ff9b29", border: "#ffe8a3", bg: "#24190e" },
    { top: "RUJAK", bot: "TOP", main: "#ff4873", border: "#ffd23f", bg: "#261019" },
    { top: "HOTEL", bot: "SBY", main: "#38bdf8", border: "#fde047", bg: "#0e1b2d" },
  ];

  const cw = 128;
  const ch = 256;
  signs.forEach((def, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const ox = col * cw;
    const oy = row * ch;

    ctx.fillStyle = def.bg;
    ctx.fillRect(ox + 6, oy + 6, cw - 12, ch - 12);

    // Double glowing neon tube border
    ctx.save();
    ctx.shadowColor = def.border;
    ctx.shadowBlur = 14;
    ctx.strokeStyle = def.border;
    ctx.lineWidth = 5;
    ctx.strokeRect(ox + 12, oy + 12, cw - 24, ch - 24);
    ctx.shadowBlur = 4;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.strokeRect(ox + 12, oy + 12, cw - 24, ch - 24);
    ctx.restore();

    // Inner subtle horizontal divider
    ctx.fillStyle = def.border;
    ctx.fillRect(ox + 26, oy + ch - 62, cw - 52, 3);

    // Stacked vertical neon letters
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = def.main;
    ctx.shadowBlur = 12;
    const chars = def.top.split("");
    const startY = oy + 42;
    const stepY = Math.min(26, 146 / Math.max(1, chars.length));
    const fontSize = chars.length >= 6 ? 25 : 30;
    ctx.font = `900 ${fontSize}px system-ui, sans-serif`;
    chars.forEach((chStr, ci) => {
      const cy = startY + ci * stepY;
      ctx.fillStyle = def.main;
      ctx.fillText(chStr, ox + cw * 0.5, cy);
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.fillText(chStr, ox + cw * 0.5, cy);
    });

    // Bottom badge text
    ctx.shadowColor = def.border;
    ctx.shadowBlur = 8;
    ctx.font = "900 22px system-ui, sans-serif";
    ctx.fillStyle = def.border;
    ctx.fillText(def.bot, ox + cw * 0.5, oy + ch - 36);
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.78,
    roughness: 0.28,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });
}

function buildTileRoofMaterial(): THREE.MeshStandardMaterial {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bCtx] = makeCanvas(256, 256);
  ctx.fillStyle = "#a94d32";
  ctx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 256, 256);

  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    for (let col = 0; col < 12; col++) {
      const x = col * 22 + (row % 2) * 11;
      const v = (seeded(row * 17 + col * 31) - 0.5) * 24;
      ctx.fillStyle = `rgb(${Math.round(170 + v)},${Math.round(78 + v * 0.6)},${Math.round(48 + v * 0.4)})`;
      ctx.fillRect(x, y, 20, 14);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(x, y + 13, 20, 3);
      bCtx.fillStyle = "#c8c8c8";
      bCtx.fillRect(x, y + 2, 18, 10);
      bCtx.fillStyle = "#404040";
      bCtx.fillRect(x, y + 13, 20, 3);
    }
  }
  return new THREE.MeshStandardMaterial({
    map: configureRepeat(new THREE.CanvasTexture(c), true),
    bumpMap: configureRepeat(new THREE.CanvasTexture(bc), false),
    bumpScale: 0.14,
    roughness: 0.88,
    metalness: 0.04,
  });
}

function buildParkGrassMaterial(): THREE.MeshStandardMaterial {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = "#4c8a3e";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle mowed-lawn bands
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(120,175,85,0.14)" : "rgba(35,75,28,0.10)";
    ctx.fillRect(i * 64, 0, 64, 512);
  }
  // Organic tropical grass patches & sunlit clover speckles
  for (let i = 0; i < 2400; i++) {
    const x = seeded(i * 5 + 3) * 512;
    const y = seeded(i * 5 + 4) * 512;
    const r = 3 + seeded(i * 5 + 5) * 14;
    const bright = seeded(i * 11) > 0.45;
    ctx.fillStyle = bright ? "rgba(140,188,88,0.11)" : "rgba(38,76,30,0.12)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine grass blade noise
  for (let i = 0; i < 4000; i++) {
    const x = seeded(i * 7 + 1) * 512;
    const y = seeded(i * 7 + 2) * 512;
    ctx.fillStyle = seeded(i * 13) > 0.5 ? "rgba(165,205,105,0.20)" : "rgba(30,62,24,0.20)";
    ctx.fillRect(x, y, 2, 5);
  }
  const tex = configureRepeat(new THREE.CanvasTexture(c), true);
  tex.repeat.set(0.06, 0.06);
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.94,
    metalness: 0.0,
  });
}

function buildAsphaltMaterial(): THREE.MeshStandardMaterial {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bCtx] = makeCanvas(512, 512);
  const [rc, rCtx] = makeCanvas(512, 512);
  ctx.fillStyle = "#52575e";
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = "#eaeaea";
  rCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const x = seeded(i * 3) * 512;
    const y = seeded(i * 3 + 1) * 512;
    const n = seeded(i * 3 + 2);
    const g = 62 + Math.floor(n * 38);
    ctx.fillStyle = `rgb(${g},${g + 2},${g + 5})`;
    ctx.fillRect(x, y, 2, 2);
    const b = 96 + Math.floor(n * 82);
    bCtx.fillStyle = `rgb(${b},${b},${b})`;
    bCtx.fillRect(x, y, 2, 2);
    const rv = 205 + Math.floor(n * 45);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, 3, 3);
  }
  // Subtle wheel-track wear (slightly smoother sheen along tire grooves)
  ctx.fillStyle = "rgba(36,40,45,0.16)";
  ctx.fillRect(110, 0, 75, 512);
  ctx.fillRect(327, 0, 75, 512);
  rCtx.fillStyle = "rgba(165,165,165,0.52)";
  rCtx.fillRect(110, 0, 75, 512);
  rCtx.fillRect(327, 0, 75, 512);

  const tex = configureRepeat(new THREE.CanvasTexture(c), true);
  tex.repeat.set(0.18, 0.18);
  const bumpTex = configureRepeat(new THREE.CanvasTexture(bc), false);
  bumpTex.repeat.set(0.18, 0.18);
  const roughTex = configureRepeat(new THREE.CanvasTexture(rc), false);
  roughTex.repeat.set(0.18, 0.18);
  return new THREE.MeshStandardMaterial({
    map: tex,
    bumpMap: bumpTex,
    bumpScale: 0.035,
    roughnessMap: roughTex,
    roughness: 0.86,
    metalness: 0.06,
  });
}

function buildSidewalkMaterial(): THREE.MeshStandardMaterial {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bCtx] = makeCanvas(256, 256);
  const [rc, rCtx] = makeCanvas(256, 256);
  ctx.fillStyle = "#b8b3a8";
  ctx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = "#a8a8a8";
  bCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = "#e4e4e4";
  rCtx.fillRect(0, 0, 256, 256);

  // Mottled mineral staining & aged concrete patches (+ OLD CONCRETE)
  for (let i = 0; i < 38; i++) {
    const px = seeded(i * 17 + 3) * 256;
    const py = seeded(i * 19 + 5) * 256;
    const rad = 16 + seeded(i * 23) * 34;
    const dark = seeded(i * 29) > 0.35;
    const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, dark ? "rgba(62,56,48,0.18)" : "rgba(218,212,202,0.14)");
    g.addColorStop(1, "rgba(62,56,48,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
    rCtx.fillStyle = dark ? "rgba(182,182,182,0.4)" : "rgba(242,242,242,0.4)";
    rCtx.beginPath();
    rCtx.arc(px, py, rad * 0.85, 0, Math.PI * 2);
    rCtx.fill();
  }

  ctx.strokeStyle = "rgba(52,48,42,0.42)";
  ctx.lineWidth = 3;
  bCtx.strokeStyle = "#262626";
  bCtx.lineWidth = 4;
  rCtx.strokeStyle = "#ffffff";
  rCtx.lineWidth = 4;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(i, 0); bCtx.lineTo(i, 256); bCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, i); bCtx.lineTo(256, i); bCtx.stroke();
    rCtx.beginPath(); rCtx.moveTo(i, 0); rCtx.lineTo(i, 256); rCtx.stroke();
    rCtx.beginPath(); rCtx.moveTo(0, i); rCtx.lineTo(256, i); rCtx.stroke();
  }

  // Subtle hairline expansion-joint cracks
  ctx.strokeStyle = "rgba(42,38,34,0.46)";
  ctx.lineWidth = 1.5;
  bCtx.strokeStyle = "#343434";
  bCtx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const sx = seeded(i * 41) * 256;
    const sy = seeded(i * 43) * 256;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 18, sy + 11); ctx.lineTo(sx + 34, sy + 4); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(sx, sy); bCtx.lineTo(sx + 18, sy + 11); bCtx.lineTo(sx + 34, sy + 4); bCtx.stroke();
  }

  for (let i = 0; i < 1200; i++) {
    const x = seeded(i * 5) * 256;
    const y = seeded(i * 5 + 1) * 256;
    const bright = seeded(i * 9) > 0.5;
    ctx.fillStyle = bright ? "rgba(255,252,244,0.10)" : "rgba(52,46,40,0.12)";
    ctx.fillRect(x, y, 2.5, 2.5);
    const rv = 175 + Math.floor(seeded(i * 11) * 75);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, 3, 3);
    bCtx.fillStyle = bright ? "rgba(218,218,218,0.5)" : "rgba(100,100,100,0.5)";
    bCtx.fillRect(x, y, 2, 2);
  }
  const tex = configureRepeat(new THREE.CanvasTexture(c), true);
  tex.repeat.set(0.35, 0.35);
  const bumpTex = configureRepeat(new THREE.CanvasTexture(bc), false);
  bumpTex.repeat.set(0.35, 0.35);
  const roughTex = configureRepeat(new THREE.CanvasTexture(rc), false);
  roughTex.repeat.set(0.35, 0.35);
  return new THREE.MeshStandardMaterial({
    map: tex,
    bumpMap: bumpTex,
    bumpScale: 0.06,
    roughnessMap: roughTex,
    roughness: 0.92,
    metalness: 0.02,
  });
}

// High-visibility safety-yellow tactile guiding block paving (4x4 raised domes per tile)
function buildTactilePavingMaterial(): THREE.MeshStandardMaterial {
  const [c, ctx] = makeCanvas(128, 128);
  const [bc, bCtx] = makeCanvas(128, 128);
  ctx.fillStyle = "#e6b822";
  ctx.fillRect(0, 0, 128, 128);
  bCtx.fillStyle = "#686868";
  bCtx.fillRect(0, 0, 128, 128);

  // Outer tile seam
  ctx.strokeStyle = "rgba(92, 70, 18, 0.45)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 124);
  bCtx.strokeStyle = "#303030";
  bCtx.lineWidth = 4;
  bCtx.strokeRect(2, 2, 124, 124);

  // 4x4 tactile blister domes
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 4; col++) {
      const cx = 18 + col * 30.5;
      const cy = 18 + r * 30.5;
      ctx.fillStyle = "rgba(120, 88, 12, 0.35)";
      ctx.beginPath(); ctx.arc(cx + 1.5, cy + 2, 8.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f2c938";
      ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255, 248, 200, 0.55)";
      ctx.beginPath(); ctx.arc(cx - 2, cy - 2, 3.2, 0, Math.PI * 2); ctx.fill();

      const bg = bCtx.createRadialGradient(cx, cy, 1, cx, cy, 8.5);
      bg.addColorStop(0, "#ffffff");
      bg.addColorStop(0.75, "#c8c8c8");
      bg.addColorStop(1, "#686868");
      bCtx.fillStyle = bg;
      bCtx.beginPath(); bCtx.arc(cx, cy, 8.5, 0, Math.PI * 2); bCtx.fill();
    }
  }
  // Subtle street grime specks
  for (let i = 0; i < 180; i++) {
    const x = seeded(i * 7 + 2) * 128;
    const y = seeded(i * 11 + 3) * 128;
    ctx.fillStyle = "rgba(62, 52, 28, 0.14)";
    ctx.fillRect(x, y, 2.5, 2.5);
  }
  const tex = configureRepeat(new THREE.CanvasTexture(c), true);
  const bumpTex = configureRepeat(new THREE.CanvasTexture(bc), false);
  return new THREE.MeshStandardMaterial({
    map: tex,
    bumpMap: bumpTex,
    bumpScale: 0.08,
    roughness: 0.72,
    metalness: 0.04,
  });
}

export function createSurabayaMaterials(): BuildingMaterialSet {
  const facades = PALETTES.map((p, idx) => buildFacadeMaterial(p, (idx + 1) * 101));
  const shopfront = buildShopfrontMaterial();
  const shopSignAtlas = buildShopSignAtlas();
  const verticalNeonAtlas = buildVerticalNeonAtlas();
  const tileRoof = buildTileRoofMaterial();
  const parkGrass = buildParkGrassMaterial();
  const asphalt = buildAsphaltMaterial();
  const sidewalk = buildSidewalkMaterial();
  const guidingBlock = buildTactilePavingMaterial();

  const awningMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.72, side: THREE.DoubleSide });

  const roof = new THREE.MeshStandardMaterial({ color: 0x868a8e, vertexColors: true, roughness: 0.92, metalness: 0.03 });
  const cornice = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.80, metalness: 0.04 });
  const acUnit = new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.55, metalness: 0.25 });
  const waterTankBlue = new THREE.MeshStandardMaterial({ color: 0x1e6bb8, roughness: 0.42, metalness: 0.12 });
  const waterTankOrange = new THREE.MeshStandardMaterial({ color: 0xd96b1f, roughness: 0.46, metalness: 0.08 });
  const lodBlock = new THREE.MeshStandardMaterial({ color: 0xc8c2b8, vertexColors: true, roughness: 0.90 });
  const curb = new THREE.MeshStandardMaterial({ color: 0xb6b1a6, roughness: 0.88 });
  const laneMarking = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.65, emissive: 0x000000 });
  const water = new THREE.MeshStandardMaterial({ color: 0x2f6a7d, roughness: 0.18, metalness: 0.22 });
  const groundBase = new THREE.MeshStandardMaterial({ color: 0xb8b2a5, roughness: 0.95 });

  const setTimeOfDay = (mode: TimeOfDay) => {
    if (mode === "night") {
      for (const f of facades) {
        f.emissive.setHex(0xffcf88);
        f.emissiveIntensity = 1.15;
      }
      shopfront.emissive.setHex(0xffd79a);
      shopfront.emissiveIntensity = 1.05;
      shopSignAtlas.emissiveIntensity = 1.05;
      verticalNeonAtlas.emissiveIntensity = 1.65;
      asphalt.roughness = 0.30;
      laneMarking.color.setHex(0x9aa4b0);
    } else if (mode === "golden") {
      for (const f of facades) {
        f.emissive.setHex(0xffcf88);
        f.emissiveIntensity = 0.24;
      }
      shopfront.emissive.setHex(0xffcf88);
      shopfront.emissiveIntensity = 0.35;
      shopSignAtlas.emissiveIntensity = 0.38;
      verticalNeonAtlas.emissiveIntensity = 0.78;
      asphalt.roughness = 0.46;
      laneMarking.color.setHex(0xeae6dc);
    } else {
      for (const f of facades) {
        f.emissive.setHex(0x000000);
        f.emissiveIntensity = 0;
      }
      shopfront.emissive.setHex(0x000000);
      shopfront.emissiveIntensity = 0;
      shopSignAtlas.emissiveIntensity = 0.10;
      verticalNeonAtlas.emissiveIntensity = 0.10;
      asphalt.roughness = 0.86;
      laneMarking.color.setHex(0xe6e8eb);
    }
  };

  return {
    facades,
    roof,
    tileRoof,
    cornice,
    shopfront,
    shopSignAtlas,
    verticalNeonAtlas,
    awningMat,
    acUnit,
    waterTankBlue,
    waterTankOrange,
    lodBlock,
    asphalt,
    sidewalk,
    guidingBlock,
    curb,
    laneMarking,
    parkGrass,
    water,
    groundBase,
    setTimeOfDay,
    setNight(isNight: boolean) {
      setTimeOfDay(isNight ? "night" : "day");
    },
  };
}
