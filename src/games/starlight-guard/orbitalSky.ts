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

export const KEY_DIRECTION = new THREE.Vector3(0.74, 0.19, -1).normalize();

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
        vec3 c = mix(vec3(.012,.022,.04),vec3(.056,.09,.135),band);
        c += vec3(.175,.226,.29)*light*(.62+.46*light);
        c *= 1. - .57*dust;
        float s = mix(stars(d.xy,63.)+.36*stars(d.xy,131.),
                      stars(d.zy,63.)+.36*stars(d.zy,131.),smoothstep(.47,.82,abs(d.x)));
        c += s*vec3(.77,.88,1.)*(.42+.45*band);
        float r = length(d-sun);
        c += vec3(1.,.838,.64)*(.025/(.032+r) + .26*exp(-6.*r));
        c += vec3(1.,.97,.91)*(1.-smoothstep(.017,.021,r)+.94*exp(-41.*r));
        c += vec3(.9,.74,.55)*exp(-abs(d.y-sun.y)*415.-r*7.);
        return c;
      }

      // The tangent plane of a low orbit. Use the near sphere intersection
      // for foreshortening so cloud decks compress towards the horizon.
      const vec3 down = normalize(vec3(.146,-1.,.028));
      vec3 planet(vec3 d, vec3 space, float t) {
        float h = t-.182;
        float key = smoothstep(-.72,.89,dot(d,sun));
        vec3 air = mix(vec3(.125,.32,.55),vec3(.69,.875,.98),key);
        if(h<0.) return space+air*(.54*exp(54.*h)+.19*exp(14.*h)+.45*exp(275.*h));
        vec3 p = d*(t-sqrt(max(0.,t*t-.182*.182)))-down;
        vec2 uv = p.xz * 4.9;
        vec2 warp = vec2(cloud(uv*.51+2.),cloud(uv*.59+6.))-.5;
        vec2 q = uv + .28*warp + vec2(time*.00025,0.);
        float f = cloud(q)+.4*(cloud(q*3.7)-.5)+.24*(cloud(q*12.)-.5);
        float shelf = smoothstep(.4,.56,cloud(uv*.8+warp*.14+5.));
        vec3 ocean = mix(vec3(.032,.095,.15),vec3(.17,.265,.30),shelf);
        float cloudTop = smoothstep(.34,.76,f);
        vec3 surface = mix(ocean,vec3(.88,.907,.925),cloudTop);
        float light = smoothstep(-.87,.33,dot(p,sun));
        surface *= .18+.75*light;
        float cities = smoothstep(.72,.97,texture2D(field,uv*1.35).b);
        surface += cities*shelf*(1.-light)*(1.-cloudTop)*vec3(1.,.61,.27);
        return mix(surface,air,.09+.82*exp(-h*10.)) + vec3(.72,.86,1.)*.54*exp(-h*152.);
      }
      void main(){
        vec3 d = normalize(ray);
        float elevation = dot(d,down);
        if (elevation >= .182) {
          gl_FragColor = vec4(planet(d,vec3(0.),elevation),1.);
          return;
        }
        vec3 c = sky(d);
        // A cold, tidally scarred satellite on the opposite side of the sun.
        vec3 axis = normalize(vec3(-.78,.414,-1.));
        float radius = .187;
        float t = dot(axis,d);
        vec3 offset = (d*t-axis)/radius;
        float r = length(offset);
        if(t>0. && r<1.06) {
          vec3 N=normalize(offset - d*sqrt(max(0.,1.-r*r)));
          vec2 uv=vec2(N.x+.33*N.z,N.y-.28*N.x);
          float stone=cloud(uv*.95)+.36*(cloud(uv*4.)-.5)+.26*(cloud(uv*16.)-.5);
          float lit=smoothstep(-.14,.92,dot(N,sun)+.24*(stone-.5));
          vec3 moon=vec3(.035,.05,.066)+vec3(1.,.966,.86)*stone*lit;
          c=mix(moon,c,smoothstep(.996,1.004,r));
          c+=vec3(.46,.57,.7)*exp(-abs(r-1.)*115.)*(.08+lit);
        }
        gl_FragColor = vec4(planet(d,c,elevation),1.);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), material);
  sky.frustumCulled = false;
  sky.renderOrder = 999;
  return sky;
}
