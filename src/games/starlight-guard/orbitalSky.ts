import * as THREE from 'three';

// Periodic, seeded noise. Bake seven octaves once. R is turbulent density,
// G is large-scale distortion and B supplies fine rock and cloud detail.
export function createTerrainNoise() {
  const size = 512;
  const field = new Float32Array(size * size);
  const pixels = new Uint8Array(size * size * 4);
  let seed = 17649;
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const fade = (x: number) => x * x * (3 - 2 * x);
  const density = new Float32Array(field.length);
  for (let step = 64; step >= 1; step /= 2) {
    for (let i = 0; i < field.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      field[i] = seed / 4294967296 - 0.5;
    }
    const pitch = size / step;
    const weight = 0.43 * Math.pow(step / 64, 0.65);
    for (let y = 0; y < size; y++) {
      const row = Math.floor(y / step) * pitch;
      const next = (row + pitch) % (pitch * pitch);
      const v = fade((y % step) / step);
      for (let x = 0; x < size; x++) {
        const a = Math.floor(x / step);
        const b = (a + 1) % pitch;
        const u = fade((x % step) / step);
        const n = lerp(lerp(field[row + a], field[row + b], u), lerp(field[next + a], field[next + b], u), v);
        const i = y * size + x;
        density[i] += weight * n;
        if (step === 16) pixels[i * 4 + 1] = 255 * (0.5 + n);
        if (step === 1) {
          pixels[i * 4] = THREE.MathUtils.clamp(255 * (0.5 + density[i]), 0, 255);
          pixels[i * 4 + 2] = 255 * (0.5 + n);
          pixels[i * 4 + 3] = 255;
        }
      }
    }
  }
  const tex = new THREE.DataTexture(pixels, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export const KEY_DIRECTION = new THREE.Vector3(0.63, 0.31, -1).normalize();

export function orbitalSky(noise: THREE.Texture) {
  // Sample by viewing ray so the horizon stays fixed under camera translation.
  // The sky uses display-referred colours, independent of the ship exposure.
  const material = new THREE.ShaderMaterial({
    uniforms: { field: { value: noise }, sun: { value: KEY_DIRECTION }, time: { value: 0 } },
    depthWrite: false,
    side: THREE.BackSide,
    toneMapped: false,
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }`,
    fragmentShader: `
      uniform sampler2D field;
      uniform vec3 sun;
      uniform float time;
      varying vec3 ray;
      float cloud(vec2 uv) { return texture2D(field,uv).r; }
      float stars(vec2 st, float scale) {
        vec2 q = st * scale;
        vec3 hash = texture2D(field,(floor(q)+0.5)/512., -10.).rgb;
        vec2 delta = fract(q) - (.19 + .62 * hash.yz);
        float rad = clamp(length(fwidth(q)) * .39, .032, .21);
        float r = dot(delta,delta) / (rad*rad);
        return smoothstep(.74,.98,hash.z) * (exp(-r) + .085*exp(-r*.09));
      }
      vec3 sky(vec3 d) {
        vec2 p = vec2(d.x + .41*d.z, d.y - .39*d.x + .13*d.z);
        vec2 warp = vec2(cloud(p*.42),cloud(p*.49+4.7))-.5;
        vec2 uv = p*vec2(.69,1.18) + .28*warp;
        float n = cloud(uv) + .43*(cloud(uv*3.7)-.5) + .12*(cloud(uv*17.)-.5);
        float band = exp(-4.3 * abs(p.y + warp.y*.66 + .23*(n-.5)));
        float light = smoothstep(.26,.84,n)*band;
        float dust = smoothstep(.40,.67,cloud(uv*1.38+4.) + (n-.5)*.3);
        vec3 c = mix(vec3(.011,.019,.049),vec3(.046,.085,.15),band);
        c += mix(vec3(.13,.37,.63),vec3(.43,.19,.15),smoothstep(.12,.65,d.x))*light;
        c += vec3(.49,.42,.39)*light*light;
        c *= 1. - .69*dust;
        // Two overlapping charts avoid pinched stars at the poles.
        float s = mix(stars(d.xy,63.)+.36*stars(d.xy,131.),
                      stars(d.zy,63.)+.36*stars(d.zy,131.),smoothstep(.47,.82,abs(d.x)));
        c += s*vec3(.8,.91,1.)*(.65+band);
        float r = length(d-sun);
        c += vec3(1.,.55,.24)*(.065/(.038+r) + .27*exp(-6.*r));
        c += vec3(1.,.86,.65)*(1.-smoothstep(.014,.021,r)+.92*exp(-36.*r));
        c += vec3(.95,.53,.23)*exp(-abs(d.y-sun.y)*330.-r*6.);
        return c;
      }
      void main(){
        vec3 d = normalize(ray);
        vec3 c = sky(d);
        vec3 axis = normalize(vec3(-.87,.38,-1.));
        float radius = .362;
        float t = dot(axis,d);
        vec3 offset = (d*t-axis)/radius;
        float r = length(offset);
        if (t > 0. && r < 1.32) {
          vec3 N = normalize(offset - d * sqrt(max(0.,1.-r*r)));
          float incidence = dot(N,sun);
          float lit = smoothstep(-.42,.94,incidence);
          float edge = exp(-abs(r-1.)*23.);
          vec2 uv = vec2(N.x+.33*N.z,N.y-.28*N.x);
          vec2 drift = vec2(time * 0.0028, time * 0.0007);
          vec2 curl = vec2(cloud(uv*.46+4.+drift*.4),cloud(uv*.51-drift*.3))-.5;
          vec2 flow = uv*vec2(1.65,3.1) + curl*.62 + drift;
          float land = cloud(uv*1.13+curl*.17)+.22*(cloud(uv*6.)-.5);
          float storm = cloud(flow)+.38*(cloud(flow*4.)-.5)+.15*(cloud(uv*28.+drift*2.)-.5);
          float cover = smoothstep(.43,.73,storm);
          vec3 ocean = mix(vec3(.018,.14,.32),vec3(.08,.42,.54),smoothstep(.4,.54,land));
          ocean = mix(ocean,vec3(.23,.31,.32),smoothstep(.54,.59,land));
          vec3 surface = mix(ocean,vec3(1.,.97,.89),cover);
          vec3 world = vec3(.012,.032,.076) + surface*(.068+.92*lit);
          float lights = smoothstep(.72,.83,texture2D(field,uv*1.51).b)*
                         smoothstep(.56,.72,land)*(1.-cover)*(1.-lit);
          world += vec3(1.,.62,.21)*lights;
          world += vec3(.09,.43,.82)*pow(r,5.)*(.16+.84*lit);
          c = mix(world,c,smoothstep(.997,1.002,r));
          c += (vec3(.15,.56,1.)*edge + vec3(.73,.95,1.)*exp(-abs(r-1.)*212.))*
               (.14+.92*smoothstep(-.6,.82,incidence));
        }
        gl_FragColor = vec4(c,1.);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), material);
  sky.frustumCulled = false;
  sky.renderOrder = 999;
  return sky;
}
