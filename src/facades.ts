import * as THREE from "three";

export interface BuildingMaterialSet {
  facades: THREE.MeshStandardMaterial[];
  roof: THREE.MeshStandardMaterial;
  tileRoof: THREE.MeshStandardMaterial;
  cornice: THREE.MeshStandardMaterial;
  shopfront: THREE.MeshStandardMaterial;
  shopSignAtlas: THREE.MeshStandardMaterial;
  awningMat: THREE.MeshStandardMaterial;
  acUnit: THREE.MeshStandardMaterial;
  waterTankBlue: THREE.MeshStandardMaterial;
  waterTankOrange: THREE.MeshStandardMaterial;
  lodBlock: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  curb: THREE.MeshStandardMaterial;
  laneMarking: THREE.MeshStandardMaterial;
  parkGrass: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  groundBase: THREE.MeshStandardMaterial;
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
  // Vertical rain-streak grime under ledges
  const grime = aCtx.createLinearGradient(0, 0, 0, H);
  grime.addColorStop(0, "rgba(40,35,30,0.10)");
  grime.addColorStop(0.18, "rgba(40,35,30,0.0)");
  grime.addColorStop(0.88, "rgba(30,28,25,0.0)");
  grime.addColorStop(1, "rgba(25,22,20,0.14)");
  aCtx.fillStyle = grime;
  aCtx.fillRect(0, 0, W, H);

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

  ctx.fillStyle = "#dfd7ca";
  ctx.fillRect(0, 0, W, H);
  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, W, H);
  bCtx.fillStyle = "#888888";
  bCtx.fillRect(0, 0, W, H);

  // 4 shop bays across 512px (each bay ~4m wide)
  const bayW = W / 4;
  for (let i = 0; i < 4; i++) {
    const bx = i * bayW;
    // Tiled pillar between bays
    ctx.fillStyle = "#ebe4d8";
    ctx.fillRect(bx, 0, 14, H);
    ctx.fillRect(bx + bayW - 10, 0, 10, H);
    bCtx.fillStyle = "#d8d8d8";
    bCtx.fillRect(bx, 0, 14, H);

    // Top lintel fascia
    ctx.fillStyle = "#c8bfb0";
    ctx.fillRect(bx + 14, 0, bayW - 24, 34);

    if (i % 2 === 0) {
      // Open glass shopfront with bright interior display
      const gx = bx + 16;
      const gy = 38;
      const gw = bayW - 28;
      const gh = H - 46;
      const g = ctx.createLinearGradient(gx, gy, gx, gy + gh);
      g.addColorStop(0, "#2c4654");
      g.addColorStop(0.6, "#466875");
      g.addColorStop(1, "#334752");
      ctx.fillStyle = g;
      ctx.fillRect(gx, gy, gw, gh);

      // Glass door frame & shelves silhouette
      ctx.strokeStyle = "#d8e0e6";
      ctx.lineWidth = 3;
      ctx.strokeRect(gx + 2, gy + 2, gw - 4, gh - 4);
      ctx.beginPath();
      ctx.moveTo(gx + gw * 0.5, gy);
      ctx.lineTo(gx + gw * 0.5, gy + gh);
      ctx.stroke();

      // Warm shop interior glow at night
      eCtx.fillStyle = i === 0 ? "#ffd99a" : "#ffe8b8";
      eCtx.fillRect(gx + 4, gy + 4, gw - 8, gh - 12);
      eCtx.fillStyle = "#000000";
      eCtx.fillRect(gx + gw * 0.5 - 2, gy, 4, gh);
    } else {
      // Indonesian rolling door (corrugated steel rolling shutter)
      const rx = bx + 16;
      const ry = 38;
      const rw = bayW - 28;
      const rh = H - 42;
      const shutterBase = i === 1 ? "#6f8596" : "#5e7d6c";
      ctx.fillStyle = shutterBase;
      ctx.fillRect(rx, ry, rw, rh);
      for (let y = ry; y < ry + rh; y += 7) {
        ctx.fillStyle = "rgba(255,255,255,0.16)";
        ctx.fillRect(rx, y, rw, 2);
        ctx.fillStyle = "rgba(0,0,0,0.24)";
        ctx.fillRect(rx, y + 4, rw, 2);
        bCtx.fillStyle = "#d0d0d0";
        bCtx.fillRect(rx, y, rw, 3);
        bCtx.fillStyle = "#484848";
        bCtx.fillRect(rx, y + 4, rw, 3);
      }
      // Bottom lock bar
      ctx.fillStyle = "#3c434a";
      ctx.fillRect(rx, ry + rh - 10, rw, 10);
    }
  }

  return new THREE.MeshStandardMaterial({
    map: configureRepeat(new THREE.CanvasTexture(c), true),
    bumpMap: configureRepeat(new THREE.CanvasTexture(bc), false),
    bumpScale: 0.12,
    emissiveMap: configureRepeat(new THREE.CanvasTexture(ec), true),
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.62,
    metalness: 0.18,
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
  ctx.fillStyle = "#52575e";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5500; i++) {
    const x = seeded(i * 3) * 512;
    const y = seeded(i * 3 + 1) * 512;
    const g = 62 + Math.floor(seeded(i * 3 + 2) * 38);
    ctx.fillStyle = `rgb(${g},${g + 2},${g + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Subtle wheel-track wear
  ctx.fillStyle = "rgba(36,40,45,0.16)";
  ctx.fillRect(110, 0, 75, 512);
  ctx.fillRect(327, 0, 75, 512);
  const tex = configureRepeat(new THREE.CanvasTexture(c), true);
  tex.repeat.set(0.18, 0.18);
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.86,
    metalness: 0.04,
  });
}

function buildSidewalkMaterial(): THREE.MeshStandardMaterial {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#c9c4ba";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "rgba(75,70,62,0.22)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  for (let i = 0; i < 700; i++) {
    const x = seeded(i * 5) * 256;
    const y = seeded(i * 5 + 1) * 256;
    ctx.fillStyle = seeded(i * 9) > 0.5 ? "rgba(255,255,255,0.08)" : "rgba(60,55,48,0.08)";
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = configureRepeat(new THREE.CanvasTexture(c), true);
  tex.repeat.set(0.35, 0.35);
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.90,
    metalness: 0.02,
  });
}

export function createSurabayaMaterials(): BuildingMaterialSet {
  const facades = PALETTES.map((p, idx) => buildFacadeMaterial(p, (idx + 1) * 101));
  const shopfront = buildShopfrontMaterial();
  const shopSignAtlas = buildShopSignAtlas();
  const tileRoof = buildTileRoofMaterial();
  const parkGrass = buildParkGrassMaterial();
  const asphalt = buildAsphaltMaterial();
  const sidewalk = buildSidewalkMaterial();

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

  return {
    facades,
    roof,
    tileRoof,
    cornice,
    shopfront,
    shopSignAtlas,
    awningMat,
    acUnit,
    waterTankBlue,
    waterTankOrange,
    lodBlock,
    asphalt,
    sidewalk,
    curb,
    laneMarking,
    parkGrass,
    water,
    groundBase,
    setNight(isNight: boolean) {
      for (const f of facades) {
        f.emissive.setHex(isNight ? 0xffcf88 : 0x000000);
        f.emissiveIntensity = isNight ? 1.15 : 0;
      }
      shopfront.emissive.setHex(isNight ? 0xffd79a : 0x000000);
      shopfront.emissiveIntensity = isNight ? 1.05 : 0;
      shopSignAtlas.emissiveIntensity = isNight ? 1.05 : 0.10;
      asphalt.roughness = isNight ? 0.34 : 0.86;
      laneMarking.color.setHex(isNight ? 0x9aa4b0 : 0xe6e8eb);
    },
  };
}
