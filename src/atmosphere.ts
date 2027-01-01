import * as THREE from 'three';

// Shared atmosphere parameters (linear working space; OutputPass tone-maps later).
interface FogParams {
  strength: number;
  desat: number;
  heightFalloff: number;
  heightStrength: number;
}

const FOG_DAY: FogParams = { strength: 0.88, desat: 0.5, heightFalloff: 0.026, heightStrength: 0.35 };
const FOG_NIGHT: FogParams = { strength: 0.74, desat: 0.3, heightFalloff: 0.035, heightStrength: 0.3 };

// Aerial perspective inside Three's fog chunks: distance fog + height fog +
// distance desaturation, so far buildings fade toward the horizon sky color.
// Mode-specific tuning is compiled in; switching Siang/Malam recompiles materials.
export function installAtmosphereFog(scene: THREE.Scene) {
  let current: FogParams = FOG_DAY;

  const applyChunks = () => {
    const f = (n: number) => n.toFixed(4);
    THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
	varying float vFogDepth;
	varying float vFogWorldY;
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
#endif
`;
    THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying float vFogWorldY;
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
	float fogLuma = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	vec3 fogBase = mix( gl_FragColor.rgb, vec3( fogLuma ), fogFactor * ${f(current.desat)} );
	gl_FragColor.rgb = mix( fogBase, fogColor, fogFactor );
#endif
`;
  };

  applyChunks();

  return {
    setNightMode(night: boolean) {
      current = night ? FOG_NIGHT : FOG_DAY;
      applyChunks();
      scene.traverse((obj) => {
        const m = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!m) return;
        for (const mat of Array.isArray(m) ? m : [m]) {
          if ((mat as THREE.Material & { fog?: boolean }).fog) mat.needsUpdate = true;
        }
      });
    },
  };
}


export const SKY = {
  day: { zenith: 0x3f93dd, horizon: 0xcfe3f2 },
  night: { zenith: 0x070e22, horizon: 0x1d3158 },
};

// Gradient sky dome that follows the camera. Horizon color == fog color, so no seam.
export function createSkyDome() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color(SKY.day.zenith) },
      uHorizon: { value: new THREE.Color(SKY.day.horizon) },
      uGround: { value: new THREE.Color(SKY.day.horizon) },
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
      varying vec3 vDir;
      void main() {
        float h = normalize(vDir).y;
        vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55));
        col = mix(col, uGround, smoothstep(0.0, -0.25, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 12), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'sky-dome';

  return {
    mesh,
    setNightMode(night: boolean) {
      const p = night ? SKY.night : SKY.day;
      mat.uniforms.uZenith.value.setHex(p.zenith);
      mat.uniforms.uHorizon.value.setHex(p.horizon);
      mat.uniforms.uGround.value.setHex(p.horizon);
    },
    follow(camera: THREE.Camera) {
      mesh.position.copy(camera.position);
    },
  };
}

