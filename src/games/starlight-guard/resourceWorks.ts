import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DestructibleStructureNode } from './starlightArena';
import type { ControlPointId } from './starlightTypes';

const tau = Math.PI * 2;
const navy = 0x162238,
  slate = 0x35465e,
  titanium = 0x8097b4,
  porcelain = 0xe0eaf4,
  brass = 0xf09b3e,
  solar = 0x1f3f85,
  lit = -1;
type Kind = DestructibleStructureNode['kind'];

// Bake smaller mechanical details into merged hull batches with directional bevel shading.
// Only the emitter retains its own live material to respond to impacts, ownership, and pulses.
function foundry() {
  const parts: THREE.BufferGeometry[][] = [[], []];
  const pose = new THREE.Object3D();
  function add(geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    pose.position.set(x, y, z);
    pose.rotation.set(rx, ry, rz, 'YZX');
    pose.updateMatrix();
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    geo.applyMatrix4(pose.matrix);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.deleteAttribute('uv');
    if (color !== lit) {
      const rgb = new THREE.Color(color);
      const norms = geo.attributes.normal;
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const ny = norms.getY(i);
        const shade = 0.8 + 0.18 * ny - 0.22 * Math.max(0, -ny);
        colors[i * 3] = Math.min(1, rgb.r * shade);
        colors[i * 3 + 1] = Math.min(1, rgb.g * shade);
        colors[i * 3 + 2] = Math.min(1, rgb.b * shade);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    parts[Number(color === lit)].push(geo);
  }
  function plate(
    c: number,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    add(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz);
  }
  function bevelPlate(
    c: number,
    pts: Array<[number, number]>,
    depth: number,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    bevel = 0.12,
  ) {
    const shape = new THREE.Shape();
    pts.forEach(([px, py], i) => (i === 0 ? shape.moveTo(px, py) : shape.lineTo(px, py)));
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: Math.min(bevel, depth * 0.45),
      bevelSize: Math.min(bevel * 0.85, depth * 0.45),
      bevelSegments: 1,
      curveSegments: 4,
    });
    g.translate(0, 0, -depth / 2);
    add(g, c, x, y, z, rx, ry, rz);
  }
  function row(n: number, r: number, y: number, w: number, h: number, d: number, c: number, tilt = 0) {
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n;
      plate(c, w, h, d, Math.sin(a) * r, y, Math.cos(a) * r, tilt, a);
    }
  }
  function drum(c: number, r: number, b: number, h: number, y: number, seg = 12) {
    add(new THREE.CylinderGeometry(r, b, h, seg), c, 0, y);
  }
  function finish() {
    const geometry = parts.map((p) => (p.length ? mergeGeometries(p) : null));
    const alloy = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.34 });
    return (group: THREE.Group, glow: THREE.Material) => {
      geometry.forEach((g, i) => {
        if (!g) return;
        const mesh = new THREE.Mesh(g, i ? glow : alloy);
        mesh.castShadow = mesh.receiveShadow = !i;
        group.add(mesh);
      });
    };
  }
  return { add, plate, bevelPlate, row, drum, finish };
}

/** Exact local-space muzzle tip coordinates for the 4 quad rail barrels on sentry_turret spinPart (+Z forward). */
export const SENTRY_MUZZLE_OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
  [-2.22, 1.44, 4.92],
  [2.22, 1.44, 4.92],
  [-2.22, 0.64, 4.92],
  [2.22, 0.64, 4.92],
];

function fixture(kind: Kind) {
  const base = foundry(),
    rotor = foundry();

  // Shared sci-fi orbital stabilizer thruster pedestal & radiator skirt (clean grounding silhouette)
  base.drum(navy, 2.7, 1.35, 1.6, -2.9, 10);
  base.drum(lit, 1.42, 1.05, 0.36, -3.86, 10);
  base.drum(titanium, 1.08, 0.56, 0.6, -4.3, 10);
  base.row(8, 2.22, -2.88, 0.92, 1.75, 0.38, porcelain, 0.55);
  base.row(8, 2.52, -2.82, 0.42, 0.65, 0.14, navy, 0.55);
  base.drum(lit, 2.6, 2.55, 0.16, -2.04, 12);
  base.drum(navy, 2.95, 2.86, 0.48, -1.74, 12);
  // 4 canted magnetic gyro-stabilizer fins around the lower hull
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    base.bevelPlate(
      titanium,
      [
        [0, -1.2],
        [1.45, -1.85],
        [1.15, 0.4],
        [0, 0.85],
      ],
      0.26,
      Math.sin(a) * 2.45,
      -2.3,
      Math.cos(a) * 2.45,
      0,
      a - Math.PI / 2,
      0,
      0.06,
    );
  }

  if (kind === 'sentry_turret') {
    // =========================================================================
    // SENTRY TURRET · 浮空哨戒塔 — Layered Azimuth Ring + Elevation Trunnion + Quad Rail Barrels
    // Preserves exact radius 4.8 & +Z aiming forward axis on spinPart!
    // =========================================================================
    // Static base azimuth bearing ring & recessed dark slip-ring gap (separates static pedestal from rotating head!)
    base.drum(slate, 2.58, 2.86, 0.92, -1.12, 12);
    base.drum(navy, 2.15, 2.35, 0.42, -0.5, 12);
    base.add(new THREE.TorusGeometry(2.38, 0.16, 6, 20), titanium, 0, -0.52, 0, Math.PI / 2);
    base.row(6, 2.74, -1.12, 1.18, 0.72, 0.48, porcelain);
    base.row(6, 2.98, -1.12, 0.72, 0.16, 0.12, lit);

    // Rotating azimuth turret collar & dark structural gun-yoke housing
    rotor.drum(navy, 1.85, 2.1, 0.65, 0.08, 12);
    rotor.drum(slate, 1.55, 1.82, 1.85, 1.12, 10);
    // Recessed dark armored breach block & dorsal telemetry sensor hood
    rotor.plate(navy, 2.3, 1.45, 2.65, 0, 1.18, -0.15);
    rotor.plate(porcelain, 1.85, 0.62, 2.15, 0, 2.22, -0.32);
    // Recessed predator optical targeting core (+Z forward!)
    rotor.plate(navy, 1.48, 1.08, 1.15, 0, 1.15, 1.42);
    rotor.add(new THREE.OctahedronGeometry(0.68), lit, 0, 1.15, 1.88);
    // Counter-weighted aft capacitor pack & power conduit trunk rising from azimuth slip-ring into breach!
    rotor.plate(slate, 1.65, 1.55, 1.25, 0, 1.05, -1.85);
    rotor.plate(porcelain, 1.35, 0.92, 0.85, 0, 1.35, -2.35);
    rotor.add(new THREE.CylinderGeometry(0.24, 0.28, 1.8, 8), brass, 0, 0.42, -1.55, -0.32);
    rotor.add(new THREE.CylinderGeometry(0.18, 0.18, 1.25, 8), brass, 0.68, 0.55, -1.35, -0.22, 0, -0.18);
    rotor.add(new THREE.CylinderGeometry(0.18, 0.18, 1.25, 8), brass, -0.68, 0.55, -1.35, -0.22, 0, 0.18);
    // Sleek dorsal stabilizer fin
    rotor.bevelPlate(
      porcelain,
      [
        [-1.8, 0],
        [0.9, 0],
        [-0.8, 1.45],
        [-2.1, 1.2],
      ],
      0.34,
      0,
      2.52,
      -0.4,
      0,
      -Math.PI / 2,
      0,
      0.06,
    );

    // Twin Elevation Trunnion Pivot Drums + Recessed Power Feed + Quad Electromagnetic Rail Barrels (+Z!)
    for (const s of [-1, 1] as const) {
      // Exposed circular elevation trunnion axle & dark pivot drum (clearly explains pitch axis along X!)
      rotor.add(new THREE.CylinderGeometry(0.76, 0.76, 1.1, 12), navy, s * 1.48, 1.08, 0.2, 0, 0, Math.PI / 2);
      rotor.add(new THREE.TorusGeometry(0.74, 0.12, 6, 16), titanium, s * 1.98, 1.08, 0.2, 0, Math.PI / 2);
      // Exposed amber power conduit looping from aft capacitor into each gun pod receiver
      rotor.add(new THREE.CylinderGeometry(0.16, 0.16, 1.9, 8), brass, s * 1.55, 1.15, -1.1, Math.PI / 2, 0, s * 0.25);

      // Dark structural railgun receiver cradle + stepped segmented ceramic outer shroud (with shadow seam!)
      rotor.plate(navy, 1.18, 1.58, 3.1, 2.24 * s, 1.05, 0.55);
      rotor.bevelPlate(
        porcelain,
        [
          [-2.0, -0.75],
          [1.6, -0.7],
          [2.05, 0.22],
          [1.2, 0.95],
          [-1.85, 0.95],
        ],
        0.58,
        2.52 * s,
        1.22,
        0.18,
        0,
        -Math.PI / 2,
        0.1 * s,
        0.1,
      );
      rotor.plate(lit, 0.12, 0.24, 2.2, 2.9 * s, 1.12, 0.65);

      // Stacked Twin Electromagnetic Rail Barrels with cooling collars & recessed muzzle emitters (+Z!)
      for (const y of [0.64, 1.44]) {
        rotor.add(new THREE.CylinderGeometry(0.24, 0.3, 3.15, 10), navy, s * 2.22, y, 3.25, Math.PI / 2);
        rotor.plate(titanium, 0.54, 0.12, 2.4, s * 2.22, y + 0.24, 2.95);
        rotor.plate(titanium, 0.54, 0.12, 2.4, s * 2.22, y - 0.24, 2.95);
        rotor.add(new THREE.CylinderGeometry(0.34, 0.36, 0.45, 10), porcelain, s * 2.22, y, 3.95, Math.PI / 2);
        rotor.add(new THREE.CylinderGeometry(0.2, 0.18, 0.14, 10), lit, s * 2.22, y, 4.82, Math.PI / 2);
      }
    }
  } else if (kind === 'supply_buoy') {
    // =========================================================================
    // SUPPLY BUOY · 中立能源补给仓 — Sculpted Cryo-Repair & Energy Cell Station
    // =========================================================================
    base.drum(lit, 1.24, 1.24, 4.1, 0.42, 12);
    base.drum(navy, 2.68, 2.58, 0.46, 2.58, 12);
    base.drum(lit, 2.48, 2.48, 0.16, 2.86, 12);
    base.drum(porcelain, 1.56, 2.66, 0.92, 3.38, 12);
    base.drum(navy, 0.8, 1.58, 0.36, 3.96, 10);
    base.drum(lit, 0.34, 0.54, 0.62, 4.35, 10);
    for (const y of [-1.0, 0.4, 1.8]) {
      base.add(new THREE.TorusGeometry(1.48, 0.12, 6, 24), titanium, 0, y, 0, Math.PI / 2);
    }

    // 3 Sculpted Ceramic Containment Arches + high-contrast repair cross emblems
    for (let i = 0; i < 3; i++) {
      const a = (tau * i) / 3;
      const sx = Math.sin(a), sz = Math.cos(a);
      rotor.bevelPlate(
        porcelain,
        [
          [-0.78, -2.45],
          [0.78, -2.45],
          [0.95, 0],
          [0.78, 2.45],
          [-0.78, 2.45],
          [-0.95, 0],
        ],
        0.52,
        sx * 3.22,
        0.4,
        sz * 3.22,
        0,
        a,
        0,
        0.1,
      );
      rotor.plate(navy, 1.48, 1.58, 0.18, sx * 3.55, 0.4, sz * 3.55, 0, a);
      rotor.plate(lit, 1.12, 0.32, 0.12, sx * 3.66, 0.4, sz * 3.66, 0, a);
      rotor.plate(lit, 0.32, 1.12, 0.12, sx * 3.66, 0.4, sz * 3.66, 0, a);
    }
    for (const sign of [-1, 1]) {
      rotor.row(3, 2.48, 0.4 + sign * 2.28, 1.76, 0.66, 2.28, titanium, 0.38 * sign);
      rotor.row(3, 3.36, 0.4 + sign * 1.66, 1.54, 0.22, 0.38, lit);
      rotor.add(new THREE.TorusGeometry(2.14, 0.085, 6, 36), lit, 0, 0.4 + sign * 0.98, 0, Math.PI / 2);
    }
  } else {
    // =========================================================================
    // RELAY POD · 浮空轨道中继舱 — Sculpted Orbital Sensor & Solar Array Pod
    // =========================================================================
    base.drum(slate, 1.42, 2.56, 1.54, -0.86, 10);
    base.drum(porcelain, 1.12, 1.45, 0.72, 0.2, 10);
    base.drum(lit, 0.26, 0.54, 4.35, 1.98, 10);

    // Central glowing quantum transceiver core + tilted amber gyro collar
    rotor.add(new THREE.OctahedronGeometry(1.32).scale(1, 1.68, 1), lit, 0, 1.45);
    rotor.add(new THREE.TorusGeometry(2.38, 0.24, 8, 36), brass, 0, 1.45, 0, 0.22);
    rotor.add(new THREE.TorusGeometry(2.05, 0.1, 6, 32), porcelain, 0, 1.45, 0, -0.35);

    // Sculpted Twin Canted Photovoltaic / Sensor Wing Arrays
    for (const s of [-1, 1] as const) {
      rotor.plate(navy, 3.45, 0.62, 0.82, 2.75 * s, -0.58, 0, 0, 0, 0.32 * s);
      rotor.bevelPlate(
        porcelain,
        [
          [-1.12, -2.35],
          [1.12, -2.35],
          [1.26, 1.95],
          [0.72, 2.48],
          [-0.72, 2.48],
          [-1.26, 1.95],
        ],
        0.34,
        3.58 * s,
        1.52,
        0,
        0,
        0,
        -0.2 * s,
        0.08,
      );
      for (let i = -2; i <= 2; i++) {
        rotor.plate(solar, 1.88, 0.74, 0.48, (3.58 + i * 0.166) * s, 1.52 + i * 0.82, 0, 0, 0, -0.2 * s);
      }
      rotor.plate(brass, 2.15, 0.28, 0.54, 3.58 * s, 3.85, 0, 0, 0, -0.2 * s);
      rotor.plate(lit, 0.12, 4.35, 0.58, 3.58 * s, 1.52, 0, 0, 0, -0.2 * s);
    }
  }
  return [base.finish(), rotor.finish()];
}

function bloom(group: THREE.Group, map: THREE.Texture, color: THREE.Color, y: number, size: number) {
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.64,
    }),
  );
  halo.material.color = color;
  halo.position.y = y;
  halo.scale.set(size, size, 1);
  group.add(halo);
  return halo;
}

export function installationFactory(flare: THREE.Texture) {
  const fixtures = {
    sentry_turret: fixture('sentry_turret'),
    relay_pod: fixture('relay_pod'),
    supply_buoy: fixture('supply_buoy'),
  };
  return (kind: Kind, group: THREE.Group, glow: THREE.MeshStandardMaterial) => {
    const spin = new THREE.Group();
    group.add(spin);
    const [base, rotor] = fixtures[kind];
    base(group, glow);
    rotor(spin, glow);
    const eye = kind === 'sentry_turret';
    const halo = bloom(spin, flare, glow.emissive, eye ? 1.1 : kind === 'relay_pod' ? 1.45 : 0.4, eye ? 7 : 12.5);
    if (eye) halo.position.z = 2.25;
    return spin;
  };
}

// A faceted transmission crystal (seated at y = +9 inside refinery spine),
// B confined fusion plasma (seated at y = +1.5 inside lower reactor cradle, keeping the y = +18 through-port 100% open!),
// C a cluster of raw ore crystals (seated at y = +9.5 above the mining claw shaft).
// Inner light describes the resource; outer bands follow the capture team.
export function resourceCore(
  site: THREE.Group,
  id: ControlPointId,
  radius: number,
  signal: THREE.MeshBasicMaterial,
  core: THREE.MeshStandardMaterial,
  flare: THREE.Texture,
) {
  const time = { value: 0 };
  const alert = { value: 0 };
  const tint = new THREE.Color(id === 'A' ? 0x15dfff : id === 'B' ? 0xff822b : 0xf7a32d);
  const gyroGroup = new THREE.Group();
  // Seat every station core cleanly below the y = +18 shuttle loading corridor so shuttles never clip the core!
  gyroGroup.position.y = id === 'B' ? 1.5 : id === 'A' ? 6.2 : 6.8;
  site.add(gyroGroup);
  const cage = foundry();
  if (id === 'B') {
    for (const slope of [-1, 1]) {
      cage.add(new THREE.TorusGeometry(6.8, 0.38, 8, 64), navy, 0, 0, 0, Math.PI / 2 + slope * 0.69);
      cage.add(new THREE.TorusGeometry(6.35, 0.14, 6, 64), lit, 0, 0, 0, Math.PI / 2 + slope * 0.69);
    }
    cage.row(8, 7.1, 0, 1.35, 1.42, 1.15, porcelain);
    cage.row(8, 7.72, 0, 0.64, 1.0, 0.16, lit);
  } else if (id === 'A') {
    for (const s of [-1, 1]) {
      cage.row(6, 4.63, 2.31 * s, 1.5, 3.21, 0.7, porcelain, -s * 0.52);
      cage.row(6, 5.04, 2.31 * s, 0.46, 2.91, 0.2, lit, -s * 0.52);
      cage.add(new THREE.TorusGeometry(3.73, 0.19, 6, 48), lit, 0, 3.71 * s, 0, Math.PI / 2);
    }
    cage.row(12, 5.36, 0, 2.54, 0.54, 0.73, navy);
  } else {
    cage.row(5, 4.62, -1.57, 1.83, 5.14, 1, brass, 0.34);
    cage.row(5, 5.17, -1.57, 1.1, 4.66, 0.24, navy, 0.34);
    cage.row(5, 5.33, -1.57, 0.43, 3.86, 0.13, lit, 0.34);
    cage.row(5, 5.33, 1.65, 1.54, 2.34, 0.95, titanium, -0.42);
    cage.row(5, 4.83, 2.83, 1.36, 0.34, 0.86, lit, -0.42);
  }
  cage.finish()(gyroGroup, core);
  const emitter = new THREE.ShaderMaterial({
    uniforms: { time, tint: { value: tint }, plasma: { value: id === 'B' } },
    vertexShader: `
    varying vec3 p; varying float rim;
    void main(){
      p=position;
      vec4 mv=modelViewMatrix*vec4(position,1.);
      rim=pow(max(0.,1.-abs(dot(normalize(normalMatrix*normal),normalize(-mv.xyz)))),2.);
      gl_Position=projectionMatrix*mv;
    }`,
    fragmentShader: `
    uniform float time; uniform vec3 tint; uniform bool plasma;
    varying vec3 p; varying float rim;
    void main(){
      vec3 v=p*2.;
      float filaments=sin(v.x+time+1.7*sin(v.y+time*.69))+sin(v.z-time+1.3*cos(v.x+.55*time))+cos(v.y+sin(v.z));
      float band=pow(1.-abs(2.*fract(p.y*.43-time*.42)-1.),10.);
      float energy=plasma?.63+.21*filaments:.32+.09*filaments+.23*band;
      vec3 c=tint*(energy*1.6+rim)+vec3(.98,.89,.67)*(smoothstep(.65,1.1,energy)+rim*.77);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  });
  const crystal = new THREE.Group();
  gyroGroup.add(crystal);
  if (id === 'B') {
    crystal.add(new THREE.Mesh(new THREE.SphereGeometry(4.0, 36, 28), emitter));
  } else {
    const shard = new THREE.OctahedronGeometry(1);
    for (let i = 0; i < (id === 'C' ? 6 : 1); i++) {
      const rock = new THREE.Mesh(shard, emitter);
      const angle = (i * tau) / 5;
      if (i) {
        rock.rotation.set(0, angle, -0.52, 'YXZ');
        rock.position.set(2.12 * Math.cos(angle), -0.48 + (i % 3) * 0.54, -2.12 * Math.sin(angle));
        rock.scale.set(1.06, 2.93 + (i % 2), 1.24);
      } else rock.scale.set(3, 5.44, 3);
      crystal.add(rock);
    }
  }
  const halo = bloom(gyroGroup, flare, tint, 0, id === 'B' ? 32 : 28);
  const perimeter = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 3, 128, 1, true),
    new THREE.ShaderMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      uniforms: { time, alert, signal: { value: signal.color } },
      vertexShader: `varying vec2 coords;void main(){coords=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
    uniform vec3 signal; uniform float time,alert; varying vec2 coords;
    void main(){
     float u=coords.x,h=coords.y;
     float tick=step(.87,fract(u*128.))*step(h,.32+.58*step(.9,fract(u*16.+.01)));
     float sweep=pow(fract(4.*u-time*.36),12.);
     float power=(.13+sweep*.72)*(1.-h)+.59*tick;
     gl_FragColor=vec4(signal,power*(1.+alert));
     #include <colorspace_fragment>
    }`,
    }),
  );
  perimeter.position.y = -2;
  site.add(perimeter);
  return {
    gyroGroup,
    animate: (t: number, contested: boolean) => {
      time.value = t;
      alert.value = contested ? 0.55 + 0.4 * Math.sin(t * 8) : 0;
      crystal.position.y = 0.48 * Math.sin(t * 1.8);
      crystal.rotation.y = -t * 1.03;
      halo.material.opacity = 0.62 + 0.14 * Math.cos(t * 2.5) + alert.value * 0.19;
    },
  };
}
