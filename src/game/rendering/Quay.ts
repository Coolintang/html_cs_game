import * as T from 'three';
import type { MapId } from '../types';
import type { AabbCollider } from '../arena';

type Owner = T.Object3D;
type Corner = [number, number, number];
type Piece = { owner: Owner; transform: T.Matrix4; color: T.Color };
const UP = new T.Vector3(0, 1, 0);
const slate = 0x394952,
  timber = 0x654334,
  brass = 0xbb8950;

// One atlas per neighbourhood. Bake the projecting awnings directly into the
// mesh, keeping the texture coordinates continuous over the folded cloth.
class Fronts {
  positions: number[] = [];
  uv: number[] = [];
  colors: number[] = [];
  indices: number[] = [];
  ranges = new Map<Owner, number[]>();
  panel(owner: Owner, corners: Corner[], u: number, v: number, u2: number, v2: number, tint: T.Color) {
    const n = this.positions.length / 3;
    let runs = this.ranges.get(owner);
    if (!runs) this.ranges.set(owner, (runs = []));
    runs.push(this.indices.length);
    for (const pt of corners) {
      this.positions.push(...pt);
      this.colors.push(tint.r, tint.g, tint.b);
    }
    this.uv.push(u, v, u2, v, u2, v2, u, v2);
    this.indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  bake() {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    const index = geo.index!;
    for (const [owner, offsets] of this.ranges)
      owner.addEventListener('removed', () => {
        for (const off of offsets) index.array.fill(0, off, off + 6);
        index.needsUpdate = true;
      });
    return geo;
  }
}

export class Quay {
  private fronts = new Fronts();
  private marks = new Fronts();
  private parts: Piece[] = [];
  private ropes: Piece[] = [];
  private lights: Piece[] = [];
  private foliage: Piece[] = [];
  private garden: boolean;
  private docks: boolean;
  private district: string;
  private owned: { dispose(): void }[] = [];
  private closed = false;
  private blocks: { owner: Owner; box: AabbCollider }[] = [];
  private redraw?: () => void;
  private pending = false;

  constructor(
    private map: MapId,
    private root: T.Group,
  ) {
    this.garden = map === 'mirage';
    this.docks = map === 'warehouse' || map === 'berth4';
    this.district = this.docks ? 'port' : this.garden ? 'ember' : 'salt';
  }
  private keep<A extends { dispose(): void }>(a: A) {
    this.owned.push(a);
    return a;
  }
  private part(
    owner: Owner,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    yaw = 0,
    pitch = 0,
    bank = 0,
    list = this.parts,
  ) {
    const rot = new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, bank, 'YXZ'));
    list.push({
      owner,
      color: new T.Color(color),
      transform: new T.Matrix4().compose(new T.Vector3(x, y, z), rot, new T.Vector3(w, h, d)),
    });
  }
  private wire(owner: Owner, a: Corner, b: Corner, r: number, color: number) {
    const p = new T.Vector3(...a),
      q = new T.Vector3(...b),
      delta = q.clone().sub(p);
    const scale = new T.Vector3(r, delta.length(), r);
    const rot = new T.Quaternion().setFromUnitVectors(UP, delta.normalize());
    this.ropes.push({
      owner,
      color: new T.Color(color),
      transform: new T.Matrix4().compose(p.lerp(q, 0.5), rot, scale),
    });
  }

  // Local u points screen-right as seen from outside. Local f points out of the wall.
  private side(owner: Owner, x: number, z: number, axis: number, offset: number) {
    const yaw = (axis * Math.PI) / 2,
      s = Math.round(Math.sin(yaw)),
      c = Math.round(Math.cos(yaw));
    const at = (u: number, y: number, f: number): Corner => [
      x + c * u + s * (offset + f),
      y,
      z - s * u + c * (offset + f),
    ];
    const box = (
      u: number,
      y: number,
      f: number,
      w: number,
      h: number,
      d: number,
      color: number,
      pitch = 0,
      bank = 0,
      list = this.parts,
    ) => this.part(owner, ...at(u, y, f), w, h, d, color, yaw, pitch, bank, list);
    const plaque = (u: number, y: number, f: number, w: number, h: number, id: number) => {
      const pt = (a: number, b: number) => at(u + (w * a) / 2, y + (h * b) / 2, f);
      this.marks.panel(
        owner,
        [pt(-1, -1), pt(1, -1), pt(1, 1), pt(-1, 1)],
        0.004,
        1 - (id + 1) / 8 + 0.002,
        0.996,
        1 - id / 8 - 0.002,
        new T.Color(0xffffff),
      );
    };
    return { at, box, plaque };
  }
  building(owner: Owner, x: number, z: number, w: number, h: number, d: number, perimeter: boolean) {
    const seed = Math.abs(Math.round(x * 41 + z * 23 + 13));
    const garden = this.garden,
      port = this.docks;
    const trim = garden ? 0x51312b : port ? slate : 0x83664b;
    const clock = this.map === 'dust2' && !x && !z;
    for (let face = 0; face < 4; face++) {
      const span = face % 2 ? d : w,
        depth = face % 2 ? w : d;
      if (perimeter && face !== (w > d ? (z < 0 ? 0 : 2) : x < 0 ? 1 : 3)) continue;
      const { at, box, plaque } = this.side(owner, x, z, face, depth / 2);
      const count = Math.max(1, Math.round(span / (port ? 9 : 6.6)));
      const width = span / count;
      const bands = clock
        ? [
            [0, 0],
            [0.43, 0],
            [0.59, 0.08],
            [0.98, 0.08],
            [1, 0],
          ]
        : null;
      for (let i = 0; i < count; i++) {
        const hash = seed + face * 7 + i * 13 + Math.floor(i / 3) * 2;
        const id = clock ? 1 : hash % 4;
        const mid = -span / 2 + width * (i + 0.5);
        const color = new T.Color().setHSL((hash % 3) * 0.04 + 0.045, 0.09, 0.87 + (hash % 4) * 0.04);
        const profile =
          bands ??
          (port
            ? [
                [0, 0],
                [0.69, 0],
                [0.71, 0.11],
                [0.73, 0],
                [1, 0],
              ]
            : garden
              ? [
                  [0, 0],
                  [0.49, 0],
                  [0.5, 0.56],
                  [0.61, 0.035],
                  [1, 0],
                ]
              : id === 0
                ? [
                    [0, 0],
                    [0.435, 0],
                    [0.45, 0.74],
                    [0.5, 0.74],
                    [0.6, 0],
                    [1, 0],
                  ]
                : id === 2
                  ? [
                      [0, 0],
                      [0.54, 0],
                      [0.57, 0.38],
                      [0.63, 0.02],
                      [1, 0],
                    ]
                  : [
                      [0, 0],
                      [0.58, 0],
                      [0.59, 0.11],
                      [0.62, 0.11],
                      [0.63, 0],
                      [1, 0],
                    ]);
        const split = port ? 0.535 : 0.5;
        const u = id % 2 ? split + 0.008 : 0.008,
          v = id < 2 ? 0.51 : 0.01;
        const spanU = (id % 2 ? 1 - split : split) - 0.016;
        const point = (sign: number, [t, f]: number[]) => at(mid + sign * width * 0.5, h * t, f + 0.024);
        for (let k = 1; k < profile.length; k++) {
          const a = profile[k - 1],
            b = profile[k];
          this.fronts.panel(
            owner,
            [point(-1, a), point(1, a), point(1, b), point(-1, b)],
            u,
            v + 0.482 * a[0],
            u + spanU,
            v + 0.482 * b[0],
            color,
          );
        }
        // Stone piers, stepped cornices and recessed shopfronts; keep the sidewalk clear.
        const joint = mid - width * 0.5 + 0.07;
        box(joint, h * 0.5, 0.066, 0.15, h, 0.17, trim);
        box(joint, 0.29, 0.09, 0.25, 0.58, 0.21, slate);
        box(mid, 0.084, 0.08, width, 0.168, 0.19, port ? slate : 0x756b5c);
        if (!port && h > 4.2) {
          for (const a of [-1, 1])
            box(
              mid + width * a * 0.245,
              h * 0.664,
              0.095,
              width * 0.32,
              0.072,
              0.22,
              garden ? timber : 0xd2bb94,
            );
        }
        if (!port && !perimeter && hash % 3 !== 2) {
          const u = mid - width * 0.34,
            top = h - 0.17;
          for (let k = 0; k < 48; k++) {
            const t = k / 48,
              sway = Math.cos(hash + k * 21.13);
            const r = (0.14 + 0.07 * sway) * (1 - t * 0.52);
            box(
              u + sway * 0.66 * (1 - t) + 0.12 * Math.sin(k * 7),
              top - t * 1.54 + 0.26 * Math.cos(3 * k),
              0.23 + 0.12 * Math.sin(31 * k),
              2 * r,
              r,
              r * 1.9,
              [0x496138, 0x75803e, 0x455531, 0x365334, 0x738953][k % 5],
              k,
              0.8 * k,
              this.foliage,
            );
          }
        }
        if (hash % 3 === 1 && width > 4.4) {
          const u = mid + width * 0.39,
            y = Math.min(2.85, h * 0.42);
          box(u, y + 0.29, 0.3, 0.065, 0.085, 0.6, slate);
          box(u, y + 0.17, 0.52, 0.08, 0.26, 0.08, slate);
          box(u, y, 0.52, 0.24, 0.34, 0.24, garden ? 0xff9145 : 0xffd695, 0, 0, this.lights);
          for (const a of [-1, 1]) box(u, y + a * 0.19, 0.52, 0.3, 0.065, 0.3, slate);
        }
        if (hash % 2 === 1) {
          const u = mid + width * 0.465;
          this.wire(owner, at(u, 0.15, 0.13), at(u, h, 0.13), 0.052, 0x536567);
          for (const height of [0.42, h - 0.58]) box(u, height, 0.12, 0.155, 0.1, 0.18, brass);
        }
        if (!perimeter && i === 0 && span >= 7 && !clock) {
          const y = h * 0.8,
            u = mid - width * 0.38;
          box(u, y, 0.162, 1.24, 0.395, 0.09, trim);
          plaque(u, y, 0.215, 1.2, 0.36, hash % 4);
        }
      }
      box(0, h - 0.12, 0.11, span + 0.2, 0.2, 0.24, trim);
      box(0, h + 0.04, 0.16, span + 0.4, 0.12, 0.42, port ? slate : 0x382f2b);
      if (!perimeter && span >= 9) {
        for (let u = -span / 2 + 0.34; u < span / 2; u += 1.28)
          box(u, h - 0.22, 0.19, 0.14, 0.18, 0.37, trim, 0.21);
      }
    }
    if (clock) this.clocktower(owner, h);
    if (port || clock) return;
    // Two pitched planes with a raised ridge, individual tile courses and a chimney.
    const along = w >= d,
      width = Math.max(w, d) + 0.76,
      depth = Math.min(w, d) + 0.68;
    const rise = Math.min(garden ? 1.95 : 1.46, depth * (garden ? 0.29 : 0.205));
    const roof = garden ? [0x3f4750, 0x47434b, 0x425254] : [0xa25840, 0x8b4837, 0xb56d4a, 0x456664];
    const color = roof[seed % roof.length];
    const slope = Math.atan2(rise, depth / 2),
      len = Math.hypot(rise, depth / 2);
    for (const axis of along ? [0, 2] : [1, 3]) {
      const { box } = this.side(owner, x, z, axis, 0);
      box(0, h + 0.17 + rise / 2, depth * 0.25, width, 0.17, len, color, slope);
      const steps = Math.ceil(len / 0.38);
      for (let j = 1; j <= steps; j++) {
        const t = j / steps;
        box(
          0,
          h + 0.25 + rise * (1 - t),
          depth * 0.5 * t,
          width,
          0.072,
          0.115,
          garden ? 0x2a313c : 0x763c32,
          slope,
        );
      }
    }
    for (const axis of along ? [1, 3] : [0, 2]) {
      const { box } = this.side(owner, x, z, axis, width / 2 - 0.35);
      for (let j = 0; j < 10; j++)
        box(
          0,
          h + 0.12 + (rise * (j + 0.5)) / 10,
          0.02,
          depth * (1 - j * 0.1),
          rise / 10 + 0.01,
          0.12,
          trim,
        );
    }
    this.part(
      owner,
      x,
      h + 0.22 + rise,
      z,
      width,
      0.23,
      0.26,
      garden ? slate : timber,
      along ? 0 : Math.PI / 2,
    );
    if (!perimeter && seed % 3 !== 1) {
      const cx = x + w * 0.24,
        cz = z + d * 0.18;
      this.part(owner, cx, h + 0.8, cz, 0.6, 2.25, 0.57, 0xb68c6e);
      this.part(owner, cx, h + 1.96, cz, 0.74, 0.15, 0.71, 0x4f3a32);
      this.part(owner, cx, h + 2.18, cz, 0.32, 0.34, 0.36, 0x84422c);
    }
  }
  freight(owner: Owner, x: number, y: number, z: number, w: number, h: number, d: number, wood: boolean) {
    const seed = Math.abs(Math.round(x * 13 + z * 7));
    if (
      !wood &&
      ((this.map === 'warehouse' && (h >= 4.6 || Math.max(w, d) > 14)) ||
        (this.map === 'berth4' && h >= 4.4))
    ) {
      this.building(owner, x, z, w, h, d, false);
      return;
    }
    for (let axis = 0; axis < 4; axis++) {
      const width = axis % 2 ? d : w,
        depth = axis % 2 ? w : d;
      const { box, plaque } = this.side(owner, x, z, axis, depth / 2);
      const rail = wood ? 0x655040 : 0x303c40;
      if (wood) {
        const n = Math.ceil(width / 2.3),
          step = width / n;
        for (let i = 0; i < n; i++) {
          const u = step * (i + 0.5) - width / 2;
          box(u - step / 2 + 0.05, y + h / 2, 0.037, 0.105, h, 0.082, rail);
          box(
            u,
            y + h / 2,
            0.038,
            Math.hypot(step - 0.18, h - 0.22),
            0.102,
            0.077,
            0x996d45,
            0,
            (i % 2 ? -1 : 1) * Math.atan2(h - 0.22, step - 0.18),
          );
        }
      } else if (width <= depth) {
        for (const k of [-0.38, -0.12, 0.12, 0.38]) {
          box(width * k, y + h / 2, 0.097, 0.072, h - 0.21, 0.082, 0xa2a39c);
          for (const t of [0.17, 0.38, 0.81]) box(width * k, y + h * t, 0.116, 0.17, 0.095, 0.11, rail);
        }
        box(0, y + h / 2, 0.032, 0.063, h, 0.082, rail);
      } else {
        for (let u = -width / 2 + 0.27; u < width / 2 - 0.18; u += 0.39)
          box(u, y + h / 2, 0.023, 0.066, h - 0.16, 0.057, 0x45545a);
      }
      for (const j of [0.066, h - 0.066]) box(0, y + j, 0.046, width, 0.133, 0.094, rail);
      const size = Math.min(width * 0.53, wood ? 0.96 : 2.52, h * 1.63);
      plaque(
        (width - size) * 0.36,
        y + h * 0.66,
        wood ? 0.096 : 0.188,
        size,
        size * 0.305,
        wood ? 6 : 4 + ((seed + axis) % 2),
      );
      if (!wood && width > 5) plaque(-width * 0.36, y + 0.51, 0.089, 1.18, 0.36, 7);
    }
  }

  private clocktower(owner: Owner, h: number) {
    const group = new T.Group();
    const bronze = this.keep(
      new T.MeshStandardMaterial({ color: 0x866039, roughness: 0.46, metalness: 0.42 }),
    );
    const teal = this.keep(new T.MeshStandardMaterial({ color: 0x376163, roughness: 0.67 }));
    const stone = this.keep(new T.MeshStandardMaterial({ color: 0xe2c598, roughness: 0.9 }));
    const level = (bottom: number, top: number, r: number, r2: number, mat: T.Material) => {
      const m = new T.Mesh(this.keep(new T.CylinderGeometry(r2, r, top - bottom, 32)), mat);
      m.position.y = h + (bottom + top) / 2;
      group.add(m);
    };
    level(0.14, 0.43, 3.45, 3.34, teal);
    level(0.43, 3.34, 3.02, 3.02, stone);
    level(0.48, 0.63, 3.12, 3.16, bronze);
    level(3.15, 3.39, 3.19, 3.21, bronze);
    level(3.39, 3.64, 3.28, 3.68, teal);
    level(3.64, 4.88, 3.7, 1.67, teal);
    level(4.88, 5.1, 1.73, 1.67, bronze);
    level(5.1, 6.36, 1.38, 1.38, this.keep(new T.MeshBasicMaterial({ color: 0xffdfa1 })));
    level(6.36, 7.67, 1.79, 0.12, teal);
    level(7.67, 8.39, 0.12, 0.04, bronze);
    function radial(i: number, r: number, y: number): Corner {
      return [Math.sin((i * Math.PI) / 8) * r, y + h, Math.cos((i * Math.PI) / 8) * r];
    }
    for (let i = 0; i < 16; i++) {
      this.wire(owner, radial(i, 3.69, 3.68), radial(i, 1.65, 4.92), 0.038, brass);
      this.wire(owner, radial(i, 1.4, 5.07), radial(i, 1.4, 6.42), 0.068, brass);
      if (i % 4 !== 0) this.wire(owner, radial(i, 3.015, 0.62), radial(i, 3.015, 3.23), 0.073, 0xb48e5c);
    }
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    g.translate(256, 256);
    g.fillStyle = '#f7deb1';
    g.fillRect(-256, -256, 512, 512);
    g.fillStyle = g.strokeStyle = '#183339';
    for (const r of [240, 215, 155, 32]) {
      g.lineWidth = r === 240 ? 11 : 3;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.stroke();
    }
    for (let i = 0; i < 60; i++) {
      g.fillRect(i % 5 ? -2 : -6, -230, i % 5 ? 4 : 12, i % 5 ? 14 : 26);
      g.rotate(Math.PI / 30);
    }
    g.font = 'bold 38px Georgia,serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++)
      g.fillText(String(i), 181 * Math.sin((i * Math.PI) / 6), -181 * Math.cos((i * Math.PI) / 6));
    g.rotate(-0.95);
    g.fillRect(-10, -121, 20, 151);
    g.rotate(2.07);
    g.fillRect(-6, -178, 12, 222);
    const dial = this.keep(new T.CanvasTexture(c));
    dial.colorSpace = T.SRGBColorSpace;
    const circle = this.keep(new T.CircleGeometry(1.09, 48));
    const face = this.keep(new T.MeshBasicMaterial({ map: dial }));
    const ring = this.keep(new T.TorusGeometry(1.12, 0.092, 8, 48));
    for (let i = 0; i < 4; i++) {
      for (const obj of [new T.Mesh(circle, face), new T.Mesh(ring, bronze)]) {
        obj.rotation.y = (i * Math.PI) / 2;
        obj.position.set(...radial(i * 4, 3.07, 1.9));
        group.add(obj);
      }
    }
    this.root.add(group);
    owner.addEventListener('removed', () => group.removeFromParent());
  }

  // Hanging festoons span nearby roofs. Either endpoint can be destroyed.
  private festoons() {
    if (this.docks) return;
    const houses = this.blocks.filter(({ box: b }) => b.maxY > 4.4 && b.minY === 0 && b.destructibleId);
    for (let i = 0; i < houses.length; i++) {
      const { owner, box } = houses[i];
      const midpoint = (b: AabbCollider) =>
        new T.Vector3((b.minX + b.maxX) / 2, b.maxY + 0.78, (b.minZ + b.maxZ) / 2);
      const start = midpoint(box);
      const target = houses.slice(i + 1).find(({ box: b }) => {
        const end = midpoint(b),
          len = end.distanceTo(start);
        return len > 10 && len < 24 && Math.abs(start.x - end.x) > 6;
      });
      if (!target) continue;
      const end = midpoint(target.box);
      const line = new T.Group();
      this.root.add(line);
      for (const anchor of [owner, target.owner])
        anchor.addEventListener('removed', () => line.removeFromParent());
      for (const p of [start, end])
        this.wire(line, [p.x, p.y - 1, p.z], [p.x, p.y + 0.09, p.z], 0.045, slate);
      const pt = (t: number): Corner => [
        start.x + (end.x - start.x) * t,
        start.y + (end.y - start.y) * t - 5.6 * t * (1 - t),
        start.z + (end.z - start.z) * t,
      ];
      for (let j = 1; j <= 16; j++) {
        const point = pt(j / 16);
        this.wire(line, pt((j - 1) / 16), point, 0.019, 0x372e28);
        if (j > 2 && j < 14 && j % 2 === 0) {
          const [x, y, z] = point;
          const r = this.garden ? 0.155 : 0.083;
          this.part(line, x, y - 0.08, z, r, 0.16, r, slate);
          this.part(
            line,
            x,
            y - 0.28,
            z,
            2 * r,
            r * 2.5,
            2 * r,
            this.garden ? 0xff883c : 0xffdfa1,
            0,
            0,
            0,
            this.lights,
          );
        }
      }
    }
  }

  private labelSheet() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 1280;
    const g = c.getContext('2d')!;
    const names = this.garden
      ? ['浅月茶寮', '南庭', '暮色堂', '灯市']
      : this.docks
        ? ['修船所', '海关', '检修站', '北仓']
        : ['潮汐商行', '海风邮局', '南街', '钟表工坊'];
    [...names, 'QUAY   04', 'SL   /   27', 'SALTLINE', 'CAUTION'].forEach((name, i) => {
      g.save();
      g.translate(0, i * 160);
      g.fillStyle = [
        '#184f51',
        '#1e455c',
        '#904831',
        '#303c3e',
        '#27404b',
        '#ece6d4',
        '#dbc395',
        '#db912d',
      ][i];
      g.fillRect(0, 0, 512, 160);
      g.strokeStyle = g.fillStyle = i >= 5 ? '#212f33' : '#ffe9b4';
      g.lineWidth = 4;
      g.strokeRect(12, 12, 488, 136);
      g.font = 'bold 74px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(name, 256, 84, 430);
      g.restore();
    });
    const tex = this.keep(new T.CanvasTexture(c));
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private assemble(rows: Piece[], geo: T.BufferGeometry, material: T.Material) {
    this.keep(geo);
    this.keep(material);
    if (!rows.length) return;
    const mesh = new T.InstancedMesh(geo, material, rows.length);
    mesh.userData.hasObstacleOwners = true;
    const byOwner = new Map<Owner, number[]>();
    rows.forEach(({ owner, color, transform }, i) => {
      mesh.setMatrixAt(i, transform);
      mesh.setColorAt(i, color);
      const list = byOwner.get(owner) ?? [];
      list.push(i);
      byOwner.set(owner, list);
    });
    const hidden = new T.Matrix4().makeTranslation(0, -1000, 0);
    for (const [owner, ids] of byOwner)
      owner.addEventListener('removed', () => {
        for (const id of ids) mesh.setMatrixAt(id, hidden);
        mesh.instanceMatrix.needsUpdate = true;
      });
    mesh.receiveShadow = true;
    this.root.add(mesh);
    rows.length = 0;
  }

  finish() {
    this.festoons();
    if (this.fronts.indices.length) {
      const geo = this.keep(this.fronts.bake());
      const mat = this.keep(
        new T.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.83,
          side: T.DoubleSide,
        }),
      );
      const mesh = new T.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.root.add(mesh);
      // Keep the original textured wall visible until the relief atlas has decoded.
      mesh.visible = false;
      const atlas = this.keep(
        new T.TextureLoader().load(
          '/art/quay/' + this.district + '.webp',
          (tex) => {
            if (this.closed) return;
            tex.colorSpace = T.SRGBColorSpace;
            tex.anisotropy = 8;
            mat.map = tex;
            mat.bumpMap = tex;
            mat.bumpScale = 0.012;
            mesh.visible = true;
            mat.needsUpdate = true;
          },
          undefined,
          () => {
            mesh.visible = false;
          },
        ),
      );
      atlas.name = 'Quay streets / ' + this.district;
    }
    const labels = new T.Mesh(
      this.keep(this.marks.bake()),
      this.keep(
        new T.MeshStandardMaterial({
          map: this.labelSheet(),
          roughness: 0.65,
        }),
      ),
    );
    labels.receiveShadow = true;
    this.root.add(labels);
    this.fronts = new Fronts();
    this.marks = new Fronts();
    this.assemble(this.parts, new T.BoxGeometry(), new T.MeshStandardMaterial({ roughness: 0.79 }));
    this.assemble(
      this.ropes,
      new T.CylinderGeometry(1, 1, 1, 7),
      new T.MeshStandardMaterial({ metalness: 0.32, roughness: 0.54 }),
    );
    this.assemble(this.foliage, new T.IcosahedronGeometry(1), new T.MeshStandardMaterial({ roughness: 1 }));
    this.assemble(
      this.lights,
      new T.CylinderGeometry(1, 1, 1, 8),
      new T.MeshBasicMaterial({ toneMapped: false }),
    );
  }

  // Project the same footprint as the gameplay collider, even in software
  // mode. A small contact penumbra also grounds crates with realtime PCF.
  contact(root: Owner, box: AabbCollider) {
    this.blocks.push({ owner: root, box });
    root.addEventListener('removed', () => {
      if (!this.pending && !this.closed) {
        this.pending = true;
        queueMicrotask(() => {
          this.pending = false;
          if (!this.closed) this.redraw?.();
        });
      }
    });
  }
  shade(halfX: number, halfZ: number, sun: T.Vector3) {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const g = c.getContext('2d')!;
    const tex = this.keep(new T.CanvasTexture(c));
    tex.colorSpace = T.SRGBColorSpace;
    const sx = 512 / halfX,
      sz = 512 / halfZ;
    this.redraw = () => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, 1024, 1024);
      g.setTransform(sx, 0, 0, sz, 512, 512);
      for (const { owner, box: b } of this.blocks) {
        if (!owner.parent || b.minY > 0.1) continue;
        const x = b.minX,
          z = b.minZ,
          X = b.maxX,
          Z = b.maxZ;
        const k = Math.min(1 / Math.max(sun.y, 0.15), 2.4) * b.maxY;
        const dx = -sun.x * k,
          dz = -sun.z * k;
        const p = dx > 0 ? X : x,
          q = dz > 0 ? Z : z;
        g.fillStyle = this.map === 'berth4' ? 'rgba(4,9,16,.23)' : 'rgba(15,24,42,.37)';
        g.beginPath();
        g.moveTo(x + X - p, q);
        g.lineTo(x + X - p + dx, q + dz);
        g.lineTo(p + dx, q + dz);
        g.lineTo(p + dx, z + Z - q + dz);
        g.lineTo(p, z + Z - q);
        g.lineTo(p, q);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(18,13,15,.11)';
        for (const r of [0.09, 0.18, 0.3, 0.54, 0.91])
          g.fillRect(x - r, z - r, X - x + 2 * r, Z - z + 2 * r);
      }
      tex.needsUpdate = true;
    };
    this.redraw();
    const shade = new T.Mesh(
      this.keep(new T.PlaneGeometry(2 * halfX, 2 * halfZ)),
      this.keep(
        new T.MeshBasicMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          fog: false,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      ),
    );
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = 0.003;
    shade.onBeforeRender = (renderer) => {
      shade.material.opacity = renderer.shadowMap.enabled ? 0.4 : 1;
    };
    shade.renderOrder = -1;
    this.root.add(shade);
  }
  dispose() {
    this.closed = true;
    for (const item of this.owned) item.dispose();
  }
}
