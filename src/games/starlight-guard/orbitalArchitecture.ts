import { plateMap, plateUV } from './plating';
import { shieldDrumOffset } from '../../shared/starlight/arenaCollision';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ControlPointId, TeamId } from './starlightTypes';
import type { StarlightTexturePack } from './starlightModels';

type Vec3Tuple = [number, number, number];
type LoftRow = [y: number, rx: number, rz: number, xOff?: number, zOff?: number];

// Shared architectural palette: disciplined deep-space contrast.
// Basalt-navy structural skeleton stays dark; cool titanium frames mid-scale trusses;
// segmented matte-satin ceramic catches key light on beveled edges; industrial amber &
// faction hues are reserved for docking locks, operational cues, and allegiance.
export const ARCH_PALETTE = {
  ceramic: 0xdde6ef,
  ceramicWarm: 0xc9d5e0,
  titanium: 0x6f86a1,
  slate: 0x33445a,
  basalt: 0x162030,
  deepCore: 0x101826,
  amber: 0xe89436,
  amberDark: 0xa65f1e,
  cobalt: 0x2659c2,
  crimson: 0xd13254,
  solar: 0x1a356d,
  oreRock: 0x453e3d,
} as const;

type BucketKey = 'ceramic' | 'metal' | 'emissive' | 'accent';

/**
 * High-efficiency procedural sci-fi architectural geometry foundry.
 * Merges static structural sub-meshes into at most 4 draw calls per site
 * (ceramic outer armor, dark titanium/steel inner truss, faction/industrial accent metal,
 * and live emissive channel) with directional bevel shading in vertex colors so edges
 * remain legible in deep space, backlight, and unlit gray-box views.
 * Never emits InstancedMesh or multi-material arrays so geometry audits remain exact.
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
      const posAttr = geo.attributes.position;
      const normAttr = geo.attributes.normal;
      for (let i = 0; i < posAttr.count; i += 3) {
        const px = posAttr.getX(i),
          py = posAttr.getY(i),
          pz = posAttr.getZ(i);
        posAttr.setXYZ(i, posAttr.getX(i + 1), posAttr.getY(i + 1), posAttr.getZ(i + 1));
        posAttr.setXYZ(i + 1, px, py, pz);
        if (normAttr) {
          const nx = normAttr.getX(i),
            ny = normAttr.getY(i),
            nz = normAttr.getZ(i);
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
        const nz = normals.getZ(i);
        // Stronger directional cavity/edge separation so layered ribs & panel gaps read cleanly
        const shade = 0.78 + 0.21 * ny + 0.06 * nx + 0.03 * nz - 0.24 * Math.max(0, -ny);
        colors[i * 3] = Math.min(1, Math.max(0.011, tint.r * shade));
        colors[i * 3 + 1] = Math.min(1, Math.max(0.011, tint.g * shade));
        colors[i * 3 + 2] = Math.min(1, Math.max(0.011, tint.b * shade));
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

  plate(
    bucket: BucketKey,
    colorHex: number,
    pts: Array<[number, number]>,
    depth: number,
    pos: Vec3Tuple = [0, 0, 0],
    rot: Vec3Tuple = [0, 0, 0],
    bevel = 0.22,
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
   * Segmented curved arc rib (variable cross-section curved shell in XY plane, extruded along Z).
   * Used for layered ceramic ribs over dark load-bearing steel spines with deliberate seam gaps.
   */
  arcPlate(
    bucket: BucketKey,
    colorHex: number,
    rInner: number,
    rOuter: number,
    aStart: number,
    aEnd: number,
    depth: number,
    pos: Vec3Tuple = [0, 0, 0],
    rot: Vec3Tuple = [0, 0, 0],
    segs = 8,
    bevel = 0.16,
  ): void {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= segs; i++) {
      const a = aStart + ((aEnd - aStart) * i) / segs;
      pts.push([Math.cos(a) * rOuter, Math.sin(a) * rOuter]);
    }
    for (let i = segs; i >= 0; i--) {
      const a = aStart + ((aEnd - aStart) * i) / segs;
      pts.push([Math.cos(a) * rInner, Math.sin(a) * rInner]);
    }
    this.plate(bucket, colorHex, pts, depth, pos, rot, bevel);
  }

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
      const first = rows[0];
      const bc = verts.length / 3;
      verts.push(first[3] ?? 0, first[0], first[4] ?? 0);
      for (let s = 0; s < segs; s++) {
        indices.push(bc, s, (s + 1) % segs);
      }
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
   * Open diagonal steel truss rail along Z between zStart and zEnd.
   */
  trussRailZ(
    colorHex: number,
    x: number,
    yTop: number,
    yBot: number,
    zStart: number,
    zEnd: number,
    bays: number,
    chordR = 0.28,
  ): void {
    this.strut('metal', colorHex, [x, yTop, zStart], [x, yTop, zEnd], chordR, chordR, 6);
    this.strut('metal', colorHex, [x, yBot, zStart], [x, yBot, zEnd], chordR * 0.9, chordR * 0.9, 6);
    const dz = (zEnd - zStart) / bays;
    for (let i = 0; i <= bays; i++) {
      const z = zStart + i * dz;
      this.strut('metal', ARCH_PALETTE.basalt, [x, yBot, z], [x, yTop, z], chordR * 0.72, chordR * 0.72, 6);
      if (i < bays) {
        const zNext = z + dz;
        const fromTop = i % 2 === 0;
        this.strut(
          'metal',
          ARCH_PALETTE.slate,
          [x, fromTop ? yTop : yBot, z],
          [x, fromTop ? yBot : yTop, zNext],
          chordR * 0.62,
          chordR * 0.62,
          6,
        );
      }
    }
  }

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

  oreRock(colorHex: number, radius: number, pos: Vec3Tuple, seed = 1): void {
    const g = new THREE.IcosahedronGeometry(radius, 2);
    const attr = g.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      const x = attr.getX(i),
        y = attr.getY(i),
        z = attr.getZ(i);
      const n =
        0.84 +
        0.18 * Math.sin(x * 0.36 + seed) * Math.cos(z * 0.34 - y * 0.22) +
        0.09 * Math.cos(y * 0.62 + x * 0.45);
      attr.setXYZ(i, x * n * 1.18, y * n * 0.86, z * n * 1.12);
    }
    g.computeVertexNormals();
    this.push(g, 'metal', colorHex, pos);
  }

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
      if (key === 'ceramic' || key === 'metal') plateUV(merged, 5.6);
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
      map: plateMap,
      metalness: 0.36,
      roughness: 0.46,
      clearcoat: 0.28,
      clearcoatRoughness: 0.32,
    }),
    metal: new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: plateMap,
      metalness: 0.78,
      roughness: 0.37,
    }),
    accent: new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: accentHex ?? 0xffffff,
      metalness: 0.56,
      roughness: 0.32,
    }),
    emissive: emissiveMat,
  };
}

/**
 * Builds distinct futuristic Orbital Carrier Citadels & Shuttle Drydocks for Blue and Red teams.
 * Preserves:
 *  - Exact world collider positions for twin pontoons (x = ±18, y = -2, z = +12, r = 10.5)
 *  - Shuttle docking point at local (0, +4, -22) facing arena center along -Z
 *  - Wide, flared forward docking throat (|x| >= 16.2 completely clear for z in [-44, -10], y in [-3.5, +13])
 *    so oblique shuttle approaches from Stations A & C never clip carrier geometry.
 *  - Differentiated Blue (asymmetric twin-tower fleet carrier) vs Red (forward-swept wedge citadel + V-fins)
 *    silhouettes with identical tactical clearance.
 */
export function buildCarrierCitadel(
  team: TeamId,
  _textures: StarlightTexturePack,
): THREE.Group {
  const carrier = new THREE.Group();
  const isBlue = team === 'blue';
  const accentHex = isBlue ? 0x38bdf8 : 0xf43f5e;
  const trimHex = isBlue ? ARCH_PALETTE.cobalt : ARCH_PALETTE.crimson;

  const beaconMat = new THREE.MeshBasicMaterial({ color: accentHex, toneMapped: false });
  const f = new SpaceFoundry();

  if (isBlue) {
    // =========================================================================
    // BLUE CARRIER · 星联苍穹级
    // Asymmetric Naval Fleet-Carrier: Towering Starboard Cathedral Island (+X),
    // Low Stepped Port Cantilever Launch Wing (-X), Deep Armored Ventral Keel,
    // Open-Top Flight Deck (NO overhead goalpost bar!).
    // Preserves pontoon colliders at local (±18, -2, +12) r=10.5 and clear throat |x|<17!
    // =========================================================================

    // 1. Twin Load-Bearing Pontoon Spines (asymmetric height & profile)
    for (const sx of [-1, 1] as const) {
      const px = sx * 21.5;
      const topScale = sx > 0 ? 1.18 : 0.88;
      f.loft(
        'metal',
        ARCH_PALETTE.basalt,
        [
          [-10, 3.1, 2.5 * topScale, px, 2.0],
          [0, 4.4, 3.7 * topScale, px, 1.8],
          [20, 4.8, 4.0 * topScale, px, 1.7],
          [33, 3.6, 3.2 * topScale, px, 1.9],
        ],
        8,
        0.78,
        [0, 0, 0],
        [Math.PI / 2, 0, 0],
      );

      // Inner recessed drydock rib gallery framing the open deck (|x| >= 17.0)
      f.trussRailZ(ARCH_PALETTE.slate, sx * 17.4, 2.2, -4.8, -9, 27, 8, 0.34);
      f.box('accent', trimHex, 0.72, 0.9, 36, [sx * 17.1, 1.5, 9]);
      f.box('emissive', accentHex, 0.3, 0.26, 34, [sx * 16.85, 0.4, 9]);
      f.box('emissive', accentHex, 0.3, 0.2, 34, [sx * 16.85, -4.8, 9]);

      for (let i = 0; i < 6; i++) {
        const rz = -7 + i * 6.6;
        f.box('metal', ARCH_PALETTE.basalt, 1.5, 7.0, 1.2, [sx * 18.0, -1.6, rz]);
      }

      // Twin Rear Fusion Drives per flank (z = +33..+38)
      for (const dy of [-2.4, 1.4]) {
        f.cyl('metal', ARCH_PALETTE.basalt, 2.2, 3.0, 7.2, 14, [px + sx * 0.4, dy, 33.5], [Math.PI / 2, 0, 0]);
        f.torus('metal', ARCH_PALETTE.titanium, 2.55, 0.36, 8, 18, [px + sx * 0.4, dy, 37.2]);
        f.cyl('emissive', accentHex, 2.05, 2.05, 0.32, 14, [px + sx * 0.4, dy, 37.3], [Math.PI / 2, 0, 0]);
      }

      // Wide-flared Forward Docking Guide Arms (swept outward to |x|=22.8 at z=-23.5)
      f.strut('metal', ARCH_PALETTE.slate, [px - sx * 1.8, -4.8, -10], [sx * 22.8, -1.4, -23.5], 1.1, 0.7, 8);
      f.strut('metal', ARCH_PALETTE.titanium, [sx * 22.8, -1.4, -23.5], [sx * 22.0, 5.4, -23.5], 0.62, 0.42, 8);
      f.box('ceramic', ARCH_PALETTE.ceramic, 2.1, 4.0, 2.8, [sx * 22.4, 5.2, -23.5]);
      f.box('accent', ARCH_PALETTE.amber, 0.6, 3.4, 1.0, [sx * 21.1, 5.2, -23.5]);
      f.box('emissive', accentHex, 0.36, 3.0, 0.45, [sx * 20.6, 5.2, -23.5]);
    }

    // 2. Towering Asymmetric Starboard Cathedral Command Island (+X side: x = +19.5..+31, y = +2..+30)
    // Lower armored citadel plinth seated solidly on the starboard pontoon
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramic,
      [
        [-14.5, 0],
        [-12.0, 10.5],
        [10.5, 11.5],
        [14.5, 0],
      ],
      9.4,
      [24.2, 2.2, 9.5],
      [0, -Math.PI / 2, 0],
      0.42,
    );
    // Dark recessed ventilation band & heavy diagonal load-bearing buttresses
    f.box('metal', ARCH_PALETTE.basalt, 10.2, 2.2, 22.0, [24.2, 13.0, 10.5]);
    for (const bz of [-1, 9, 19]) {
      f.strut('metal', ARCH_PALETTE.titanium, [29.2, -1.8, bz], [27.2, 12.6, bz], 0.72, 0.56, 8);
    }
    // Upper cantilevered flight-control bridge tower with forward-raked observation prow
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramicWarm,
      [
        [-10.5, 0],
        [-12.2, 7.6],
        [7.2, 9.2],
        [9.8, 0],
      ],
      7.4,
      [24.4, 14.2, 11.8],
      [0, -Math.PI / 2, 0],
      0.36,
    );
    f.box('metal', ARCH_PALETTE.basalt, 8.2, 1.8, 17.5, [24.4, 21.8, 11.2]);
    f.box('accent', trimHex, 8.6, 0.95, 24.0, [24.4, 8.0, 10.2]);
    f.box('emissive', accentHex, 0.45, 0.85, 14.5, [19.4, 18.8, 10.2]);
    f.box('emissive', accentHex, 6.4, 0.8, 0.45, [24.4, 18.8, 1.8]);
    // Starboard offset radar bridge wing, parabolic array & towering comms spire
    f.box('metal', ARCH_PALETTE.titanium, 11.5, 0.9, 2.4, [26.8, 24.8, 14.0]);
    f.dish('ceramic', ARCH_PALETTE.ceramic, 4.2, 1.45, [25.2, 26.8, 14.0], [-Math.PI * 0.3, -0.25, 0]);
    f.cyl('metal', ARCH_PALETTE.titanium, 0.24, 0.62, 14.5, 8, [26.2, 31.2, 18.5]);
    f.box('ceramic', ARCH_PALETTE.ceramic, 2.4, 4.2, 3.2, [26.2, 26.0, 18.5]);
    f.box('emissive', accentHex, 0.5, 2.6, 0.5, [26.2, 38.0, 18.5]);

    // 3. Low-Profile Port Cantilever Launch Wing & Swept Solar Fin (-X side: x = -39..-19, y = -5..+3.5)
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramic,
      [
        [0, -14],
        [-11.5, -5],
        [-12.5, 18],
        [-5.5, 27],
        [0, 25],
      ],
      3.2,
      [-23.5, -2.0, 9.0],
      [Math.PI / 2, 0, 0],
      0.38,
    );
    f.box('metal', ARCH_PALETTE.slate, 9.5, 1.4, 28, [-28.8, -0.2, 11.5]);
    f.box('accent', trimHex, 2.0, 0.8, 30, [-32.8, -0.6, 11.0]);
    // Sweeping outboard horizontal radiator solar wing extending to x = -46 (signature Blue top-down L-wing asymmetry!)
    f.plate(
      'metal',
      ARCH_PALETTE.solar,
      [
        [0, -6.0],
        [-18.0, -3.2],
        [-18.0, 6.4],
        [0, 8.2],
      ],
      0.75,
      [-28.0, -1.6, 15.0],
      [Math.PI / 2, 0, 0],
      0.14,
    );
    f.box('ceramic', ARCH_PALETTE.ceramic, 4.2, 1.8, 12.0, [-44.5, -1.4, 16.5]);
    f.box('emissive', accentHex, 0.5, 0.9, 8.5, [-46.7, -1.4, 16.5]);
    f.strut('metal', ARCH_PALETTE.titanium, [-24.5, -5.2, 13.0], [-42.5, -1.8, 16.5], 0.65, 0.45, 6);
    // Compact low portside flight-director pod (kept strictly below y = +5.5!)
    f.box('ceramic', ARCH_PALETTE.ceramicWarm, 4.8, 3.0, 9.5, [-22.5, 2.6, 18.0]);
    f.cyl('metal', ARCH_PALETTE.titanium, 0.16, 0.34, 5.2, 8, [-22.5, 6.4, 20.0]);

    // 4. Deep Armored Ventral Keel & Asymmetric Open-Stern Flight Deck (y = -7 .. -22)
    f.plate(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-16, -24],
        [16, -24],
        [24, -8],
        [24, 18],
        [14, 18],
        [14, 10],
        [-14, 10],
        [-14, 18],
        [-24, 18],
        [-24, -8],
      ],
      2.2,
      [0, -7.2, 4],
      [Math.PI / 2, 0, 0],
      0.35,
    );
    // Sculpted trapezoidal ventral spine hull hanging down to y = -20.5
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramicWarm,
      [
        [-20, 0],
        [-13, -12.5],
        [16, -12.5],
        [23, 0],
      ],
      13.6,
      [0, -8.0, 6.0],
      [0, -Math.PI / 2, 0],
      0.48,
    );
    f.plate(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-11, 0],
        [-7, -5.5],
        [11, -5.5],
        [15, 0],
      ],
      5.2,
      [0, -18.5, 8.0],
      [0, -Math.PI / 2, 0],
      0.32,
    );
    f.box('accent', trimHex, 14.4, 1.3, 30.0, [0, -14.2, 7.0]);
    for (const sx of [-1, 1] as const) {
      f.strut('metal', ARCH_PALETTE.slate, [sx * 19.5, -6.4, 0], [sx * 6.5, -16.5, 2], 1.2, 0.9, 8);
      f.strut('metal', ARCH_PALETTE.slate, [sx * 19.5, -6.4, 16], [sx * 6.5, -16.5, 16], 1.2, 0.9, 8);
    }

    // 5. Recessed Deck Ribs & Shuttle Capture Pad beneath (0, +4, -22)
    for (let i = 0; i < 6; i++) {
      const cz = -21 + i * 8.2;
      f.box('metal', ARCH_PALETTE.slate, 28, 0.35, 1.4, [0, -6.05, cz]);
      f.box('emissive', accentHex, 4.6, 0.16, 0.45, [0, -5.82, cz]);
      f.box('accent', ARCH_PALETTE.amber, 0.42, 0.22, 5.4, [-10.5, -5.85, cz]);
      f.box('accent', ARCH_PALETTE.amber, 0.42, 0.22, 5.4, [10.5, -5.85, cz]);
    }
    f.torus('metal', ARCH_PALETTE.titanium, 6.2, 0.38, 6, 24, [0, -5.85, -22], [Math.PI / 2, 0, 0]);
    f.torus('emissive', accentHex, 5.4, 0.14, 6, 24, [0, -5.78, -22], [Math.PI / 2, 0, 0]);
  } else {
    // =========================================================================
    // RED CARRIER · 赤星铁砧级
    // Aggressive Forward-Swept Twin-Prow Catamaran Assault Dock + Heavy Aft
    // Swept-Back Armored Citadel + Twin Swept-Outward Dorsal Blade-Fins +
    // Flat Armored Ventral Slab (NO deep keel, NO asymmetric tower!).
    // Preserves pontoon colliders at local (±18, -2, +12) r=10.5 and clear throat |x|<22 forward!
    // =========================================================================

    // 1. Twin Forward-Swept Catamaran Assault Hulls with Armored Ram-Prows (z = -31..+32)
    for (const sx of [-1, 1] as const) {
      const px = sx * 22.8;
      // Heavy outer catamaran hull spine (flares slightly outward forward so |x|>=23 for z<-10!)
      f.loft(
        'metal',
        ARCH_PALETTE.basalt,
        [
          [-10, 3.8, 3.4, px + sx * 1.4, 1.8],
          [2, 5.0, 4.4, px + sx * 0.4, 1.7],
          [18, 5.4, 4.6, px, 1.6],
          [32, 4.4, 3.8, px - sx * 0.5, 1.8],
        ],
        8,
        0.82,
        [0, 0, 0],
        [Math.PI / 2, 0, 0],
      );

      // Aggressive Forward-Swept Beveled Assault Prow flared outward (inner wall strictly |x| >= 28.0 for z < -10!)
      f.plate(
        'ceramic',
        ARCH_PALETTE.ceramicWarm,
        [
          [-18, -3.0],
          [-6, -4.6],
          [12, -4.6],
          [12, 4.2],
          [-5, 4.4],
          [-19, 1.2],
        ],
        5.2,
        [sx * 31.2, -0.6, -10.0],
        [0, -Math.PI / 2, sx * -0.12],
        0.42,
      );
      // Forward armored ram-chisel tip & crimson-amber flank ribs flared cleanly outside oblique corridor
      f.plate(
        'metal',
        ARCH_PALETTE.basalt,
        [
          [-28, -1.2],
          [-18, -3.4],
          [-15, 2.0],
          [-26, 1.8],
        ],
        4.0,
        [sx * 32.0, -0.8, 0],
        [0, -Math.PI / 2, 0],
        0.28,
      );
      f.box('accent', trimHex, 2.2, 3.2, 15.0, [sx * 34.4, 0.2, -15.5], [0, 0, sx * -0.18]);
      f.box('emissive', accentHex, 0.45, 2.8, 0.55, [sx * 29.8, 1.2, -24.5]);

      // Heavy canted outboard swept-delta assault wings extending to |x| = 39 at aft stern (wide Red arrowhead top-down!)
      f.plate(
        'ceramic',
        ARCH_PALETTE.ceramic,
        [
          [0, -10],
          [11.5, 4],
          [15.5, 22],
          [9.5, 32],
          [0, 30],
        ],
        3.2,
        [px + sx * 3.8, -0.8, 8],
        [Math.PI / 2, 0, sx * -0.18],
        0.38,
        [sx, 1, 1],
      );
      for (const rz of [-2, 8, 18, 27]) {
        f.box('accent', trimHex, 5.4, 2.4, 4.2, [px + sx * 8.6, 1.0, rz], [0, 0, sx * -0.22]);
      }

      // Recessed inner armored bay gallery (|x| >= 18.0 for z >= -8)
      f.trussRailZ(ARCH_PALETTE.slate, sx * 18.4, 2.8, -4.6, -8, 24, 7, 0.36);
      f.box('accent', trimHex, 0.85, 1.1, 32, [sx * 18.1, 2.2, 8]);
      f.box('emissive', accentHex, 0.34, 0.32, 30, [sx * 17.85, 0.8, 8]);

      // Heavy Rear Armored Thruster Cowlings (z = +32..+39)
      for (const dy of [-2.2, 2.2]) {
        f.cyl('metal', ARCH_PALETTE.basalt, 2.6, 3.4, 8.2, 12, [px - sx * 0.8, dy, 34.5], [Math.PI / 2, 0, 0]);
        f.torus('metal', ARCH_PALETTE.titanium, 2.95, 0.42, 8, 16, [px - sx * 0.8, dy, 38.6]);
        f.cyl('emissive', accentHex, 2.35, 2.35, 0.35, 12, [px - sx * 0.8, dy, 38.7], [Math.PI / 2, 0, 0]);
      }
    }

    // 2. Open Catamaran Forward U-Cutout Deck + Broad Aft Bridge Slab (NO deep keel!)
    // Narrow central shuttle capture pier extending forward to z = -24, leaving huge open catamaran slots at |x|=9..23
    f.box('metal', ARCH_PALETTE.basalt, 14.5, 2.4, 34.0, [0, -7.2, -9.0]);
    // Wide aft cross-bridge connecting the catamaran hulls beneath the fortress citadel (z = +8..+35)
    f.plate(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-28, 6],
        [28, 6],
        [32, 24],
        [24, 35],
        [-24, 35],
        [-32, 24],
      ],
      2.6,
      [0, -7.4, 4],
      [Math.PI / 2, 0, 0],
      0.35,
    );
    // Twin shallow outboard ventral skids beneath the catamaran hulls (flat wide profile from underneath!)
    for (const sx of [-1, 1] as const) {
      f.box('metal', ARCH_PALETTE.slate, 6.8, 2.0, 38.0, [sx * 24.0, -7.8, 9.0]);
      f.box('accent', trimHex, 2.4, 1.0, 34.0, [sx * 24.0, -8.8, 10.0]);
    }
    // Recessed approach deck ribs + shuttle capture pad beneath (0, +4, -22)
    for (let i = 0; i < 6; i++) {
      const cz = -21 + i * 7.6;
      f.box('metal', ARCH_PALETTE.slate, 13.8, 0.36, 1.4, [0, -5.95, cz]);
      f.box('emissive', accentHex, 5.2, 0.16, 0.45, [0, -5.78, cz]);
      f.box('accent', ARCH_PALETTE.amber, 0.45, 0.22, 5.0, [-6.4, -5.82, cz]);
      f.box('accent', ARCH_PALETTE.amber, 0.45, 0.22, 5.0, [6.4, -5.82, cz]);
    }
    f.torus('metal', ARCH_PALETTE.titanium, 6.2, 0.38, 6, 24, [0, -5.85, -22], [Math.PI / 2, 0, 0]);
    f.torus('emissive', accentHex, 5.4, 0.14, 6, 24, [0, -5.78, -22], [Math.PI / 2, 0, 0]);

    // 3. Heavy Aft Swept-Back Fortress Citadel (z = +18..+35, grounded solidly behind the deck!)
    // Twin wide angled stern buttress walls connecting catamaran hulls up into the aft fortress block
    for (const sx of [-1, 1] as const) {
      f.plate(
        'metal',
        ARCH_PALETTE.basalt,
        [
          [0, 0],
          [8.0, 14.0],
          [14.5, 14.0],
          [14.5, 0],
        ],
        6.5,
        [sx * 19.5, -2.0, 25.5],
        [0, Math.PI / 2, 0],
        0.34,
      );
      f.strut('metal', ARCH_PALETTE.titanium, [sx * 22.5, 1.5, 16.5], [sx * 16.0, 11.8, 22.0], 1.5, 1.15, 8);
    }
    // Broad stern citadel hull (z = +19..+34, height y = +4..+14, keeping a dark recessed stern hangar tunnel below)
    f.box('metal', ARCH_PALETTE.basalt, 44.0, 6.2, 13.5, [0, 10.6, 25.8]);
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramic,
      [
        [-19.5, 0],
        [-14.5, 9.2],
        [14.5, 9.2],
        [19.5, 0],
      ],
      13.0,
      [0, 12.8, 25.5],
      [0, 0, 0],
      0.45,
    );
    // Forward-raked central armored command prow overhanging z = +14..+21
    f.plate(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-9.2, -2.4],
        [9.2, -2.4],
        [6.8, 3.0],
        [-6.8, 3.0],
      ],
      8.5,
      [0, 16.8, 17.5],
      [0, 0, 0],
      0.28,
    );
    f.box('accent', trimHex, 24.0, 1.4, 13.8, [0, 22.2, 25.8]);
    f.box('emissive', accentHex, 13.5, 0.85, 0.45, [0, 17.2, 13.1]);
    f.box('emissive', accentHex, 5.2, 0.65, 0.45, [-14.0, 15.6, 18.9]);
    f.box('emissive', accentHex, 5.2, 0.65, 0.45, [14.0, 15.6, 18.9]);

    // 4. Twin Swept-Outward Dorsal Assault Blade-Fins (signature horned Red Carrier skyline!)
    for (const sx of [-1, 1] as const) {
      f.plate(
        'metal',
        ARCH_PALETTE.basalt,
        [
          [0, 0],
          [16.5, 16.0],
          [19.5, 11.2],
          [4.2, -2.2],
        ],
        1.65,
        [sx * 10.5, 18.5, 27.5],
        [0.24, 0, 0],
        0.18,
        [sx, 1, 1],
      );
      f.plate(
        'ceramic',
        ARCH_PALETTE.ceramicWarm,
        [
          [1.8, 1.5],
          [14.5, 13.8],
          [16.4, 10.8],
          [4.0, -0.4],
        ],
        2.05,
        [sx * 10.5, 18.5, 27.5],
        [0.24, 0, 0],
        0.14,
        [sx, 1, 1],
      );
      f.plate(
        'accent',
        trimHex,
        [
          [4.0, 4.0],
          [14.2, 13.2],
          [15.2, 11.5],
          [5.2, 2.8],
        ],
        2.35,
        [sx * 10.5, 18.5, 27.5],
        [0.24, 0, 0],
        0.08,
        [sx, 1, 1],
      );
      // Heavy aft blade-fin root strut
      f.strut('metal', ARCH_PALETTE.titanium, [sx * 20.5, 11.5, 29.0], [sx * 22.0, 23.5, 29.5], 0.9, 0.6, 8);
    }
  }

  f.buildInto(carrier, createArchitectureMaterials(beaconMat), true);

  // Subtle Holographic Hangar Safe-Zone Field Perimeter (grounded at deck floor, no floating fake portals!)
  const hangarRing = new THREE.Mesh(
    new THREE.TorusGeometry(23, 0.09, 8, 56),
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.36,
    }),
  );
  hangarRing.rotation.x = Math.PI / 2;
  hangarRing.position.set(0, -5.6, -2);
  carrier.add(hangarRing);

  return carrier;
}

export interface StationArchitectureRig {
  animate: (time: number, contested: boolean, stockRatio?: number, stationState?: string) => void;
}

/**
 * Helper: builds 4 layered cylindrical armored shield cover drums around each station,
 * preserving the exact collision centers (dist = captureRadius * 0.62, by = ±4.5, r = 5.8).
 * Replaces v1's flat boxy white cover bricks with dark-core layered aerospace drums.
 */
function addCoverShieldDrums(
  f: SpaceFoundry,
  captureRadius: number,
  stationTrimHex: number,
  emissiveHex: number,
): void {
  for (let i = 0; i < 4; i++) {
    const { x: bx, y: by, z: bz } = shieldDrumOffset(captureRadius, i);
    const yaw = Math.atan2(-bx, -bz);

    // Dark octagonal core shield drum (fits cleanly inside r = 5.8 cover footprint)
    f.cyl('metal', ARCH_PALETTE.basalt, 3.6, 3.9, 6.4, 8, [bx, by, bz], [0, yaw, 0]);
    f.cyl('metal', ARCH_PALETTE.slate, 4.3, 4.3, 1.3, 8, [bx, by + 2.4, bz], [0, yaw, 0]);
    f.cyl('metal', ARCH_PALETTE.slate, 4.3, 4.3, 1.3, 8, [bx, by - 2.4, bz], [0, yaw, 0]);

    // 2 segmented curved ceramic blast baffles wrapping the outward/inward combat faces
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const placeLocal = (lx: number, ly: number, lz: number, fn: (wx: number, wy: number, wz: number) => void) => {
      fn(bx + lx * cosY + lz * sinY, by + ly, bz - lx * sinY + lz * cosY);
    };
    for (const sz of [-1, 1] as const) {
      placeLocal(0, 0, sz * 2.55, (wx, wy, wz) =>
        f.plate(
          'ceramic',
          ARCH_PALETTE.ceramicWarm,
          [
            [-4.6, -2.5],
            [-3.4, -3.2],
            [3.4, -3.2],
            [4.6, -2.5],
            [4.6, 2.5],
            [3.4, 3.2],
            [-3.4, 3.2],
            [-4.6, 2.5],
          ],
          1.15,
          [wx, wy, wz],
          [0, yaw, 0],
          0.2,
        ),
      );
    }
    // Side industrial clamp ribs & restrained state light slit
    for (const sx of [-1, 1] as const) {
      placeLocal(sx * 4.5, 0, 0, (wx, wy, wz) =>
        f.box('accent', stationTrimHex, 0.9, 5.8, 2.4, [wx, wy, wz], [0, yaw, 0]),
      );
      placeLocal(sx * 4.95, 1.9, 0, (wx, wy, wz) =>
        f.box('emissive', emissiveHex, 0.25, 0.32, 2.5, [wx, wy, wz], [0, yaw, 0]),
      );
    }
  }
}

/**
 * Builds 3 unmistakably distinct futuristic orbital industrial station architectures:
 *
 *  - A (苍穹精炼中继站): Tall asymmetric vertical cryogenic refinery spire (H ~ 74m) with the upper
 *    tower & twin parabolic dishes offset to -X (x = -16.5), leaving the (0, +18, 0) shuttle berth
 *    and BOTH +X departure corridors 100% collision-free while showing clear tank -> pipe -> loading-arm flow.
 *  - B (星核主矿港): Wide horizontal zenith-split segmented-rib orbital through-port (W ~ 84m) —
 *    dark load-bearing C-ribs clad in stepped ceramic armor plates with deliberate shadow gaps,
 *    truss-braced twin Z-axis deck rails, under-slung tiered cylindrical reactor decks, and
 *    outboard cylindrical storage tanks. Zero fake glowing hoop gates outside the portal.
 *  - C (陨石开采坞): Large captured faceted ore asteroid gripped by 3 staggered, non-symmetric
 *    articulated hydraulic mining claws (azimuths +12°, +178°, -62°) engineered strictly clear
 *    of both C->blue (+121°) and C->red (-118°) shuttle departure corridors.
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
    color: id === 'A' ? 0x38bdf8 : id === 'B' ? 0xf59e0b : 0xfb923c,
    emissive: id === 'A' ? 0x0ea5e9 : id === 'B' ? 0xd97706 : 0xea580c,
    emissiveIntensity: 0.95,
    roughness: 0.26,
    metalness: 0.25,
  });

  const siloFills: THREE.Mesh[] = [];
  const stateIndicators: THREE.Mesh[] = [];
  let gantryGroup: THREE.Group | null = null;
  let drillArmGroup: THREE.Group | null = null;

  if (id === 'A') {
    // =========================================================================
    // STATION A · 苍穹精炼中继站 — TALL ASYMMETRIC CRYOGENIC REFINERY & RADAR SPIRE
    // Skyline: Tall vertical tower (H ~ 74m, W ~ 36m).
    // Shuttle berth at local (0, +18, 0) departs into +X (+Z blue / -Z red).
    // Upper tower & dishes are offset to x = -16.5 -> ZERO clipping on load/depart!
    // =========================================================================
    // 1. Lower Cryogenic Distillation Core (y = -24 .. +10.2 — strictly below shuttle bottom y = 15.8!)
    f.loft(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-24, 2.4, 2.4],
        [-16, 4.8, 4.8],
        [-4, 5.6, 5.6],
        [6, 5.0, 5.0],
        [10.2, 3.6, 3.6],
      ],
      10,
      0.9,
    );
    // Segmented ceramic pressure jackets around lower refinery core
    for (const cy of [-12, -2, 6]) {
      f.torus('metal', ARCH_PALETTE.slate, 5.8, 0.58, 6, 18, [0, cy, 0], [Math.PI / 2, 0, 0]);
      for (let k = 0; k < 4; k++) {
        const ka = (k * Math.PI) / 2;
        f.box(
          'ceramic',
          ARCH_PALETTE.ceramicWarm,
          2.6,
          4.4,
          1.1,
          [Math.cos(ka) * 5.6, cy, Math.sin(ka) * 5.6],
          [0, -ka + Math.PI / 2, 0],
        );
      }
    }

    // 4 Clustered Vertical Cryogenic Storage Tanks (y = -18 .. +9.5)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const px = Math.cos(a) * 7.6;
      const pz = Math.sin(a) * 7.6;
      f.cyl('metal', ARCH_PALETTE.titanium, 1.35, 1.4, 24, 12, [px, -4.5, pz]);
      f.cyl('ceramic', ARCH_PALETTE.ceramic, 1.68, 1.68, 3.8, 12, [px, -13, pz]);
      f.cyl('ceramic', ARCH_PALETTE.ceramic, 1.68, 1.68, 3.8, 12, [px, 4.5, pz]);
      f.strut('metal', ARCH_PALETTE.basalt, [0, -10, 0], [px, -11, pz], 0.52, 0.52);
      f.strut('metal', ARCH_PALETTE.basalt, [0, 5, 0], [px, 5.5, pz], 0.52, 0.52);
    }

    // 2. Offset -X Vertical Structural Spine, Refinery Conduit & Radar Tower (x = -16.5, y = -10 .. +48!)
    // Completely clears local (0, +18, 0) and both +X departure vectors!
    const tx = -16.5;
    // Bridge truss linking lower refinery core (0, +6, 0) to offset tower (-16.5, +6, 0)
    f.strut('metal', ARCH_PALETTE.basalt, [-4.2, -6.5, 0], [tx, -6.5, 0], 1.1, 1.1, 8);
    f.strut('metal', ARCH_PALETTE.basalt, [-4.2, 7.5, 0], [tx, 7.5, 0], 1.25, 1.25, 8);
    f.strut('metal', ARCH_PALETTE.slate, [-4.2, -6.5, 0], [tx, 7.5, 0], 0.72, 0.72, 6);
    f.strut('metal', ARCH_PALETTE.slate, [-4.2, 7.5, 0], [tx, -6.5, 0], 0.72, 0.72, 6);

    // Insulated cryogenic transfer pipes showing physical flow: lower tanks -> offset tower -> loading arm!
    for (const sz of [-1.8, 1.8]) {
      f.strut('accent', ARCH_PALETTE.cobalt, [-5.4, 7.5, sz], [tx + 1.8, 9.2, sz], 0.55, 0.55, 8);
      f.strut('metal', ARCH_PALETTE.titanium, [tx + 1.8, 9.2, sz], [tx + 1.8, 20.5, sz], 0.5, 0.5, 8);
    }

    // Dark load-bearing vertical spine column (y = -12 .. +34)
    f.loft(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-12, 2.4, 2.8, tx, 0],
        [4, 3.2, 3.6, tx, 0],
        [20, 2.9, 3.2, tx, 0],
        [34, 2.1, 2.2, tx, 0],
      ],
      8,
      0.85,
    );
    // Stepped segmented ceramic outer cladding on the vertical spire with recessed dark louver gaps
    for (const sy of [-4, 4, 12, 20, 28]) {
      f.plate(
        'ceramic',
        ARCH_PALETTE.ceramic,
        [
          [-3.2, -3.1],
          [-2.4, -3.6],
          [2.4, -3.6],
          [3.2, -3.1],
          [3.2, 3.1],
          [2.4, 3.6],
          [-2.4, 3.6],
          [-3.2, 3.1],
        ],
        5.4,
        [tx - 0.5, sy, 0],
        [0, Math.PI / 2, 0],
        0.24,
      );
      f.box('accent', ARCH_PALETTE.cobalt, 0.65, 5.2, 4.2, [tx - 3.35, sy, 0]);
    }

    // 3. Cantilevered Umbilical Refueling & Loading Arm facing the (0, +18, 0) Shuttle Berth!
    // Reaches from x = -14.0 to x = -10.4 (leaving x >= -10.0 100% open for shuttle width ±6.0!)
    f.box('metal', ARCH_PALETTE.slate, 4.2, 5.6, 8.8, [-13.2, 18.0, 0]);
    f.box('ceramic', ARCH_PALETTE.ceramicWarm, 1.4, 6.2, 9.6, [-11.5, 18.0, 0]);
    f.box('accent', ARCH_PALETTE.amber, 0.7, 5.2, 1.2, [-10.6, 18.0, -3.8]);
    f.box('accent', ARCH_PALETTE.amber, 0.7, 5.2, 1.2, [-10.6, 18.0, 3.8]);
    f.box('emissive', 0x38bdf8, 0.35, 4.6, 7.6, [-10.55, 18.0, 0]);
    // Overhead cantilevered telemetry crane arm at y = +27.5 (safely above shuttle top y = 21.6)
    f.strut('metal', ARCH_PALETTE.titanium, [tx + 1.5, 25.0, 0], [-4.5, 27.5, 0], 0.75, 0.45, 8);
    f.box('ceramic', ARCH_PALETTE.ceramic, 4.2, 1.2, 2.2, [-5.5, 27.8, 0]);
    f.box('emissive', 0x38bdf8, 2.8, 0.35, 1.4, [-5.5, 27.0, 0]);

    // 4. High-Altitude Twin Asymmetric Parabolic Dishes & Tall Telemetry Spire (y = +34 .. +48!)
    f.cyl('metal', ARCH_PALETTE.titanium, 0.42, 1.25, 16, 10, [tx, 40.5, 0]);
    f.cyl('emissive', 0x38bdf8, 0.28, 0.28, 6.5, 8, [tx, 46.5, 0]);
    // Upper starboard dish & lower port dish (asymmetric silhouette reads instantly from 600m!)
    f.strut('metal', ARCH_PALETTE.slate, [tx, 34, 0], [tx + 8.2, 38.2, 2.4], 0.65, 0.48);
    f.dish('ceramic', ARCH_PALETTE.ceramic, 6.4, 2.4, [tx + 9.0, 38.8, 2.8], [0.22, 0.25, -0.55]);
    f.cyl('metal', ARCH_PALETTE.basalt, 0.22, 0.5, 4.2, 8, [tx + 10.6, 40.2, 3.2], [0, 0, -0.55]);

    f.strut('metal', ARCH_PALETTE.slate, [tx, 30, 0], [tx - 8.4, 33.4, -2.0], 0.65, 0.48);
    f.dish('ceramic', ARCH_PALETTE.ceramicWarm, 5.2, 2.0, [tx - 9.2, 34.0, -2.4], [-0.18, -0.2, 0.58]);
    f.cyl('metal', ARCH_PALETTE.basalt, 0.2, 0.45, 3.6, 8, [tx - 10.6, 35.2, -2.8], [0, 0, 0.58]);

    // Vertical solar-radiator wing mounted cleanly on the outer -X flank (x = -20 .. -26)
    f.plate(
      'metal',
      ARCH_PALETTE.solar,
      [
        [0, -14],
        [-6.4, -10],
        [-7.2, 11],
        [0, 14],
      ],
      0.45,
      [tx - 3.2, 10, 0],
      [0, 0, 0],
      0.1,
    );
    f.box('metal', ARCH_PALETTE.titanium, 0.8, 28, 1.0, [tx - 3.2, 10, 0]);

    // Translucent cyan refinery distillation silos (scaling vertically with stock!)
    for (const sz of [-5.2, 5.2]) {
      const cage = new THREE.Mesh(
        new THREE.CylinderGeometry(1.75, 1.75, 12.2, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc, wireframe: true, transparent: true, opacity: 0.28 }),
      );
      cage.position.set(6.8, -1.5, sz);
      ptGroup.add(cage);

      const fill = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.36, 11.2, 10), siloFillMat);
      fill.position.set(6.8, -7.0, sz);
      fill.scale.y = 0.08;
      ptGroup.add(fill);
      siloFills.push(fill);
    }

    // Rotating cryogenic condenser turbine beneath refinery core (y = -21)
    drillArmGroup = new THREE.Group();
    drillArmGroup.position.y = -21;
    const rotorF = new SpaceFoundry();
    rotorF.torus('metal', ARCH_PALETTE.titanium, 5.6, 0.52, 8, 24, [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      rotorF.box(
        'ceramic',
        ARCH_PALETTE.ceramicWarm,
        4.6,
        0.95,
        0.42,
        [Math.cos(a) * 4.0, 0, Math.sin(a) * 4.0],
        [0.42, -a, 0],
      );
    }
    rotorF.buildInto(drillArmGroup, createArchitectureMaterials(stateBeaconMat), false);
    ptGroup.add(drillArmGroup);

    // Physical state strobe bar mounted on the cantilevered loading arm (no floating hoops!)
    const berthLight = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 9.2), stateBeaconMat);
    berthLight.position.set(-10.2, 14.5, 0);
    ptGroup.add(berthLight);
    stateIndicators.push(berthLight);
  } else if (id === 'B') {
    // =========================================================================
    // STATION B · 星核主矿港 — ZENITH-SPLIT SEGMENTED-RIB ORBITAL THROUGH-PORT
    // Skyline: Wide monumental horizontal industrial spaceport (W ~ 84m, H ~ 46m).
    // Design principles (inspired by industrial layered spaceport engineering):
    //   - Dark load-bearing steel C-ribs framing an open Z-axis flight corridor with an OPEN ZENITH SLOT
    //   - Variable-width segmented ceramic outer armor shells with deliberate dark shadow gaps & vents
    //   - Truss-braced twin cargo flight rails pointing along Z (zero fake floating yellow hoops!)
    //   - Under-slung tiered cylindrical refinery/reactor decks with vertical cooling pipes
    //   - Outboard cylindrical storage & docking modules braced by diagonal struts
    // =========================================================================

    // 1. Under-Slung Tiered Cylindrical Refinery & Reactor Cradle (y = -17 .. +8.5)
    f.loft(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-17, 4.2, 4.2],
        [-12, 9.6, 9.6],
        [-6, 12.2, 12.2],
        [-2, 10.6, 10.6],
      ],
      16,
      0.92,
    );
    // Tiered stepped industrial rings & exposed vertical cooling pipes beneath the reactor core
    f.torus('metal', ARCH_PALETTE.slate, 12.8, 1.05, 8, 32, [0, -6.2, 0], [Math.PI / 2, 0, 0]);
    f.torus('ceramic', ARCH_PALETTE.ceramicWarm, 11.4, 0.72, 8, 32, [0, -9.8, 0], [Math.PI / 2, 0, 0]);
    f.torus('accent', ARCH_PALETTE.amber, 13.6, 0.28, 6, 36, [0, -6.2, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8;
      const cx = Math.cos(a) * 11.6;
      const cz = Math.sin(a) * 11.6;
      f.cyl('metal', ARCH_PALETTE.titanium, 0.48, 0.56, 11.5, 8, [cx, -7.8, cz]);
      if (i % 2 === 0) {
        f.box('ceramic', ARCH_PALETTE.ceramic, 2.2, 3.6, 1.4, [Math.cos(a) * 12.8, -6.2, Math.sin(a) * 12.8], [0, -a + Math.PI / 2, 0]);
      }
    }

    // 4 Heavy Diagonal Reactor Buttress Struts carrying the upper drydock frame
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const rx = Math.cos(a);
      const rz = Math.sin(a);
      f.strut('metal', ARCH_PALETTE.basalt, [rx * 9.5, -10.5, rz * 9.5], [rx * 15.8, 9.6, rz * 15.8], 1.5, 1.25, 8);
      f.strut('ceramic', ARCH_PALETTE.ceramicWarm, [rx * 11.2, -7.0, rz * 11.2], [rx * 16.8, 9.2, rz * 16.8], 0.9, 0.8, 6);
    }

    // 2. ZENITH-SPLIT TWIN SEGMENTED-RIB DRYDOCK FRAMES at z = -14.5 and z = +14.5
    // Center of curvature at (0, 17.5, sz). Open flight void: rInner = 15.0 (x clear in [-14.2, +14.2])!
    // Open zenith sky-slot from 66° to 114° (|x| < 7.5 at crown) so shuttle flight corridor reads unmistakably!
    for (const sz of [-14.5, 14.5] as const) {
      for (const side of ['right', 'left'] as const) {
        // Right C-rib spans -20°..+66°, Left C-rib spans 114°..200°
        const a0 = side === 'right' ? -0.34 : Math.PI - 1.15;
        const a1 = side === 'right' ? 1.15 : Math.PI + 0.34;
        const sx = side === 'right' ? 1 : -1;

        // Continuous dark basalt structural inner C-spine (carries real load!)
        f.arcPlate('metal', ARCH_PALETTE.basalt, 14.8, 17.4, a0, a1, 3.8, [0, 17.5, sz], [0, 0, 0], 10, 0.14);
        // Inner titanium guide liner + dark truss flange
        f.arcPlate('metal', ARCH_PALETTE.slate, 14.4, 15.1, a0 + 0.06, a1 - 0.06, 4.4, [0, 17.5, sz], [0, 0, 0], 8, 0.08);

        // 5 Variable-Width Segmented Ceramic Outer Armor Shells with deliberate dark shadow gaps!
        const segCount = 5;
        const totalArc = a1 - a0;
        const gap = 0.048;
        for (let k = 0; k < segCount; k++) {
          const sa = a0 + (totalArc * k) / segCount + gap * 0.5;
          const sb = a0 + (totalArc * (k + 1)) / segCount - gap * 0.5;
          // Taper outer profile thicker at shoulder haunches, leaner toward the zenith tip
          const shoulderBoost = Math.sin(((k + 0.5) / segCount) * Math.PI) * 1.1;
          const rOut = 19.6 + shoulderBoost;
          const shellDepth = k % 2 === 0 ? 4.3 : 3.5;
          f.arcPlate(
            'ceramic',
            k % 2 === 0 ? ARCH_PALETTE.ceramic : ARCH_PALETTE.ceramicWarm,
            17.2,
            rOut,
            sa,
            sb,
            shellDepth,
            [0, 17.5, sz],
            [0, 0, 0],
            4,
            0.22,
          );
          // Industrial amber structural clamp band at shoulder & zenith latch joints
          if (k === 1 || k === 3) {
            const midA = (sa + sb) * 0.5;
            f.arcPlate('accent', ARCH_PALETTE.amber, 16.9, rOut + 0.35, midA - 0.045, midA + 0.045, 4.7, [0, 17.5, sz], [0, 0, 0], 2, 0.08);
          }
        }

        // Zenith tip telemetry sensor fin & restrained state-driven crown marker
        const tipA = side === 'right' ? a1 : a0;
        const tipX = Math.cos(tipA) * 18.2;
        const tipY = 17.5 + Math.sin(tipA) * 18.2;
        f.box('metal', ARCH_PALETTE.titanium, 1.4, 2.6, 2.6, [tipX, tipY + 0.6, sz], [0, 0, sx * 0.38]);
        f.box('emissive', 0xfbbf24, 0.6, 0.5, 2.8, [tipX - sx * 0.9, tipY - 0.4, sz]);
      }

      // Recessed inner corridor alignment light bar under the flight deck at each portal mouth
      f.box('emissive', 0xfbbf24, 15.6, 0.32, 0.55, [0, 11.45, sz]);
    }

    // 3. Longitudinal Upper Truss Spine & Twin Truss-Braced Cargo Flight Rails along Z (z = -23 .. +23)
    // Replaces flat blue slab with real open aerospace rail engineering!
    for (const sx of [-1, 1] as const) {
      // Main outboard longitudinal structural box-truss connecting front & rear C-ribs
      f.trussRailZ(ARCH_PALETTE.basalt, sx * 17.4, 15.4, 9.8, -16, 16, 7, 0.46);
      f.box('ceramic', ARCH_PALETTE.ceramicWarm, 2.4, 2.6, 33, [sx * 19.2, 13.8, 0]);
      f.box('accent', ARCH_PALETTE.amber, 0.65, 0.85, 32, [sx * 16.4, 14.5, 0]);

      // Twin Z-Axis Shuttle Guide Rails framing the open flight deck (x = ±10.6, y = +11.2)
      f.trussRailZ(ARCH_PALETTE.titanium, sx * 10.8, 11.5, 9.4, -23.5, 23.5, 10, 0.34);
      f.box('ceramic', ARCH_PALETTE.ceramic, 1.6, 0.72, 47, [sx * 11.2, 11.7, 0]);
      f.box('emissive', 0xfbbf24, 0.28, 0.24, 46, [sx * 10.2, 11.7, 0]);

      // 4. Outboard Cylindrical Storage Tanks & Auxiliary Docking Modules (extends to x = ±41.5m!)
      // Gives Station B its ~84m wide monumental industrial horizontal silhouette WITHOUT boxy white wings!
      // Diagonal structural truss booms tying main frame to outboard tank bays
      f.strut('metal', ARCH_PALETTE.basalt, [sx * 18.8, 12.2, -9.5], [sx * 31.5, 11.2, -6.0], 1.15, 0.88, 8);
      f.strut('metal', ARCH_PALETTE.basalt, [sx * 18.8, 12.2, 9.5], [sx * 31.5, 11.2, 6.0], 1.15, 0.88, 8);
      f.strut('metal', ARCH_PALETTE.slate, [sx * 18.0, 5.2, 0], [sx * 33.0, 10.2, 0], 1.05, 0.78, 8);
      f.strut('metal', ARCH_PALETTE.titanium, [sx * 19.5, 18.5, -13.5], [sx * 30.5, 13.5, -4.5], 0.65, 0.52, 6);
      f.strut('metal', ARCH_PALETTE.titanium, [sx * 19.5, 18.5, 13.5], [sx * 30.5, 13.5, 4.5], 0.65, 0.52, 6);

      // Horizontal pressurized cylindrical refinery tank + segmented ceramic armor collars (x = ±26..±39)
      f.cyl('metal', ARCH_PALETTE.slate, 4.2, 4.2, 16.5, 14, [sx * 31.2, 11.2, 0], [0, 0, Math.PI / 2]);
      for (const ox of [24.5, 31.2, 37.8]) {
        f.cyl('ceramic', ARCH_PALETTE.ceramic, 4.85, 4.85, 2.8, 12, [sx * ox, 11.2, 0], [0, 0, Math.PI / 2]);
      }
      f.cyl('accent', ARCH_PALETTE.amber, 4.65, 4.65, 1.0, 12, [sx * 28.0, 11.2, 0], [0, 0, Math.PI / 2]);
      f.cyl('accent', ARCH_PALETTE.amber, 4.65, 4.65, 1.0, 12, [sx * 34.4, 11.2, 0], [0, 0, Math.PI / 2]);

      // Twin parallel secondary auxiliary fuel cylinders fore & aft of main outboard tank
      for (const oz of [-6.8, 6.8]) {
        f.cyl('metal', ARCH_PALETTE.basalt, 1.65, 1.65, 13.0, 10, [sx * 31.0, 10.6, oz], [0, 0, Math.PI / 2]);
        f.cyl('ceramic', ARCH_PALETTE.ceramicWarm, 1.95, 1.95, 2.4, 10, [sx * 34.8, 10.6, oz], [0, 0, Math.PI / 2]);
        f.strut('metal', ARCH_PALETTE.titanium, [sx * 31.0, 10.6, 0], [sx * 31.0, 10.6, oz], 0.45, 0.45, 6);
      }

      // Outboard Wingtip Docking Ring & Stabilizer Antenna Pod (x = ±41.5m!)
      f.torus('ceramic', ARCH_PALETTE.ceramic, 4.2, 0.72, 8, 18, [sx * 40.6, 11.2, 0], [0, Math.PI / 2, 0]);
      f.box('metal', ARCH_PALETTE.basalt, 1.8, 13.8, 3.6, [sx * 40.8, 11.2, 0]);
      f.box('emissive', 0xfbbf24, 0.42, 9.6, 0.75, [sx * 42.0, 11.2, 0]);
    }

    // Open-grid flight deck cross-ties beneath the corridor (y = +9.8, letting the reactor core glow through!)
    for (let i = -3; i <= 3; i++) {
      const cz = i * 6.4;
      f.box('metal', ARCH_PALETTE.basalt, 22.0, 0.9, 1.5, [0, 9.75, cz]);
      f.box('metal', ARCH_PALETTE.slate, 14.0, 0.32, 0.85, [0, 10.35, cz]);
      f.box('emissive', 0xfbbf24, 5.2, 0.16, 0.36, [0, 10.55, cz]);
    }

    // Translucent Ore Silos integrated inside the twin lower side bays (scale Y with stock!)
    for (const sx of [-15.4, 15.4]) {
      const cage = new THREE.Mesh(
        new THREE.CylinderGeometry(2.05, 2.05, 11.4, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfde68a, wireframe: true, transparent: true, opacity: 0.3 }),
      );
      cage.position.set(sx, 1.0, 0);
      ptGroup.add(cage);

      const fill = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 10.4, 10), siloFillMat);
      fill.position.set(sx, -4.0, 0);
      fill.scale.y = 0.08;
      ptGroup.add(fill);
      siloFills.push(fill);
    }

    // Underside Plasma Tap Turbine Ring (y = -18)
    drillArmGroup = new THREE.Group();
    drillArmGroup.position.y = -18;
    const underF = new SpaceFoundry();
    underF.torus('metal', ARCH_PALETTE.titanium, 7.6, 0.68, 8, 28, [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      underF.box(
        'ceramic',
        ARCH_PALETTE.ceramicWarm,
        1.5,
        3.8,
        2.4,
        [Math.cos(a) * 7.6, -1.5, Math.sin(a) * 7.6],
        [0, -a, 0],
      );
    }
    underF.buildInto(drillArmGroup, createArchitectureMaterials(stateBeaconMat), false);
    ptGroup.add(drillArmGroup);

    // Physical state-driven berth rail indicators embedded at portal mouths (NO floating hoops!)
    for (const sz of [-22.5, 22.5]) {
      for (const sx of [-10.8, 10.8]) {
        const indicator = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.4, 1.2), stateBeaconMat);
        indicator.position.set(sx, 12.6, sz);
        ptGroup.add(indicator);
        stateIndicators.push(indicator);
      }
    }
  } else {
    // =========================================================================
    // STATION C · 陨石开采坞 — CAPTURED ORE ASTEROID & 3 STAGGERED MINING CLAWS
    // Skyline: Dominant faceted dark ore asteroid mass gripped by 3 asymmetric,
    // staggered hydraulic excavator arms + reaction buttresses + ore conveyor chute.
    // Engineered 100% clear of BOTH C->blue (+121°) and C->red (-118°) departure rays!
    // =========================================================================

    // 1. Dominant Captured Faceted Ore Asteroid Mass (r = 12.6 at y = -17.5 -> bottom ~ -29.5m!)
    f.oreRock(ARCH_PALETTE.oreRock, 12.6, [0, -17.5, 0], 1.7);
    // Secondary dark basalt boulder shelf fused into the primary asteroid for organic asymmetry
    f.oreRock(ARCH_PALETTE.deepCore, 6.8, [-6.5, -20.5, 4.2], 4.1);
    // Restrained recessed glowing mineral veins embedded inside asteroid cracks
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6 + 0.25;
      f.box(
        'emissive',
        0xf59e0b,
        0.85,
        3.2,
        0.85,
        [Math.cos(a) * 10.8, -17.2 + (i % 3 - 1) * 2.2, Math.sin(a) * 10.8],
        [0.42, a, 0.35],
      );
    }

    // 2. Central Heavy Industrial Winch & Ore Crusher Hub (y = -7 .. +10.2 — safely below y = +18 berth!)
    f.loft(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-7.5, 5.2, 5.2],
        [0, 6.9, 6.9],
        [7.5, 6.0, 6.0],
        [10.2, 4.4, 4.4],
      ],
      6,
      0.92,
    );
    f.torus('accent', ARCH_PALETTE.amber, 7.2, 0.65, 6, 18, [0, 4.2, 0], [Math.PI / 2, 0, 0]);
    f.torus('metal', ARCH_PALETTE.slate, 6.6, 0.55, 6, 18, [0, -2.5, 0], [Math.PI / 2, 0, 0]);

    // 3. THREE STAGGERED ARTICULATED HYDRAULIC MINING CLAWS (non-symmetric angles, lengths & heights!)
    // Departure corridors to avoid at y >= 13.5: +121° (2.11 rad) and -118° (-2.07 rad).
    // Chosen azimuths: +12° (0.21 rad), +178° (3.11 rad, kept LOW at y <= 9.0!), -62° (-1.08 rad)!
    const clawConfigs = [
      {
        angle: 0.21, // +12° (+X anchor boom — tallest & longest with reaction buttress & ore conveyor!)
        shoulderR: 28.5,
        shoulderY: 16.2,
        lowerR: 22.0,
        lowerY: -7.5,
        tipR: 12.2,
        tipY: -17.0,
        heavy: true,
      },
      {
        angle: 3.11, // +178° (-X spine, 57° clear of BOTH departure rays, kept LOW at y = 8.5!)
        shoulderR: 24.5,
        shoulderY: 8.5,
        lowerR: 20.5,
        lowerY: -8.5,
        tipR: 12.5,
        tipY: -18.5,
        heavy: false,
      },
      {
        angle: -1.08, // -62° (+X/-Z flank, 56° clear of C->red!)
        shoulderR: 22.8,
        shoulderY: 11.4,
        lowerR: 18.8,
        lowerY: -8.0,
        tipR: 11.8,
        tipY: -17.5,
        heavy: false,
      },
    ];

    for (const c of clawConfigs) {
      const ca = Math.cos(c.angle);
      const sa = Math.sin(c.angle);
      const tx = -sa;
      const tz = ca;

      // Dark structural boom spine + ceramic outer armor spine + twin exposed hydraulic actuator pistons!
      f.strut('metal', ARCH_PALETTE.basalt, [ca * 5.8, 3.8, sa * 5.8], [ca * c.shoulderR, c.shoulderY, sa * c.shoulderR], 1.7, 1.35, 8);
      f.strut('ceramic', ARCH_PALETTE.ceramicWarm, [ca * 6.4, 6.2, sa * 6.4], [ca * (c.shoulderR - 1.2), c.shoulderY + 2.2, sa * (c.shoulderR - 1.2)], 1.05, 0.85, 6);
      // Exposed twin hydraulic cylinder pistons under each boom
      for (const sSide of [-1.25, 1.25]) {
        f.strut(
          'accent',
          ARCH_PALETTE.amber,
          [ca * 6.2 + tx * sSide, 0.8, sa * 6.2 + tz * sSide],
          [ca * (c.shoulderR * 0.68) + tx * sSide, c.shoulderY * 0.65, sa * (c.shoulderR * 0.68) + tz * sSide],
          0.42,
          0.42,
          6,
        );
        f.strut(
          'metal',
          ARCH_PALETTE.titanium,
          [ca * (c.shoulderR * 0.68) + tx * sSide, c.shoulderY * 0.65, sa * (c.shoulderR * 0.68) + tz * sSide],
          [ca * (c.shoulderR - 2.2) + tx * sSide, c.shoulderY - 1.2, sa * (c.shoulderR - 2.2) + tz * sSide],
          0.28,
          0.28,
          6,
        );
      }

      // Sculpted cylindrical hydraulic knuckle joint drum (replaces v1's giant square white cube!)
      f.cyl(
        'metal',
        ARCH_PALETTE.basalt,
        2.6,
        2.6,
        5.2,
        10,
        [ca * c.shoulderR, c.shoulderY, sa * c.shoulderR],
        [Math.PI / 2, -c.angle, 0],
      );
      f.cyl(
        'ceramic',
        ARCH_PALETTE.ceramic,
        3.1,
        3.1,
        1.4,
        10,
        [ca * c.shoulderR + tx * 2.2, c.shoulderY, sa * c.shoulderR + tz * 2.2],
        [Math.PI / 2, -c.angle, 0],
      );
      f.cyl(
        'ceramic',
        ARCH_PALETTE.ceramic,
        3.1,
        3.1,
        1.4,
        10,
        [ca * c.shoulderR - tx * 2.2, c.shoulderY, sa * c.shoulderR - tz * 2.2],
        [Math.PI / 2, -c.angle, 0],
      );
      f.box('accent', ARCH_PALETTE.amber, 1.2, 4.4, 1.6, [ca * (c.shoulderR + 2.5), c.shoulderY, sa * (c.shoulderR + 2.5)], [0, -c.angle, 0]);

      // Lower articulated pincer jaw + hydraulic reaction strut clamping deep into the asteroid!
      f.strut('metal', ARCH_PALETTE.basalt, [ca * c.shoulderR, c.shoulderY - 1.8, sa * c.shoulderR], [ca * c.lowerR, c.lowerY, sa * c.lowerR], 1.55, 1.25, 8);
      f.strut('metal', ARCH_PALETTE.slate, [ca * 6.0, -5.0, sa * 6.0], [ca * c.lowerR, c.lowerY, sa * c.lowerR], 0.85, 0.72, 6);
      f.strut('accent', ARCH_PALETTE.amberDark, [ca * c.lowerR, c.lowerY, sa * c.lowerR], [ca * c.tipR, c.tipY, sa * c.tipR], 1.35, 0.75, 6);
      f.box('emissive', 0xfbbf24, 0.9, 0.9, 2.8, [ca * (c.tipR - 0.6), c.tipY, sa * (c.tipR - 0.6)], [0, -c.angle, 0]);

      // Heavy Primary Anchor Boom (+12°) carries the elevated ore conveyor chute & crane mast support!
      if (c.heavy) {
        // Reaction counterweight pod behind +X elbow
        f.cyl('ceramic', ARCH_PALETTE.ceramicWarm, 2.8, 3.2, 6.8, 10, [ca * (c.shoulderR + 4.8), c.shoulderY + 1.5, sa * (c.shoulderR + 4.8)], [0, -c.angle, Math.PI / 2]);
        // Ore conveyor chute rising from crusher hub up along +X arm to the elevated loading gantry mast
        f.strut('metal', ARCH_PALETTE.titanium, [ca * 11.5, 9.2, sa * 11.5], [ca * 16.5, 26.8, sa * 16.5], 1.25, 0.95, 8);
        f.strut('accent', ARCH_PALETTE.amber, [ca * 13.0, 9.2, sa * 13.0], [ca * 18.0, 26.8, sa * 18.0], 0.55, 0.45, 6);
        f.strut('metal', ARCH_PALETTE.slate, [ca * c.shoulderR, c.shoulderY + 2.0, sa * c.shoulderR], [ca * 17.5, 26.8, sa * 17.5], 0.9, 0.7, 6);
        // Overhead horizontal loading bridge arm extending from +X crane mast over the berth at y = +27.5 (clear above shuttle!)
        f.strut('metal', ARCH_PALETTE.basalt, [ca * 17.5, 27.5, sa * 17.5], [0, 27.5, 0], 0.95, 0.75, 6);
        f.box('ceramic', ARCH_PALETTE.ceramic, 4.4, 1.4, 3.0, [ca * 17.2, 27.8, sa * 17.2], [0, -c.angle, 0]);
      }
    }

    // Dual Armored Ore Hopper Silos (seated below y = +9.5, scale Y with stock!)
    for (const sz of [-7.8, 7.8]) {
      const cage = new THREE.Mesh(
        new THREE.CylinderGeometry(2.0, 1.75, 10.2, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfdba74, wireframe: true, transparent: true, opacity: 0.3 }),
      );
      cage.position.set(4.5, 2.0, sz);
      ptGroup.add(cage);

      const fill = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.42, 9.4, 8), siloFillMat);
      fill.position.set(4.5, -2.5, sz);
      fill.scale.y = 0.08;
      ptGroup.add(fill);
      siloFills.push(fill);
    }

    // Rotating Tri-Drill Core Auger excavating straight into the asteroid (y = -9)
    drillArmGroup = new THREE.Group();
    drillArmGroup.position.y = -9;
    const augerF = new SpaceFoundry();
    augerF.cyl('metal', ARCH_PALETTE.titanium, 2.5, 0.6, 9.2, 8, [0, -2, 0]);
    for (let d = 0; d < 3; d++) {
      const ang = (d * Math.PI * 2) / 3;
      augerF.box('accent', ARCH_PALETTE.amber, 0.85, 6.0, 1.7, [Math.cos(ang) * 3.1, -1.4, Math.sin(ang) * 3.1], [0, -ang, 0.25]);
    }
    augerF.buildInto(drillArmGroup, createArchitectureMaterials(stateBeaconMat), false);
    ptGroup.add(drillArmGroup);

    // Overhead Articulated Loading Crane Jib (at y = +27.8 — 6m clear above the y = +18 shuttle!)
    gantryGroup = new THREE.Group();
    gantryGroup.position.y = 27.8;
    const craneF = new SpaceFoundry();
    craneF.box('metal', ARCH_PALETTE.basalt, 14, 1.2, 2.0, [0, 0, 0]);
    craneF.box('accent', ARCH_PALETTE.amber, 12.6, 0.5, 2.3, [0, 0.72, 0]);
    for (const sx of [-6.4, 6.4]) {
      craneF.box('emissive', 0xfbbf24, 0.9, 1.6, 0.9, [sx, -1.0, 0]);
    }
    craneF.buildInto(gantryGroup, createArchitectureMaterials(stateBeaconMat), false);
    ptGroup.add(gantryGroup);

    // Subtle vertical ore-hoist beam connecting captured asteroid to crusher hub
    const hoistBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.9, 19, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    hoistBeam.position.y = -2.5;
    ptGroup.add(hoistBeam);

    // State indicator bar seated on the crusher crown (y = +10.6, no floating hoops!)
    const crusherLight = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.18, 6, 24), stateBeaconMat);
    crusherLight.rotation.x = Math.PI / 2;
    crusherLight.position.y = 10.6;
    ptGroup.add(crusherLight);
    stateIndicators.push(crusherLight);
  }

  // 4 Layered Cylindrical Shield Cover Drums around each station (preserves exact r = 5.8 colliders!)
  const stationTrimHex = id === 'A' ? ARCH_PALETTE.cobalt : id === 'B' ? ARCH_PALETTE.amber : ARCH_PALETTE.amberDark;
  const stationEmissive = id === 'A' ? 0x38bdf8 : id === 'B' ? 0xfbbf24 : 0xfb923c;
  addCoverShieldDrums(f, captureRadius, stationTrimHex, stationEmissive);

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
          ? Math.sin(time * 2.2) * 0.55
          : time * 0.18;
    }

    const clampedStock = Math.max(0.06, Math.min(1, stockRatio));
    for (const fill of siloFills) {
      fill.scale.y = clampedStock;
      const baseBottom = id === 'A' ? -7.0 : id === 'B' ? -4.0 : -2.5;
      const halfSpan = id === 'A' ? 5.5 : id === 'B' ? 5.2 : 4.7;
      fill.position.y = baseBottom + clampedStock * halfSpan;
    }

    const isDockActive = stationState === 'loading' || stationState === 'dispatching';
    for (let i = 0; i < stateIndicators.length; i++) {
      stateIndicators[i].visible = true;
      const pulse = isDockActive ? 1 + 0.12 * Math.sin(time * 6.5 - i) : 1;
      stateIndicators[i].scale.setScalar(pulse);
    }

    if (stationState === 'damaged') {
      siloFillMat.emissive.setHex(0xef4444);
      stateBeaconMat.color.setHex(0xef4444);
    } else if (stationState === 'repairing') {
      siloFillMat.emissive.setHex(0x34d399);
      stateBeaconMat.color.setHex(0x34d399);
    } else if (isDockActive) {
      siloFillMat.emissive.setHex(0xfbbf24);
      stateBeaconMat.color.setHex(0xfbbf24);
    } else {
      const idleHex = id === 'A' ? 0x38bdf8 : id === 'B' ? 0xfbbf24 : 0xfb923c;
      siloFillMat.emissive.setHex(idleHex);
      stateBeaconMat.color.setHex(idleHex);
    }
  };

  return { animate };
}

export interface ShuttleRigParts {
  group: THREE.Group;
  plumeMat: THREE.MeshBasicMaterial;
  plumeMeshes: THREE.Mesh[];
  shieldMesh: THREE.Mesh;
  shieldMat: THREE.ShaderMaterial;
  cargoMat: THREE.MeshStandardMaterial;
  beamMesh: THREE.Mesh;
  markers: {
    bridge: THREE.Object3D;
    stern: THREE.Object3D;
    nozzles: THREE.Object3D[];
    plumeTips: THREE.Object3D[];
  };
}

/**
 * Builds an Armored Orbital Transport Freighter natively oriented with:
 *   - Nose / Sculpted Cockpit / Bridge along -Z (matching simEconomy.ts yaw = atan2(-dx, -dz)!)
 *   - Stern / Twin Main Thruster Nozzles / Thermal Heat Shields & Exhaust Plumes pointing along +Z!
 * Features swappable outboard cargo canister clamps, recessed ceramic armor seams,
 * animated docking tractor beam, and high-visibility Fresnel energy shield dome.
 */
export function buildShuttleFreighter(team: TeamId): ShuttleRigParts {
  const g = new THREE.Group();
  const teamHex = team === 'blue' ? 0x38bdf8 : 0xf43f5e;
  const trimHex = team === 'blue' ? ARCH_PALETTE.cobalt : ARCH_PALETTE.crimson;

  const teamGlowMat = new THREE.MeshBasicMaterial({ color: teamHex, toneMapped: false });
  const cargoMat = new THREE.MeshStandardMaterial({
    color: teamHex,
    emissive: teamHex,
    emissiveIntensity: 1.15,
    metalness: 0.32,
    roughness: 0.24,
  });

  const f = new SpaceFoundry();

  // 1. Sculpted Aerodynamic Fuselage Spine & Tapered Prow (-Z forward, +Z stern!)
  // Note: loft with rot = [-PI/2, 0, 0] maps loft row +Y -> -Z (forward)!
  f.loft(
    'ceramic',
    ARCH_PALETTE.ceramic,
    [
      [-7.2, 2.05, 1.38, 0, 0.15],
      [-2.0, 2.55, 1.78, 0, 0.12],
      [3.8, 2.25, 1.62, 0, 0.08],
      [7.0, 1.3, 0.96, 0, -0.12],
      [8.5, 0.32, 0.28, 0, -0.25],
    ],
    10,
    0.8,
    [0, 0, 0],
    [-Math.PI / 2, 0, 0],
  );
  // Dark titanium dorsal structural spine, ventral armored keel & nose bumper
  f.box('metal', ARCH_PALETTE.basalt, 1.65, 1.1, 13.0, [0, 1.48, 0.6]);
  f.box('metal', ARCH_PALETTE.slate, 3.2, 0.72, 11.4, [0, -1.5, 0.4]);
  f.box('metal', ARCH_PALETTE.basalt, 1.2, 0.52, 1.8, [0, -0.55, -7.4]);

  // 2. Exposed Sculpted Forward Bridge & Recessed Armored Cockpit Canopy (-Z front!)
  f.plate(
    'metal',
    ARCH_PALETTE.basalt,
    [
      [-1.55, 0],
      [-1.12, 1.32],
      [1.12, 1.32],
      [1.55, 0],
    ],
    4.2,
    [0, 1.28, -4.3],
    [0, 0, 0],
    0.16,
  );
  // Stepped ceramic armored brow cowl framing the recessed cockpit visor
  f.plate(
    'ceramic',
    ARCH_PALETTE.ceramicWarm,
    [
      [-1.72, 0.85],
      [-1.22, 1.62],
      [1.22, 1.62],
      [1.72, 0.85],
    ],
    3.4,
    [0, 1.28, -4.0],
    [0, 0, 0],
    0.12,
  );
  // Glowing forward bridge viewport slit facing -Z!
  f.box('emissive', teamHex, 2.35, 0.48, 0.42, [0, 1.86, -6.42]);
  f.box('accent', trimHex, 2.9, 0.3, 5.4, [0, 1.98, -0.3]);

  // Swept Aft Dorsal Stabilizer Fin (at +Z stern, sweeping backward toward +Z!)
  f.plate(
    'ceramic',
    ARCH_PALETTE.ceramicWarm,
    [
      [-1.6, 0],
      [2.2, 0],
      [2.6, 2.05],
      [1.3, 2.25],
    ],
    0.38,
    [0, 1.95, 4.2],
    [0, -Math.PI / 2, 0],
    0.07,
  );
  f.box('metal', ARCH_PALETTE.basalt, 0.52, 1.4, 2.0, [0, 2.45, 5.2]);

  // 3. Twin Swappable Cargo Canister Cradles, Mechanical Clamp Locks & Rear Vector Thrusters
  for (const sx of [-1, 1] as const) {
    // Structural outrigger load arms connecting main spine to outboard cargo cradles
    f.strut('metal', ARCH_PALETTE.slate, [sx * 1.9, 0.25, -1.5], [sx * 3.9, -0.15, -1.0], 0.46, 0.4, 8);
    f.strut('metal', ARCH_PALETTE.slate, [sx * 1.9, 0.25, 3.8], [sx * 3.9, -0.15, 4.2], 0.46, 0.4, 8);

    // Segmented ceramic outer cargo bay guard (recessed open middle exposes energy canisters!)
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramic,
      [
        [-3.8, -1.15],
        [4.5, -1.15],
        [5.0, 0.35],
        [3.4, 1.32],
        [-4.4, 1.32],
      ],
      0.92,
      [sx * 4.45, -0.15, 0.5],
      [0, Math.PI / 2, 0],
      0.15,
    );
    // Visible Swappable Cargo Canister Lock Clamps (industrial amber latches + titanium collar hoops!)
    for (const cz of [-2.2, 0.5, 3.2]) {
      f.torus('metal', ARCH_PALETTE.titanium, 1.18, 0.15, 6, 16, [sx * 3.55, -0.15, cz]);
      f.box('accent', ARCH_PALETTE.amber, 0.58, 0.42, 0.65, [sx * 3.55, 1.12, cz]);
      f.box('metal', ARCH_PALETTE.basalt, 0.52, 0.38, 0.62, [sx * 3.55, -1.42, cz]);
    }

    // Swept horizontal winglet stabilizer (swept aft toward +Z!)
    f.plate(
      'ceramic',
      ARCH_PALETTE.ceramicWarm,
      [
        [0, -1.2],
        [2.0, 2.2],
        [2.3, 5.2],
        [0, 4.4],
      ],
      0.34,
      [sx * 4.85, 0.12, 0.8],
      [Math.PI / 2, 0, sx * -0.14],
      0.08,
      [sx, 1, 1],
    );
    f.box('accent', trimHex, 1.45, 0.2, 4.2, [sx * 5.25, 0.2, 2.6]);

    // Rear Main Thruster Nacelle (+Z stern!) with stepped ceramic thermal heat shield & dark bell
    f.loft(
      'metal',
      ARCH_PALETTE.basalt,
      [
        [-8.4, 1.12, 1.12, sx * 3.1, -0.1],
        [-6.6, 1.32, 1.32, sx * 3.1, -0.1],
        [-4.8, 1.06, 1.06, sx * 3.1, -0.1],
      ],
      12,
      0.92,
      [0, 0, 0],
      [-Math.PI / 2, 0, 0],
    );
    // Thermal ceramic heat-shield shroud wrapping outer engine nacelle
    f.arcPlate('ceramic', ARCH_PALETTE.ceramic, 1.28, 1.56, -0.9, 0.9, 2.8, [sx * 3.1, -0.1, 6.4], [0, 0, sx < 0 ? Math.PI : 0], 5, 0.08);
    // Nozzle exit rim collar & emissive core ring at z = +8.45
    f.torus('metal', ARCH_PALETTE.titanium, 1.16, 0.16, 6, 16, [sx * 3.1, -0.1, 8.35]);
    f.torus('emissive', teamHex, 0.98, 0.13, 6, 18, [sx * 3.1, -0.1, 8.5]);
  }

  f.buildInto(g, createArchitectureMaterials(teamGlowMat), true);

  // Separate live emissive swappable cargo energy canisters (intensify when under attack!)
  const cargoGeo = new THREE.CylinderGeometry(0.88, 0.88, 7.2, 10);
  cargoGeo.rotateX(Math.PI / 2);
  for (const sx of [-3.55, 3.55]) {
    const pod = new THREE.Mesh(cargoGeo, cargoMat);
    pod.position.set(sx, -0.15, 0.5);
    g.add(pod);
  }

  // Reference anchor markers for stern -> bridge and nozzle -> plumeTip verification
  const bridge = new THREE.Object3D();
  bridge.position.set(0, 1.86, -6.5);
  const stern = new THREE.Object3D();
  stern.position.set(0, 0, 8.4);
  g.add(bridge, stern);

  // Twin engine plasma plumes (+Z stern! Base anchored at nozzle exit z = +8.55, tip extends toward +Z!)
  const plumeMat = new THREE.MeshBasicMaterial({
    color: team === 'blue' ? 0x67e8f9 : 0xfb7185,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const plumeLen = 7.6;
  const plumeGeo = new THREE.ConeGeometry(1.06, plumeLen, 10, 1, true);
  // Default ConeGeometry has tip at +Y (+h/2) and base at -Y (-h/2).
  // rotateX(+PI/2) maps +Y -> +Z (tip aft) and -Y -> -Z (base forward); translate +plumeLen/2 anchors base at local z=0!
  plumeGeo.rotateX(Math.PI / 2);
  plumeGeo.translate(0, 0, plumeLen * 0.5);

  const plumeMeshes: THREE.Mesh[] = [];
  const nozzles: THREE.Object3D[] = [];
  const plumeTips: THREE.Object3D[] = [];
  for (const sx of [-3.1, 3.1]) {
    const nozzle = new THREE.Object3D();
    nozzle.position.set(sx, -0.1, 8.55);
    g.add(nozzle);
    nozzles.push(nozzle);

    const plume = new THREE.Mesh(plumeGeo, plumeMat);
    plume.position.set(sx, -0.1, 8.55);
    g.add(plume);
    plumeMeshes.push(plume);

    const tip = new THREE.Object3D();
    tip.position.set(0, 0, plumeLen);
    plume.add(tip);
    plumeTips.push(tip);
  }

  // High-visibility Fresnel + Hex-Band Energy Shield Shell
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
  shieldMesh.scale.set(9.0, 6.2, 12.4);
  shieldMesh.visible = false;
  g.add(shieldMesh);

  // Loading / Docking downward energy tractor beam with concentric rings
  const beamMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1.3, 4.8, 18, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  beamMesh.position.y = -10.2;
  for (const ry of [-4, 0, 4]) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.2 + (4 - ry) * 0.25, 0.1, 6, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.58,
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

  return {
    group: g,
    plumeMat,
    plumeMeshes,
    shieldMesh,
    shieldMat,
    cargoMat,
    beamMesh,
    markers: { bridge, stern, nozzles, plumeTips },
  };
}
