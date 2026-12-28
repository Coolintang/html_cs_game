import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ControlPointId, TeamId } from './starlightTypes';
import type { StarlightTexturePack } from './starlightModels';

type Vec3Tuple = [number, number, number];
type LoftRow = [y: number, rx: number, rz: number, xOff?: number, zOff?: number];

// Shared architectural palette: bright studio ceramic for sunlit edges, cool titanium mid-tones,
// deep basalt-navy structural interior, and reserved industrial amber / faction accents.
export const ARCH_PALETTE = {
  ceramic: 0xe2ebf5,
  ceramicWarm: 0xd6dfe8,
  titanium: 0x7b93b0,
  slate: 0x3b4c63,
  basalt: 0x182334,
  amber: 0xf29f3d,
  amberDark: 0xb46924,
  cobalt: 0x2659c2,
  crimson: 0xd63356,
  solar: 0x1d3b7a,
  oreRock: 0x4b4342,
} as const;

type BucketKey = 'ceramic' | 'metal' | 'emissive' | 'accent';

/**
 * High-efficiency procedural sci-fi architectural geometry foundry.
 * Merges static structural sub-meshes into at most 4 draw calls per site
 * (ceramic outer armor, dark titanium/steel inner truss, faction accent metal, and live emissive channel)
 * with directional bevel shading in vertex colors so edges stay crisp against deep space and backlight.
 */
export class SpaceFoundry {
  private buckets: Record<BucketKey, THREE.BufferGeometry[]> = {
    ceramic: [],
    metal: [],
    emissive: [],
    accent: [],
  };
  private readonly pose = new THREE.Object3D();
  private readonly up = new THREE.Vector3(0, 1, 0);

  private push(
    raw: THREE.BufferGeometry,
    bucket: BucketKey,
    colorHex: number,
    pos: Vec3Tuple = [0, 0, 0],
    rot: Vec3Tuple = [0, 0, 0],
    scale: Vec3Tuple = [1, 1, 1],
  ): void {
    this.pose.position.set(pos[0], pos[1], pos[2]);
    this.pose.rotation.set(rot[0], rot[1], rot[2], 'YXZ');
    this.pose.scale.set(scale[0], scale[1], scale[2]);
    this.pose.updateMatrix();

    const geo = raw.index ? raw.toNonIndexed() : raw.clone();
    geo.applyMatrix4(this.pose.matrix);
    if (this.pose.matrix.determinant() < 0) {
      // Fix winding order when mirroring across negative scale
      const posAttr = geo.attributes.position;
      const normAttr = geo.attributes.normal;
      for (let i = 0; i < posAttr.count; i += 3) {
        const px = posAttr.getX(i), py = posAttr.getY(i), pz = posAttr.getZ(i);
        posAttr.setXYZ(i, posAttr.getX(i + 1), posAttr.getY(i + 1), posAttr.getZ(i + 1));
        posAttr.setXYZ(i + 1, px, py, pz);
        if (normAttr) {
          const nx = normAttr.getX(i), ny = normAttr.getY(i), nz = normAttr.getZ(i);
          normAttr.setXYZ(i, normAttr.getX(i + 1), normAttr.getY(i + 1), normAttr.getZ(i + 1));
          normAttr.setXYZ(i + 1, nx, ny, nz);
        }
      }
      geo.computeVertexNormals();
    } else if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    geo.deleteAttribute('uv');

    if (bucket !== 'emissive') {
      const tint = new THREE.Color(colorHex);
      const normals = geo.attributes.normal;
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const ny = normals.getY(i);
        const nx = normals.getX(i);
        // Subtle directional ambient occlusion + top-edge ceramic pop for backlit deep-space readability
        const shade = 0.8 + 0.19 * ny + 0.05 * nx - 0.22 * Math.max(0, -ny);
        colors[i * 3] = Math.min(1, tint.r * shade);
        colors[i * 3 + 1] = Math.min(1, tint.g * shade);
        colors[i * 3 + 2] = Math.min(1, tint.b * shade);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }

    this.buckets[bucket].push(geo);
  }

  box(
    bucket: BucketKey,
    colorHex: number,
    w: number,
    h: number,
    d: number,
    pos: Vec3Tuple = [0, 0, 0],
    rot: Vec3Tuple = [0, 0, 0],
  ): void {
    this.push(new THREE.BoxGeometry(w, h, d), bucket, colorHex, pos, rot);
  }

  cyl(
    bucket: BucketKey,
    colorHex: number,
    rt: number,
    rb: number,
    h: number,
    seg = 12,
    pos: Vec3Tuple = [0, 0, 0],
    rot: Vec3Tuple = [0, 0, 0],
  ): void {
    this.push(new THREE.CylinderGeometry(rt, rb, h, seg), bucket, colorHex, pos, rot);
  }

  torus(
    bucket: BucketKey,
    colorHex: number,
    r: number,
    tube: number,
    radialSegs = 8,
    tubularSegs = 28,
    pos: Vec3Tuple = [0, 0, 0],
    rot: Vec3Tuple = [0, 0, 0],
    arc = Math.PI * 2,
  ): void {
    this.push(new THREE.TorusGeometry(r, tube, radialSegs, tubularSegs, arc), bucket, colorHex, pos, rot);
  }

  /**
   * Sculpted beveled polygonal plate (chamfered aerospace armor slabs, portal ribs, hull cowls).
   */
  plate(
    bucket: BucketKey,
    colorHex: number,
    pts: Array<[number, number]>,
    depth: number,
    pos: Vec3Tuple = [0, 0, 0],
    rot: Vec3Tuple = [0, 0, 0],
    bevel = 0.25,
    scale: Vec3Tuple = [1, 1, 1],
  ): void {
    const shape = new THREE.Shape();
    pts.forEach(([x, y], idx) => {
      if (idx === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: Math.min(bevel, depth * 0.45),
      bevelSize: Math.min(bevel * 0.9, depth * 0.45),
      bevelSegments: 1,
      curveSegments: 4,
    });
    g.translate(0, 0, -depth / 2);
    this.push(g, bucket, colorHex, pos, rot, scale);
  }

  /**
   * Smooth multi-section lofted shell (tapered towers, aerodynamic carrier prows, nacelles, parabolic dishes).
   */
  loft(
    bucket: BucketKey,
    colorHex: number,
    rows: LoftRow[],
    segs = 12,
    power = 0.85,
    pos: Vec3Tuple = [0, 0, 0],
    rot: Vec3Tuple = [0, 0, 0],
    openEnds = false,
  ): void {
    const verts: number[] = [];
    const indices: number[] = [];
    const curve = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), power);

    for (const [y, rx, rz, xOff = 0, zOff = 0] of rows) {
      for (let s = 0; s < segs; s++) {
        const a = (s * Math.PI * 2) / segs;
        verts.push(xOff + rx * curve(Math.cos(a)), y, zOff + rz * curve(Math.sin(a)));
      }
    }

    for (let r = 0; r < rows.length - 1; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * segs + s;
        const b = r * segs + ((s + 1) % segs);
        const c = a + segs;
        const d = b + segs;
        indices.push(a, c, b, b, c, d);
      }
    }

    if (!openEnds) {
      // Bottom cap
      const first = rows[0];
      const bc = verts.length / 3;
      verts.push(first[3] ?? 0, first[0], first[4] ?? 0);
      for (let s = 0; s < segs; s++) {
        indices.push(bc, s, (s + 1) % segs);
      }
      // Top cap
      const last = rows[rows.length - 1];
      const tc = verts.length / 3;
      verts.push(last[3] ?? 0, last[0], last[4] ?? 0);
      const topStart = (rows.length - 1) * segs;
      for (let s = 0; s < segs; s++) {
        indices.push(tc, topStart + ((s + 1) % segs), topStart + s);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    this.push(g, bucket, colorHex, pos, rot);
  }

  /**
   * Structural strut connecting two 3D points directly (truss bracing, crane arms, arch buttresses).
   */
  strut(
    bucket: BucketKey,
    colorHex: number,
    a: Vec3Tuple,
    b: Vec3Tuple,
    radiusA: number,
    radiusB = radiusA,
    seg = 8,
  ): void {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    if (len < 0.01) return;
    const g = new THREE.CylinderGeometry(radiusB, radiusA, len, seg);
    const q = new THREE.Quaternion().setFromUnitVectors(this.up, dir.normalize());
    g.applyQuaternion(q);
    this.push(g, bucket, colorHex, [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5]);
  }

  /**
   * Curved parabolic orbital radar dish (used on Station A & Carrier comms arrays).
   */
  dish(
    bucket: BucketKey,
    colorHex: number,
    radius: number,
    depth: number,
    pos: Vec3Tuple,
    rot: Vec3Tuple,
  ): void {
    const pts: THREE.Vector2[] = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const r = 0.25 + t * radius;
      const y = t * t * depth;
      pts.push(new THREE.Vector2(r, y));
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const r = 0.25 + t * radius;
      const y = t * t * depth - 0.35;
      pts.push(new THREE.Vector2(r, y));
    }
    const g = new THREE.LatheGeometry(pts, 18);
    this.push(g, bucket, colorHex, pos, rot);
  }

  /**
   * Organic faceted ore asteroid chunk (used for Station C's captured asteroid).
   */
  oreRock(colorHex: number, radius: number, pos: Vec3Tuple, seed = 1): void {
    const g = new THREE.IcosahedronGeometry(radius, 2);
    const attr = g.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      const x = attr.getX(i), y = attr.getY(i), z = attr.getZ(i);
      const n =
        0.86 +
        0.16 * Math.sin(x * 0.42 + seed) * Math.cos(z * 0.38 - y * 0.25) +
        0.08 * Math.cos(y * 0.72 + x * 0.51);
      attr.setXYZ(i, x * n * 1.15, y * n * 0.85, z * n * 1.08);
    }
    g.computeVertexNormals();
    this.push(g, 'metal', colorHex, pos);
  }

  /**
   * Builds merged static meshes directly into `target` using shared PBR materials.
   */
  buildInto(
    target: THREE.Group,
    mats: {
      ceramic: THREE.Material;
      metal: THREE.Material;
      accent: THREE.Material;
      emissive: THREE.Material;
    },
    castShadow = true,
  ): void {
    const order: Array<[BucketKey, THREE.Material, boolean]> = [
      ['ceramic', mats.ceramic, castShadow],
      ['metal', mats.metal, castShadow],
      ['accent', mats.accent, castShadow],
      ['emissive', mats.emissive, false],
    ];
    for (const [key, mat, shadow] of order) {
      const list = this.buckets[key];
      if (!list.length) continue;
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      list.length = 0;
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = shadow;
      mesh.receiveShadow = key !== 'emissive';
      target.add(mesh);
    }
  }
}

export function createArchitectureMaterials(
  emissiveMat: THREE.Material,
  accentHex?: number,
): {
  ceramic: THREE.MeshPhysicalMaterial;
  metal: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  emissive: THREE.Material;
} {
  return {
    ceramic: new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      metalness: 0.2,
      roughness: 0.3,
      clearcoat: 0.32,
      clearcoatRoughness: 0.28,
    }),
    metal: new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.78,
      roughness: 0.38,
    }),
    accent: new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: accentHex ?? 0xffffff,
      metalness: 0.55,
      roughness: 0.3,
    }),
    emissive: emissiveMat,
  };
}

/**
 * Builds a monumental, sculpted futuristic Orbital Carrier Citadel & Shuttle Drydock
 * for Blue or Red spawn bases.
 * Preserves:
 *  - Open central launch/docking bay (x in [-11, +11], y in [-4, +11])
 *  - Shuttle docking point at local (0, +4, -22) (facing arena center along -Z!)
 *  - Exact world collider positions for the twin pontoons (x = ±18, y = -2, z = +12, r = 10.5)
 */
export function buildCarrierCitadel(
  team: TeamId,
  _textures: StarlightTexturePack,
): THREE.Group {
  const carrier = new THREE.Group();
  const accentHex = team === 'blue' ? 0x38bdf8 : 0xf43f5e;
  const trimHex = team === 'blue' ? ARCH_PALETTE.cobalt : ARCH_PALETTE.crimson;

  const beaconMat = new THREE.MeshBasicMaterial({ color: accentHex, toneMapped: false });
  const guideMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const amberBeaconMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, toneMapped: false });

  const f = new SpaceFoundry();

  // 1. Twin Sculpted Catapult Prow Pontoons (chamfered ceramic outer armor over dark titanium rib frames)
  for (const sx of [-1, 1] as const) {
    const px = sx * 18;
    // Lower armored structural keel (rx = +PI/2 maps local zOff -> -Y, so zOff = +2.2 places keel at y = -2.2)
    f.loft(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-24, 3.6, 2.2, px, 2.5],
        [-12, 5.4, 3.8, px, 2.0],
        [18, 5.8, 4.2, px, 1.8],
        [32, 4.4, 3.6, px, 2.0],
      ],
      8,
      0.75,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
    );

    // Sculpted ceramic prow cowl & armored outer hull shell (ry = -PI/2 maps -X prow tip -> -Z arena front!)
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramic,
      [
        [-25, -4.6],
        [-19, -5.8],
        [14, -5.8],
        [30, -4.2],
        [30, 3.2],
        [16, 4.8],
        [-16, 4.6],
        [-26, 1.4],
      ],
      6.4,
      [px + sx * 1.1, -1.2, 6],
      [0, -Math.PI / 2, 0],
      0.65,
    );

    // Angled armored side sponson fins (distinct dreadnought silhouette from afar & top-down!)
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramicWarm,
      [
        [0, -18],
        [9.5, -6],
        [10.5, 16],
        [4.2, 24],
        [0, 22],
      ],
      2.6,
      [px + sx * 4.5, -1.5, 10],
      [Math.PI / 2, 0, 0],
      0.45,
      [sx, 1, 1],
    );

    // Recessed faction trim stripe & catapult launch rail lights along inner hangar wall
    f.box('accent', trimHex, 0.9, 1.3, 44, [px - sx * 5.2, 1.4, 6]);
    f.box('emissive', accentHex, 0.45, 0.35, 44, [px - sx * 5.5, 0.3, 6]);
    f.box('emissive', accentHex, 0.45, 0.25, 42, [px - sx * 5.5, -4.8, 6]);

    // Exposed structural hangar rib buttresses along inner bay
    for (let i = 0; i < 6; i++) {
      const rz = -14 + i * 7.5;
      f.box('metal', ARCH_PALETTE.slate, 1.8, 7.6, 1.4, [px - sx * 5.1, -1.5, rz]);
      f.box('ceramic', ARCH_PALETTE.ceramic, 2.2, 2.8, 2.2, [px - sx * 4.4, 3.6, rz], [0, 0, sx * 0.25]);
    }

    // Twin Heavy Rear Fusion Drive Nacelles + glowing thruster bells (z = +32)
    for (const dy of [-2.4, 1.4]) {
      f.cyl('metal', ARCH_PALETTE.basalt, 2.4, 3.2, 7.5, 14, [px + sx * 0.5, dy, 33], [Math.PI / 2, 0, 0]);
      f.torus('metal', ARCH_PALETTE.titanium, 2.75, 0.38, 8, 18, [px + sx * 0.5, dy, 36.8]);
      f.cyl('emissive', accentHex, 2.25, 2.25, 0.35, 14, [px + sx * 0.5, dy, 36.9], [Math.PI / 2, 0, 0]);
    }

    // Forward docking guide mast & beacon pylon framing the shuttle arrival corridor at z = -22!
    f.strut('metal', ARCH_PALETTE.titanium, [px - sx * 4.2, -5.5, -18], [px - sx * 5.5, 6.8, -23], 0.75, 0.45);
    f.box('ceramic', ARCH_PALETTE.ceramic, 2.2, 4.4, 3.2, [px - sx * 5.4, 6.2, -22.5]);
    f.box('emissive', accentHex, 0.55, 4.2, 0.65, [px - sx * 6.6, 6.2, -22.5]);
  }

  // 2. Sculpted Multi-Level Flight & Shuttle Recovery Deck Floor (y = -7.2)
  f.plate(
    'metal',
    ARCH_PALETTE.slate,
    [
      [-17, -22],
      [17, -22],
      [21, -8],
      [21, 28],
      [-21, 28],
      [-21, -8],
    ],
    2.4,
    [0, -7.2, 4],
    [Math.PI / 2, 0, 0],
    0.4,
  );
  // Illuminated runway center strips guiding shuttles & pilots into the hangar bay
  for (let i = 0; i < 5; i++) {
    const cz = -16 + i * 8.5;
    f.box('emissive', accentHex, 4.8, 0.2, 0.55, [0, -5.85, cz]);
    f.box('metal', ARCH_PALETTE.amber, 0.45, 0.22, 5.2, [-8.5, -5.85, cz]);
    f.box('metal', ARCH_PALETTE.amber, 0.45, 0.22, 5.2, [8.5, -5.85, cz]);
  }

  // 3. Monumental Overhead Command Citadel Bridge Arch (z = +18, y = +12..+26)
  f.plate(
    'ceramic',
    ARCH_PALETTE.ceramic,
    [
      [-26, -3.2],
      [-22, 3.8],
      [22, 3.8],
      [26, -3.2],
      [18, -3.2],
      [15, 0.8],
      [-15, 0.8],
      [-18, -3.2],
    ],
    9.5,
    [0, 12.2, 18],
    [0, 0, 0],
    0.55,
  );
  // Diagonal structural legs locking the command arch onto the twin pontoons
  for (const sx of [-1, 1] as const) {
    f.strut('metal', ARCH_PALETTE.basalt, [sx * 19, 3.2, 16], [sx * 21.5, 11.8, 18], 2.2, 1.8, 8);
    f.strut('ceramic', ARCH_PALETTE.ceramicWarm, [sx * 19, 3.2, 22], [sx * 21.5, 11.8, 20], 1.6, 1.4, 8);
  }

  // Tiered Command Bridge Tower with recessed armored viewport & twin sensor spires
  f.plate(
    'ceramic',
    ARCH_PALETTE.ceramic,
    [
      [-9.5, 0],
      [-7.2, 7.6],
      [7.2, 7.6],
      [9.5, 0],
    ],
    10.2,
    [0, 15.6, 18],
    [0, 0, 0],
    0.45,
  );
  // Recessed dark bridge observation deck + glowing command visor slit
  f.box('metal', ARCH_PALETTE.basalt, 13.8, 2.2, 10.8, [0, 19.6, 17.6]);
  f.box('emissive', accentHex, 12.6, 0.85, 0.45, [0, 19.6, 12.1]);
  // Dorsal radar wing & twin comms masts (strong far-range carrier skyline!)
  f.box('metal', ARCH_PALETTE.titanium, 22, 0.9, 2.4, [0, 24.4, 19]);
  f.dish('ceramic', ARCH_PALETTE.ceramic, 3.6, 1.3, [0, 25.4, 19], [-Math.PI * 0.35, 0, 0]);
  for (const sx of [-1, 1] as const) {
    f.cyl('metal', ARCH_PALETTE.titanium, 0.25, 0.65, 12, 8, [sx * 9.5, 27.5, 19]);
    f.box('emissive', accentHex, 0.55, 2.2, 0.55, [sx * 9.5, 32.8, 19]);
    // Aft dorsal radiator fins
    f.plate(
      'metal',
      ARCH_PALETTE.solar,
      [
        [0, 0],
        [10.5, 4.5],
        [11.2, 1.2],
        [0, -3.2],
      ],
      0.55,
      [sx * 9.2, 18.5, 24.5],
      [0.25, 0, 0],
      0.1,
      [sx, 1, 1],
    );
  }

  f.buildInto(carrier, createArchitectureMaterials(beaconMat), true);

  // 4. Dedicated Illuminated Shuttle Docking Throat Gates leading straight to (0, +4, -22)
  const gateGeo = new THREE.TorusGeometry(9.6, 0.16, 6, 36, Math.PI * 1.15);
  for (let i = 0; i < 3; i++) {
    const gz = -16 - i * 8.5;
    const gate = new THREE.Mesh(gateGeo, guideMat);
    gate.position.set(0, 4.0, gz);
    gate.rotation.z = -Math.PI * 0.075;
    carrier.add(gate);

    // Side amber docking approach strobes
    for (const sx of [-1, 1] as const) {
      const marker = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.4, 0.45), amberBeaconMat);
      marker.position.set(sx * 9.8, 4.0, gz);
      carrier.add(marker);
    }
  }

  // Holographic Hangar Safe-Zone Field Ring
  const hangarRing = new THREE.Mesh(
    new THREE.TorusGeometry(22, 0.08, 8, 48),
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.48,
    }),
  );
  hangarRing.rotation.x = Math.PI / 2;
  hangarRing.position.set(0, -5.5, -2);
  carrier.add(hangarRing);

  return carrier;
}

export interface StationArchitectureRig {
  animate: (time: number, contested: boolean, stockRatio?: number, stationState?: string) => void;
}

/**
 * Builds 3 unmistakably distinct futuristic orbital industrial station architectures so players
 * can identify Station A, B, and C from 500m+ away even with ALL HUD markers turned off,
 * and visually locate the exact transport shuttle docking entrance at y = +18!
 *
 *  - A (Refinery & Radar Spire): Tall vertical silhouette (~72m tall) — clustered cyan refinery
 *    distillation pipe stacks + twin high-altitude parabolic radar dishes + side C-ring docking funnel.
 *  - B (Core Mega-Port): Massive wide horizontal silhouette (~82m wide) — monumental dual inclined
 *    ceramic through-arches framing a completely open Z-axis shuttle flight tunnel at y = +18!
 *  - C (Asteroid Claw Dock): Asymmetric 3-arm industrial mining crane gripping a suspended glowing
 *    mineral-veined asteroid below, with open-top crane loading berth and amber ore hoist beam.
 */
export function buildStationArchitecture(
  ptGroup: THREE.Group,
  id: ControlPointId,
  captureRadius: number,
  coreMat: THREE.MeshStandardMaterial,
): StationArchitectureRig {
  const f = new SpaceFoundry();
  const stateBeaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
  const siloFillMat = new THREE.MeshStandardMaterial({
    color: id === 'A' ? 0x38bdf8 : id === 'B' ? 0xffb347 : 0xf59e0b,
    emissive: id === 'A' ? 0x0ea5e9 : id === 'B' ? 0xf59e0b : 0xd97706,
    emissiveIntensity: 1.05,
    roughness: 0.24,
    metalness: 0.25,
  });
  const approachMat = new THREE.MeshBasicMaterial({
    color: id === 'A' ? 0x38bdf8 : id === 'B' ? 0xfbbf24 : 0xfb923c,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const siloFills: THREE.Mesh[] = [];
  const animatedRotors: THREE.Object3D[] = [];
  const approachGates: THREE.Mesh[] = [];
  let gantryGroup: THREE.Group | null = null;
  let drillArmGroup: THREE.Group | null = null;

  if (id === 'A') {
    // =========================================================================
    // STATION A · 苍穹精炼中继站 — TALL VERTICAL REFINERY & PARABOLIC DISH SPIRE
    // Skyline: Narrow tall vertical needle (W ~ 34m, H ~ 76m, aspect H/W > 2.1)
    // =========================================================================
    // Sculpted vertical ceramic central distillation spine (y = -24 .. +28)
    f.loft(
      'ceramic',
      ARCH_PALETTE.ceramic,
      [
        [-24, 2.2, 2.2],
        [-14, 4.4, 4.4],
        [-2, 5.2, 5.2],
        [10, 4.6, 4.6],
        [24, 3.4, 3.4],
        [30, 2.0, 2.0],
      ],
      8,
      0.88,
    );
    // Dark titanium exo-truss collars separating vertical refinery decks
    for (const cy of [-14, -4, 6, 16, 25]) {
      f.torus('metal', ARCH_PALETTE.basalt, 5.4, 0.72, 6, 16, [0, cy, 0], [Math.PI / 2, 0, 0]);
      f.torus('emissive', 0x38bdf8, 5.85, 0.14, 6, 24, [0, cy + 0.55, 0], [Math.PI / 2, 0, 0]);
    }

    // 4 Clustered Vertical Cryogenic Refinery Pipe Stacks (iconic industrial refinery silhouette!)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const px = Math.cos(a) * 6.8;
      const pz = Math.sin(a) * 6.8;
      f.cyl('metal', ARCH_PALETTE.titanium, 1.05, 1.15, 34, 10, [px, 3, pz]);
      f.cyl('ceramic', ARCH_PALETTE.ceramicWarm, 1.45, 1.45, 3.2, 10, [px, -11, pz]);
      f.cyl('ceramic', ARCH_PALETTE.ceramicWarm, 1.45, 1.45, 3.2, 10, [px, 16, pz]);
      f.strut('metal', ARCH_PALETTE.basalt, [0, 12, 0], [px, 14, pz], 0.55, 0.55);
      f.strut('metal', ARCH_PALETTE.basalt, [0, -8, 0], [px, -10, pz], 0.55, 0.55);
    }

    // High-Altitude Twin Parabolic Orbital Radar Dishes & Tall Telemetry Spire (y = +26..+44!)
    // Clearly visible above the shuttle berth from 600m away!
    f.cyl('metal', ARCH_PALETTE.titanium, 0.5, 1.35, 18, 10, [0, 35, 0]);
    f.cyl('emissive', 0x38bdf8, 0.32, 0.32, 8, 8, [0, 42, 0]);
    for (const sx of [-1, 1] as const) {
      f.strut('metal', ARCH_PALETTE.slate, [0, 29, 0], [sx * 9.5, 33.5, 0], 0.7, 0.55);
      f.dish('ceramic', ARCH_PALETTE.ceramic, 6.2, 2.3, [sx * 10.5, 34, 0], [0.25, 0, sx * -0.58]);
      f.cyl('metal', ARCH_PALETTE.basalt, 0.25, 0.55, 4.2, 8, [sx * 12.2, 35.4, 0], [0, 0, sx * -0.58]);
      // Side vertical solar-radiator fins giving crisp vertical balance
      f.plate(
        'metal',
        ARCH_PALETTE.solar,
        [
          [0, -10],
          [5.5, -7],
          [6.2, 8],
          [0, 10],
        ],
        0.5,
        [sx * 8.4, 2, 0],
        [0, 0, 0],
        0.12,
        [sx, 1, 1],
      );
      f.box('ceramic', ARCH_PALETTE.ceramic, 0.9, 20.5, 1.2, [sx * 8.4, 2, 0]);
    }

    // Elevated Side-Cantilevered Shuttle Transfer Docking Gate at y = +18 (aligned with Z-axis convoy lane!)
    for (const sx of [-1, 1] as const) {
      f.strut('ceramic', ARCH_PALETTE.ceramic, [sx * 5.2, 13, 0], [sx * 10.5, 18, 0], 0.95, 0.75);
      f.box('metal', ARCH_PALETTE.basalt, 1.6, 6.5, 9.5, [sx * 10.8, 18, 0]);
      f.box('emissive', 0x38bdf8, 0.35, 4.8, 8.6, [sx * 9.9, 18, 0]);
    }
    // Translucent cyan refinery distillation silos (left & right, scaling vertically with stock!)
    for (const sx of [-6.4, 6.4]) {
      const cage = new THREE.Mesh(
        new THREE.CylinderGeometry(1.75, 1.75, 12.5, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc, wireframe: true, transparent: true, opacity: 0.32 }),
      );
      cage.position.set(sx, -1.5, 6.2);
      ptGroup.add(cage);

      const fill = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.38, 11.4, 10), siloFillMat);
      fill.position.set(sx, -7.2, 6.2);
      fill.scale.y = 0.08;
      ptGroup.add(fill);
      siloFills.push(fill);
    }

    // Rotating cryogenic condenser turbine beneath refinery tower (y = -21)
    drillArmGroup = new THREE.Group();
    drillArmGroup.position.y = -20;
    const rotorF = new SpaceFoundry();
    rotorF.torus('metal', ARCH_PALETTE.titanium, 5.2, 0.55, 8, 24, [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      rotorF.box(
        'ceramic',
        ARCH_PALETTE.ceramicWarm,
        4.6,
        1.1,
        0.45,
        [Math.cos(a) * 3.8, 0, Math.sin(a) * 3.8],
        [0.45, -a, 0],
      );
    }
    rotorF.buildInto(drillArmGroup, createArchitectureMaterials(stateBeaconMat), false);
    ptGroup.add(drillArmGroup);
    animatedRotors.push(drillArmGroup);

    // Illuminated shuttle approach rings along Z axis at y = +18
    for (const sz of [-12, 12]) {
      const gate = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.18, 6, 32), approachMat);
      gate.position.set(0, 18, sz);
      ptGroup.add(gate);
      approachGates.push(gate);
    }
  } else if (id === 'B') {
    // =========================================================================
    // STATION B · 星核主矿港 — MONUMENTAL HORIZONTAL THROUGH-PORT MEGA-STATION
    // Skyline: Unmistakable colossal double-arch horizontal spaceport (W ~ 82m, H ~ 46m)
    // Open through-corridor along Z axis at y = +18 (x in [-13, +13], y in [+12, +26])!
    // =========================================================================
    // 1. Lower Armored Reactor Cradle & Ventral Collector Ring (y = -15 .. +10, clear of y = +18 corridor!)
    f.loft(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-16, 4.5, 4.5],
        [-11, 8.8, 8.8],
        [-6, 11.2, 11.2],
        [-2, 9.6, 9.6],
      ],
      12,
      0.85,
    );
    f.torus('ceramic', ARCH_PALETTE.ceramic, 12.2, 1.65, 8, 32, [0, -6.5, 0], [Math.PI / 2, 0, 0]);
    f.torus('emissive', 0xfbbf24, 13.7, 0.24, 6, 36, [0, -6.5, 0], [Math.PI / 2, 0, 0]);

    // 4 Heavy Armored Reactor Buttress Pylons supporting the upper through-port flight deck
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const rx = Math.cos(a) * 11.5;
      const rz = Math.sin(a) * 11.5;
      f.strut('ceramic', ARCH_PALETTE.ceramic, [rx * 0.85, -10, rz * 0.85], [rx * 1.15, 10.5, rz * 1.15], 1.8, 1.5, 8);
      f.strut('metal', ARCH_PALETTE.slate, [rx * 0.55, -12, rz * 0.55], [rx * 0.9, 8.5, rz * 0.9], 0.9, 0.9, 6);
    }

    // 2. MONUMENTAL DUAL THROUGH-PORT ARCHWAYS at z = -17 and z = +17 (THE FAR-RANGE LANDMARK!)
    // Inner opening: x in [-13.5, +13.5], y in [+11.5, +27.5] — 100% open for shuttles & ships!
    for (const sz of [-17, 17] as const) {
      // Sculpted chamfered portal arch crown & twin slanted legs
      f.plate(
        'ceramic',
        ARCH_PALETTE.ceramic,
        [
          [-24, 6],
          [-21, 28],
          [-14, 34.5],
          [14, 34.5],
          [21, 28],
          [24, 6],
          [16.5, 6],
          [14.2, 26.2],
          [10.8, 28.8],
          [-10.8, 28.8],
          [-14.2, 26.2],
          [-16.5, 6],
        ],
        4.6,
        [0, 0, sz],
        [0, 0, 0],
        0.55,
      );
      // Recessed dark titanium inner gate lining & glowing amber/team portal strip!
      f.box('metal', ARCH_PALETTE.basalt, 24, 1.8, 5.2, [0, 28.4, sz]);
      f.box('emissive', 0xfbbf24, 21.6, 0.55, 5.4, [0, 27.6, sz]);
      for (const sx of [-1, 1] as const) {
        f.box('accent', ARCH_PALETTE.amber, 1.4, 14, 5.1, [sx * 15.6, 17.5, sz]);
        f.box('emissive', 0xfbbf24, 0.45, 13.5, 5.3, [sx * 14.7, 17.5, sz]);
      }
      // Crown beacon towers atop each arch (visible at 600m!)
      f.box('ceramic', ARCH_PALETTE.ceramicWarm, 11.5, 3.8, 3.6, [0, 35.8, sz]);
      f.box('emissive', 0xfbbf24, 9.5, 0.65, 3.8, [0, 37.8, sz]);
    }

    // 3. Twin Massive Horizontal Side Wing-Piers & Longitudinal Port Bridges (x = ±18 .. ±40!)
    // Gives Station B its massive ~82m wide horizontal spaceport silhouette!
    for (const sx of [-1, 1] as const) {
      // Longitudinal girder tying North & South arches together along the open corridor sides
      f.box('ceramic', ARCH_PALETTE.ceramic, 4.8, 6.2, 39, [sx * 19.5, 11.5, 0]);
      f.box('metal', ARCH_PALETTE.basalt, 2.2, 3.4, 38, [sx * 16.5, 11.5, 0]);
      f.box('emissive', 0xfbbf24, 0.4, 0.45, 38, [sx * 15.2, 12.2, 0]);

      // Swept Horizontal Outrigger Wing-Piers (extends to x = ±40m!)
      f.plate(
        'ceramic',
        ARCH_PALETTE.ceramic,
        [
          [16, -6],
          [38, -3.2],
          [41, 0],
          [38, 3.8],
          [16, 7.2],
        ],
        8.5,
        [0, 10.5, 0],
        [0, 0, 0],
        0.55,
        [sx, 1, 1],
      );
      // Dark titanium under-truss & outboard docking pylons
      f.box('metal', ARCH_PALETTE.slate, 22, 3.8, 12, [sx * 28.5, 5.2, 0]);
      f.box('accent', ARCH_PALETTE.amber, 16, 1.1, 9.2, [sx * 28.5, 14.8, 0]);
      // Outboard wingtip vertical stabilizer pods
      f.box('ceramic', ARCH_PALETTE.ceramicWarm, 3.6, 15.5, 8.2, [sx * 39.5, 10.5, 0]);
      f.box('emissive', 0xfbbf24, 0.55, 12.5, 1.2, [sx * 41.5, 10.5, 0]);
    }

    // 4. Lower Shuttle Landing Deck Runway Floor beneath the open corridor (y = +10.2, z = -22..+22)
    f.box('metal', ARCH_PALETTE.slate, 26, 1.6, 44, [0, 10.2, 0]);
    for (let i = -3; i <= 3; i++) {
      f.box('emissive', 0xfbbf24, 6.5, 0.22, 0.75, [0, 11.15, i * 6.0]);
    }

    // Translucent Ore Silos integrated into the twin side piers (scale Y with stock!)
    for (const sx of [-15.2, 15.2]) {
      const cage = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.1, 11.8, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfde68a, wireframe: true, transparent: true, opacity: 0.35 }),
      );
      cage.position.set(sx, 1.2, 0);
      ptGroup.add(cage);

      const fill = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 10.8, 10), siloFillMat);
      fill.position.set(sx, -4.0, 0);
      fill.scale.y = 0.08;
      ptGroup.add(fill);
      siloFills.push(fill);
    }

    // Underside Plasma Tap Turbine Ring (y = -17)
    drillArmGroup = new THREE.Group();
    drillArmGroup.position.y = -17;
    const underF = new SpaceFoundry();
    underF.torus('metal', ARCH_PALETTE.titanium, 7.2, 0.7, 8, 28, [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      underF.box('ceramic', ARCH_PALETTE.ceramicWarm, 1.8, 4.2, 2.8, [Math.cos(a) * 7.2, -1.6, Math.sin(a) * 7.2], [0, -a, 0]);
    }
    underF.buildInto(drillArmGroup, createArchitectureMaterials(stateBeaconMat), false);
    ptGroup.add(drillArmGroup);
    animatedRotors.push(drillArmGroup);

    // Sequential Illuminated Shuttle Approach Chevron Gates extending out along +Z and -Z at y = +18!
    for (const gz of [-26, -21, 21, 26]) {
      const gate = new THREE.Mesh(new THREE.TorusGeometry(9.2, 0.22, 6, 36, Math.PI * 1.2), approachMat);
      gate.position.set(0, 18.2, gz);
      gate.rotation.z = -Math.PI * 0.1;
      ptGroup.add(gate);
      approachGates.push(gate);
    }
  } else {
    // =========================================================================
    // STATION C · 陨石开采坞 — ASYMMETRIC 3-ARM INDUSTRIAL MINING CLAW & CAPTURED ASTEROID
    // Skyline: Unmistakable 3-pronged orbital excavator claw gripping a mineral asteroid!
    // =========================================================================
    // Central heavy industrial winch & crusher core (y = -8 .. +12)
    f.loft(
      'metal',
      ARCH_PALETTE.slate,
      [
        [-8, 5.4, 5.4],
        [0, 6.8, 6.8],
        [8, 5.8, 5.8],
        [12, 4.2, 4.2],
      ],
      6,
      0.9,
    );
    f.torus('accent', ARCH_PALETTE.amber, 7.2, 0.85, 6, 18, [0, 4.5, 0], [Math.PI / 2, 0, 0]);

    // 3 Colossal Articulated 120-Degree Cantilevered Mining Claw Booms (spans ~66m wide!)
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + 0.35;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Upper shoulder boom angling outward & upward to r = 27, y = +17
      f.strut('ceramic', ARCH_PALETTE.ceramic, [ca * 6, 5, sa * 6], [ca * 26, 16, sa * 26], 2.2, 1.65, 8);
      f.strut('accent', ARCH_PALETTE.amber, [ca * 6, 8.2, sa * 6], [ca * 25.5, 19.2, sa * 25.5], 0.95, 0.8, 6);
      // Heavy industrial elbow housing with warning beacon
      f.box('ceramic', ARCH_PALETTE.ceramicWarm, 5.8, 6.4, 5.2, [ca * 26.5, 16.5, sa * 26.5], [0, -a, 0]);
      f.box('emissive', 0xfb923c, 1.2, 5.4, 5.4, [ca * 29.2, 16.5, sa * 29.2], [0, -a, 0]);
      // Lower converging excavator jaw plunging down to grip the suspended asteroid at y = -18!
      f.strut('metal', ARCH_PALETTE.basalt, [ca * 26.5, 14, sa * 26.5], [ca * 21, -8, sa * 21], 1.75, 1.45, 8);
      f.strut('accent', ARCH_PALETTE.amberDark, [ca * 21, -8, sa * 21], [ca * 10.5, -18.5, sa * 10.5], 1.5, 0.85, 6);
      // Glowing plasma cutter tip biting into the captured ore rock
      f.box('emissive', 0xfbbf24, 1.1, 1.1, 3.2, [ca * 10.2, -18.5, sa * 10.2], [0, -a, 0]);
      // Overhead cantilevered guide boom framing the y = +18 shuttle loading berth
      f.strut('metal', ARCH_PALETTE.titanium, [ca * 24, 18.5, sa * 24], [ca * 11, 24.5, sa * 11], 0.85, 0.55, 6);
      f.box('emissive', 0xfb923c, 1.6, 0.65, 1.6, [ca * 11, 24.5, sa * 11]);
    }

    // Captured Mineral-Veined Ore Asteroid suspended inside the 3 mining jaws (y = -18)
    f.oreRock(ARCH_PALETTE.oreRock, 9.6, [0, -18.5, 0], 1.7);
    // Glowing amber mineral veins protruding from the captured asteroid
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      f.box(
        'emissive',
        0xf59e0b,
        1.1,
        3.6,
        1.1,
        [Math.cos(a) * 8.2, -18.2 + (i % 2) * 2.4, Math.sin(a) * 8.2],
        [0.4, a, 0.35],
      );
    }

    // Dual Armored Ore Hopper Silos (scale Y with stock!)
    for (const sx of [-8.8, 8.8]) {
      const cage = new THREE.Mesh(
        new THREE.CylinderGeometry(2.15, 1.85, 10.5, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfdba74, wireframe: true, transparent: true, opacity: 0.36 }),
      );
      cage.position.set(sx, 2.2, 0);
      ptGroup.add(cage);

      const fill = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.5, 9.6, 8), siloFillMat);
      fill.position.set(sx, -2.5, 0);
      fill.scale.y = 0.08;
      ptGroup.add(fill);
      siloFills.push(fill);
    }

    // Rotating Tri-Drill Core Auger excavating straight into the asteroid (y = -8)
    drillArmGroup = new THREE.Group();
    drillArmGroup.position.y = -9;
    const augerF = new SpaceFoundry();
    augerF.cyl('metal', ARCH_PALETTE.titanium, 2.6, 0.6, 9.5, 8, [0, -2, 0]);
    for (let d = 0; d < 3; d++) {
      const ang = (d * Math.PI * 2) / 3;
      augerF.box('accent', ARCH_PALETTE.amber, 0.9, 6.2, 1.8, [Math.cos(ang) * 3.2, -1.5, Math.sin(ang) * 3.2], [0, -ang, 0.25]);
    }
    augerF.buildInto(drillArmGroup, createArchitectureMaterials(stateBeaconMat), false);
    ptGroup.add(drillArmGroup);
    animatedRotors.push(drillArmGroup);

    // Articulated Overhead Loading Crane Gantry (swings above y = +25 — never blocks the y = +18 shuttle!)
    gantryGroup = new THREE.Group();
    gantryGroup.position.y = 25.5;
    const craneF = new SpaceFoundry();
    craneF.box('metal', ARCH_PALETTE.slate, 18, 1.4, 2.4, [0, 0, 0]);
    craneF.box('accent', ARCH_PALETTE.amber, 16, 0.6, 2.7, [0, 0.8, 0]);
    for (const sx of [-8.2, 8.2]) {
      craneF.box('emissive', 0xfbbf24, 1.1, 2.8, 1.1, [sx, -1.4, 0]);
    }
    craneF.buildInto(gantryGroup, createArchitectureMaterials(stateBeaconMat), false);
    ptGroup.add(gantryGroup);

    // Vertical glowing ore-hoist beam connecting captured asteroid to shuttle berth
    const hoistBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 2.2, 24, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    hoistBeam.position.y = 4;
    ptGroup.add(hoistBeam);

    // Shuttle approach halo at y = +18
    const halo = new THREE.Mesh(new THREE.TorusGeometry(8.6, 0.22, 6, 36), approachMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 14.5;
    ptGroup.add(halo);
    approachGates.push(halo);
  }

  // 4 Sculpted Orbital Shield Cover Bastions around each station (exact footprint & collider r = 5.8!)
  const stationTrimHex = id === 'A' ? ARCH_PALETTE.cobalt : id === 'B' ? ARCH_PALETTE.amber : ARCH_PALETTE.amberDark;
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const dist = captureRadius * 0.62;
    const bx = Math.cos(ang) * dist;
    const bz = Math.sin(ang) * dist;
    const by = i % 2 === 0 ? 4.5 : -4.5;
    const yaw = Math.atan2(-bx, -bz);

    // Chamfered ceramic blast shield matching 12 x 7.5 x 3.2 collision volume
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramic,
      [
        [-5.8, -2.8],
        [-4.2, -3.7],
        [4.2, -3.7],
        [5.8, -2.8],
        [5.8, 2.8],
        [4.2, 3.7],
        [-4.2, 3.7],
        [-5.8, 2.8],
      ],
      2.6,
      [bx, by, bz],
      [0, yaw, 0],
      0.32,
    );
    // Dark structural reinforcement backing + accent bumper rails + corner beacon strips
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const placeLocal = (lx: number, ly: number, lz: number, fn: (wx: number, wy: number, wz: number) => void) => {
      fn(bx + lx * cosY + lz * sinY, by + ly, bz - lx * sinY + lz * cosY);
    };
    placeLocal(0, 0, 0, (wx, wy, wz) => f.box('metal', ARCH_PALETTE.basalt, 7.6, 4.2, 3.25, [wx, wy, wz], [0, yaw, 0]));
    for (const sx of [-1, 1] as const) {
      placeLocal(sx * 5.2, 0, 0, (wx, wy, wz) =>
        f.box('accent', stationTrimHex, 1.15, 7.2, 3.4, [wx, wy, wz], [0, yaw, 0]),
      );
      placeLocal(sx * 5.2, 2.6, 0, (wx, wy, wz) =>
        f.box('emissive', 0x38bdf8, 1.25, 0.4, 3.55, [wx, wy, wz], [0, yaw, 0]),
      );
    }
  }

  f.buildInto(ptGroup, createArchitectureMaterials(coreMat), true);

  const animate = (
    time: number,
    _contested: boolean,
    stockRatio = 0,
    stationState?: string,
  ) => {
    const isActiveIndustrial =
      stationState === 'mining' ||
      stationState === 'refining' ||
      stationState === 'loading' ||
      stationState === 'dispatching';

    if (drillArmGroup) {
      drillArmGroup.rotation.y = time * (isActiveIndustrial ? 1.45 : 0.28);
    }
    if (gantryGroup) {
      gantryGroup.rotation.y =
        stationState === 'loading' || stationState === 'dispatching'
          ? Math.sin(time * 2.2) * 0.65
          : time * 0.2;
    }

    const clampedStock = Math.max(0.06, Math.min(1, stockRatio));
    for (const fill of siloFills) {
      fill.scale.y = clampedStock;
      const baseBottom = id === 'A' ? -7.2 : id === 'B' ? -4.0 : -2.5;
      const halfSpan = id === 'A' ? 5.7 : id === 'B' ? 5.4 : 4.8;
      fill.position.y = baseBottom + clampedStock * halfSpan;
    }

    // Sequential approach gate pulse (stronger & faster during loading/dispatching!)
    const isDockActive = stationState === 'loading' || stationState === 'dispatching';
    approachMat.opacity = isDockActive
      ? 0.56 + 0.34 * Math.sin(time * 6.5)
      : 0.34 + 0.14 * Math.sin(time * 2.2);
    for (let i = 0; i < approachGates.length; i++) {
      const wave = 1 + (isDockActive ? 0.045 : 0.015) * Math.sin(time * 4.2 - i * 0.9);
      approachGates[i].scale.setScalar(wave);
    }

    if (stationState === 'damaged') {
      siloFillMat.emissive.setHex(0xef4444);
      stateBeaconMat.color.setHex(0xef4444);
      approachMat.color.setHex(0xef4444);
    } else if (stationState === 'repairing') {
      siloFillMat.emissive.setHex(0x34d399);
      stateBeaconMat.color.setHex(0x34d399);
      approachMat.color.setHex(0x34d399);
    } else if (isDockActive) {
      siloFillMat.emissive.setHex(0xfbbf24);
      stateBeaconMat.color.setHex(0xfbbf24);
      approachMat.color.setHex(0xfbbf24);
    } else {
      const idleHex = id === 'A' ? 0x38bdf8 : id === 'B' ? 0xfbbf24 : 0xfb923c;
      siloFillMat.emissive.setHex(idleHex);
      stateBeaconMat.color.setHex(idleHex);
      approachMat.color.setHex(idleHex);
    }
  };

  return { animate };
}

export interface ShuttleRigParts {
  group: THREE.Group;
  plumeMat: THREE.MeshBasicMaterial;
  shieldMesh: THREE.Mesh;
  shieldMat: THREE.ShaderMaterial;
  cargoMat: THREE.MeshStandardMaterial;
  beamMesh: THREE.Mesh;
}

/**
 * Builds a sleek, futuristic Armored Orbital Transport Freighter (merged static ceramic/metal hull,
 * exposed glowing twin energy cargo canisters, twin swept outrigger thruster nacelles,
 * animated ringed docking tractor beam, and high-visibility Fresnel hex-grid energy shield dome).
 * Oriented with prow along +Z and engines at -Z (matching TransportShuttleNet.yaw).
 */
export function buildShuttleFreighter(team: TeamId): ShuttleRigParts {
  const g = new THREE.Group();
  const teamHex = team === 'blue' ? 0x38bdf8 : 0xf43f5e;
  const trimHex = team === 'blue' ? ARCH_PALETTE.cobalt : ARCH_PALETTE.crimson;

  const teamGlowMat = new THREE.MeshBasicMaterial({ color: teamHex, toneMapped: false });
  const cargoMat = new THREE.MeshStandardMaterial({
    color: teamHex,
    emissive: teamHex,
    emissiveIntensity: 1.2,
    metalness: 0.3,
    roughness: 0.22,
  });

  const f = new SpaceFoundry();

  // 1. Sculpted Aerodynamic Ceramic Nose Prow & Dorsal Armored Spine (+Z forward!)
  f.loft(
    'ceramic',
    ARCH_PALETTE.ceramic,
    [
      [-7.6, 2.3, 1.5, 0, 0.2],
      [-2.5, 2.85, 1.95, 0, 0.15],
      [4.2, 2.45, 1.75, 0, 0.1],
      [7.8, 1.45, 1.05, 0, -0.1],
      [9.4, 0.35, 0.3, 0, -0.25],
    ],
    10,
    0.78,
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
  );
  // Dark titanium dorsal spine & armored ventral keel
  f.box('metal', ARCH_PALETTE.basalt, 1.8, 1.2, 13.8, [0, 1.65, -0.6]);
  f.box('metal', ARCH_PALETTE.slate, 3.6, 0.8, 12.2, [0, -1.65, -0.4]);

  // Sculpted Command Cockpit Canopy + glowing team optical bridge visor (+Z front!)
  f.plate(
    'metal',
    ARCH_PALETTE.basalt,
    [
      [-1.7, 0],
      [-1.2, 1.35],
      [1.2, 1.35],
      [1.7, 0],
    ],
    4.6,
    [0, 1.35, 4.6],
    [0, 0, 0],
    0.2,
  );
  f.box('emissive', teamHex, 2.8, 0.55, 0.55, [0, 1.95, 6.95]);
  // Dorsal comms sensor fin & faction identification crest (ry = -PI/2 sweeps fin tip aft along -Z!)
  f.plate(
    'ceramic',
    ARCH_PALETTE.ceramicWarm,
    [
      [-2.2, 0],
      [1.6, 0],
      [-1.4, 2.4],
      [-2.8, 2.1],
    ],
    0.42,
    [0, 2.1, -4.4],
    [0, -Math.PI / 2, 0],
    0.08,
  );
  f.box('accent', trimHex, 3.2, 0.35, 6.2, [0, 2.15, 0.4]);

  // 2. Twin Outrigger Cargo Cradles & Swept Vector Thruster Nacelles (strong distinctive silhouette!)
  for (const sx of [-1, 1] as const) {
    // Structural outrigger pylons
    f.strut('metal', ARCH_PALETTE.slate, [sx * 2.1, 0.3, 1.2], [sx * 4.4, -0.2, 0.4], 0.52, 0.45, 8);
    f.strut('metal', ARCH_PALETTE.slate, [sx * 2.1, 0.3, -4.2], [sx * 4.4, -0.2, -4.6], 0.52, 0.45, 8);
    // Ceramic armored cargo cradle cowls (open side ribs exposing the glowing energy canisters!)
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramic,
      [
        [-5.2, -1.3],
        [4.2, -1.3],
        [5.4, 0.4],
        [3.6, 1.5],
        [-4.8, 1.5],
      ],
      1.1,
      [sx * 4.65, -0.2, -0.6],
      [0, -Math.PI / 2, 0],
      0.18,
    );
    // Protective containment hoops around each cargo canister
    for (const cz of [-3.4, -0.6, 2.2]) {
      f.torus('metal', ARCH_PALETTE.titanium, 1.28, 0.16, 6, 16, [sx * 3.8, -0.2, cz]);
    }
    // Swept tactical winglet fin outside each nacelle (gives crisp chase-cam & top-down freighter read!)
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramicWarm,
      [
        [0, -4.8],
        [2.6, -5.8],
        [2.2, -1.8],
        [0, 1.4],
      ],
      0.38,
      [sx * 5.2, 0.15, -1.2],
      [Math.PI / 2, 0, sx * -0.18],
      0.1,
      [sx, 1, 1],
    );
    f.box('accent', trimHex, 1.8, 0.22, 4.6, [sx * 5.7, 0.25, -2.8]);

    // Rear Vector Thruster Nacelle Housing + glowing nozzle collar
    f.loft(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-9.2, 1.22, 1.22, sx * 3.4, -0.15],
        [-7.4, 1.42, 1.42, sx * 3.4, -0.15],
        [-5.6, 1.15, 1.15, sx * 3.4, -0.15],
      ],
      12,
      0.92,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
    );
    f.torus('emissive', teamHex, 1.12, 0.14, 6, 18, [sx * 3.4, -0.15, -9.25]);
  }

  f.buildInto(g, createArchitectureMaterials(teamGlowMat), true);

  // Separate live emissive cargo energy cells (intensify when under attack!)
  const cargoGeo = new THREE.CylinderGeometry(0.95, 0.95, 7.8, 10);
  cargoGeo.rotateX(Math.PI / 2);
  for (const sx of [-3.8, 3.8]) {
    const pod = new THREE.Mesh(cargoGeo, cargoMat);
    pod.position.set(sx, -0.2, -0.6);
    g.add(pod);
  }

  // Twin engine plasma plumes (-Z rear)
  const plumeMat = new THREE.MeshBasicMaterial({
    color: team === 'blue' ? 0x67e8f9 : 0xfb7185,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const plumeGeo = new THREE.ConeGeometry(1.18, 8.2, 10, 1, true);
  plumeGeo.rotateX(-Math.PI / 2);
  for (const sx of [-3.4, 3.4]) {
    const plume = new THREE.Mesh(plumeGeo, plumeMat);
    plume.position.set(sx, -0.15, -13.4);
    g.add(plume);
  }

  // High-visibility Fresnel + Hex-Band Energy Shield Shell (clearly readable from chase cam!)
  const shieldMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(teamHex) },
      uTime: { value: 0 },
      uBoost: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uBoost;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float fresnel = pow(1.0 - abs(dot(vNormalView, vViewDir)), 2.2);
        float ribs = smoothstep(0.78, 0.96, abs(sin(vLocalPos.z * 14.0 - uTime * 3.5)));
        float scan = smoothstep(0.84, 1.0, sin(vLocalPos.y * 12.0 + uTime * 2.4));
        float alpha = (0.09 + fresnel * 0.56 + ribs * 0.16 + scan * 0.12) * (0.75 + uBoost * 0.45);
        vec3 col = mix(uColor, vec3(0.92, 0.98, 1.0), fresnel * 0.55 + ribs * 0.25);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
        #include <colorspace_fragment>
      }
    `,
  });
  const shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), shieldMat);
  shieldMesh.scale.set(9.2, 6.4, 12.8);
  shieldMesh.visible = false;
  g.add(shieldMesh);

  // Loading / Docking downward energy tractor beam with concentric rings
  const beamMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 5.2, 19, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  beamMesh.position.y = -10.5;
  for (const ry of [-4, 0, 4]) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.4 + (4 - ry) * 0.28, 0.12, 6, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ry;
    beamMesh.add(ring);
  }
  beamMesh.visible = false;
  g.add(beamMesh);

  return { group: g, plumeMat, shieldMesh, shieldMat, cargoMat, beamMesh };
}
