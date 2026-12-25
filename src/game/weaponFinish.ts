import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WeaponKey } from './types';
import type { ArenaMaterials } from './materials';

type Firearm = Exclude<WeaponKey, 'knife'>;
type Finish = [name: string, enamel: number, stripe: number];

// Each squadron uses the same engraved wing insignia, with its own enamel and flight colours.
const finishes: Record<Firearm, Finish> = {
  usps: ['USP-S', 0x245068, 0x4ec8bb],
  glock: ['G18', 0x253947, 0xf58541],
  fiveseven: ['FN 57', 0x1a6770, 0xffac45],
  deagle: ['D.E 50', 0x8a4540, 0xf4bd64],
  revolver: ['R8', 0x6c3430, 0xf1b65b],
  mp9: ['MP 09', 0x255769, 0xff7744],
  mac10: ['MAC 10', 0x824037, 0xffb54e],
  p90: ['P 90', 0x276660, 0xf6bd52],
  nova: ['NOVA', 0x285359, 0xe9b266],
  xm1014: ['XM 14', 0x414f5b, 0xd2422b],
  famas: ['FAMAS', 0x274769, 0xea6438],
  m4a1s: ['M4A1-S', 0x205c69, 0xf5aa39],
  ak47: ['AK 47', 0x344351, 0xd54d27],
  aug: ['AUG', 0x4c6958, 0xfcb241],
  negev: ['NEGEV', 0x556450, 0xee8a32],
  ssg08: ['SSG 08', 0x496a83, 0x67dfd1],
  awp: ['AWP', 0x22635d, 0xf0be61],
  scar20: ['SCAR 20', 0xaf8253, 0xf99a39],
  laser_cannon: ['MK Ω', 0x45406c, 0x67f3ec],
};

function surface(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function badge([name, enamel, stripe]: Finish) {
  return surface(512, 112, (ctx) => {
    const accent = '#' + new T.Color(stripe).getHexString();
    ctx.fillStyle = '#' + new T.Color(enamel).multiplyScalar(0.45).getHexString();
    ctx.fillRect(0, 0, 512, 112);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 512, 5);
    ctx.fillRect(0, 107, 512, 5);
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.transform(1, 0, -0.38, 1, 450 + i * 32, 0);
      ctx.fillRect(0, 0, 18, 112);
      ctx.restore();
    }
    ctx.fillStyle = '#fff1cc';
    for (const sign of [-1, 1]) {
      ctx.save();
      ctx.translate(83, 55);
      ctx.scale(sign, 1);
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(16, -14 + 15 * i);
        ctx.lineTo(74 - 12 * i, -29 + 16 * i);
        ctx.lineTo(60 - 12 * i, -14 + 16 * i);
        ctx.lineTo(16, -4 + 15 * i);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.font = 'bold 51px sans-serif';
    ctx.fillText(name, 178, 64, 222);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('W I N D P O S T', 181, 91);
    ctx.fillStyle = accent;
    ctx.translate(83, 55);
    ctx.scale(0.46, 1);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-23, -23, 46, 46);
  });
}

function opticalCoating() {
  return surface(256, 256, (ctx) => {
    const g = ctx.createRadialGradient(152, 182, 4, 128, 128, 132);
    g.addColorStop(0, '#70e5c9');
    g.addColorStop(0.32, '#138d99');
    g.addColorStop(0.62, '#114361');
    g.addColorStop(0.88, '#132336');
    g.addColorStop(1, '#060e1d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.save();
    ctx.rotate(-0.52);
    ctx.fillStyle = '#b9efff46';
    ctx.fillRect(-155, 76, 440, 54);
    ctx.fillRect(-155, 138, 440, 6);
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#defaffdd';
    ctx.beginPath();
    ctx.arc(128, 128, 108, 3.55, 4.52);
    ctx.stroke();
    ctx.strokeStyle = '#a8edff77';
    ctx.beginPath();
    ctx.arc(128, 128, 99, 0.1, 1.4);
    ctx.stroke();
  });
}

// Grain is generated once per rig. Keep the metal's base colour neutral so it
// doesn't multiply the already dark map colours from the world material set.
function grain(wood: boolean) {
  return surface(256, 128, (ctx) => {
    let seed = 376;
    const random = () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const pixels = ctx.createImageData(256, 128);
    for (let y = 0; y < 128; y++) {
      const brush = random() * 10;
      for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4;
        const u = (x / 256) * Math.PI * 2;
        const vein = y + 4 * Math.sin(u + y * 0.06) + 1.5 * Math.sin(3 * u + 0.12 * y);
        const tone = wood
          ? 167 + 21 * Math.sin(vein * 0.53) + 10 * Math.cos(vein * 2.2) + 13 * random()
          : 225 + brush + random() * 18;
        pixels.data.set(wood ? [tone, tone * 0.53, tone * 0.28, 255] : [tone, tone, tone, 255], i);
      }
    }
    ctx.putImageData(pixels, 0, 0);
  });
}

// Bake only the rigid children of a gun in its own local frame. The parent,
// muzzle effects, knife choreography and throwable items stay independent.
function batch(group: T.Group, geometries: T.BufferGeometry[]) {
  const parts = new Map<T.Material, T.BufferGeometry[]>();
  for (const child of [...group.children]) {
    if (!(child instanceof T.Mesh) || Array.isArray(child.material)) continue;
    child.updateMatrix();
    const geometry = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    geometry.applyMatrix4(child.matrix);
    if (!parts.has(child.material)) parts.set(child.material, []);
    parts.get(child.material)!.push(geometry);
    group.remove(child);
  }
  for (const [material, items] of parts) {
    const joined = mergeGeometries(items);
    geometries.push(joined);
    group.add(new T.Mesh(joined, material));
    for (const item of items) item.dispose();
  }
}

export function finishFirearms(
  models: Record<Firearm, T.Group>,
  mats: ArenaMaterials,
  geometries: T.BufferGeometry[],
  materials: T.Material[],
  textures: T.Texture[],
) {
  function coat(color: number, metalness = 0.32, roughness = 0.42, map?: T.Texture) {
    const mat = new T.MeshStandardMaterial({ color, metalness, roughness, map: map ?? null });
    materials.push(mat);
    return mat;
  }
  const satin = grain(false),
    walnut = grain(true),
    glass = opticalCoating();
  textures.push(satin, walnut, glass);
  const dark = coat(0x212d3a, 0.58, 0.4, satin);
  const steel = coat(0x506275, 0.63, 0.36, satin);
  const silver = coat(0xb6c6cb, 0.76, 0.29, satin);
  const brass = coat(0xe3a85b, 0.72, 0.31);
  const wood = coat(0xdcc6ba, 0.02, 0.46, walnut);
  const grip = coat(0x17212a, 0.06, 0.78);
  const leather = coat(0x402923, 0.02, 0.75);
  const sleeve = coat(0x1b374c, 0.03, 0.83);
  const lens = new T.MeshBasicMaterial({ map: glass, toneMapped: false });
  materials.push(lens);
  const replacements = new Map<T.Material, T.Material>([
    [mats.gunDarkSteel, dark],
    [mats.gunMetal, steel],
    [mats.gunChrome, silver],
    [mats.gunGold, brass],
    [mats.gunGrip, grip],
    [mats.gunWood, wood],
    [mats.gloveFabric, leather],
    [mats.sleeveFabric, sleeve],
  ]);

  // Detail dimensions are in millimetres, the viewmodel is in metres.
  const unit = new T.BoxGeometry();
  const drum = new T.CylinderGeometry(1, 1, 1, 24);
  const slides: Partial<Record<Firearm, [number, number]>> = {
    usps: [48.5, 65.5],
    glock: [41, 62.5],
    fiveseven: [51, 72.5],
    deagle: [59, 67.5],
  };
  for (const id of Object.keys(finishes) as Firearm[]) {
    const group = models[id];
    const finish = finishes[id];
    const paint = coat(finish[1], 0.34, 0.39, satin);
    const stripe = coat(finish[2], 0.26, 0.4);
    const label = badge(finish);
    textures.push(label);
    const insignia = coat(0xffffff, 0.16, 0.46, label);
    const slide = slides[id];
    const scoped = ['ssg08', 'scar20', 'awp', 'aug'].includes(id);
    group.name = id;
    for (const child of group.children) {
      if (!(child instanceof T.Mesh)) continue;
      const original = child.material;
      child.material = replacements.get(original) ?? original;
      if (original === mats.gunOlive || (id === 'scar20' && original === mats.gunWood)) child.material = paint;
      if (child.geometry.type === 'BoxGeometry') {
        const { width, height, depth } = child.geometry.parameters;
        const w = width * child.scale.x,
          h = height * child.scale.y,
          d = depth * child.scale.z;
        const min = Math.min(w, h, d);
        if (min < 0.004) continue;
        const radius = Math.min(
          0.009,
          min * (original === mats.gunGrip || original === mats.gunWood ? 0.31 : 0.17),
        );
        child.geometry = new RoundedBoxGeometry(w, h, d, 1, radius);
        child.scale.setScalar(1);
        if (
          d > 0.2 &&
          child.position.y >= 0 &&
          original === mats.gunDarkSteel &&
          h > 0.03 &&
          !['ak47', 'revolver', 'aug'].includes(id)
        )
          child.material = paint;
      } else if (child.geometry.type === 'CylinderGeometry') {
        const p = child.geometry.parameters;
        if (p.radiusTop * child.scale.x >= 0.01 && p.radialSegments < 20) {
          child.geometry = new T.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, 20);
        }
      }
    }
    const part = (geometry: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number) => {
      const m = new T.Mesh(geometry, mat);
      m.position.set(x / 1000, y / 1000, z / 1000);
      group.add(m);
      return m;
    };
    function box(mat: T.Material, w: number, h: number, d: number, x: number, y: number, z: number, bevel = 0) {
      if (bevel)
        return part(new RoundedBoxGeometry(w / 1000, h / 1000, d / 1000, 1, bevel / 1000), mat, x, y, z);
      const m = part(unit, mat, x, y, z);
      m.scale.set(w / 1000, h / 1000, d / 1000);
      return m;
    }
    function cyl(
      mat: T.Material,
      radius: number,
      length: number,
      x: number,
      y: number,
      z: number,
      axis: 'x' | 'y' | 'z' = 'z',
    ) {
      const m = part(drum, mat, x, y, z);
      m.scale.set(radius / 1000, length / 1000, radius / 1000);
      if (axis === 'z') m.rotation.x = Math.PI / 2;
      if (axis === 'x') m.rotation.z = Math.PI / 2;
      return m;
    }
    function screw(x: number, y: number, z: number, r = 4) {
      cyl(grip, r + 1, 2, x, y, z, 'x');
      cyl(steel, r, 2, x - 1, y, z, 'x');
      box(grip, 1, 1.1, r * 1.52, x - 2, y, z).rotation.x = 0.62;
    }
    function plate(x: number, y: number, z: number, width: number) {
      const height = width * 0.219;
      box(dark, 3, height + 6, width + 6, x, y, z, 1.35);
      part(new T.PlaneGeometry(width / 1000, height / 1000), insignia, x - 1.6, y, z).rotation.y = -Math.PI / 2;
    }
    function rail(y: number, start: number, count: number, w = 32) {
      box(grip, w - 5, 4, count * 12, 0, y + 1, start - 6 * (count - 1), 1);
      for (let i = 0; i < count; i++) box(steel, w, 5, 8, 0, y + 4, start - 12 * i, 1.2);
    }
    function vents(x: number, y: number, z: number, n: number, step = 25) {
      for (let i = 0; i < n; i++) {
        box(grip, 3, 9, step * 0.73, x, y, z - step * i, 1.45);
        box(steel, 2, 1.25, step * 0.56, x - 1, y - 3, z - step * i);
      }
    }
    function rings(y: number, z: number, r: number) {
      cyl(dark, r + 1, 26, 0, y, z);
      cyl(brass, r + 1.6, 3, 0, y, z + 8);
      for (let i = 0; i < 4; i++) cyl(steel, r + 1.5, 1.6, 0, y, z + 3 - i * 4);
    }

    if (slide || id === 'revolver') {
      group.position.set(0.181, -0.154, -0.445);
      group.rotation.set(0.045, 0.12, -0.055);
      if (id === 'revolver') {
        box(dark, 22, 17, 131, 0, 48, -22, 4);
        box(steel, 31, 6, 17, 0, 55, 35, 2);
        box(brass, 3, 2, 89, 0, 57, -25, 1);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          cyl(dark, 4.2, 46, 24 * Math.cos(a), 18 + 24 * Math.sin(a), -42);
        }
        cyl(steel, 29, 7, 0, 18, -9);
        cyl(brass, 22, 3, 0, 18, -5);
        for (let i = 0; i < 6; i++) box(grip, 30, 6, 16, 0, 46, -109 - i * 28, 1);
        plate(-15, 27, -176, 77);
        screw(-17, 14, 28, 6);
        box(wood, 38, 58, 51, 0, -44, 57, 8).rotation.x = 0.34;
        rings(30, -289, 12);
      } else if (slide) {
        const heavy = id === 'deagle';
        const x = heavy ? 22 : 18;
        const [top, back] = slide;
        const end = heavy ? -215 : -161;
        box(dark, 12, 4, 17, 0, top - 1, id === 'fiveseven' ? -166 : heavy ? -205 : -157, 1);
        // Rear cap, dovetail, grooved slide and inset breech block.
        box(dark, 27, 24, 5, 0, 23, back, 2);
        box(steel, 20, 15, 3, 0, 23, back + 2, 1.4);
        cyl(brass, 3.5, 2, 0, 23, back + 4);
        box(grip, 2 * x - 3, 5, 21, 0, top, 51, 2);
        for (let i = 0; i < 6; i++) {
          box(dark, 2 * x + 2, 24, 3.6, 0, 23, 44 - i * 7, 1.5).rotation.x = -0.23;
        }
        box(paint, 23, 3, Math.abs(end) - 6, 0, top, (end + 12) / 2, 1.4);
        box(grip, 21, 4, 43, 0, top, -41, 1.7);
        box(silver, 15, 4, 35, 0, top + 0.9, -41, 1.8);
        for (const z of [end + 27, end + 36]) box(stripe, 2 * x + 1, 7, 4, 0, top - 3, z, 1);
        plate(-x, 22, heavy ? -94 : -68, heavy ? 102 : 78);
        box(stripe, 2 * x + 1, 3, 81, 0, 7, -61, 1);
        screw(-x, 19, -12, 3);
        if (id === 'usps') {
          rings(20, -342, 16);
          rings(20, -209, 16);
        }
      }
    } else {
      group.position.y += scoped ? 0.012 : 0.022;
      group.rotation.y += 0.048;
      group.rotation.z -= 0.042;
    }

    if (scoped) {
      const [y, z, r] =
        id === 'awp'
          ? [96, 91, 24]
          : id === 'aug'
            ? [104, 30, 21]
            : id === 'ssg08'
              ? [92, 66, 20]
              : [106, 56, 22];
      const center = id === 'aug' ? -76 : -98;
      // Recessed coated glass and raised rubber eyecup with brass retaining ring.
      cyl(grip, r + 5, 32, 0, y, z - 7);
      cyl(steel, r + 5.5, 5, 0, y, z + 7);
      cyl(brass, r + 2, 3, 0, y, z + 9);
      cyl(grip, r, 3, 0, y, z + 10);
      part(new T.CircleGeometry((r - 2) / 1000, 40), lens, 0, y, z + 11.7);
      for (let i = 0; i < 26; i++) {
        const a = (i * Math.PI) / 13;
        box(dark, 3, 3, 19, Math.sin(a) * (r + 5), y + Math.cos(a) * (r + 5), z - 9, 1).rotation.z = -a;
      }
      for (const at of [center - 46, center + 46]) {
        cyl(steel, r + 3, 17, 0, y, at);
        cyl(brass, r + 3.4, 2, 0, y, at + 4);
        box(dark, 32, 18, 20, 0, y - 21, at, 3);
      }
      cyl(dark, 26, 36, 0, y, center);
      cyl(dark, 14, 19, 0, y + 28, center, 'y');
      cyl(brass, 14.4, 3, 0, y + 29, center, 'y');
      cyl(steel, 15, 6, 0, y + 36, center, 'y');
      cyl(dark, 13, 16, -29, y, center, 'x');
      cyl(brass, 13.2, 2, -34, y, center, 'x');
      screw(-38, y, center, 8);
    }

    switch (id) {
      case 'mp9':
      case 'm4a1s':
      case 'p90':
      case 'laser_cannon': {
        const [y, z, w] =
          id === 'mp9'
            ? [58, -15, 39]
            : id === 'p90'
              ? [75, -140, 43]
              : id === 'laser_cannon'
                ? [88, -140, 50]
                : [71, -45, 45];
        box(dark, w + 6, 8, 70, 0, y + 3, z, 3);
        for (const side of [-1, 1]) {
          box(steel, 6, 36, 27, side * (w / 2 - 3), y + 22, z, 2.8);
          box(brass, 6.5, 4, 28, side * (w / 2 - 3), y + 15, z, 1);
        }
        box(steel, w, 7, 27, 0, y + 39, z, 3);
        box(stripe, 15, 2, 12, 0, y + 42, z, 1);
        const pane = new T.MeshBasicMaterial({
          map: glass,
          transparent: true,
          opacity: 0.42,
          side: T.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        });
        materials.push(pane);
        part(new T.PlaneGeometry((w - 11) / 1000, 0.031), pane, 0, y + 22, z);
        part(new T.TorusGeometry(0.006, 0.0006, 5, 24), mats.gunHolo, 0, y + 22, z + 1);
        cyl(mats.gunHolo, 1.5, 2, 0, y + 22, z + 1);
        if (id === 'm4a1s') {
          rail(57, 73, 6);
          rail(57, -103, 21);
          plate(-26, 21, -57, 112);
          box(paint, 56, 24, 62, 0, 24, 44, 4);
          screw(-28, 25, 46);
          rings(20, -737, 19);
          rings(20, -600, 19);
          box(steel, 9, 19, 219, -27, 19, -320, 4);
          vents(-31, 19, -236, 8, 24);
        } else if (id === 'p90') {
          plate(-29, 13, 19, 110);
          vents(-29, 15, -123, 5);
          // Exposed cartridge windows along the translucent magazine spine.
          box(grip, 44, 12, 191, 0, 65, 63, 5);
          for (let i = 0; i < 11; i++) cyl(brass, 5, 32, 0, 71, 139 - i * 15, 'x');
          for (const side of [-1, 1]) box(steel, 8, 14, 191, side * 19, 70, 63, 3);
          box(paint, 49, 22, 34, 0, 69, 165, 5);
          rings(18, -326, 12);
        } else if (id === 'mp9') {
          rail(58, 81, 5);
          rail(58, -69, 13);
          plate(-24, 17, 12, 103);
          vents(-24, 16, -111, 5, 23);
          screw(-24, 19, 83);
          rings(16, -290, 13);
        } else {
          plate(-43, 23, -57, 108);
          vents(-43, 22, -161, 7, 32);
          for (let i = 0; i < 5; i++) box(mats.laserCoreMat, 36, 3, 6, 0, 89, 16 - i * 16, 1);
          for (const side of [-1, 1]) box(mats.laserCoreMat, 5, 5, 366, side * 34, 42, -559, 2);
        }
        break;
      }
      case 'ak47':
        plate(-26, 10, -49, 112);
        box(dark, 17, 29, 17, 0, 31, -535, 4).rotation.x = 0.4;
        box(steel, 34, 26, 71, 0, -31, -145, 4);
        box(dark, 32, 17, 60, 0, -197, -195, 4).rotation.x = 0.44;
        for (const z of [-16, 0, 16]) {
          box(steel, 3, 74, 5, -14, -79, -146 + z, 1).rotation.x = 0.18;
          box(steel, 3, 82, 5, -13, -155, -172 + z, 1).rotation.x = 0.44;
        }
        for (const z of [-181, -141, 37, 78]) screw(-26, 9, z);
        for (const z of [-159, -120, 29, 61]) cyl(steel, 26.6, 6, 0, 38, z);
        box(dark, 24, 10, 44, 0, 56, -155, 3);
        box(brass, 13, 3, 9, 0, 63, -141, 1);
        for (const z of [-230, -394]) box(dark, 51, 68, 12, 0, 6, z, 5);
        vents(-24, 7, -249, 5, 28);
        rings(12, -674, 13);
        box(steel, 46, 71, 21, 0, -20, 112, 6);
        box(grip, 46, 93, 23, 0, -32, 335, 8);
        box(wood, 45, 44, 157, 0, -5, 214, 10);
        screw(-22, -6, 149, 6);
        screw(-22, -6, 279, 6);
        break;
      case 'mac10':
        plate(-28, 20, 1, 104);
        vents(-28, 25, -95, 4, 24);
        box(paint, 50, 8, 221, 0, 68, -60, 3);
        box(dark, 48, 16, 26, 0, 62, 55, 4);
        cyl(dark, 10, 15, 0, 77, -56, 'y');
        cyl(steel, 14, 7, 0, 85, -56, 'y');
        rings(22, -244, 14);
        for (const z of [-118, -161, 12, 38]) box(dark, 30, 4, 6, 0, 72, z, 1);
        break;
      case 'xm1014':
      case 'nova': {
        const auto = id === 'xm1014';
        const x = auto ? -29 : -27;
        plate(x, 17, auto ? 54 : 32, auto ? 92 : 78);
        if (auto) {
          rail(66, 59, 21);
          box(dark, 14, 22, 20, 0, 56, -680, 3);
          box(grip, 39, 6, 44, 0, 66, 79, 2);
          box(steel, 40, 72, 14, 0, 16, -660, 5);
          for (let i = 0; i < 4; i++) {
            cyl(stripe, 8.5, 41, -35, 20, -20 - i * 22, 'y');
            cyl(brass, 9, 9, -35, 40, -20 - i * 22, 'y');
            cyl(dark, 3.5, 1, -35, 45, -20 - i * 22, 'y');
          }
          box(grip, 6, 12, 93, -43, 16, -53, 2);
          vents(-28, 4, -249, 7, 28);
        } else {
          box(steel, 19, 5, 244, 0, 46, -31, 2);
          box(brass, 5, 2, 202, 0, 49, -31, 1);
          for (let i = 0; i < 11; i++) cyl(dark, 27.5, 4, 0, -2, -249 - 16 * i);
          screw(-27, 13, -117);
        }
        rings(32, auto ? -709 : -637, 18);
        break;
      }
      case 'famas':
        plate(-28, 14, 4, 123);
        vents(-28, 25, -117, 5);
        for (const z of [-198, 118]) box(paint, 39, 67, 37, 0, 65, z, 7).rotation.x = z < 0 ? 0.32 : -0.32;
        box(paint, 38, 13, 344, 0, 98, -39, 5);
        for (const z of [28, 39]) box(stripe, 39, 24, 6, 0, 93, z, 2);
        for (let i = 0; i < 6; i++) box(grip, 25, 3, 11, 0, 104, -15 - 24 * i, 1);
        screw(-29, 7, 106);
        rings(22, -454, 12);
        break;
      case 'aug':
        plate(-29, 12, 29, 112);
        vents(-29, 12, -105, 5, 27);
        screw(-29, 9, 115, 6);
        box(grip, 53, 17, 141, 0, 49, 174, 6);
        rings(32, -513, 13);
        break;
      case 'ssg08':
      case 'scar20':
      case 'awp': {
        const scar = id === 'scar20';
        const x = scar ? -31 : id === 'ssg08' ? -24 : -27;
        const y = scar ? 22 : 4;
        const h = scar ? 70 : id === 'ssg08' ? 36 : 59;
        if (id === 'ssg08') cyl(dark, 5, 22, 28, 31, 25, 'x');
        plate(x, y, 12, 125);
        screw(x, y, -77, 5);
        screw(x, y, 99, 5);
        box(paint, -2 * x + 1, 7, 188, 0, y - 20, 5, 2);
        vents(x, y + 4, -135, scar ? 9 : 7, 27);
        rail(h, scar ? 91 : 43, scar ? 38 : 22);
        box(dark, 56, 86, 20, 0, -9, 135, 6);
        screw(-28, 8, 135, 7);
        box(grip, 55, 28, 125, 0, -19, 238, 9);
        for (const z of [188, 212, 236, 260, 284]) box(steel, 56, 3, 4, 0, -19, z, 1);
        rings(scar ? 26 : id === 'awp' ? 34 : 30, scar ? -770 : -806, scar ? 14 : 16);
        break;
      }
      case 'negev':
        plate(-38, 19, 10, 130);
        rail(73, 13, 16, 38);
        box(dark, 21, 36, 21, 0, 57, -500, 3);
        box(dark, 38, 22, 22, 0, 64, 30, 4);
        for (let i = 0; i < 7; i++) cyl(dark, 36, 6, 0, 16, -283 - 34 * i);
        box(steel, 10, 28, 230, -34, 15, -379, 4);
        vents(-39, 15, -291, 7, 30);
        rings(18, -695, 17);
        break;
    }
    batch(group, geometries);
  }
  unit.dispose();
  drum.dispose();
}
