import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DestructibleStructureNode } from './starlightArena';
import type { ControlPointId } from './starlightTypes';

const tau = Math.PI * 2;
const navy = 0x17253e,
  titanium = 0x8097b4,
  porcelain = 0xd2e1ec,
  brass = 0xe89541,
  lit = -1;
type Kind = DestructibleStructureNode['kind'];

// Bake the smaller mechanical details into the hull. Only the emitter needs
// its own material to respond to impacts, ownership changes and power pulses.
function foundry() {
  const parts: THREE.BufferGeometry[][] = [[], []];
  const pose = new THREE.Object3D();
  function add(geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    pose.position.set(x, y, z);
    pose.rotation.set(rx, ry, rz, 'YZX');
    pose.updateMatrix();
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    geo.applyMatrix4(pose.matrix);
    geo.deleteAttribute('uv');
    if (color !== lit) {
      const rgb = new THREE.Color(color);
      const colors = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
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
  function row(n: number, r: number, y: number, w: number, h: number, d: number, c: number, tilt = 0) {
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n;
      plate(c, w, h, d, Math.sin(a) * r, y, Math.cos(a) * r, tilt, a);
    }
  }
  function drum(c: number, r: number, b: number, h: number, y: number) {
    add(new THREE.CylinderGeometry(r, b, h, 12), c, 0, y);
  }
  function finish() {
    const geometry = parts.map((p) => (p.length ? mergeGeometries(p) : null));
    const alloy = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.56, roughness: 0.35 });
    return (group: THREE.Group, glow: THREE.Material) => {
      geometry.forEach((g, i) => {
        if (!g) return;
        const mesh = new THREE.Mesh(g, i ? glow : alloy);
        mesh.castShadow = mesh.receiveShadow = !i;
        group.add(mesh);
      });
    };
  }
  return { add, plate, row, drum, finish };
}

function fixture(kind: Kind) {
  const base = foundry(),
    rotor = foundry();
  // Thruster stack, magnetic lift shoes and an exposed heat sink.
  base.drum(navy, 2.65, 1.3, 1.65, -2.88);
  base.drum(lit, 1.4, 1.05, 0.4, -3.85);
  base.drum(titanium, 1.12, 0.59, 0.57, -4.27);
  base.row(12, 2.15, -2.92, 0.8, 1.64, 0.34, porcelain, 0.58);
  base.row(12, 2.43, -2.86, 0.48, 0.5, 0.1, navy, 0.58);
  base.drum(lit, 2.56, 2.52, 0.17, -2.06);
  base.drum(navy, 2.82, 2.8, 0.42, -1.8);
  if (kind === 'sentry_turret') {
    base.drum(titanium, 2.45, 2.7, 1.07, -1.08);
    base.row(8, 2.66, -1.12, 1.32, 0.84, 0.55, navy);
    base.row(8, 2.96, -1.12, 0.99, 0.18, 0.08, lit);
    rotor.drum(navy, 1.34, 2.1, 2.64, 0.82);
    rotor.drum(lit, 1.4, 1.55, 0.37, 1.82);
    rotor.drum(titanium, 1, 1.78, 0.7, 2.37);
    rotor.add(new THREE.OctahedronGeometry(0.88), lit, 0, 1, 1.55);
    for (const s of [-1, 1]) {
      rotor.plate(porcelain, 1.22, 2.9, 3.1, 2.04 * s, 1, -0.54, -0.18, 0, 0.23 * s);
      rotor.plate(navy, 1.44, 1.73, 2.95, 2.23 * s, 0.91, 0.68);
      rotor.plate(lit, 0.13, 0.33, 2.41, 2.97 * s, 1, 0.6);
      rotor.plate(brass, 0.39, 2.96, 0.71, s * 2.38, 2.35, -1.38, -0.38);
      for (const y of [0.55, 1.38]) {
        rotor.add(new THREE.CylinderGeometry(0.34, 0.39, 2.72, 8), navy, s * 2.21, y, 3.2, Math.PI / 2);
        rotor.add(new THREE.CylinderGeometry(0.39, 0.41, 0.54, 8), titanium, s * 2.21, y, 4.06, Math.PI / 2);
        rotor.add(new THREE.CylinderGeometry(0.24, 0.21, 0.1, 8), lit, s * 2.21, y, 4.58, Math.PI / 2);
      }
    }
  } else if (kind === 'supply_buoy') {
    // Suspended cryogenic energy cell with a medical cross on each clamp.
    base.drum(lit, 1.21, 1.21, 3.87, 0.39);
    base.drum(navy, 2.61, 2.54, 0.42, 2.53);
    base.drum(lit, 2.44, 2.44, 0.14, 2.81);
    base.drum(porcelain, 1.54, 2.62, 0.84, 3.3);
    base.drum(navy, 0.76, 1.55, 0.32, 3.87);
    base.drum(lit, 0.31, 0.51, 0.5, 4.23);
    for (const y of [-1, 0.38, 1.76]) base.drum(titanium, 1.36, 1.36, 0.15, y);
    rotor.row(3, 3.01, 0.38, 1.71, 4.9, 0.77, navy);
    rotor.row(3, 3.34, 0.38, 1.5, 3.62, 0.34, porcelain);
    rotor.row(3, 3.57, 0.38, 1.48, 1.56, 0.16, navy);
    rotor.row(3, 3.66, 0.38, 1.09, 0.32, 0.1, lit);
    rotor.row(3, 3.66, 0.38, 0.32, 1.09, 0.1, lit);
    for (const sign of [-1, 1]) {
      rotor.row(3, 2.5, 0.38 + sign * 2.25, 1.73, 0.64, 2.26, titanium, 0.37 * sign);
      rotor.row(3, 3.36, 0.38 + sign * 1.63, 1.52, 0.2, 0.38, lit);
      rotor.add(new THREE.TorusGeometry(2.09, 0.074, 6, 36), lit, 0, 0.38 + sign * 0.96, 0, Math.PI / 2);
    }
  } else {
    base.drum(navy, 1.34, 2.51, 1.5, -0.87);
    base.drum(lit, 0.23, 0.51, 4.17, 1.91);
    rotor.add(new THREE.OctahedronGeometry(1.27).scale(1, 1.64, 1), lit, 0, 1.4);
    rotor.add(new THREE.TorusGeometry(2.28, 0.21, 6, 36), brass, 0, 1.41);
    for (const s of [-1, 1]) {
      rotor.plate(navy, 3.4, 0.61, 0.78, 2.77 * s, -0.59, 0, 0, 0, 0.32 * s);
      rotor.plate(brass, 2.04, 4.44, 0.42, 3.52 * s, 1.47, 0, 0, 0, -0.2 * s);
      for (let i = -2; i <= 2; i++) {
        rotor.plate(0x294493, 1.84, 0.74, 0.5, (3.52 + i * 0.166) * s, 1.47 + i * 0.818, 0, 0, 0, -0.2 * s);
      }
      rotor.plate(lit, 0.11, 4.3, 0.57, 3.52 * s, 1.47, 0, 0, 0, -0.2 * s);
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
      opacity: 0.68,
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
    const halo = bloom(spin, flare, glow.emissive, eye ? 1 : kind === 'relay_pod' ? 1.4 : 0.38, eye ? 7 : 13);
    if (eye) halo.position.z = 2.28;
    return spin;
  };
}

// A faceted transmission crystal, B confined plasma, C a cluster of raw ore.
// Inner light describes the resource. The outer bands follow the capture team.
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
  gyroGroup.position.y = 14;
  site.add(gyroGroup);
  const cage = foundry();
  if (id === 'B') {
    for (const slope of [-1, 1]) {
      cage.add(new THREE.TorusGeometry(6.4, 0.34, 8, 64), navy, 0, 0, 0, Math.PI / 2 + slope * 0.69);
      cage.add(new THREE.TorusGeometry(5.97, 0.12, 6, 64), lit, 0, 0, 0, Math.PI / 2 + slope * 0.69);
    }
    cage.row(8, 6.72, 0, 1.31, 1.38, 1.13, titanium);
    cage.row(8, 7.32, 0, 0.62, 0.98, 0.14, lit);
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
    crystal.add(new THREE.Mesh(new THREE.SphereGeometry(3.83, 40, 32), emitter));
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
  const halo = bloom(gyroGroup, flare, tint, 0, 31);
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
      halo.material.opacity = 0.66 + 0.14 * Math.cos(t * 2.5) + alert.value * 0.19;
    },
  };
}
