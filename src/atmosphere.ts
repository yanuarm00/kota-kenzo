import * as THREE from 'three';

export type TimeOfDay = 'golden' | 'day' | 'night';

// Shared atmosphere parameters (linear working space; OutputPass tone-maps later).
interface FogParams {
  strength: number;
  desat: number;
  heightFalloff: number;
  heightStrength: number;
  scatterStrength: number;
  scatterPower: number;
  scatterColor: number;
}

const FOG_PARAMS: Record<TimeOfDay, FogParams> = {
  golden: {
    strength: 0.9,
    desat: 0.34,
    heightFalloff: 0.032,
    heightStrength: 0.5,
    scatterStrength: 0.72,
    scatterPower: 5.0,
    scatterColor: 0xffb86b,
  },
  day: {
    strength: 0.86,
    desat: 0.5,
    heightFalloff: 0.026,
    heightStrength: 0.35,
    scatterStrength: 0.28,
    scatterPower: 6.0,
    scatterColor: 0xffecc8,
  },
  night: {
    strength: 0.74,
    desat: 0.3,
    heightFalloff: 0.035,
    heightStrength: 0.3,
    scatterStrength: 0.15,
    scatterPower: 4.0,
    scatterColor: 0x32507d,
  },
};

export const SKY: Record<
  TimeOfDay,
  { zenith: number; horizon: number; sunColor: number; sunHalo: number; fogScatter: number }
> = {
  golden: {
    zenith: 0x3b6ea6,
    horizon: 0xf0b57c,
    sunColor: 0xffe4a8,
    sunHalo: 0xff9a4d,
    fogScatter: 0xffb86b,
  },
  day: {
    zenith: 0x3f93dd,
    horizon: 0xcfe3f2,
    sunColor: 0xfff4d6,
    sunHalo: 0xffe0b0,
    fogScatter: 0xffecc8,
  },
  night: {
    zenith: 0x070e22,
    horizon: 0x1d3158,
    sunColor: 0x9ec5ff,
    sunHalo: 0x3a5a8c,
    fogScatter: 0x32507d,
  },
};

// Normalized direction FROM origin TOWARD the sun / moon
export const SUN_DIR: Record<TimeOfDay, THREE.Vector3> = {
  golden: new THREE.Vector3(-0.22, 0.28, 0.935).normalize(),
  day: new THREE.Vector3(0.54, 0.68, 0.49).normalize(),
  night: new THREE.Vector3(-0.48, 0.72, -0.5).normalize(),
};

// Aerial perspective inside Three's fog chunks: distance fog + height fog +
// distance desaturation + directional sun in-scattering so low sun haze catches light.
// Mode-specific tuning is compiled in; switching Senja/Siang/Malam recompiles fog materials.
export function installAtmosphereFog(scene: THREE.Scene) {
  let currentMode: TimeOfDay = 'day';
  const scratchCol = new THREE.Color();

  const applyChunks = () => {
    const current = FOG_PARAMS[currentMode];
    const sunDir = SUN_DIR[currentMode];
    scratchCol.setHex(current.scatterColor); // linear working space
    const f = (n: number) => n.toFixed(4);
    THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
	varying float vFogDepth;
	varying float vFogWorldY;
	varying vec3 vFogWorldPos;
#endif
`;
    THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vec4 fogWorldPos = vec4(transformed, 1.0);
	#ifdef USE_BATCHING
		fogWorldPos = batchingMatrix * fogWorldPos;
	#endif
	#ifdef USE_INSTANCING
		fogWorldPos = instanceMatrix * fogWorldPos;
	#endif
	fogWorldPos = modelMatrix * fogWorldPos;
	vFogWorldY = fogWorldPos.y;
	vFogWorldPos = fogWorldPos.xyz;
#endif
`;
    THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying float vFogWorldY;
	varying vec3 vFogWorldPos;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif
`;
    THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	float fogHeight = exp( - max( vFogWorldY, 0.0 ) * ${f(current.heightFalloff)} );
	fogFactor *= mix( 1.0, fogHeight, ${f(current.heightStrength)} );
	fogFactor = clamp( fogFactor * ${f(current.strength)}, 0.0, 1.0 );
	vec3 fogDelta = vFogWorldPos - cameraPosition;
	vec3 fogViewDir = fogDelta / max( length( fogDelta ), 1e-4 );
	vec3 fogSunDir = vec3( ${f(sunDir.x)}, ${f(sunDir.y)}, ${f(sunDir.z)} );
	float fogSunAmt = pow( max( dot( fogViewDir, fogSunDir ), 0.0 ), ${f(current.scatterPower)} ) * ${f(current.scatterStrength)};
	vec3 fogScatterCol = vec3( ${f(scratchCol.r)}, ${f(scratchCol.g)}, ${f(scratchCol.b)} );
	vec3 fogTargetCol = mix( fogColor, fogScatterCol, clamp( fogSunAmt, 0.0, 0.85 ) );
	float fogFinal = clamp( fogFactor + fogSunAmt * smoothstep( 28.0, 220.0, vFogDepth ) * 0.22, 0.0, 1.0 );
	float fogLuma = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	vec3 fogBase = mix( gl_FragColor.rgb, vec3( fogLuma ), fogFactor * ${f(current.desat)} );
	gl_FragColor.rgb = mix( fogBase, fogTargetCol, fogFinal );
#endif
`;
  };

  applyChunks();

  const setTimeOfDay = (mode: TimeOfDay) => {
    currentMode = mode;
    applyChunks();
    scene.traverse((obj) => {
      const m = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) {
        if ((mat as THREE.Material & { fog?: boolean }).fog) mat.needsUpdate = true;
      }
    });
  };

  return {
    setTimeOfDay,
    setNightMode(night: boolean) {
      setTimeOfDay(night ? 'night' : 'day');
    },
  };
}

// Gradient sky dome that follows the camera with glowing sun disc & Mie scattering halo.
export function createSkyDome() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color(SKY.day.zenith) },
      uHorizon: { value: new THREE.Color(SKY.day.horizon) },
      uGround: { value: new THREE.Color(SKY.day.horizon) },
      uSunDir: { value: SUN_DIR.day.clone() },
      uSunColor: { value: new THREE.Color(SKY.day.sunColor) },
      uSunHalo: { value: new THREE.Color(SKY.day.sunHalo) },
      uSunStrength: { value: 0.75 },
      uDiscPower: { value: 900.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_Position.z = gl_Position.w; // pin to far plane
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSunHalo;
      uniform float uSunStrength;
      uniform float uDiscPower;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55));
        float sunCos = max(dot(d, normalize(uSunDir)), 0.0);
        // Broad horizon Mie scattering toward the sun + tighter glow + bright solar disc
        float wideGlow = pow(sunCos, 4.0) * smoothstep(-0.1, 0.35, h) * 0.42;
        float tightHalo = pow(sunCos, 28.0) * 0.65;
        float disc = smoothstep(0.9965, 0.9992, sunCos) * 1.8 + pow(sunCos, uDiscPower) * 0.9;
        col += uSunHalo * (wideGlow + tightHalo) * uSunStrength;
        col += uSunColor * disc * uSunStrength;
        col = mix(col, uGround, smoothstep(0.0, -0.25, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(200, 28, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'sky-dome';

  const setTimeOfDay = (mode: TimeOfDay) => {
    const p = SKY[mode];
    mat.uniforms.uZenith.value.setHex(p.zenith);
    mat.uniforms.uHorizon.value.setHex(p.horizon);
    mat.uniforms.uGround.value.setHex(p.horizon);
    mat.uniforms.uSunDir.value.copy(SUN_DIR[mode]);
    mat.uniforms.uSunColor.value.setHex(p.sunColor);
    mat.uniforms.uSunHalo.value.setHex(p.sunHalo);
    mat.uniforms.uSunStrength.value = mode === 'golden' ? 1.08 : mode === 'day' ? 0.62 : 0.48;
    mat.uniforms.uDiscPower.value = mode === 'golden' ? 320.0 : mode === 'day' ? 650.0 : 950.0;
  };

  return {
    mesh,
    setTimeOfDay,
    setNightMode(night: boolean) {
      setTimeOfDay(night ? 'night' : 'day');
    },
    follow(camera: THREE.Camera) {
      mesh.position.copy(camera.position);
    },
  };
}

export interface ProceduralEnvironment {
  getTexture: (mode: TimeOfDay) => THREE.Texture;
  dispose: () => void;
}

// Pre-bakes 3 lightweight PMREM environment maps once at startup (0 per-frame passes)
// so car paint, chrome, steel rolling shutters, rims, glass & riveted poles show real reflections.
export function createProceduralEnvironment(renderer: THREE.WebGLRenderer): ProceduralEnvironment {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const groundBounce: Record<TimeOfDay, number> = {
    golden: 0x4a4238,
    day: 0x555b52,
    night: 0x161d2c,
  };
  const panelColors: Record<TimeOfDay, [number, number, number, number]> = {
    golden: [0xffd090, 0xf7b26d, 0x9ec0e6, 0xffe2ad],
    day: [0xfff6e0, 0xd8ecff, 0xebe6db, 0xcce3ff],
    night: [0xffb75e, 0x6ea8ff, 0xffd085, 0x466ea8],
  };
  const panelStrength: Record<TimeOfDay, number> = {
    golden: 2.2,
    day: 1.8,
    night: 1.6,
  };

  const bakeMode = (mode: TimeOfDay): THREE.WebGLRenderTarget => {
    const envScene = new THREE.Scene();
    const p = SKY[mode];

    const skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color(p.zenith) },
        uHorizon: { value: new THREE.Color(p.horizon) },
        uGround: { value: new THREE.Color(groundBounce[mode]) },
        uSunDir: { value: SUN_DIR[mode].clone() },
        uSunColor: { value: new THREE.Color(p.sunColor) },
        uSunHalo: { value: new THREE.Color(p.sunHalo) },
        uSunStrength: { value: mode === 'golden' ? 2.4 : mode === 'day' ? 1.8 : 0.9 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSunHalo;
        uniform float uSunStrength;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.6));
          float sunCos = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunHalo * pow(sunCos, 10.0) * 0.65 * uSunStrength;
          col += uSunColor * pow(sunCos, 120.0) * 2.2 * uSunStrength;
          col = mix(col, uGround, smoothstep(0.02, -0.25, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(20, 20, 12), skyMat);
    envScene.add(sphere);

    // 4 horizon bounce panels simulating sunlit facades / neon shopfronts
    const panelGeo = new THREE.PlaneGeometry(14, 5.5);
    const cols = panelColors[mode];
    const mats: THREE.MeshBasicMaterial[] = [];
    const dirs: Array<[number, number, number, number]> = [
      [0, 1.8, 12, Math.PI],
      [0, 1.8, -12, 0],
      [12, 2.2, 0, -Math.PI / 2],
      [-12, 2.2, 0, Math.PI / 2],
    ];
    dirs.forEach(([px, py, pz, ry], i) => {
      const m = new THREE.MeshBasicMaterial({
        color: new THREE.Color(cols[i]).multiplyScalar(panelStrength[mode]),
        side: THREE.DoubleSide,
      });
      mats.push(m);
      const panel = new THREE.Mesh(panelGeo, m);
      panel.position.set(px, py, pz);
      panel.rotation.y = ry;
      envScene.add(panel);
    });

    const rt = pmrem.fromScene(envScene, 0.03);
    skyMat.dispose();
    sphere.geometry.dispose();
    panelGeo.dispose();
    mats.forEach((m) => m.dispose());
    return rt;
  };

  const targets: Record<TimeOfDay, THREE.WebGLRenderTarget> = {
    golden: bakeMode('golden'),
    day: bakeMode('day'),
    night: bakeMode('night'),
  };
  pmrem.dispose();

  return {
    getTexture(mode: TimeOfDay) {
      return targets[mode].texture;
    },
    dispose() {
      targets.golden.dispose();
      targets.day.dispose();
      targets.night.dispose();
    },
  };
}

