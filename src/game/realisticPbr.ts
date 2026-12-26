import * as THREE from 'three';
import type { MapId } from './types';

export type RealisticSurfaceKind =
  | 'ground_desert'
  | 'ground_harbor'
  | 'ground_courtyard'
  | 'plaster_stone'
  | 'concrete_weathered'
  | 'wood_crate'
  | 'corrugated_metal'
  | 'terracotta_roof'
  | 'foliage_organic';

export interface AtmosphericSkyPreset {
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  zenith: THREE.Color;
  horizon: THREE.Color;
  horizonAway: THREE.Color;
  cloudTint: THREE.Color;
  cloudShadow: THREE.Color;
  cloudCoverage: number;
  cloudSpeed: number;
  hazeStrength: number;
}

export const MAP_SKY_PRESETS: Record<Exclude<MapId, 'berth4'> | 'range', AtmosphericSkyPreset> = {
  // Salt Citadel: Luminous Japanese anime-film coastal summer sky (rich cobalt zenith, sunlit azure mid-sky, warm sea-mist horizon, cream cumulus towers)
  dust2: {
    sunDir: new THREE.Vector3(0.58, 0.58, 0.56).normalize(),
    sunColor: new THREE.Color(1.0, 0.93, 0.78),
    zenith: new THREE.Color(0.08, 0.34, 0.74),
    horizon: new THREE.Color(0.84, 0.90, 0.92),
    horizonAway: new THREE.Color(0.52, 0.76, 0.92),
    cloudTint: new THREE.Color(1.0, 0.98, 0.92),
    cloudShadow: new THREE.Color(0.46, 0.62, 0.80),
    cloudCoverage: 0.48,
    cloudSpeed: 0.0055,
    hazeStrength: 0.34,
  },
  // Copper Quay: Crisp coastal harbor daylight with towering trade-wind cumulus and marine breeze clarity
  warehouse: {
    sunDir: new THREE.Vector3(0.68, 0.50, 0.54).normalize(),
    sunColor: new THREE.Color(1.0, 0.92, 0.80),
    zenith: new THREE.Color(0.09, 0.32, 0.64),
    horizon: new THREE.Color(0.80, 0.87, 0.90),
    horizonAway: new THREE.Color(0.48, 0.70, 0.84),
    cloudTint: new THREE.Color(0.98, 0.96, 0.92),
    cloudShadow: new THREE.Color(0.40, 0.54, 0.68),
    cloudCoverage: 0.56,
    cloudSpeed: 0.0072,
    hazeStrength: 0.40,
  },
  // Ember Court: Painterly Shinkai/Ghibli golden-hour sunset (deep indigo zenith, luminous amber-coral horizon, rose-gold cloud rims)
  mirage: {
    sunDir: new THREE.Vector3(-0.76, 0.28, 0.58).normalize(),
    sunColor: new THREE.Color(1.0, 0.74, 0.44),
    zenith: new THREE.Color(0.11, 0.18, 0.40),
    horizon: new THREE.Color(0.98, 0.62, 0.36),
    horizonAway: new THREE.Color(0.42, 0.44, 0.64),
    cloudTint: new THREE.Color(1.0, 0.80, 0.58),
    cloudShadow: new THREE.Color(0.32, 0.28, 0.46),
    cloudCoverage: 0.52,
    cloudSpeed: 0.0052,
    hazeStrength: 0.46,
  },
  // Saltline Firing Range: Crisp late-afternoon sunlit coastal valley
  range: {
    sunDir: new THREE.Vector3(0.68, 0.44, -0.58).normalize(),
    sunColor: new THREE.Color(1.0, 0.90, 0.72),
    zenith: new THREE.Color(0.09, 0.31, 0.64),
    horizon: new THREE.Color(0.86, 0.82, 0.72),
    horizonAway: new THREE.Color(0.48, 0.68, 0.82),
    cloudTint: new THREE.Color(0.99, 0.95, 0.88),
    cloudShadow: new THREE.Color(0.42, 0.54, 0.68),
    cloudCoverage: 0.46,
    cloudSpeed: 0.0045,
    hazeStrength: 0.38,
  },
};

function createSkyNoiseTex(): THREE.DataTexture {
  const data = new Uint8Array(256 * 256 * 4);
  let seed = 1337918273;
  const rand = () => {
    seed ^= seed << 13;
    seed >>>= 0;
    seed ^= seed >>> 17;
    seed >>>= 0;
    seed ^= seed << 5;
    seed >>>= 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 256 * 256; i++) {
    data[i * 4] = Math.floor(rand() * 256);
    data[i * 4 + 1] = Math.floor(rand() * 256);
    data[i * 4 + 2] = Math.floor(rand() * 256);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, 256, 256, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const ATMOS_SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}
`;

const ATMOS_SKY_FRAG = `
precision highp float;
varying vec3 vDir;
uniform sampler2D tNoise;
uniform float uTime, uEnv, uCloudCov, uCloudSpeed, uHaze;
uniform vec3 uSunDir, uSunCol, uZen, uHor, uHorAway, uCloudTint, uCloudShadow;

float n2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture2D(tNoise, (i + f + 0.5) / 256.0).r;
}
float fbm5(vec2 p){
  float a = 0.5, s = 0.0;
  for(int i=0;i<5;i++){
    s += a * n2(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 13.7;
    a *= 0.5;
  }
  return s / 0.96875;
}
float fbm3(vec2 p){
  float a = 0.5, s = 0.0;
  for(int i=0;i<3;i++){
    s += a * n2(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 9.3;
    a *= 0.5;
  }
  return s / 0.875;
}

void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  float mu = dot(d, uSunDir);
  float s = max(mu, 0.0);
  float ts = clamp(dot(normalize(d.xz + vec2(1e-5)), normalize(uSunDir.xz)) * 0.5 + 0.5, 0.0, 1.0);

  // Physically inspired Rayleigh + Mie sky gradient
  vec3 horC = mix(uHorAway, uHor, pow(ts, 2.2));
  vec3 sky = mix(horC, uZen * vec3(.52,.74,.91), pow(h, 0.37));
  // Subtle aerial warm scattering band near horizon
  sky += uSunCol * (pow(s, 6.0) * 0.16 + pow(s, 48.0) * 0.42 + pow(s, 420.0) * 1.45) * (0.45 + 0.55 * exp(-h * 3.0));

  // Realistic multi-layered drifting FBM clouds with sunlit silver-gold rims
  vec2 cuv = d.xz / (h + 0.14) * 1.82;
  vec2 q = cuv + vec2(uCloudSpeed, -uCloudSpeed * 0.45) * uTime;
  float warp = fbm3(q * 0.42 + 4.1);
  vec2 qq = q + (warp - 0.5) * 1.1;
  float baseD = fbm5(qq);
  float detailD = fbm3(qq * 2.8 + 8.3);
  float cloudShape = baseD * 0.78 + detailD * 0.22;

  float thresh = mix(0.68, 0.34, uCloudCov);
  float cov = smoothstep(thresh - 0.01, thresh + 0.135, cloudShape) * smoothstep(0.015, 0.16, h);

  // Directional cloud self-shadowing relative to sun vector
  vec2 sd = normalize(uSunDir.xz + vec2(1e-5));
  float occSample = fbm5(qq + sd * 0.18);
  float lit = clamp((cloudShape - occSample) * 4.2 + 0.55, 0.0, 1.0);
  float thick = smoothstep(thresh, 0.85, cloudShape);
  vec3 cloudC = mix(uCloudShadow, uCloudTint, lit * (1.0 - thick * 0.35));
  // Sunlit forward-scattering cloud edge (silver/gold lining)
  float edge = cov * (1.0 - cov) * 4.0;
  cloudC += uSunCol * (edge * pow(s, 4.0) * 0.85 + pow(s, 14.0) * 0.45);
  // Blend distant clouds softly into horizon haze
  cloudC = mix(cloudC, horC, exp(-h * 9.5) * uHaze);

  vec3 col = mix(sky, cloudC * 1.34, cov * 0.95);

  // Crisp solar disk (excluded from PMREM capture to avoid bright fireflies)
  float sunMask = (1.0 - cov * 0.85) * (1.0 - uEnv);
  float disk = smoothstep(0.99945, 0.99985, mu);
  col += uSunCol * disk * 14.0 * sunMask;

  // Ground hemisphere reflection for smooth horizon & PMREM bounce
  if (d.y < 0.0) {
    float gT = smoothstep(0.0, 0.28, -d.y);
    vec3 groundBounce = mix(horC * 0.65, uCloudShadow * 0.48, uEnv * 0.5 + 0.35);
    col = mix(horC * 0.92, groundBounce, gT);
  }

  col = mix(col, min(col, vec3(3.6)), uEnv);
  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createRealisticAtmosphericSky(
  presetKey: keyof typeof MAP_SKY_PRESETS
): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  geometry: THREE.BoxGeometry;
  noiseTex: THREE.DataTexture;
} {
  const p = MAP_SKY_PRESETS[presetKey];
  const noiseTex = createSkyNoiseTex();
  const material = new THREE.ShaderMaterial({
    name: `realistic-sky-${presetKey}`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    toneMapped: true,
    uniforms: {
      tNoise: { value: noiseTex },
      uTime: { value: 0 },
      uEnv: { value: 0 },
      uSunDir: { value: p.sunDir.clone() },
      uSunCol: { value: p.sunColor.clone() },
      uZen: { value: p.zenith.clone() },
      uHor: { value: p.horizon.clone() },
      uHorAway: { value: p.horizonAway.clone() },
      uCloudTint: { value: p.cloudTint.clone() },
      uCloudShadow: { value: p.cloudShadow.clone() },
      uCloudCov: { value: p.cloudCoverage },
      uCloudSpeed: { value: p.cloudSpeed },
      uHaze: { value: p.hazeStrength },
    },
    vertexShader: ATMOS_SKY_VERT,
    fragmentShader: ATMOS_SKY_FRAG,
  });

  const geometry = new THREE.BoxGeometry(2, 2, 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `realistic_sky_${presetKey}`;
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.userData = { anim: 'atmosSky' };
  return { mesh, material, geometry, noiseTex };
}

/** Bakes a physically matched PMREM cubemap from any map's atmospheric sky shader */
export function buildAtmosphericPmremEnv(
  renderer: THREE.WebGLRenderer,
  presetKey: keyof typeof MAP_SKY_PRESETS
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const sky = createRealisticAtmosphericSky(presetKey);
  sky.material.toneMapped = false;
  sky.material.uniforms.uEnv.value = 1.0;
  sky.material.fragmentShader = ATMOS_SKY_FRAG
    .replace('#include <tonemapping_fragment>', '')
    .replace('#include <colorspace_fragment>', '');
  sky.material.needsUpdate = true;

  const envScene = new THREE.Scene();
  const box = new THREE.Mesh(sky.geometry, sky.material);
  box.frustumCulled = false;
  envScene.add(box);

  const rt = pmrem.fromScene(envScene, 0.0, 0.1, 100);
  sky.geometry.dispose();
  sky.material.dispose();
  sky.noiseTex.dispose();
  pmrem.dispose();
  return rt.texture;
}

/**
 * Injects resolution-independent world-space procedural PBR micro-relief, roughness variation,
 * subtle bump normal perturbation, and ground-contact ambient occlusion / weathering grime
 * into any MeshStandardMaterial. Eliminates blocky pixelation up close at ZERO extra RAM cost!
 */
export function enhanceRealisticPbr(
  mat: THREE.MeshStandardMaterial,
  kind: RealisticSurfaceKind
): THREE.MeshStandardMaterial {
  const cfg = (() => {
    switch (kind) {
      case 'ground_desert':
        return { scale: 2.2, fineScale: 11.5, bump: 0.24, grimeH: 0.0, grimeAmt: 0.0, roughSpread: 0.22, colorVar: 0.14, specFloor: 0.0 };
      case 'ground_harbor':
        return { scale: 1.8, fineScale: 13.0, bump: 0.22, grimeH: 0.0, grimeAmt: 0.0, roughSpread: 0.28, colorVar: 0.13, specFloor: 0.12 };
      case 'ground_courtyard':
        return { scale: 1.6, fineScale: 9.5, bump: 0.20, grimeH: 0.0, grimeAmt: 0.0, roughSpread: 0.24, colorVar: 0.12, specFloor: 0.06 };
      case 'plaster_stone':
        return { scale: 1.35, fineScale: 8.5, bump: 0.22, grimeH: 1.15, grimeAmt: 0.28, roughSpread: 0.18, colorVar: 0.11, specFloor: 0.0 };
      case 'concrete_weathered':
        return { scale: 1.5, fineScale: 10.5, bump: 0.25, grimeH: 1.25, grimeAmt: 0.34, roughSpread: 0.22, colorVar: 0.12, specFloor: 0.04 };
      case 'wood_crate':
        return { scale: 2.4, fineScale: 14.0, bump: 0.055, grimeH: 0.45, grimeAmt: 0.22, roughSpread: 0.16, colorVar: 0.10, specFloor: 0.0 };
      case 'corrugated_metal':
        return { scale: 1.9, fineScale: 12.0, bump: 0.14, grimeH: 0.75, grimeAmt: 0.26, roughSpread: 0.26, colorVar: 0.09, specFloor: 0.15 };
      case 'terracotta_roof':
        return { scale: 2.0, fineScale: 9.0, bump: 0.24, grimeH: 0.0, grimeAmt: 0.0, roughSpread: 0.18, colorVar: 0.13, specFloor: 0.0 };
      case 'foliage_organic':
        return { scale: 2.8, fineScale: 10.0, bump: 0.20, grimeH: 0.0, grimeAmt: 0.0, roughSpread: 0.14, colorVar: 0.16, specFloor: 0.0 };
    }
  })();

  // Metric paving across the full map. Preserve the atlas for macro colours,
  // paint and wear; fade the bevels when the stones become subpixel.
  const paving = kind === 'ground_desert' || kind === 'ground_courtyard';
  const pavingCode = paving ? `
    if (vRpWorld.y > -0.02 && vRpWorldN.y > .9) {
      vec2 scale = ${kind==='ground_desert'?'vec2(.67,.37)':'vec2(1.1,.62)'};
      vec2 tile = uvW / scale;
      float footprint = max(fwidth(tile.x),fwidth(tile.y));
      float mask = 1.0-smoothstep(.035,.21,footprint);
      tile.x += .5*mod(floor(tile.y),2.);
      tile += .018 * (vec2(f1,f2)-.5);
      vec2 center = fract(tile)-.5;
      vec2 edges = (.5-abs(center))*scale;
      float dist = min(edges.x,edges.y) - max(.022-max(edges.x,edges.y),0.)*.45;
      float block = rpHash(floor(tile));
      float chip = .004+.009*f1;
      float aa = min(.028, .19*footprint);
      float grout = 1.-smoothstep(chip-aa,chip+.014+aa,dist);
      float bevel = (1.-smoothstep(.009,.039,dist))*(1.-grout);
      gRpGrad = .24*gRpGrad + mask * bevel * .38 * sign(center) *
        (edges.x < edges.y ? vec2(1,0) : vec2(0,1));
      float grain = rpNoise(uvW*64.)-.5;
      diffuseColor.rgb *= vec3(.81,.772,.732) * (1.+mask*((block-.5)*.32-grout*.64+bevel*.14+grain*.21));
    }
  ` : kind==='ground_harbor' ? `
    vec2 joint = abs(fract(uvW*.44)-.5);
    diffuseColor.rgb *= .89+nearMask*(.25*(rpNoise(uvW*56.)-.5)-.31*(1.-smoothstep(.002,.009,min(joint.x,joint.y))));
    gRpGrad *= .36;
  ` : '';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `varying vec3 vRpWorld;\nvarying vec3 vRpWorldN;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 rpWp = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          rpWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        vRpWorld = rpWp.xyz;
        vec3 rpN = objectNormal;
        #ifdef USE_INSTANCING
          rpN = mat3(instanceMatrix) * rpN;
        #endif
        vRpWorldN = normalize(mat3(modelMatrix) * rpN);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRpWorld;
        varying vec3 vRpWorldN;
        float rpHash(vec2 p){
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }
        float rpNoise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(rpHash(i), rpHash(i + vec2(1.0, 0.0)), f.x),
            mix(rpHash(i + vec2(0.0, 1.0)), rpHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        vec2 rpTriUv(vec3 p, vec3 n){
          vec3 an = abs(n);
          if (an.y > an.x && an.y > an.z) return p.xz;
          if (an.x > an.z) return p.zy;
          return p.xy;
        }
        float gRpMacro;
        float gRpMicro;
        vec2 gRpGrad;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 uvW = rpTriUv(vRpWorld, vRpWorldN);
          float dCam = length(cameraPosition - vRpWorld);
          float nearMask = 1.0 - smoothstep(18.0, 62.0, dCam);

          float m1 = rpNoise(uvW * ${(cfg.scale * 0.45).toFixed(3)});
          float m2 = rpNoise(uvW * ${cfg.scale.toFixed(3)} + 5.7);
          float f1 = rpNoise(uvW * ${cfg.fineScale.toFixed(3)});
          float f2 = rpNoise(uvW * ${(cfg.fineScale * 2.1).toFixed(3)} + 11.3);
          gRpMacro = m1 * 0.62 + m2 * 0.38;
          gRpMicro = (f1 * 0.65 + f2 * 0.35) * nearMask + 0.5 * (1.0 - nearMask);

          // Procedural finite-difference normal perturbation for razor-sharp close-up relief
          float eps = 0.045;
          float fx = rpNoise((uvW + vec2(eps, 0.0)) * ${cfg.fineScale.toFixed(3)});
          float fy = rpNoise((uvW + vec2(0.0, eps)) * ${cfg.fineScale.toFixed(3)});
          gRpGrad = vec2(fx - f1, fy - f1) * ${(cfg.bump * 3.8).toFixed(3)} * nearMask;

          // Subtle physical albedo modulation (mineral grain, mortar wear, natural variance)
          float varAmt = ((gRpMacro - 0.5) * 1.15 + (gRpMicro - 0.5) * 0.85) * ${cfg.colorVar.toFixed(3)};
          diffuseColor.rgb *= (1.0 + varAmt);

          ${pavingCode}
          // Ground-contact ambient occlusion & moisture/dirt splash near y=0
          ${
            cfg.grimeAmt > 0
              ? `float baseAO = 1.0 - smoothstep(0.0, ${cfg.grimeH.toFixed(2)}, vRpWorld.y + (m1 - 0.5) * 0.35);
          diffuseColor.rgb *= mix(1.0, ${(1.0 - cfg.grimeAmt).toFixed(3)}, baseAO);`
              : ''
          }
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(
          roughnessFactor + (gRpMacro - 0.5) * ${cfg.roughSpread.toFixed(3)} + (gRpMicro - 0.5) * ${(cfg.roughSpread * 0.65).toFixed(3)} - ${cfg.specFloor.toFixed(3)} * smoothstep(0.58, 0.82, gRpMacro),
          0.14,
          0.98
        );`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 an = abs(vRpWorldN);
          vec3 wPerturb = an.y > an.x && an.y > an.z
            ? vec3(gRpGrad.x, 0.0, gRpGrad.y)
            : an.x > an.z
              ? vec3(0.0, gRpGrad.y, gRpGrad.x)
              : vec3(gRpGrad.x, gRpGrad.y, 0.0);
          normal = normalize(normal + mat3(viewMatrix) * wPerturb);
        }`
      );
  };
  mat.customProgramCacheKey = () => `realistic-pbr-${kind}-v1`;
  return mat;
}
