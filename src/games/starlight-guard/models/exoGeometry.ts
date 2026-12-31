import { plateUV } from '../plating';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Point = [number, number, number];
type Section = [height: number, halfWidth: number, halfDepth: number, z?: number, x?: number];
type Profile = [number, number][];
export type Finish = 'shell' | 'metal' | 'glass' | 'light' | 'heat' | 'weapon';
export const trim = 0x284e9a;
export type Paint = number | Exclude<Finish, 'shell'>;
export type Finishes = Record<Finish, T.Material>;
type Batch = [Finish, T.BufferGeometry];
const cache = new Map<string, Batch[]>();
const origin: Point = [0, 0, 0];
const up = new T.Vector3(0, 1, 0);

// Cross sections run from bottom to top. Keep the end caps' normals separate
// so the rim stays sharp while highlights wrap across the longitudinal seam.
function skin(rows: Section[], power: number, n: number) {
  const vertices: number[] = [],
    indices: number[] = [];
  function ring([y, w, d, z = 0, x = 0]: Section) {
    for (let i = 0; i < n; i++) {
      const a = (i * 2 * Math.PI) / n;
      const curve = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), power);
      vertices.push(x + w * curve(Math.cos(a)), y, z + d * curve(Math.sin(a)));
    }
  }
  rows.forEach(ring);
  for (let j = 1; j < rows.length; j++)
    for (let i = 0; i < n; i++) {
      const a = (j - 1) * n + i,
        b = (j - 1) * n + ((i + 1) % n);
      indices.push(a, a + n, b, b, a + n, b + n);
    }
  for (const top of [false, true]) {
    const o = vertices.length / 3;
    ring(rows[top ? rows.length - 1 : 0]);
    for (let i = 1; i < n - 1; i++) indices.push(o, o + i + (top ? 1 : 0), o + i + (top ? 0 : 1));
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Bake one set of buffers per moving piece, shared by every pilot. Numerical
// paint values are linearized into vertex colors, lights retain live materials.
export class Armor {
  private batches = new Map<Finish, T.BufferGeometry[]>();
  constructor(
    readonly low: boolean,
    readonly red: boolean,
    readonly palette?: ReadonlyMap<number, number>,
  ) {}
  private add(g: T.BufferGeometry, paint: Paint, pos: Point, rot: Point) {
    g.rotateX(rot[0])
      .rotateY(rot[1])
      .rotateZ(rot[2])
      .translate(...pos);
    g.deleteAttribute('uv');
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    const channel = typeof paint === 'number' ? 'shell' : paint;
    if (typeof paint === 'number') {
      const tint = new T.Color(this.red && paint === trim ? 0xcb3931 : (this.palette?.get(paint) ?? paint));
      // Darken the narrow bevels and lower returns to separate overlapping
      // ceramic layers even when the directional key is behind the camera.
      const normals = g.attributes.normal;
      const colors = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
      for (let i = 0; i < colors.count; i++) {
        const y = normals.getY(i);
        const shade = 0.78 + 0.22 * y - 0.32 * Math.max(0, -y);
        colors.setXYZ(i, tint.r * shade, tint.g * shade, tint.b * shade);
      }
      g.setAttribute('color', colors);
    }
    if (!this.batches.has(channel)) this.batches.set(channel, []);
    this.batches.get(channel)!.push(g);
  }
  shell(paint: Paint, rows: Section[], power = 0.64, pos: Point = origin, rot: Point = origin, n = 16) {
    this.add(skin(rows, power, this.low ? 8 : n), paint, pos, rot);
  }
  plate(
    paint: Paint,
    points: Profile,
    depth: number,
    pos: Point = origin,
    rot: Point = origin,
    bevel = 0.009,
  ) {
    const outline = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
    const g = new T.ExtrudeGeometry(outline, {
      depth,
      bevelEnabled: !this.low && bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 1,
    });
    this.add(g.translate(0, 0, -depth / 2), paint, pos, rot);
  }
  rod(paint: Paint, a: Point, b: Point, r: number, end = r, n = 10) {
    if (this.low && r < 0.05 && Math.abs(a[1] - b[1]) < 0.5) return;
    const dir = new T.Vector3(...b).sub(new T.Vector3(...a));
    const geo = new T.CylinderGeometry(end, r, dir.length(), this.low ? 6 : n);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, dir.normalize()));
    this.add(geo, paint, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], origin);
  }
  band(paint: Paint, r: number, width: number, pos: Point, rot: Point = origin) {
    if (!this.low) this.add(new T.TorusGeometry(r, width, 5, 20), paint, pos, rot);
  }
  finish(): Batch[] {
    return Array.from(this.batches, ([id, pieces]) => [id, mergeGeometries(pieces)]);
  }
}

export function panelGroup(
  parent: T.Object3D,
  id: string,
  materials: Finishes,
  low: boolean,
  red: boolean,
  build: (a: Armor) => void,
  palette?: ReadonlyMap<number, number>,
) {
  const key = id + (red ? '/red' : '/blue') + (low ? '/low' : '/full');
  let batches = cache.get(key);
  if (!batches) {
    const a = new Armor(low, red, palette);
    build(a);
    batches = a.finish();
    if (!low)
      for (const [channel, geo] of batches) {
        if (channel === 'shell') plateUV(geo, id.endsWith('wing') ? 1.24 : 0.63);
      }
    cache.set(key, batches);
  }
  const node = new T.Group();
  node.name = id;
  for (const [channel, geo] of batches) {
    const mesh = new T.Mesh(geo, materials[channel]);
    mesh.castShadow = mesh.receiveShadow = channel === 'shell';
    node.add(mesh);
  }
  parent.add(node);
  return node;
}

// At long range, freeze the two neutral poses into one indexed draw each.
// Reuse the low-detail source buffers and preserve their vertex paint.
const silhouettes = new Map<string, T.BufferGeometry>();
export function silhouette(pivot: T.Group, key: string) {
  const cached = silhouettes.get(key);
  if (cached) return cached;
  pivot.updateWorldMatrix(true, true);
  const inverse = pivot.matrixWorld.clone().invert();
  const pieces: T.BufferGeometry[] = [];
  pivot.traverseVisible((node) => {
    if (!(node instanceof T.Mesh) || node.material.transparent) return;
    const source: T.BufferGeometry = node.geometry;
    source.computeBoundingSphere();
    if (source.boundingSphere!.radius < 0.117 && !node.material.isMeshBasicMaterial) return;
    const g = source.clone();
    const matrix = new T.Matrix4().multiplyMatrices(inverse, node.matrixWorld);
    g.applyMatrix4(matrix);
    if (matrix.determinant() < 0) {
      const index = g.index!;
      for (let i = 0; i < index.count; i += 3) {
        const x = index.getX(i);
        index.setX(i, index.getX(i + 1));
        index.setX(i + 1, x);
      }
    }
    const paint =
      g.attributes.color ??
      new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3);
    const c = node.material.color;
    for (let i = 0; i < paint.count; i++)
      paint.setXYZ(i, paint.getX(i) * c.r, paint.getY(i) * c.g, paint.getZ(i) * c.b);
    g.setAttribute('color', paint);
    pieces.push(g);
  });
  const merged = mergeGeometries(pieces);
  silhouettes.set(key, merged);
  return merged;
}
