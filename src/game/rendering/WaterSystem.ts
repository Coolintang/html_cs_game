import * as THREE from 'three';

const WATER_VERT = `
uniform float uTime;
uniform float uQuality;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vWaveH;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float t = uTime;

  // Dual-axis Gerstner-inspired swells (gentle near coast, fuller offshore)
  float w1 = sin(wp.x * 0.065 + t * 1.15) * cos(wp.z * 0.052 - t * 0.85) * 0.34;
  float w2 = sin((wp.x * 0.14 - wp.z * 0.11) + t * 1.75) * 0.16;
  float w3 = cos(wp.z * 0.22 + t * 2.15) * 0.08 * step(0.5, uQuality);
  float h = (w1 + w2 + w3);

  wp.y += h;
  vWaveH = h;
  vWorldPos = wp.xyz;

  // Analytical surface normal from wave slopes
  float dHx = cos(wp.x * 0.065 + t * 1.15) * 0.065 * cos(wp.z * 0.052 - t * 0.85) * 0.34
            + cos((wp.x * 0.14 - wp.z * 0.11) + t * 1.75) * 0.14 * 0.16;
  float dHz = -sin(wp.x * 0.065 + t * 1.15) * sin(wp.z * 0.052 - t * 0.85) * 0.052 * 0.34
            - cos((wp.x * 0.14 - wp.z * 0.11) + t * 1.75) * 0.11 * 0.16;
  vNormal = normalize(vec3(-dHx, 1.0, -dHz));

  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = `
precision highp float;
uniform float uTime;
uniform float uQuality;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uShallowCol;
uniform vec3 uDeepCol;
uniform vec3 uSkyCol;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform float uShoreLine;
uniform float uShoreAxis; // 0 = shore along +Z / -Z boundary, 1 = shore along +X boundary
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vWaveH;

float hash2(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec2 p = vWorldPos.xz;

  // Multi-layer animated normal perturbation (micro sea chop)
  float r1 = vnoise(p * 0.38 + vec2(uTime * 0.55, uTime * 0.32));
  float r2 = vnoise(p * 0.92 - vec2(uTime * 0.42, -uTime * 0.65));
  float r3 = uQuality > 1.5 ? vnoise(p * 2.1 + vec2(-uTime * 0.85, uTime * 0.48)) : 0.5;
  vec3 rippleN = normalize(vec3((r1 - 0.5) * 0.24 + (r2 - 0.5) * 0.16, 1.0, (r2 - 0.5) * 0.22 + (r3 - 0.5) * 0.14));
  vec3 N = normalize(mix(vNormal, rippleN, 0.55));

  // Depth gradient from shallow sunlit coastal turquoise to deep marine sapphire
  float shoreDist = uShoreAxis > 0.5
    ? max(0.0, vWorldPos.x - uShoreLine)
    : max(0.0, abs(vWorldPos.z) - uShoreLine);
  float depthT = smoothstep(0.0, 48.0, shoreDist);
  vec3 waterCol = mix(uShallowCol, uDeepCol, depthT);

  // Subtle subsurface turquoise glow on backlit wave crests
  float crest = smoothstep(0.05, 0.42, vWaveH + r1 * 0.18);
  waterCol += vec3(0.08, 0.24, 0.22) * crest * (1.0 - depthT * 0.65);

  // Physically based Schlick Fresnel sky reflection
  float NdotV = max(dot(N, V), 0.0);
  float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);
  vec3 col = mix(waterCol, uSkyCol, clamp(fresnel * 0.85, 0.0, 0.88));

  // Crisp Ghibli-film solar glitter path across water ripples
  vec3 H = normalize(uSunDir + V);
  float specTight = pow(max(dot(N, H), 0.0), 220.0);
  float specBroad = pow(max(dot(N, H), 0.0), 28.0);
  col += uSunCol * (specTight * 2.8 + specBroad * 0.26);

  // Animated coastal shoreline surf & whitecap foam
  float foamWave = sin(shoreDist * 0.85 - uTime * 2.4 + r1 * 3.2) * 0.5 + 0.5;
  float shoreFoam = (1.0 - smoothstep(0.0, 8.5, shoreDist)) * smoothstep(0.32, 0.78, foamWave + r2 * 0.35);
  float capFoam = smoothstep(0.36, 0.58, vWaveH + r2 * 0.26) * 0.35;
  col = mix(col, vec3(0.95, 0.97, 0.98), clamp(shoreFoam * 0.82 + capFoam, 0.0, 0.9));

  // Horizon exponential fog match so ocean merges seamlessly into atmospheric sky
  float dist = length(cameraPosition - vWorldPos);
  float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  col = mix(col, uFogCol, clamp(fogF, 0.0, 1.0));

  gl_FragColor = vec4(col, 0.96);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface SaltlineWaterSurface {
  mesh: THREE.Mesh;
  geometry: THREE.PlaneGeometry;
  material: THREE.ShaderMaterial;
}

/**
 * Creates a coastal painterly Fresnel sea surface for Saltline's surrounding bay.
 */
export function createSaltlineCoastalSea(opts: {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  sunDir: THREE.Vector3;
  sunColor: number;
  shallowColor: number;
  deepColor: number;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  shoreLine: number;
  shoreAxis?: 'z' | 'x';
}): SaltlineWaterSurface {
  const geometry = new THREE.PlaneGeometry(opts.width, opts.depth, 56, 40);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    name: 'saltline-coastal-sea',
    transparent: true,
    depthWrite: true,
    toneMapped: true,
    uniforms: {
      uTime: { value: 0 },
      uQuality: { value: 2 },
      uSunDir: { value: opts.sunDir.clone().normalize() },
      uSunCol: { value: new THREE.Color(opts.sunColor) },
      uShallowCol: { value: new THREE.Color(opts.shallowColor) },
      uDeepCol: { value: new THREE.Color(opts.deepColor) },
      uSkyCol: { value: new THREE.Color(opts.skyColor) },
      uFogCol: { value: new THREE.Color(opts.fogColor) },
      uFogDensity: { value: opts.fogDensity * 0.88 },
      uShoreLine: { value: opts.shoreLine },
      uShoreAxis: { value: opts.shoreAxis === 'x' ? 1.0 : 0.0 },
    },
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(opts.x, opts.y, opts.z);
  mesh.name = 'saltline_coastal_sea';
  mesh.userData = { anim: 'saltlineWater', renderCategory: 'water' };
  return { mesh, geometry, material };
}
