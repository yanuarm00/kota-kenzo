import * as THREE from 'three';
import {
  getBrickTextures,
  getSidewalkTextures,
  getVehiclePaintTextures,
  getWeatheredMetalTextures,
} from './textures';

// Palet "Kota Balok Mainan" (Arah 1) + sentuhan Surabaya (Arah 3)
export const COLORS = {
  redBlock: 0xd7261e,
  yellowRoof: 0xf2c230,
  blueBlock: 0x1f6fd1,
  treeGreen: 0x2e9e44,
  skyBlue: 0x5db3ee,
  orangeShirt: 0xf47a1f,
  roadGrey: 0x5b6470,
  // Surabaya touches
  terracotta: 0xc8553d,
  warungYellow: 0xe8a33d,
  angkotBlue: 0x3e7cb1,
  tropicalGreen: 0x4f8a4a,
  creamWall: 0xebc9a4,
  // Utility toy-plastic shades
  white: 0xffffff,
  offWhite: 0xf7f5ef,
  darkWheel: 0x23272e,
  rimSilver: 0xd7dde5,
  windowGlass: 0xa7dcfa,
  skin: 0xffcfa3,
  hair: 0x2e231c,
  waterBlue: 0x38bdf8,
  trunkBrown: 0x8b5a2b,
  curbGrey: 0xdad5c9,
} as const;

const matCache = new Map<string, THREE.MeshStandardMaterial>();

export type PBRSurface = 'brick' | 'sidewalk' | 'vehiclePaint' | 'weatheredMetal';

export function plasticMat(
  color: number,
  opts: {
    roughness?: number;
    metalness?: number;
    emissive?: number;
    emissiveIntensity?: number;
    pbr?: PBRSurface;
  } = {}
): THREE.MeshStandardMaterial {
  const key = `${color}_${opts.roughness ?? 0.36}_${opts.metalness ?? 0.04}_${opts.emissive ?? 0}_${opts.emissiveIntensity ?? 0}_${opts.pbr ?? 'none'}`;
  const existing = matCache.get(key);
  if (existing) return existing;

  let pbrTex = null;
  if (opts.pbr === 'brick') pbrTex = getBrickTextures();
  else if (opts.pbr === 'sidewalk') pbrTex = getSidewalkTextures();
  else if (opts.pbr === 'vehiclePaint') pbrTex = getVehiclePaintTextures();
  else if (opts.pbr === 'weatheredMetal') pbrTex = getWeatheredMetalTextures();

  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? (opts.pbr ? 0.85 : 0.36),
    metalness: opts.metalness ?? (opts.pbr === 'weatheredMetal' ? 0.42 : opts.pbr === 'vehiclePaint' ? 0.22 : 0.04),
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    ...(pbrTex
      ? {
          map: pbrTex.map,
          normalMap: pbrTex.normalMap,
          normalScale: new THREE.Vector2(
            opts.pbr === 'vehiclePaint' ? 0.45 : 0.75,
            opts.pbr === 'vehiclePaint' ? 0.45 : 0.75
          ),
          roughnessMap: pbrTex.roughnessMap,
        }
      : {}),
  });
  matCache.set(key, mat);
  return mat;
}

export function createSignMaterial(
  text: string,
  bgHex: string,
  fgHex: string,
  borderHex = '#ffffff'
): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.fillStyle = fgHex;
  ctx.font = '900 66px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 4, canvas.width - 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex,
    emissiveIntensity: 0.14,
    roughness: 0.36,
    metalness: 0.04,
  });
}

export function createFaceMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Warm skin background
  ctx.fillStyle = '#ffcfa3';
  ctx.fillRect(0, 0, 256, 256);

  // Rosy cheeks
  ctx.fillStyle = 'rgba(244, 122, 100, 0.35)';
  ctx.beginPath();
  ctx.arc(64, 152, 22, 0, Math.PI * 2);
  ctx.arc(192, 152, 22, 0, Math.PI * 2);
  ctx.fill();

  // Cheerful eyes
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(84, 114, 16, 0, Math.PI * 2);
  ctx.arc(172, 114, 16, 0, Math.PI * 2);
  ctx.fill();

  // Eye sparkles
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(79, 108, 6, 0, Math.PI * 2);
  ctx.arc(167, 108, 6, 0, Math.PI * 2);
  ctx.fill();

  // Big kid smile
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(128, 144, 38, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.45,
    metalness: 0.02,
  });
}

// Custom toy-block stud geometry: beveled octagonal cap (distinct from LEGO's round cylinder)
export function createCustomStudGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.22, 0.28, 0.14, 4);
  geo.rotateY(Math.PI / 4);
  return geo;
}
