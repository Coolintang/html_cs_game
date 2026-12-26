import * as THREE from 'three';

/** Exact Jimao (Berth 04) low-angle eastern sunrise direction (~13 deg elevation over the sea) */
export const BERTH4_SUN_DIR = new THREE.Vector3(0.916, 0.225, 0.331).normalize();
export const BERTH4_SUN_COLOR = new THREE.Color(1.0, 0.72, 0.42);
export const BERTH4_ZENITH = new THREE.Color(0.055, 0.085, 0.13);
export const BERTH4_HORIZON = new THREE.Color(0.95, 0.55, 0.28);
export const BERTH4_HORIZON_AWAY = new THREE.Color(0.16, 0.22, 0.30);
export const BERTH4_FOG = new THREE.Color(0.36, 0.41, 0.47);

/** Desaturated, rain-weathered industrial harbor palette directly matching Jimao Berth 04 */
export const BERTH4_PALETTE = {
  paintRed: 0x7d2219,
  paintBlue: 0x1f3e66,
  paintGreen: 0x2c5944,
  paintTeal: 0x1f5d63,
  paintYellow: 0xb98a1c,
  paintOrange: 0xb3511a,
  paintWhite: 0xb0b5b8,
  paintGrey: 0x525860,
  steelDark: 0x2a313a,
  steelWorn: 0x626c76,
  steelGalv: 0x7f8a94,
  rust: 0x6b3a24,
  concrete: 0x5c6166,
  hullDark: 0x161d24,
  hullRed: 0x621e17,
  amberSignal: 0xffb347,
  beaconRed: 0xe63529,
};

function createNoiseDataTexture(): THREE.DataTexture {
  const data = new Uint8Array(256 * 256 * 4);
  let seed = 2654435769;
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

const SKY_NOISE_GLSL = `
uniform sampler2D tNoise;
float n2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture2D(tNoise, (i + f + 0.5) / 256.0).r;
}
float fbm5(vec2 p){
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++){
    s += a * n2(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3;
    a *= 0.5;
  }
  return s / 0.96875;
}
float fbm3(vec2 p){
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++){
    s += a * n2(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3;
    a *= 0.5;
  }
  return s / 0.875;
}
`;

const SKY_HORIZON_GLSL = `
uniform vec3 uSunDir, uZen, uHor, uHorAway, uSunCol;
float skyToSun(vec3 d){
  return clamp(dot(normalize(d.xz + vec2(1e-5)), normalize(uSunDir.xz)) * 0.5 + 0.5, 0.0, 1.0);
}
vec3 horizonColor(vec3 d){
  float ts = skyToSun(d);
  vec3 c = mix(uHorAway, uHorAway * 1.25 + vec3(0.05, 0.03, 0.02), smoothstep(0.2, 0.75, ts));
  c = mix(c, uHor * vec3(1.9, 1.55, 1.2), pow(ts, 6.0));
  c = mix(c, vec3(1.0, 0.60, 0.24) * 3.0, pow(ts, 34.0));
  return c;
}
`;

const BERTH4_SKY_VERT = `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}
`;

const BERTH4_SKY_FRAG = `
precision highp float;
varying vec3 vDir;
uniform float uTime, uEnv, uFlash;
uniform vec3 uFlashDir;
${SKY_NOISE_GLSL}
${SKY_HORIZON_GLSL}
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  float mu = dot(d, uSunDir);
  float s = max(mu, 0.0);
  float ts = skyToSun(d);

  // Clear dawn sky behind / below the storm cloud deck
  vec3 hc = horizonColor(d);
  vec3 midC = mix(vec3(0.15, 0.24, 0.36), vec3(0.72, 0.50, 0.34), pow(ts, 3.0));
  vec3 clearC = mix(hc, midC, smoothstep(0.0, 0.17, h));
  clearC = mix(clearC, vec3(0.085, 0.145, 0.24), smoothstep(0.10, 0.5, h));

  // Mie aureole around the low eastern sun
  clearC += uSunCol * vec3(1.0, 0.86, 0.68) * (
    pow(s, 8.0) * 0.14 + pow(s, 64.0) * 0.55 + pow(s, 600.0) * 2.2 + pow(s, 4000.0) * 10.0
  );

  // Heavy moving storm cloud deck with burning eastern gap
  vec2 cuv = d.xz / (h + 0.10) * vec2(0.62, 0.95);
  vec2 wind = vec2(-0.012, 0.004) * uTime;
  vec2 q = cuv + wind;
  float warp = fbm3(q * 0.45 + 7.1);
  vec2 qq = q + (warp - 0.5) * 1.3;
  float dens = fbm5(qq);
  float ridg = 1.0 - abs(2.0 * fbm3(qq * 3.1 + 5.0) - 1.0);
  dens = dens * 0.86 + (ridg - 0.6) * 0.16 * smoothstep(0.03, 0.25, h);
  float big = n2(q * 0.19 + 3.7);
  float body = dens * 0.74 + big * 0.36;
  float cov = smoothstep(0.31, 0.50, body);

  float edge = mix(0.030, 0.285, pow(ts, 1.7));
  float rag = (n2(q * 0.9 + 11.0) - 0.5) * 0.16 + (dens - 0.5) * 0.10;
  float deck = smoothstep(edge - 0.035, edge + 0.11, h + rag * (0.35 + ts));
  cov *= deck;

  float hole = smoothstep(0.972, 0.9985, mu + (dens - 0.5) * 0.012);
  cov *= 1.0 - 0.93 * hole;

  float scud = smoothstep(0.55, 0.85, fbm3(q * vec2(0.55, 1.9) + 31.0)) * (1.0 - deck) * smoothstep(0.02, 0.10, h) * 0.55 * (1.0 - 0.8 * hole);

  // Self-shadowing & warm amber undersides raking from the eastern sunrise gap
  vec2 sd = normalize(uSunDir.xz);
  float densS = fbm5(qq + sd * 0.22);
  float relief = clamp((dens - densS) * 4.5 + 0.5, 0.0, 1.0);
  float thick = smoothstep(0.40, 0.72, body);
  vec3 cool = mix(vec3(0.155, 0.195, 0.255), vec3(0.030, 0.042, 0.064), thick);
  cool *= 0.55 + 0.9 * relief * relief;
  cool += vec3(0.07, 0.10, 0.15) * pow(1.0 - thick, 3.0);

  float nearSun = pow(ts, 5.0) * exp(-max(h - edge, 0.0) * 4.5) * 0.9 + pow(s, 7.0) * 0.9;
  vec3 warm = (uHor * vec3(1.30, 0.66, 0.40)) * nearSun * (0.05 + 2.2 * relief * relief * relief) * 1.15;
  float rim = cov * (1.0 - cov) * 4.0;
  warm += uSunCol * rim * pow(ts, 4.0) * (0.5 + 1.6 * pow(s, 6.0)) * (1.0 - 0.85 * hole);
  vec3 cloudC = cool + warm;

  // Occasional distant sheet lightning inside storm deck
  float fl = uFlash * pow(max(dot(d, uFlashDir), 0.0), 5.0);
  cloudC += vec3(0.55, 0.68, 1.0) * fl * (0.4 + 2.2 * dens * dens);

  cloudC = mix(cloudC, hc * 0.55 + cloudC * 0.45, exp(-h * 11.0));
  vec3 col = mix(clearC, cloudC, cov * 0.985);
  vec3 scudC = mix(vec3(0.10, 0.11, 0.14), uHor * 1.5, pow(ts, 3.0)) + uSunCol * pow(s, 24.0) * 2.0;
  col = mix(col, scudC, scud);

  float veil = (1.0 - cov * 0.92) * (1.0 - scud * 0.7);
  float disk = smoothstep(0.99975, 0.99993, mu);
  col += vec3(1.0, 0.82, 0.54) * disk * 26.0 * veil * (1.0 - uEnv);

  if (d.y < 0.0) {
    float t = clamp(-d.y * 5.0, 0.0, 1.0);
    vec3 low = mix(uHorAway * 0.42, vec3(0.060, 0.064, 0.070), uEnv);
    low += uHor * 0.55 * pow(ts, 6.0) * exp(d.y * 7.0);
    col = mix(hc + uSunCol * pow(s, 48.0) * 1.2, low, smoothstep(0.0, 1.0, t));
  }

  // Clamp high HDR spikes for PMREM stability
  col = mix(col, min(col, vec3(4.5)), uEnv);
  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createBerth4Sky(): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  geometry: THREE.BoxGeometry;
  noiseTex: THREE.DataTexture;
} {
  const noiseTex = createNoiseDataTexture();
  const material = new THREE.ShaderMaterial({
    name: 'berth4-storm-sky',
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    toneMapped: true,
    uniforms: {
      tNoise: { value: noiseTex },
      uTime: { value: 0 },
      uEnv: { value: 0 },
      uFlash: { value: 0 },
      uFlashDir: { value: new THREE.Vector3(-0.5, 0.5, -0.7).normalize() },
      uSunDir: { value: BERTH4_SUN_DIR.clone() },
      uZen: { value: BERTH4_ZENITH.clone() },
      uHor: { value: BERTH4_HORIZON.clone() },
      uHorAway: { value: BERTH4_HORIZON_AWAY.clone() },
      uSunCol: { value: BERTH4_SUN_COLOR.clone() },
    },
    vertexShader: BERTH4_SKY_VERT,
    fragmentShader: BERTH4_SKY_FRAG,
  });
  const geometry = new THREE.BoxGeometry(2, 2, 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'berth4_sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.userData = { anim: 'berth4Sky', nextFlash: 14 };
  return { mesh, material, geometry, noiseTex };
}

/** Bakes a stormy-dawn PMREM cubemap from the exact Berth 04 sky shader so wet metal & puddles reflect orange dawn + dark clouds */
export function buildBerth4PmremEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const sky = createBerth4Sky();
  // Disable toneMapping inside PMREM capture so raw linear HDR light values bake accurately
  sky.material.toneMapped = false;
  sky.material.uniforms.uEnv.value = 1.0;
  sky.material.fragmentShader = BERTH4_SKY_FRAG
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

/** Animated choppy harbor ocean on the east side of Berth 04 with shoreline foam & golden sunrise glitter */
export function createBerth4Sea(
  quayX: number,
  shipX: number,
  shipZ: number
): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  geometry: THREE.PlaneGeometry;
} {
  const geometry = new THREE.PlaneGeometry(360, 560, 72, 96);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    name: 'berth4-sea',
    fog: false,
    toneMapped: true,
    uniforms: {
      uTime: { value: 0 },
      uQuayX: { value: quayX },
      uShipPos: { value: new THREE.Vector2(shipX, shipZ) },
      uSunDir: { value: BERTH4_SUN_DIR.clone() },
      uSunCol: { value: BERTH4_SUN_COLOR.clone() },
      uHor: { value: BERTH4_HORIZON.clone() },
      uHorAway: { value: BERTH4_HORIZON_AWAY.clone() },
      uZen: { value: BERTH4_ZENITH.clone() },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uQuayX;
      varying vec3 vWorld;
      varying float vWaveH;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float amp = 1.0 - smoothstep(40.0, 230.0, length(wp.xz - vec2(uQuayX, 0.0)));
        float w1 = sin(dot(wp.xz, vec2(-0.56, 0.24)) - uTime * 2.1) * 0.11;
        float w2 = sin(dot(wp.xz, vec2(-0.82, -0.72)) - uTime * 2.7) * 0.065;
        float w3 = sin(dot(wp.xz, vec2(-1.45, 0.22)) - uTime * 3.4) * 0.035;
        float h = (w1 + w2 + w3) * amp;
        wp.y += h;
        vWorld = wp.xyz;
        vWaveH = h;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      uniform float uQuayX;
      uniform vec2 uShipPos;
      uniform vec3 uSunDir, uSunCol, uHor, uHorAway, uZen;
      varying vec3 vWorld;
      varying float vWaveH;

      float hash21(vec2 p){
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main(){
        vec2 xz = vWorld.xz;
        vec3 toEye = cameraPosition - vWorld;
        float dist = length(toEye);
        vec3 V = toEye / max(dist, 1e-4);

        // Multi-scale wave slopes for authentic dark sea ripple normal
        float nearF = 1.0 - smoothstep(25.0, 160.0, dist);
        vec2 slope = vec2(0.0);
        slope += vec2(-0.56, 0.24) * cos(dot(xz, vec2(-0.56, 0.24)) - uTime * 2.1) * 0.14;
        slope += vec2(-0.82, -0.72) * cos(dot(xz, vec2(-0.82, -0.72)) - uTime * 2.7) * 0.10;
        slope += vec2(-1.45, 0.22) * cos(dot(xz, vec2(-1.45, 0.22)) - uTime * 3.4) * 0.07 * nearF;

        float nA = vnoise(xz * 0.35 + uTime * vec2(-0.22, 0.11));
        float nB = vnoise(xz * 1.15 + uTime * vec2(0.31, -0.27));
        float nC = vnoise(xz * 0.07 + uTime * vec2(-0.04, 0.02));
        slope += (vec2(nA - 0.5, nB - 0.5) * 0.26) * (0.45 + 0.55 * nearF);
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

        // Shoreline & hull contact foam (quay wall + moored cargo ship)
        float dq = xz.x - uQuayX;
        vec2 hq = abs(xz - uShipPos) - vec2(5.5, 31.0);
        float dh = length(max(hq, 0.0)) + min(max(hq.x, hq.y), 0.0) - 2.5;
        float de = min(dq, dh);
        float foamBand = 1.0 - smoothstep(0.0, 0.6 + nA * 2.6, de);
        float foam = clamp(foamBand * smoothstep(0.36, 0.68, nB * 0.6 + nA * 0.4 + foamBand * 0.25), 0.0, 1.0) * step(-0.5, de);

        // Fresnel sky reflection + dark emerald-navy deep harbor body
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.03 + 0.97 * pow(1.0 - ndv, 4.4);
        vec3 R = reflect(-V, N);
        float ts = clamp(dot(normalize(R.xz + vec2(1e-5)), normalize(uSunDir.xz)) * 0.5 + 0.5, 0.0, 1.0);
        vec3 skyRefl = mix(uHorAway * 0.9, uHor * 1.35, pow(ts, 4.5));
        skyRefl = mix(skyRefl, uZen * 1.4, smoothstep(0.02, 0.42, max(R.y, 0.0)));

        // Wind cat's-paw patches + emerald deep sea albedo
        float gust = smoothstep(0.35, 0.68, nC);
        vec3 waterBody = vec3(0.008, 0.024, 0.030) * mix(1.0, 0.65, gust);
        waterBody = mix(waterBody, vec3(0.45, 0.48, 0.47), foam * 0.65);

        // Blazing sunrise specular glitter path across choppy swells
        vec3 H = normalize(uSunDir + V);
        float ndh = max(dot(N, H), 0.0);
        float specTight = pow(ndh, mix(180.0, 52.0, gust)) * 4.2;
        float specBroad = pow(ndh, 18.0) * 0.45;
        float az = max(dot(normalize((-V).xz + vec2(1e-5)), normalize(uSunDir.xz)), 0.0);
        vec3 glitter = uSunCol * (specTight + specBroad) * mix(0.25, 1.0, az * az) * (1.0 - foam * 0.8);

        // Ambient occlusion darkening close to quay drop wall & ship hull
        float occ = mix(0.38, 1.0, smoothstep(0.0, 8.0, de));
        vec3 col = mix(waterBody, skyRefl * occ, fresnel * (1.0 - foam * 0.72)) + glitter * occ;

        // Blend cleanly into eastern golden / western slate horizon haze
        vec3 rd = normalize(vWorld - cameraPosition);
        float toSun = pow(max(dot(normalize(rd.xz + vec2(1e-5)), normalize(uSunDir.xz)), 0.0), 3.0);
        vec3 hz = mix(uHorAway * 0.88, uHor * 1.15, toSun);
        col = mix(col, hz, smoothstep(75.0, 290.0, dist) * 0.88);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(quayX + 178, -1.65, 0);
  mesh.name = 'berth4_sea';
  mesh.userData = { anim: 'berth4Sea' };
  return { mesh, material, geometry };
}

/**
 * Rain-slicked wet port asphalt & concrete quay apron with procedural organic puddles,
 * animated raindrop ripple rings, and Fresnel golden-dawn sky reflection!
 */
export function createBerth4WetGroundMaterial(
  baseMap: THREE.Texture,
  quayX: number
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: baseMap,
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.08,
    envMapIntensity: 1.55,
  });

  const uniforms = {
    uTime: { value: 0 },
    uQuayX: { value: quayX },
    uSunDir: { value: BERTH4_SUN_DIR.clone() },
    uSunCol: { value: BERTH4_SUN_COLOR.clone() },
    uHor: { value: BERTH4_HORIZON.clone() },
    uHorAway: { value: BERTH4_HORIZON_AWAY.clone() },
  };
  mat.userData.wetUniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      `varying vec3 vWetWorld;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n  vWetWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uQuayX;
        uniform vec3 uSunDir, uSunCol, uHor, uHorAway;
        varying vec3 vWetWorld;
        float wHash(vec2 p){
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }
        float wNoise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x),
            mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float wFbm(vec2 p){
          float s = 0.0, a = 0.5;
          for(int i=0;i<3;i++){ s += a * wNoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 9.7; a *= 0.5; }
          return s / 0.875;
        }
        vec2 wRipple(vec2 xz, float t, float sc){
          vec2 p = xz * sc;
          vec2 id = floor(p);
          vec2 f = fract(p) - 0.5;
          float h1 = wHash(id + 13.7);
          float h2 = wHash(id * 1.7 + 4.3);
          float cyc = fract(t * (0.9 + 0.5 * h1) + h2 * 10.0);
          vec2 c = (vec2(h1, h2) - 0.5) * 0.42;
          vec2 d = f - c;
          float r = length(d);
          float ringR = cyc * 0.46;
          float band = exp(-pow((r - ringR) * 28.0, 2.0)) * (1.0 - cyc) * step(0.28, h1);
          return (d / max(r, 1e-3)) * band * sin((r - ringR) * 52.0);
        }
        float gPuddleMask;
        float gSoakMask;
        vec2 gWetSlope;
        `
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 wxz = vWetWorld.xz;
          float nLarge = wFbm(wxz * 0.055 + vec2(3.2, -1.7));
          float nMed = wFbm(wxz * 0.21 + vec2(-5.4, 2.8));
          float grain = wNoise(wxz * 4.5);
          // Continuous rain wetness: standing mirror puddles -> soaked dark rim -> damp asphalt
          float depth = nLarge * 0.72 + nMed * 0.28 - 0.48 + (grain - 0.5) * 0.05;
          gPuddleMask = smoothstep(0.0, 0.055, depth);
          gSoakMask = smoothstep(-0.14, 0.01, depth);
          // Darken soaked concrete/asphalt naturally while preserving painted markings
          diffuseColor.rgb *= mix(0.84, 0.56, gSoakMask * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.48 + vec3(0.006, 0.010, 0.014), gPuddleMask * 0.85);
          // Animated raindrop ripple slope inside puddles
          float dist = length(cameraPosition - vWetWorld);
          float ripFade = 1.0 - smoothstep(10.0, 42.0, dist);
          vec2 rip = (wRipple(wxz, uTime, 0.85) + wRipple(wxz.yx + 7.1, uTime * 1.13, 1.35) * 0.75) * ripFade * gPuddleMask;
          vec2 grainSlope = (vec2(grain, wNoise(wxz * 4.5 + 11.3)) - 0.5) * 0.24 * (1.0 - gPuddleMask * 0.92);
          gWetSlope = rip * 0.16 + grainSlope;
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = mix(mix(0.68, 0.28, gSoakMask), 0.055, gPuddleMask);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(normal + mat3(viewMatrix) * vec3(-gWetSlope.x, 0.0, -gWetSlope.y));`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          // Grazing Fresnel dawn sky & golden sun reflection on rain-slicked tarmac and puddles
          vec3 wV = normalize(cameraPosition - vWetWorld);
          vec3 wN = normalize(vec3(-gWetSlope.x, 1.0, -gWetSlope.y));
          float fres = pow(1.0 - clamp(dot(wN, wV), 0.0, 1.0), 4.0);
          vec3 wR = reflect(-wV, wN);
          float ts = clamp(dot(normalize(wR.xz + vec2(1e-5)), normalize(uSunDir.xz)) * 0.5 + 0.5, 0.0, 1.0);
          vec3 puddleSky = mix(uHorAway * 0.45, uHor * 1.15, pow(ts, 4.5));
          float sunRefl = pow(max(dot(wR, uSunDir), 0.0), mix(18.0, 96.0, gPuddleMask));
          puddleSky += uSunCol * sunRefl * mix(0.35, 2.2, gPuddleMask);
          float reflWeight = (gPuddleMask * (0.28 + 0.68 * fres) + gSoakMask * (1.0 - gPuddleMask) * 0.22 * fres);
          reflectedLight.indirectSpecular += puddleSky * reflWeight * 0.72;
        }`
      );
  };
  mat.customProgramCacheKey = () => 'berth4-wet-apron-v1';
  return mat;
}

/** Instanced GPU slanted rain streaks with Mie forward-scattering golden sunrise glow + puddle crown splashes */
export function createBerth4RainSystem(quayX: number): {
  group: THREE.Group;
  rainUniforms: Record<string, THREE.IUniform>;
  splashUniforms: Record<string, THREE.IUniform>;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
} {
  const group = new THREE.Group();
  group.name = 'berth4_rain_system';

  const makeInstancedQuad = (count: number, seedBase: number) => {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), 3)
    );
    geo.setIndex([0, 1, 2, 2, 1, 3]);
    const seeds = new Float32Array(count * 4);
    let s = seedBase >>> 0;
    const rng = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < count * 4; i++) seeds[i] = rng();
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    geo.instanceCount = count;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10000);
    return geo;
  };

  const rainGeo = makeInstancedQuad(1800, 918273);
  const rainUniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uVel: { value: new THREE.Vector3(-2.4, -12.5, 1.0) },
    uBox: { value: new THREE.Vector3(34, 18, 34) },
    uSunDir: { value: BERTH4_SUN_DIR.clone() },
    uSunCol: { value: BERTH4_SUN_COLOR.clone().multiplyScalar(1.65) },
    uAmb: { value: new THREE.Color(0x526478).multiplyScalar(0.32) },
    uQuayX: { value: quayX },
  };

  const rainMat = new THREE.ShaderMaterial({
    uniforms: rainUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: `
      uniform float uTime, uQuayX;
      uniform vec3 uVel, uBox, uSunDir, uSunCol, uAmb;
      attribute vec4 aSeed;
      varying vec3 vCol;
      varying float vA;
      varying vec2 vUv;
      float wPhase(float c){
        float g = 0.72;
        return (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * c, 1.5));
      }
      void main(){
        vUv = position.xy;
        float sp = 0.82 + 0.36 * aSeed.w;
        vec3 vel = uVel * sp;
        vec3 p = aSeed.xyz * uBox + vel * uTime;
        p = mod(p - cameraPosition + 0.5 * uBox, uBox) - 0.5 * uBox + cameraPosition;
        float kill = p.y < (p.x > uQuayX ? -1.6 : 0.0) ? 1.0 : 0.0;
        vec3 dir = normalize(vel);
        vec3 toP = p - cameraPosition;
        float dist = length(toP);
        vec3 side = normalize(cross(dir, toP));
        float w = max(0.011, dist * 0.0022);
        float len = 0.42 + 0.24 * aSeed.w;
        vec3 wp = p + dir * (len * (position.y - 0.5)) + side * (w * position.x);
        float a = smoothstep(0.8, 2.8, dist) * (1.0 - smoothstep(0.34, 0.49, dist / uBox.x));
        float c = dot(toP / max(dist, 1e-3), uSunDir);
        vCol = uAmb + uSunCol * wPhase(c) * 0.9;
        vA = a * (0.34 + 0.28 * fract(aSeed.w * 13.3));
        gl_Position = kill > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vCol;
      varying float vA;
      varying vec2 vUv;
      void main(){
        float x = 1.0 - abs(vUv.x) * 2.0;
        float e = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.52, vUv.y);
        gl_FragColor = vec4(vCol, vA * x * e);
      }
    `,
  });

  const rainMesh = new THREE.Mesh(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.renderOrder = 80;
  group.add(rainMesh);

  // Ground raindrop crown splashes near player
  const splashGeo = makeInstancedQuad(420, 441921);
  const splashUniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uSunDir: { value: BERTH4_SUN_DIR.clone() },
    uSunCol: { value: BERTH4_SUN_COLOR.clone().multiplyScalar(1.2) },
    uAmb: { value: new THREE.Color(0x63788e).multiplyScalar(0.38) },
    uQuayX: { value: quayX },
  };

  const splashMat = new THREE.ShaderMaterial({
    uniforms: splashUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: `
      uniform float uTime, uQuayX;
      uniform vec3 uSunDir, uSunCol, uAmb;
      attribute vec4 aSeed;
      varying vec3 vCol;
      varying float vA;
      varying vec2 vUv;
      varying float vLife;
      vec2 sHash(vec2 p){
        vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.xx + q.yz) * q.zy);
      }
      void main(){
        vUv = position.xy;
        float period = 0.28 + 0.16 * aSeed.z;
        float tt = uTime / period + aSeed.w * 10.0;
        float cyc = floor(tt);
        float life = fract(tt);
        vec2 r = sHash(aSeed.xy * 91.7 + cyc * 0.371) - 0.5;
        vec2 snap = floor(cameraPosition.xz / 4.0) * 4.0;
        vec3 p = vec3(snap.x + r.x * 26.0, 0.0, snap.y + r.y * 26.0);
        float kill = p.x > uQuayX - 0.4 ? 1.0 : 0.0;
        float sz = mix(0.05, 0.095, aSeed.z);
        float wd = sz * (0.7 + 1.5 * life);
        float ht = sz * (0.4 + 1.3 * sin(life * 3.14159));
        vec3 toP = p - cameraPosition;
        float dist = length(toP);
        vec3 side = normalize(vec3(toP.z, 0.0, -toP.x));
        vec3 wp = p + side * (wd * position.x * 2.0) + vec3(0.0, ht * position.y + 0.015, 0.0);
        float c = max(dot(toP / max(dist, 1e-3), uSunDir), 0.0);
        vCol = uAmb * 1.4 + uSunCol * pow(c, 4.0) * 0.85;
        vA = (1.0 - life) * (1.0 - smoothstep(10.0, 15.0, dist));
        vLife = life;
        gl_Position = kill > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vCol;
      varying float vA;
      varying vec2 vUv;
      varying float vLife;
      void main(){
        float x = vUv.x * 2.0, y = vUv.y;
        float dome = smoothstep(1.0, 0.25, length(vec2(x * 1.15, y * 1.5)));
        float crown = dome * (0.35 + 0.65 * smoothstep(0.25, 0.75, length(vec2(x, y * 1.4))));
        float core = smoothstep(0.5, 0.0, length(vec2(x * 1.6, (y - 0.25) * 1.6))) * (1.0 - vLife);
        float a = clamp(crown * 0.5 + core * 0.75, 0.0, 1.0) * vA * 0.55;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vCol, a);
      }
    `,
  });

  const splashMesh = new THREE.Mesh(splashGeo, splashMat);
  splashMesh.frustumCulled = false;
  splashMesh.renderOrder = 79;
  group.add(splashMesh);

  group.userData = { anim: 'berth4Rain', rainUniforms, splashUniforms };

  return {
    group,
    rainUniforms,
    splashUniforms,
    geometries: [rainGeo, splashGeo],
    materials: [rainMat, splashMat],
  };
}

/** Gritty rain-streaked corrugated shipping container texture with stenciled ISO code */
export function createBerth4ContainerTexture(
  baseHex: string,
  codeText: string,
  seed: number,
  maxAniso: number
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  g.fillStyle = baseHex;
  g.fillRect(0, 0, 512, 256);

  // Vertical corrugated steel ribs (classic ISO shipping container profile)
  for (let x = 18; x < 494; x += 14) {
    g.fillStyle = 'rgba(255, 255, 255, 0.11)';
    g.fillRect(x, 18, 4, 220);
    g.fillStyle = 'rgba(0, 0, 0, 0.28)';
    g.fillRect(x + 6, 18, 5, 220);
    g.fillStyle = 'rgba(0, 0, 0, 0.12)';
    g.fillRect(x + 11, 18, 2, 220);
  }

  // Top & bottom structural header rails + corner casting reinforcement
  g.fillStyle = 'rgba(0, 0, 0, 0.24)';
  g.fillRect(0, 0, 512, 18);
  g.fillRect(0, 236, 512, 20);
  g.fillStyle = 'rgba(255, 255, 255, 0.08)';
  g.fillRect(0, 18, 512, 3);
  g.fillStyle = 'rgba(18, 22, 26, 0.55)';
  g.fillRect(0, 0, 18, 256);
  g.fillRect(494, 0, 18, 256);

  // Vertical rain-wash streaks & rust drips from top rail
  for (let i = 0; i < 42; i++) {
    const rx = 18 + rnd() * 476;
    const len = 36 + rnd() * 145;
    const w = 1.5 + rnd() * 4.5;
    const isRust = rnd() < 0.34;
    const grad = g.createLinearGradient(0, 16, 0, 16 + len);
    grad.addColorStop(0, isRust ? 'rgba(92, 42, 18, 0.42)' : 'rgba(10, 14, 18, 0.34)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.fillRect(rx, 16, w, len);
  }

  // Ground splash mud & wet lower band (0..0.5m equivalent)
  const mud = g.createLinearGradient(0, 196, 0, 256);
  mud.addColorStop(0, 'rgba(12, 15, 18, 0)');
  mud.addColorStop(1, 'rgba(10, 13, 16, 0.52)');
  g.fillStyle = mud;
  g.fillRect(0, 196, 512, 60);

  // Weathered white stenciled container serial code + hazard badge
  g.fillStyle = 'rgba(232, 228, 218, 0.72)';
  g.font = 'bold 19px monospace';
  g.fillText(codeText, 316, 52);
  g.font = 'bold 12px monospace';
  g.fillStyle = 'rgba(232, 228, 218, 0.48)';
  g.fillText('42G1 · MAX 32,500KG', 316, 70);

  // Subtle weathered company stripe on left side
  g.fillStyle = 'rgba(232, 228, 218, 0.18)';
  g.fillRect(36, 98, 128, 22);
  g.fillStyle = 'rgba(232, 228, 218, 0.62)';
  g.font = '900 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  g.fillText('盐线海运', 48, 116);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** See-through galvanized chain-link security fence texture for open harbor perimeters */
export function createChainlinkFenceTexture(maxAniso: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(148, 160, 170, 0.78)';
  g.lineWidth = 2.4;
  for (let i = -128; i <= 256; i += 16) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 128, 128);
    g.stroke();
    g.beginPath();
    g.moveTo(i, 128);
    g.lineTo(i + 128, 0);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Stenciled industrial Chinese harbor signage plate texture */
export function createHarborSignTexture(
  text: string,
  subtext: string,
  bgHex = '#1c232b',
  fgHex = '#e8e4da',
  accentHex = '#ffb347'
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = bgHex;
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = accentHex;
  g.fillRect(0, 0, 14, 128);
  g.fillRect(0, 118, 512, 10);
  g.strokeStyle = 'rgba(232, 228, 218, 0.25)';
  g.lineWidth = 3;
  g.strokeRect(4, 4, 504, 120);
  g.fillStyle = fgHex;
  g.font = '900 46px "PingFang SC", "Microsoft YaHei", sans-serif';
  g.textBaseline = 'middle';
  g.fillText(text, 34, 54);
  g.fillStyle = accentHex;
  g.font = '700 20px monospace';
  g.fillText(subtext, 36, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
