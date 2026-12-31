import * as THREE from 'three';
import { KEY_DIRECTION } from './orbitalSky';

// A fixed, distant orbital elevator belt. The radius keeps every gantry
// outside the flight volume, while allowing parallax between launch decks.
// All structural members share one box, shader and draw, including lamps.
export function buildOrbitalYard() {
  const radius = 3050,
    sectors = 96;
  const pitch = (Math.PI * 2) / sectors;
  const span = 2 * radius * Math.tan(pitch / 2);
  const frame = new THREE.Object3D(),
    piece = new THREE.Object3D();
  const matrices: THREE.Matrix4[] = [];
  const paints: THREE.Color[] = [];
  const iron = 0x586573,
    titanium = 0xc6c5bd,
    shade = 0x2a3440,
    oxide = 0xba6835;
  function box(x: number, y: number, z: number, w: number, h: number, d: number, finish: number, roll = 0) {
    piece.position.set(x, y, z);
    piece.rotation.z = roll;
    piece.scale.set(w, h, d);
    piece.updateMatrix();
    matrices.push(new THREE.Matrix4().multiplyMatrices(frame.matrix, piece.matrix));
    paints.push(new THREE.Color(finish));
  }
  for (let i = 0; i < sectors; i++) {
    const angle = pitch * (i + 0.5);
    frame.position.set(Math.sin(angle) * radius, 1150, -Math.cos(angle) * radius);
    frame.rotation.y = -angle;
    frame.updateMatrix();
    // Two parallel pressure tubes, with open bays in the service truss.
    box(0, 21, 0, span + 2, 33, 67, i % 5 ? iron : titanium);
    box(0, -31, 0, span + 2, 12, 44, shade);
    box(0, 54, -16, span + 2, 6, 14, titanium);
    box(-span * 0.47, 10, 4, 11, 104, 80, shade);
    for (const side of [-1, 1]) {
      box(side * span * 0.23, -11, 13, span * 0.52, 6, 8, iron, side * 0.33);
      box(side * span * 0.23, 27, 34, span * 0.4, 19, 14, i % 3 ? titanium : iron);
    }
    if (i % 4 === 2) {
      // Collector vanes and a counterweight below the spine.
      box(0, 16, 0, 100, 115, 115, iron);
      box(0, -75, 18, 46, 112, 54, shade);
      box(0, 98, -12, 12, 88, 25, titanium);
      for (const s of [-1, 1]) {
        box(s * 66, 5, 0, 19, 138, 128, s === 1 ? oxide : titanium);
        box(s * 58, -101, 6, 59, 112, 9, iron);
      }
    }
    if (i % 16 !== 13) continue;
    // Dock complexes break the cadence of the repeated modules.
    box(0, 0, 26, 341, 170, 189, shade);
    box(0, 24, 40, 192, 243, 189, iron);
    box(0, -128, 46, 86, 260, 96, titanium);
    box(0, -349, 25, 18, 214, 32, iron);
    box(0, 162, 20, 73, 188, 88, shade);
    box(0, 270, 26, 21, 143, 32, titanium);
    for (const s of [-1, 1]) {
      box(219 * s, -32, 41, 144, 98, 118, shade);
      box(250 * s, 28, 98, 149, 34, 63, titanium);
      box(224 * s, -88, 63, 26, 69, 74, iron);
      box(190 * s, -84, 72, 16, 85, 41, oxide);
      box(120 * s, -107, 10, 40, 295, 150, iron);
      box(120 * s, -228, 33, 44, 36, 124, oxide);
      box(169 * s, -83, 0, 16, 190, 48, titanium, -0.35 * s);
      box(72 * s, 38, 133, 37, 208, 24, titanium);
      for (let j = 0; j < 5; j++) box(76 * s, 100 - 32 * j, 147, 48, 11, 12, shade);
    }
  }
  const material = new THREE.ShaderMaterial({
    uniforms: { sun: { value: KEY_DIRECTION } },
    vertexShader: `
      varying vec3 plate;
      varying vec3 tint;
      varying vec3 eye;
      varying float light;
      uniform vec3 sun;
      void main() {
        // Object-space coordinates in metres, independent of panel size.
        vec3 scale = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        plate = position * scale;
        vec3 n = normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);
        light = max(0.,dot(n,sun)) + .16*max(n.y,0.);
        tint = instanceColor;
        vec4 world = modelMatrix*instanceMatrix*vec4(position,1.);
        eye = world.xyz-cameraPosition;
        gl_Position = projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      varying vec3 plate;
      varying vec3 tint;
      varying vec3 eye;
      varying float light;
      uniform vec3 sun;
      void main(){
        vec2 p = plate.xy + vec2(.27,.62)*plate.z;
        vec2 cell = floor(p/vec2(18.,11.));
        float h = fract(dot(fract(cell*vec2(.723,.289)),vec2(12.4,19.7)));
        vec2 uv = fract(p/vec2(18.,11.));
        vec3 alloy = sqrt(tint)*(.57+.38*h)*mix(vec3(.23,.31,.39),vec3(.95,.9,.81),light);
        // Integrate subpixel rows into a low, steady glow in the distance.
        float footprint = length(fwidth(p));
        float visibility = 1.-smoothstep(3.,14.,footprint);
        float lamps = smoothstep(.71,.96,h)*(1.-smoothstep(.07,.29,abs(uv.y-.5)))*step(.21,uv.x);
        lamps = mix(.029,lamps,visibility);
        alloy *= .89+.11*visibility;
        alloy += lamps * mix(vec3(.49,.75,.9),vec3(1.,.62,.21),smoothstep(.87,.94,h)*visibility);
        float flare = max(0.,dot(normalize(eye),sun));
        vec3 haze = vec3(.14,.19,.25)+vec3(.94,.77,.58)*pow(flare,22.);
        gl_FragColor = vec4(mix(alloy,haze,smoothstep(1250.,5300.,length(eye))*.67),1.);
      }`,
  });
  const yard = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, matrices.length);
  yard.name = 'Orbital shipyard • distant scenery';
  yard.rotation.z = 0.175;
  matrices.forEach((matrix, i) => {
    yard.setMatrixAt(i, matrix);
    yard.setColorAt(i, paints[i]);
  });
  yard.computeBoundingSphere();
  return yard;
}
