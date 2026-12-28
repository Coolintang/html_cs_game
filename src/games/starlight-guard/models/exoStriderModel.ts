import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { StarlightTexturePack, TransformableUnitRig } from '../starlightModels';
import type { TeamId, UnitSpecDef } from '../starlightTypes';

const geoCache = new Map<string, THREE.BufferGeometry>();

function cached(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = build();
    geoCache.set(key, g);
  }
  return g;
}

interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  xOff?: number;
  zOff?: number;
  /** Shapes the cross-section: >1 makes softer squircle/chamfered armor, <1 pinches ridge */
  superPower?: number;
  /** Forward (-Z) chest/shin ridge protrusion */
  frontRidge?: number;
  /** Rear (+Z) spine/calf ridge protrusion */
  backRidge?: number;
}

/**
 * Generates a smooth, watertight, multi-section sculpted aerospace armor shell
 * (zero blocky BoxGeometry edges — produces sleek curved ceramic contours like studio concept renders).
 */
function loft(key: string, rings: LoftRing[], segs = 20): THREE.BufferGeometry {
  return cached(`loft:${key}:${segs}`, () => {
    const numRings = rings.length;
    const verts: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let r = 0; r < numRings; r++) {
      const ring = rings[r];
      const v = r / Math.max(1, numRings - 1);
      const p = ring.superPower ?? 1.0;
      const xOff = ring.xOff ?? 0;
      const zOff = ring.zOff ?? 0;
      const frontRidge = ring.frontRidge ?? 0;
      const backRidge = ring.backRidge ?? 0;

      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const theta = u * Math.PI * 2;
        const ca = Math.cos(theta);
        const sa = Math.sin(theta);
        const sx = Math.sign(ca) * Math.pow(Math.abs(ca), p);
        const sz = Math.sign(sa) * Math.pow(Math.abs(sa), p);
        let x = xOff + sx * ring.rx;
        let z = zOff + sz * ring.rz;
        // Sculpted anatomical front/back bevel ridges
        if (sa < 0 && frontRidge !== 0) {
          z -= Math.pow(-sa, 3) * frontRidge;
        }
        if (sa > 0 && backRidge !== 0) {
          z += Math.pow(sa, 3) * backRidge;
        }
        verts.push(x, ring.y, z);
        uvs.push(u, v);
      }
    }

    const stride = segs + 1;
    for (let r = 0; r < numRings - 1; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * stride + s;
        const b = a + 1;
        const c = (r + 1) * stride + s;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    // Bottom cap
    const bottomCenterIdx = verts.length / 3;
    const first = rings[0];
    verts.push(first.xOff ?? 0, first.y, first.zOff ?? 0);
    uvs.push(0.5, 0);
    for (let s = 0; s < segs; s++) {
      indices.push(bottomCenterIdx, s, s + 1);
    }

    // Top cap
    const topCenterIdx = verts.length / 3;
    const last = rings[numRings - 1];
    verts.push(last.xOff ?? 0, last.y, last.zOff ?? 0);
    uvs.push(0.5, 1);
    const topStart = (numRings - 1) * stride;
    for (let s = 0; s < segs; s++) {
      indices.push(topCenterIdx, topStart + s + 1, topStart + s);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  });
}

function cyl(rt: number, rb: number, h: number, seg = 12): THREE.BufferGeometry {
  return cached(`ec:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
}
function sph(r: number, w = 16, h = 12): THREE.BufferGeometry {
  return cached(`es:${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));
}
function tor(r: number, t: number, rs = 10, ts = 22, arc = Math.PI * 2): THREE.BufferGeometry {
  return cached(`et:${r}:${t}:${rs}:${ts}:${arc.toFixed(3)}`, () => new THREE.TorusGeometry(r, t, rs, ts, arc));
}
function cone(r: number, h: number, seg = 14, open = false): THREE.BufferGeometry {
  return cached(`ek:${r}:${h}:${seg}:${open ? 1 : 0}`, () => new THREE.ConeGeometry(r, h, seg, 1, open));
}
function extrude(
  key: string,
  draw: (s: THREE.Shape) => void,
  depth: number,
  bevel = 0.028,
  bevelSegs = 2,
): THREE.BufferGeometry {
  return cached(`ex:${key}:${depth}:${bevel}`, () => {
    const shape = new THREE.Shape();
    draw(shape);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: Math.min(bevel, depth * 0.48),
      bevelSize: Math.min(bevel * 0.9, depth * 0.45),
      bevelSegments: bevelSegs,
      curveSegments: 8,
    });
    g.translate(0, 0, -depth / 2);
    return g;
  });
}

/**
 * Curved crescent shoulder pauldron shell matching ex09-mecha.webp's layered deltoid arch.
 */
function pauldronArch(
  key: string,
  radius: number,
  width: number,
  thickness: number,
  arcAngle: number,
): THREE.BufferGeometry {
  return cached(`pa:${key}:${radius}:${width}:${thickness}:${arcAngle}`, () => {
    const shape = new THREE.Shape();
    const steps = 16;
    const half = arcAngle * 0.5;
    for (let i = 0; i <= steps; i++) {
      const a = -half + (i / steps) * arcAngle;
      const x = Math.sin(a) * (radius + thickness);
      const y = Math.cos(a) * (radius + thickness);
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const a = -half + (i / steps) * arcAngle;
      const x = Math.sin(a) * radius;
      const y = Math.cos(a) * radius;
      shape.lineTo(x, y);
    }
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.022,
      bevelSegments: 2,
      curveSegments: 6,
    });
    g.translate(0, 0, -width / 2);
    return g;
  });
}

function put(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  shadow = false,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  parent.add(m);
  return m;
}

// Clean satin aerospace ceramic texture with razor-fine dark panel lines (matching ex09-mecha.webp)
let sharedExoMaps: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
function getExoCeramicMaps(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (sharedExoMaps) return sharedExoMaps;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#f4f8fc');
  grad.addColorStop(0.5, '#e8eff7');
  grad.addColorStop(1, '#dce6f2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Clean subtle aerospace seam lines (no cluttered hex grid!)
  ctx.strokeStyle = 'rgba(38, 54, 78, 0.34)';
  ctx.lineWidth = 2;
  const lines = [
    [0, 128, 512, 128],
    [0, 384, 512, 384],
    [160, 0, 160, 512],
    [352, 0, 352, 512],
    [160, 128, 256, 224],
    [352, 128, 256, 224],
    [160, 384, 256, 288],
    [352, 384, 256, 288],
  ];
  for (const [x0, y0, x1, y1] of lines) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  // Micro-highlight along bevel seams
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 1.5;
  for (const [x0, y0, x1, y1] of lines) {
    ctx.beginPath();
    ctx.moveTo(x0, y0 + 2);
    ctx.lineTo(x1, y1 + 2);
    ctx.stroke();
  }

  const bc = document.createElement('canvas');
  bc.width = size;
  bc.height = size;
  const bCtx = bc.getContext('2d')!;
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);
  bCtx.strokeStyle = '#202020';
  bCtx.lineWidth = 3;
  for (const [x0, y0, x1, y1] of lines) {
    bCtx.beginPath();
    bCtx.moveTo(x0, y0);
    bCtx.lineTo(x1, y1);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bump = new THREE.CanvasTexture(bc);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  sharedExoMaps = { map, bump };
  return sharedExoMaps;
}

/**
 * High-fidelity sculptural 3D rig for EX-09 苍骸猎手 faithfully matching BOTH:
 * - Mecha Form (`ex09-mecha.webp`): sleek athletic ceramic-white contoured armor, exposed dark ribbed
 *   hydraulic waist/inner-thighs, teardrop obsidian-visor predator helmet with twin swept blade ears,
 *   2-tier curved crescent pauldrons, twin vertical dorsal jet pods, razor straight-edged downward-swept
 *   carbon-ceramic wings, compact right rail carbine, left wrist fin pod, and flush ankle stabilizer discs.
 * - Ship Form (`ex09-ship.webp`): sleek pointed starfighter nose & dark-cyan canopy, central glowing cyan
 *   slatted dorsal radiator bay, twin canted vertical tail stabilizers, symmetrical underslung twin rail
 *   pods, cobalt-striped swept delta wings, and dual rear vector afterburner nacelles.
 */
export function buildExoStriderUnit(
  spec: UnitSpecDef,
  team: TeamId,
  textures: StarlightTexturePack,
  hero = false,
): TransformableUnitRig {
  const root = new THREE.Group();
  root.scale.setScalar(spec.scale);

  const exoMaps = getExoCeramicMaps();
  const isBlue = team === 'blue';
  const ceramicHex = isBlue ? 0xf2f6fb : 0x3b424d;
  const midArmorHex = isBlue ? 0xcbd5e2 : 0x2c333f;
  const cobaltHex = isBlue ? 0x2558c8 : 0xe11d48;
  const glowHex = isBlue ? 0x00eeff : 0xff5a36;

  // Satin matte aerospace ceramic (clean high-contrast studio white, never dull muddy metal)
  const ceramicMat = new THREE.MeshPhysicalMaterial({
    color: ceramicHex,
    map: exoMaps.map,
    bumpMap: exoMaps.bump,
    bumpScale: 0.018,
    metalness: 0.16,
    roughness: 0.28,
    clearcoat: 0.35,
    clearcoatRoughness: 0.26,
  });
  // Secondary cool satin-grey armor plates (abdomen segments, lower cuffs, inner vents)
  const midArmorMat = new THREE.MeshStandardMaterial({
    color: midArmorHex,
    metalness: 0.36,
    roughness: 0.34,
  });
  // Deep cobalt blue tactical stripe trim
  const cobaltMat = new THREE.MeshStandardMaterial({
    color: cobaltHex,
    metalness: 0.42,
    roughness: 0.28,
  });
  // Dark carbon-titanium ribbed endoskeleton & joint actuators
  const endoMat = new THREE.MeshStandardMaterial({
    color: 0x141a24,
    metalness: 0.82,
    roughness: 0.32,
  });
  // Machined gunmetal rings, hydraulic rods, wing trailing edges, gun barrels
  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x2a3545,
    metalness: 0.86,
    roughness: 0.24,
  });
  // Pitch-black glossy curved predator visor & starfighter stealth canopy
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: isBlue ? 0x050e18 : 0x24070e,
    emissive: glowHex,
    emissiveIntensity: 0.28,
    metalness: 0.12,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: glowHex, toneMapped: false });
  const muzzleBands = new THREE.MeshBasicMaterial({ color: glowHex, toneMapped: false });
  const radiatorMat = new THREE.MeshBasicMaterial({ color: glowHex, toneMapped: false });
  const plumeMat = new THREE.MeshBasicMaterial({
    map: textures.exhaust,
    color: glowHex,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const vernierMat = new THREE.MeshBasicMaterial({
    color: 0xdff8ff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const chassisPivot = new THREE.Group();
  root.add(chassisPivot);

  // =========================================================================
  // 1. SCULPTED ATHLETIC MECHA BODY GROUP (tucks smoothly into Ship Form!)
  // =========================================================================
  const mechaBody = new THREE.Group();
  chassisPivot.add(mechaBody);

  // Exposed dark ribbed endoskeleton spine & waist core (tapered organic silhouette)
  put(
    mechaBody,
    loft('ex09-endo-core', [
      { y: -0.78, rx: 0.28, rz: 0.22 },
      { y: -0.52, rx: 0.3, rz: 0.24 },
      { y: -0.22, rx: 0.32, rz: 0.25 },
      { y: 0.12, rx: 0.44, rz: 0.31 },
      { y: 0.56, rx: 0.52, rz: 0.34 },
      { y: 0.82, rx: 0.28, rz: 0.24 },
    ]),
    endoMat,
    0,
    0,
    0,
  );

  // Sculpted anatomical Ceramic Upper Chest & Back Carapace (broad V-taper, smooth curvature!)
  put(
    mechaBody,
    loft(
      'ex09-chest-shell',
      [
        { y: 0.04, rx: 0.42, rz: 0.34, superPower: 0.85, frontRidge: 0.06, backRidge: 0.04 },
        { y: 0.28, rx: 0.64, rz: 0.45, superPower: 0.82, frontRidge: 0.1, backRidge: 0.06 },
        { y: 0.54, rx: 0.7, rz: 0.46, superPower: 0.84, frontRidge: 0.08, backRidge: 0.05 },
        { y: 0.74, rx: 0.54, rz: 0.38, superPower: 0.9, frontRidge: 0.03, backRidge: 0.03 },
        { y: 0.84, rx: 0.36, rz: 0.3, superPower: 0.95 },
      ],
      24,
    ),
    ceramicMat,
    0,
    0,
    0,
    0,
    0,
    0,
    true,
  );

  // 3 Stacked Sculpted Segmented Abdominal Armor Plates (front & rear spine plates matching ex09-mecha.webp!)
  for (let i = 0; i < 3; i++) {
    const y = -0.06 - i * 0.16;
    const w = 0.28 - i * 0.035;
    // Front curved V-shaped abdominal plate
    put(
      mechaBody,
      extrude(
        `ex09-ab-${i}`,
        (s) => {
          s.moveTo(-w, 0.06);
          s.lineTo(0, 0.02);
          s.lineTo(w, 0.06);
          s.lineTo(w * 0.76, -0.05);
          s.lineTo(0, -0.09);
          s.lineTo(-w * 0.76, -0.05);
        },
        0.1,
        0.02,
      ),
      midArmorMat,
      0,
      y,
      -0.29 + i * 0.012,
      0.1,
      0,
      0,
      true,
    );
    // Rear segmented vertebra armor plate
    put(
      mechaBody,
      extrude(
        `ex09-spine-${i}`,
        (s) => {
          s.moveTo(-w * 0.85, 0.055);
          s.lineTo(w * 0.85, 0.055);
          s.lineTo(w * 0.62, -0.06);
          s.lineTo(-w * 0.62, -0.06);
        },
        0.1,
        0.02,
      ),
      midArmorMat,
      0,
      y,
      0.27 - i * 0.01,
      -0.08,
    );
  }

  // Exposed curved hydraulic oblique tubes on BOTH sides of the waist (prominent dark ribbed contour!)
  for (const sx of [-1, 1] as const) {
    for (let k = 0; k < 3; k++) {
      const a = -0.35 + k * 0.35;
      put(
        mechaBody,
        cyl(0.032, 0.028, 0.56, 8),
        k === 1 ? gunmetalMat : endoMat,
        sx * (0.33 - k * 0.02),
        -0.24,
        Math.sin(a) * 0.24,
        a * 0.25,
        0,
        sx * -0.22,
      );
    }
    // Pectoral cobalt chevron lines + recessed dark ribbed pectoral intake vents (ex09-mecha.webp!)
    const pecStripe = put(
      mechaBody,
      extrude(
        'ex09-pec-stripe',
        (s) => {
          s.moveTo(0.14, 0.02);
          s.lineTo(0.46, 0.07);
          s.lineTo(0.44, 0.02);
          s.lineTo(0.16, -0.02);
        },
        0.05,
        0.008,
      ),
      cobaltMat,
      0,
      0.52,
      -0.46,
      0.22,
      0,
      0,
    );
    pecStripe.scale.x = sx;
    // Recessed pectoral intake grilles
    const vent = put(
      mechaBody,
      extrude(
        'ex09-pec-vent',
        (s) => {
          s.moveTo(0.16, 0.04);
          s.lineTo(0.42, 0.09);
          s.lineTo(0.38, -0.04);
          s.lineTo(0.18, -0.06);
        },
        0.08,
        0.01,
      ),
      endoMat,
      0,
      0.34,
      -0.46,
      0.16,
      0,
      0,
    );
    vent.scale.x = sx;
    put(mechaBody, cyl(0.014, 0.014, 0.2, 6), radiatorMat, sx * 0.29, 0.35, -0.5, 0, sx * -0.22, Math.PI / 2 - sx * 0.18);
  }

  // Circular Recessed Glowing Cyan Orbital Arc Reactor Core in center sternum
  put(mechaBody, tor(0.145, 0.036, 10, 20), endoMat, 0, 0.26, -0.51);
  put(mechaBody, tor(0.105, 0.024, 10, 20), glowMat, 0, 0.26, -0.53);
  put(mechaBody, sph(0.075, 12, 10), glowMat, 0, 0.26, -0.51);

  // Smooth Padded U-Shaped Ceramic High Collar cradling the lower helmet (exact match to ex09-mecha.webp!)
  put(mechaBody, tor(0.37, 0.082, 10, 22), ceramicMat, 0, 0.84, 0.02, Math.PI / 2 + 0.16);
  put(mechaBody, tor(0.32, 0.055, 8, 18), endoMat, 0, 0.87, 0.01, Math.PI / 2 + 0.16);

  // Sculpted Athletic Ceramic Pelvis & Hip Guard (sleek V-codpiece + curved side hip caps!)
  put(
    mechaBody,
    loft(
      'ex09-pelvis-shell',
      [
        { y: -0.96, rx: 0.14, rz: 0.22, superPower: 0.85 },
        { y: -0.78, rx: 0.38, rz: 0.32, superPower: 0.85, frontRidge: 0.05 },
        { y: -0.58, rx: 0.44, rz: 0.31, superPower: 0.9 },
      ],
      18,
    ),
    ceramicMat,
    0,
    0,
    0,
    0,
    0,
    0,
    true,
  );
  // Sculpted side hip rings (matching the circular hip detail in ex09-mecha.webp)
  for (const sx of [-1, 1] as const) {
    put(mechaBody, tor(0.15, 0.032, 8, 16), endoMat, sx * 0.44, -0.74, 0, 0, Math.PI / 2);
  }

  // =========================================================================
  // 2. SLEEK AEROSPACE PREDATOR HELMET + TEARDROP VISOR + TWIN SWEPT BLADE EARS
  // =========================================================================
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.07, -0.05);
  mechaBody.add(headGroup);

  // Streamlined smooth oval helmet shell (no sharp boxy edges!)
  const helmDome = put(
    headGroup,
    loft(
      'ex09-helm-dome',
      [
        { y: -0.22, rx: 0.2, rz: 0.26, zOff: 0.02 },
        { y: -0.06, rx: 0.28, rz: 0.34, zOff: 0.03, superPower: 0.92 },
        { y: 0.1, rx: 0.29, rz: 0.36, zOff: 0.04, superPower: 0.95 },
        { y: 0.24, rx: 0.22, rz: 0.29, zOff: 0.05 },
        { y: 0.32, rx: 0.08, rz: 0.14, zOff: 0.05 },
      ],
      22,
    ),
    ceramicMat,
    0,
    0,
    0,
    0,
    0,
    0,
    true,
  );
  helmDome.scale.set(1.0, 1.0, 1.0);

  // Glossy pitch-black curved teardrop faceplate visor wrapping the front face
  const visorDome = put(
    headGroup,
    loft(
      'ex09-visor',
      [
        { y: -0.2, rx: 0.14, rz: 0.18, zOff: -0.14 },
        { y: -0.06, rx: 0.22, rz: 0.25, zOff: -0.13, frontRidge: 0.04 },
        { y: 0.1, rx: 0.24, rz: 0.24, zOff: -0.12, frontRidge: 0.03 },
        { y: 0.22, rx: 0.16, rz: 0.16, zOff: -0.08 },
      ],
      18,
    ),
    visorMat,
    0,
    0,
    0,
  );
  visorDome.scale.set(1.0, 1.0, 1.0);

  // Sculpted white jaw/cheek armor plates framing the black teardrop visor + razor-thin glowing cyan eye slits
  for (const sx of [-1, 1] as const) {
    const cheek = put(
      headGroup,
      extrude(
        'ex09-cheek',
        (s) => {
          s.moveTo(-0.08, 0.08);
          s.lineTo(0.1, 0.02);
          s.lineTo(0.08, -0.14);
          s.lineTo(-0.06, -0.18);
        },
        0.08,
        0.02,
      ),
      ceramicMat,
      sx * 0.23,
      -0.06,
      -0.06,
      0,
      sx * -0.45,
      0,
    );
    cheek.scale.x = sx;
    // Razor-sharp angled electric-cyan optical eye slits
    const eyeSlit = put(
      headGroup,
      extrude(
        'ex09-eye',
        (s) => {
          s.moveTo(0.03, -0.01);
          s.lineTo(0.14, 0.045);
          s.lineTo(0.13, 0.02);
          s.lineTo(0.03, -0.03);
        },
        0.03,
        0.005,
      ),
      glowMat,
      0,
      0.01,
      -0.38,
      0,
      0,
      0,
    );
    eyeSlit.scale.x = sx;

    // Sleek, thin, swept-back aerodynamic twin blade ear antennae (exact angle & proportion of ex09-mecha.webp!)
    const ear = put(
      headGroup,
      extrude(
        'ex09-ear-blade',
        (s) => {
          s.moveTo(0, 0);
          s.lineTo(0.1, 0.54);
          s.lineTo(0.02, 0.62);
          s.lineTo(-0.04, 0.06);
        },
        0.032,
        0.008,
      ),
      ceramicMat,
      sx * 0.25,
      0.12,
      0.06,
      -0.62,
      sx * -0.18,
      sx * -0.38,
      true,
    );
    ear.scale.x = sx;
  }

  // =========================================================================
  // 3. CURVED 2-TIER CRESCENT PAULDRONS & SCULPTED ARMS (EXACT EX-09 SILHOUETTE!)
  // =========================================================================
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.92, 0.58, 0);
  mechaBody.add(leftArm);
  const rightArm = new THREE.Group();
  rightArm.position.set(0.92, 0.58, 0);
  mechaBody.add(rightArm);

  const buildSculptedArm = (armGroup: THREE.Group, side: -1 | 1): void => {
    // Dark exposed shoulder joint ball
    put(armGroup, sph(0.2, 12, 10), endoMat, 0, 0, 0);

    // 2-TIER OVERLAPPING CURVED CRESCENT CERAMIC PAULDRON (exact match to ex09-mecha.webp!)
    const pauldronPivot = new THREE.Group();
    pauldronPivot.position.set(side * 0.06, 0.04, 0);
    pauldronPivot.rotation.z = side * -0.42;
    armGroup.add(pauldronPivot);

    // Upper sweeping ceramic arch cap
    put(pauldronPivot, pauldronArch('upper', 0.34, 0.56, 0.1, 2.05), ceramicMat, 0, -0.14, 0, 0, 0, 0, true);
    // Lower overlapping layered ceramic deltoid skirt cap
    put(pauldronPivot, pauldronArch('lower', 0.31, 0.48, 0.08, 1.55), midArmorMat, side * 0.12, -0.24, 0, 0, 0, side * -0.35, true);
    // Crisp circular shoulder joint medallion rings on front & rear of pauldron (signature detail from blueprint!)
    put(pauldronPivot, tor(0.11, 0.025, 8, 16), gunmetalMat, -side * 0.04, 0.14, -0.29);
    put(pauldronPivot, tor(0.11, 0.025, 8, 16), gunmetalMat, -side * 0.04, 0.14, 0.29);
    // Subtle cobalt trim accent ridge along shoulder top
    put(pauldronPivot, pauldronArch('trim', 0.445, 0.08, 0.022, 1.35), cobaltMat, 0, -0.14, 0);

    // Sculpted tapered bicep armor over dark inner muscle tube
    put(armGroup, cyl(0.12, 0.11, 0.56, 12), endoMat, side * 0.18, -0.36, 0);
    put(
      armGroup,
      loft(
        'ex09-bicep',
        [
          { y: -0.58, rx: 0.15, rz: 0.16 },
          { y: -0.38, rx: 0.2, rz: 0.21, superPower: 0.9 },
          { y: -0.16, rx: 0.18, rz: 0.19 },
        ],
        16,
      ),
      ceramicMat,
      side * 0.2,
      0,
      0,
      0,
      0,
      side * 0.06,
      true,
    );

    // Dark ribbed elbow joint actuator
    put(armGroup, sph(0.145, 12, 10), endoMat, side * 0.22, -0.68, -0.02);
    put(armGroup, tor(0.14, 0.028, 8, 16), gunmetalMat, side * 0.22, -0.68, -0.02, 0, Math.PI / 2);

    // Forearm group angled naturally forward in combat pose
    const forearmGroup = new THREE.Group();
    forearmGroup.position.set(side * 0.22, -0.7, -0.04);
    forearmGroup.rotation.x = 0.72; // natural forward combat aim bend!
    armGroup.add(forearmGroup);

    // Sculpted tapered oval ceramic forearm gauntlet (zero blocky edges!)
    put(
      forearmGroup,
      loft(
        'ex09-forearm',
        [
          { y: -0.72, rx: 0.13, rz: 0.14 },
          { y: -0.42, rx: 0.19, rz: 0.21, superPower: 0.88, frontRidge: 0.03 },
          { y: -0.08, rx: 0.17, rz: 0.18 },
        ],
        16,
      ),
      ceramicMat,
      0,
      0,
      0,
      0,
      0,
      0,
      true,
    );
    // Cobalt tactical forearm band
    put(forearmGroup, tor(0.185, 0.022, 8, 18), cobaltMat, 0, -0.24, 0, Math.PI / 2);
    // Articulated dark mechanical hand & armored knuckles
    put(forearmGroup, sph(0.11, 10, 8), endoMat, 0, -0.8, 0);
    put(forearmGroup, cyl(0.08, 0.06, 0.18, 8), ceramicMat, side * 0.05, -0.84, 0);

    if (side === 1) {
      // RIGHT HAND: Compact, Sculpted Angular Twin-Rail Electromagnetic Carbine (exact match to ex09-mecha.webp!)
      const rifle = new THREE.Group();
      rifle.position.set(0.02, -0.84, -0.14);
      rifle.rotation.x = Math.PI / 2 - 0.72; // aims dead-straight forward (-Z)!
      forearmGroup.add(rifle);

      // Ceramic upper receiver shroud
      put(
        rifle,
        extrude(
          'ex09-rifle-body',
          (s) => {
            s.moveTo(-0.34, 0.16);
            s.lineTo(1.22, 0.13);
            s.lineTo(1.36, 0.02);
            s.lineTo(1.18, -0.06);
            s.lineTo(0.28, -0.06);
            s.lineTo(0.14, -0.2);
            s.lineTo(-0.24, -0.2);
          },
          0.16,
          0.022,
        ),
        ceramicMat,
        0,
        0.04,
        -0.48,
        0,
        Math.PI / 2,
        0,
        true,
      );
      // Dark gunmetal lower rail & twin parallel muzzle barrels
      put(rifle, cyl(0.036, 0.04, 1.48, 10), gunmetalMat, 0, 0.02, -0.88, Math.PI / 2);
      put(rifle, cyl(0.036, 0.04, 1.48, 10), gunmetalMat, 0, -0.06, -0.88, Math.PI / 2);
      put(rifle, cyl(0.018, 0.018, 1.38, 6), muzzleBands, 0, -0.02, -0.88, Math.PI / 2);
      put(rifle, cyl(0.09, 0.09, 0.14, 10), cobaltMat, 0, 0.05, -1.24, Math.PI / 2);
    } else {
      // LEFT FOREARM: Sleek Integrated Wrist Kinetic Stabilizer Pod + Upward-Canted Micro-Fin (exact match to ex09-mecha.webp!)
      const pod = new THREE.Group();
      pod.position.set(-0.22, -0.46, 0.02);
      forearmGroup.add(pod);
      put(
        pod,
        loft(
          'ex09-wrist-pod',
          [
            { y: -0.32, rx: 0.04, rz: 0.05 },
            { y: -0.1, rx: 0.09, rz: 0.11 },
            { y: 0.18, rx: 0.08, rz: 0.1 },
            { y: 0.3, rx: 0.03, rz: 0.04 },
          ],
          12,
        ),
        ceramicMat,
        0,
        0,
        0,
        0,
        0,
        0,
        true,
      );
      // Swept upward ceramic & cobalt stabilizer blade fin hugging the outer forearm
      put(
        pod,
        extrude(
          'ex09-wrist-fin',
          (s) => {
            s.moveTo(0, -0.14);
            s.lineTo(0.28, 0.34);
            s.lineTo(0.18, 0.44);
            s.lineTo(-0.04, 0.14);
          },
          0.035,
          0.008,
        ),
        ceramicMat,
        -0.06,
        0.08,
        0.08,
        0,
        -0.35,
        0.22,
        true,
      );
      put(pod, cyl(0.022, 0.022, 0.42, 8), cobaltMat, -0.06, 0.06, 0.09, 0, 0, 0.22);
      put(pod, cyl(0.026, 0.032, 0.56, 8), gunmetalMat, 0, -0.26, -0.08);
    }

  };

  buildSculptedArm(leftArm, -1);
  buildSculptedArm(rightArm, 1);

  const muzzleLeft = new THREE.Object3D();
  const muzzleRight = new THREE.Object3D();
  chassisPivot.add(muzzleLeft, muzzleRight);

  const cockpitNode = new THREE.Object3D();
  cockpitNode.position.set(0, 0.88, -0.95);
  root.add(cockpitNode);

  // =========================================================================
  // 4. ATHLETIC SCULPTED CERAMIC LEGS & FLUSH ANKLE STABILIZER DISCS (EXACT EX-09!)
  // =========================================================================
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.38, -0.9, 0);
  mechaBody.add(leftLeg);
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.38, -0.9, 0);
  mechaBody.add(rightLeg);

  const ankleDiscs: THREE.Group[] = [];
  const mainPlumes: THREE.Mesh[] = [];
  const jets: THREE.Sprite[] = [];

  const buildSculptedLeg = (legGroup: THREE.Group, side: -1 | 1) => {
    // Exposed dark ribbed inner-thigh hydraulic column
    put(legGroup, sph(0.19, 12, 10), endoMat, 0, 0, 0);
    put(legGroup, cyl(0.13, 0.12, 0.86, 12), endoMat, -side * 0.03, -0.44, 0.02);
    put(legGroup, cyl(0.042, 0.042, 0.78, 8), gunmetalMat, -side * 0.13, -0.44, 0.06);

    // Sculpted anatomical curved ceramic thigh shell (wraps outer & front thigh, leaves dark inner thigh visible!)
    put(
      legGroup,
      loft(
        `ex09-thigh-armor-${side}`,
        [
          { y: -0.84, rx: 0.17, rz: 0.21, xOff: side * 0.05, superPower: 0.9 },
          { y: -0.52, rx: 0.24, rz: 0.28, xOff: side * 0.08, superPower: 0.86, frontRidge: 0.04 },
          { y: -0.16, rx: 0.25, rz: 0.29, xOff: side * 0.07, superPower: 0.88, frontRidge: 0.03 },
          { y: 0.04, rx: 0.16, rz: 0.2, xOff: side * 0.06 },
        ],
        18,
      ),
      ceramicMat,
      0,
      0,
      0,
      0,
      0,
      0,
      true,
    );
    // Cobalt curved knee-top trim band
    put(legGroup, tor(0.2, 0.026, 8, 18, Math.PI * 1.15), cobaltMat, side * 0.04, -0.78, -0.04, Math.PI / 2, 0, Math.PI * 0.92);

    // Dark recessed circular knee joint hub + sculpted curved teardrop kneecap
    put(legGroup, cyl(0.15, 0.15, 0.28, 16), endoMat, 0, -0.92, 0.02, 0, 0, Math.PI / 2);
    put(legGroup, tor(0.145, 0.026, 8, 18), gunmetalMat, side * 0.15, -0.92, 0.02, 0, Math.PI / 2);
    put(legGroup, tor(0.145, 0.026, 8, 18), gunmetalMat, -side * 0.15, -0.92, 0.02, 0, Math.PI / 2);

    // Sculpted curved teardrop Shin & Calf Greave (flared below knee, tapering cleanly into ankle!)
    put(
      legGroup,
      loft(
        'ex09-shin-greave',
        [
          { y: -1.84, rx: 0.13, rz: 0.16, zOff: 0.02, superPower: 0.9 },
          { y: -1.52, rx: 0.19, rz: 0.24, zOff: 0.03, superPower: 0.85, frontRidge: 0.05, backRidge: 0.06 },
          { y: -1.16, rx: 0.24, rz: 0.29, zOff: 0.02, superPower: 0.84, frontRidge: 0.07, backRidge: 0.08 },
          { y: -0.94, rx: 0.19, rz: 0.23, zOff: -0.02, superPower: 0.88, frontRidge: 0.06 },
        ],
        20,
      ),
      ceramicMat,
      0,
      0,
      0,
      0,
      0,
      0,
      true,
    );
    // Cobalt accent chevron on front shin + dark calf vent spine on rear (+Z)
    put(legGroup, cyl(0.055, 0.04, 0.18, 6), cobaltMat, 0, -1.26, -0.28, 0.12);
    put(legGroup, cyl(0.06, 0.045, 0.52, 8), endoMat, 0, -1.36, 0.26, -0.14);

    // Sleek Low-Profile Tapered Aerospace Boot (NOT a blocky brick!)
    put(
      legGroup,
      loft(
        'ex09-boot-shell',
        [
          { y: -2.06, rx: 0.2, rz: 0.42, zOff: -0.12, superPower: 0.78 },
          { y: -1.94, rx: 0.19, rz: 0.38, zOff: -0.1, superPower: 0.84, frontRidge: 0.05 },
          { y: -1.8, rx: 0.15, rz: 0.22, zOff: -0.01, superPower: 0.9 },
        ],
        18,
      ),
      ceramicMat,
      0,
      0,
      0,
      0,
      0,
      0,
      true,
    );
    // Dark sole trim under boot
    put(
      legGroup,
      loft(
        'ex09-boot-sole',
        [
          { y: -2.11, rx: 0.21, rz: 0.44, zOff: -0.12, superPower: 0.8 },
          { y: -2.04, rx: 0.21, rz: 0.43, zOff: -0.12, superPower: 0.8 },
        ],
        16,
      ),
      endoMat,
      0,
      0,
      0,
    );

    // Flush Circular Mechanical Ankle Gyro-Stabilizer Discs (tight & flush like ex09-mecha.webp!)
    const discGroup = new THREE.Group();
    discGroup.position.set(0, -1.86, 0.08);
    legGroup.add(discGroup);
    ankleDiscs.push(discGroup);
    for (const wx of [-0.19, 0.19]) {
      put(discGroup, tor(0.145, 0.038, 10, 18), endoMat, wx, 0, 0, 0, Math.PI / 2);
      put(discGroup, cyl(0.11, 0.11, 0.045, 14), gunmetalMat, wx, 0, 0, 0, 0, Math.PI / 2);
      put(discGroup, tor(0.09, 0.016, 6, 16), glowMat, wx + Math.sign(wx) * 0.022, 0, 0, 0, Math.PI / 2);
    }

    // Boot heel plasma thruster nozzle & plume
    put(legGroup, cyl(0.11, 0.16, 0.2, 12), endoMat, 0, -2.14, 0.08);
    put(legGroup, tor(0.145, 0.022, 6, 16), glowMat, 0, -2.23, 0.08, Math.PI / 2);
    const plume = put(legGroup, cone(0.16, 1.5, 12, true), plumeMat, 0, -2.98, 0.08, Math.PI);
    mainPlumes.push(plume);
    if (hero) {
      const jet = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.flare,
          color: glowHex,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      jet.position.set(0, -2.35, 0.18);
      legGroup.add(jet);
      jets.push(jet);
    }
  };
  buildSculptedLeg(leftLeg, -1);
  buildSculptedLeg(rightLeg, 1);

  // =========================================================================
  // 5. DORSAL TWIN VERTICAL JET PODS & RAZOR DOWNWARD-SWEPT CARBON-CERAMIC WINGS
  //    (EXACT MATCH TO THE TOP-RIGHT BACK-VIEW SCHEMATIC IN ex09-mecha.webp!)
  // =========================================================================
  const backpack = new THREE.Group();
  backpack.position.set(0, 0.42, 0.44);
  chassisPivot.add(backpack);

  const mechaPackCore = new THREE.Group();
  backpack.add(mechaPackCore);

  // Central sculpted dark dorsal spine connector
  put(
    mechaPackCore,
    loft('ex09-pack-core', [
      { y: -0.44, rx: 0.22, rz: 0.14 },
      { y: 0.06, rx: 0.28, rz: 0.18 },
      { y: 0.46, rx: 0.2, rz: 0.14 },
    ]),
    endoMat,
    0,
    0,
    0.04,
  );

  // Twin sleek vertical sculpted thruster pods rising behind shoulders (with cobalt-tipped upper intakes!)
  const packPlumes: THREE.Mesh[] = [];
  const turbines = new THREE.Group();
  mechaPackCore.add(turbines);
  for (const sx of [-0.3, 0.3]) {
    put(
      mechaPackCore,
      loft(
        'ex09-jet-pod',
        [
          { y: -0.46, rx: 0.14, rz: 0.16 },
          { y: -0.06, rx: 0.19, rz: 0.22, superPower: 0.86 },
          { y: 0.44, rx: 0.17, rz: 0.2, superPower: 0.88 },
          { y: 0.68, rx: 0.11, rz: 0.14 },
        ],
        16,
      ),
      ceramicMat,
      sx,
      0.08,
      0.1,
      -0.08,
      0,
      sx * -0.06,
      true,
    );
    // Cobalt top intake tip (clearly peeking above the collar/shoulders just like ex09-mecha.webp!)
    put(
      mechaPackCore,
      loft('ex09-pod-cap', [
        { y: 0.56, rx: 0.13, rz: 0.16 },
        { y: 0.72, rx: 0.09, rz: 0.11 },
      ]),
      cobaltMat,
      sx,
      0.08,
      0.08,
      -0.08,
      0,
      sx * -0.06,
    );

    // Dual cylindrical vector nozzles at base of twin pods
    put(turbines, cyl(0.11, 0.15, 0.34, 14), gunmetalMat, sx, -0.44, 0.16, 0.22);
    put(turbines, tor(0.145, 0.022, 8, 18), glowMat, sx, -0.6, 0.2, Math.PI / 2 + 0.22);
    if (hero) {
      const flare = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.flare,
          color: glowHex,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      flare.position.set(sx, -0.68, 0.28);
      flare.scale.set(1.4, 1.2, 1);
      turbines.add(flare);
    }
    packPlumes.push(put(turbines, cone(0.14, 1.35, 12, true), plumeMat, sx, -1.26, 0.36, Math.PI + 0.22));
  }

  // Razor-Straight Tapered Carbon-Ceramic Starfighter Wings (exact shape from ex09-mecha.webp & ex09-ship.webp!)
  const exoWingCeramicGeo = cached('ex09-wing-ceramic', () => {
    const s = new THREE.Shape();
    s.moveTo(0.0, 0.42);
    s.lineTo(0.65, 0.42);
    s.lineTo(3.95, -0.58);
    s.lineTo(3.82, -0.94);
    s.lineTo(0.45, -0.48);
    s.lineTo(0.0, -0.34);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.018,
      bevelSegments: 2,
      curveSegments: 2,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -0.028, 0);
    return g;
  });
  const exoWingCarbonEdgeGeo = cached('ex09-wing-carbon-edge', () => {
    const s = new THREE.Shape();
    s.moveTo(0.35, -0.46);
    s.lineTo(3.84, -0.9);
    s.lineTo(3.96, -0.64);
    s.lineTo(4.06, -0.68);
    s.lineTo(3.88, -1.04);
    s.lineTo(0.28, -0.6);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 1,
      curveSegments: 1,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -0.024, 0);
    return g;
  });
  const exoWingCobaltStripeGeo = cached('ex09-wing-cobalt-stripe', () => {
    const s = new THREE.Shape();
    s.moveTo(0.26, 0.32);
    s.lineTo(0.54, 0.32);
    s.lineTo(3.62, -0.58);
    s.lineTo(3.48, -0.68);
    s.lineTo(0.42, 0.18);
    s.lineTo(0.26, 0.18);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.068,
      bevelEnabled: false,
      curveSegments: 1,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -0.034, 0);
    return g;
  });

  const leftWingPivot = new THREE.Group();
  leftWingPivot.position.set(-0.36, 0.04, 0.14);
  backpack.add(leftWingPivot);
  const rightWingPivot = new THREE.Group();
  rightWingPivot.position.set(0.36, 0.04, 0.14);
  backpack.add(rightWingPivot);

  for (const side of [-1, 1] as const) {
    const pivot = side < 0 ? leftWingPivot : rightWingPivot;
    const wGroup = new THREE.Group();
    wGroup.scale.x = side;
    pivot.add(wGroup);
    put(wGroup, exoWingCeramicGeo, ceramicMat, 0, 0, 0, 0, 0, 0, true);
    put(wGroup, exoWingCarbonEdgeGeo, gunmetalMat, 0, -0.002, 0, 0, 0, 0, true);
    put(wGroup, exoWingCobaltStripeGeo, cobaltMat, 0, 0.004, 0);
  }

  // =========================================================================
  // 6. STAR HAWK / EX-09 ORBITAL STARFIGHTER SHELL (EXACT MATCH TO ex09-ship.webp!)
  //    Smoothly unfolds & locks into place as morphT transitions 0 → 1!
  // =========================================================================
  const shipShell = new THREE.Group();
  chassisPivot.add(shipShell);

  // Sleek pointed aerospace nosecone & fuselage spine (aligned along +Y in chassisPivot so -PI/2 X puts it forward!)
  put(
    shipShell,
    loft(
      'ex09-ship-fuselage',
      [
        { y: -2.0, rx: 0.72, rz: 0.34, superPower: 0.85 },
        { y: -0.6, rx: 0.92, rz: 0.42, superPower: 0.82 },
        { y: 0.8, rx: 0.68, rz: 0.38, superPower: 0.85 },
        { y: 2.1, rx: 0.4, rz: 0.28, superPower: 0.9 },
        { y: 3.35, rx: 0.06, rz: 0.07 },
      ],
      22,
    ),
    ceramicMat,
    0,
    0,
    0.05,
    0,
    0,
    0,
    true,
  );
  // Dark-cyan glossy teardrop fighter canopy on dorsal-forward fuselage
  const shipCanopy = put(
    shipShell,
    loft(
      'ex09-ship-canopy',
      [
        { y: 0.45, rx: 0.3, rz: 0.22 },
        { y: 1.15, rx: 0.34, rz: 0.28 },
        { y: 1.95, rx: 0.22, rz: 0.2 },
        { y: 2.55, rx: 0.06, rz: 0.06 },
      ],
      18,
    ),
    visorMat,
    0,
    0,
    0.34,
  );
  shipCanopy.scale.set(1, 1, 1);

  // Signature Central Glowing Electric-Cyan Slatted Dorsal Thermal Radiator Bay (ex09-ship.webp centerpiece!)
  put(
    shipShell,
    extrude(
      'ex09-ship-rad-bay',
      (s) => {
        s.moveTo(-0.24, 0.62);
        s.lineTo(0.24, 0.62);
        s.lineTo(0.28, -0.78);
        s.lineTo(-0.28, -0.78);
      },
      0.16,
      0.02,
    ),
    endoMat,
    0,
    -0.55,
    0.42,
  );
  const shipRadBars: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const bar = put(shipShell, cyl(0.026, 0.026, 0.38, 6), radiatorMat, 0, -1.14 + i * 0.15, 0.5, 0, 0, Math.PI / 2);
    shipRadBars.push(bar);
  }

  // Twin Sculpted Dorsal Engine Nacelles + Outward-Canted Vertical Tail Fins + Twin Underslung Rail Barrels!
  const shipPlumes: THREE.Mesh[] = [];
  for (const sx of [-1, 1] as const) {
    // Dorsal intake fairing & engine nacelle
    put(
      shipShell,
      loft(
        'ex09-ship-nacelle',
        [
          { y: -2.25, rx: 0.26, rz: 0.24 },
          { y: -1.1, rx: 0.36, rz: 0.3, superPower: 0.85 },
          { y: 0.1, rx: 0.3, rz: 0.24, superPower: 0.88 },
          { y: 0.6, rx: 0.14, rz: 0.12 },
        ],
        16,
      ),
      ceramicMat,
      sx * 0.68,
      0,
      0.24,
      0,
      0,
      0,
      true,
    );
    // Dark recessed intake scoop on front of nacelle
    put(shipShell, cyl(0.18, 0.2, 0.28, 10), endoMat, sx * 0.68, 0.12, 0.34, 0.35);

    // Outward-Canted Vertical Tail Stabilizer Fin (chord along +Y fuselage, height along +Z dorsal up, canted outward!)
    const tailFinGeo = cached('ex09-tail-fin-aligned', () => {
      const s = new THREE.Shape();
      s.moveTo(-0.62, 0);
      s.lineTo(0.58, 0);
      s.lineTo(-0.18, 1.08);
      s.lineTo(-0.74, 0.96);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, {
        depth: 0.055,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 2,
        curveSegments: 2,
      });
      g.translate(0, 0, -0.0275);
      // Map shape X (chord) -> +Y (forward) and shape Y (height) -> +Z (dorsal up)
      g.rotateZ(Math.PI / 2);
      g.rotateY(Math.PI / 2);
      return g;
    });
    const tailFin = put(shipShell, tailFinGeo, ceramicMat, sx * 0.88, -1.62, 0.34, 0, sx * 0.42, 0, true);
    tailFin.scale.set(1, 1, 1);

    // Symmetrical Forward-Projecting Underslung Twin Electromagnetic Rail Accelerator Pods!
    put(
      shipShell,
      loft('ex09-ship-gunpod', [
        { y: -0.2, rx: 0.16, rz: 0.14 },
        { y: 1.05, rx: 0.15, rz: 0.14 },
        { y: 1.55, rx: 0.11, rz: 0.11 },
      ]),
      ceramicMat,
      sx * 0.92,
      0.32,
      0.04,
      0,
      0,
      0,
      true,
    );
    put(shipShell, cyl(0.125, 0.125, 0.14, 12), cobaltMat, sx * 0.92, 1.5, 0.04);
    put(shipShell, cyl(0.036, 0.04, 1.25, 10), gunmetalMat, sx * 0.87, 2.2, 0.04);
    put(shipShell, cyl(0.036, 0.04, 1.25, 10), gunmetalMat, sx * 0.97, 2.2, 0.04);
    put(shipShell, cyl(0.018, 0.018, 1.15, 6), muzzleBands, sx * 0.92, 2.2, 0.04);

    // Twin Rear Metallic Vector Afterburner Nozzles + Tucked Gyro Stabilizer Rings + Cyan Jet Cones
    put(shipShell, cyl(0.24, 0.19, 0.44, 16), gunmetalMat, sx * 0.68, -2.42, 0.22);
    put(shipShell, tor(0.22, 0.03, 8, 20), glowMat, sx * 0.68, -2.62, 0.22, Math.PI / 2);
    shipPlumes.push(put(shipShell, cone(0.22, 2.2, 14, true), plumeMat, sx * 0.68, -3.72, 0.22, Math.PI));
  }
  shipShell.visible = false;

  const ascentJet = put(root, cone(0.22, 1.05, 10, true), vernierMat, 0, -2.25, 0.25, Math.PI);
  const descentJet = put(root, cone(0.18, 0.9, 10, true), vernierMat, 0, 1.75, 0.15);

  const shieldShellMat = new THREE.MeshBasicMaterial({
    color: glowHex,
    transparent: true,
    opacity: 0,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shieldShell = new THREE.Mesh(cached('ex09-shield', () => new THREE.IcosahedronGeometry(2.6, 1)), shieldShellMat);
  root.add(shieldShell);

  const cold = new THREE.Color(glowHex);
  const hot = new THREE.Color(0xff3c0b);
  const coolant = new THREE.Color(0xd3fffc);
  const updateTemperature = (barrel: number, hull: number, vent: number) => {
    const bHeat = THREE.MathUtils.smoothstep(barrel, 0.2, 1);
    muzzleBands.color.copy(cold).lerp(hot, bHeat).lerp(coolant, vent);
    radiatorMat.color
      .copy(cold)
      .lerp(hot, THREE.MathUtils.smoothstep(hull, 0.32, 0.95))
      .lerp(coolant, vent);
    plumeMat.color.copy(radiatorMat.color);
    for (let i = 0; i < shipRadBars.length; i++) {
      shipRadBars[i].scale.setScalar(1 + Math.max(hull, vent) * 0.25);
    }
  };

  let lastShield = 1;
  let hitTime = -10;
  let lastPoseTime = 0;

  const applyMorph: TransformableUnitRig['applyMorph'] = (
    morphT,
    elapsed,
    thrust,
    boost,
    rollRad,
    recoil,
    ascend,
    descend,
    shieldRatio,
    skillAuraColor = null,
  ) => {
    const t = THREE.MathUtils.clamp(morphT, 0, 1);
    const invT = 1 - t;
    const stepDt = Math.min(0.05, Math.max(0, elapsed - lastPoseTime));
    lastPoseTime = elapsed;

    const floatBob = Math.sin(elapsed * 2.15) * (0.12 * invT + 0.04 * t);
    chassisPivot.position.y = floatBob;
    chassisPivot.rotation.x = -t * (Math.PI * 0.5) - thrust * 0.16 * invT;
    chassisPivot.rotation.z = rollRad;

    // Cross-morph humanoid body smoothly into the Star Hawk aerospace fuselage!
    const bodyScale = THREE.MathUtils.lerp(1.0, 0.42, THREE.MathUtils.smoothstep(t, 0.25, 0.85));
    mechaBody.visible = t < 0.88;
    mechaBody.scale.set(bodyScale, THREE.MathUtils.lerp(1.0, 0.62, t), bodyScale);
    mechaPackCore.visible = t < 0.78;
    mechaPackCore.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.35, THREE.MathUtils.smoothstep(t, 0.2, 0.78)));

    const shipGrow = THREE.MathUtils.smoothstep(t, 0.15, 0.92);
    shipShell.visible = shipGrow > 0.02;
    shipShell.scale.set(0.55 + shipGrow * 0.45, 0.35 + shipGrow * 0.65, 0.55 + shipGrow * 0.45);

    // Dynamic athletic combat pose in Mecha Form
    headGroup.position.y = 1.07 - t * 0.3;
    leftArm.position.set(-0.92 + t * 0.18, 0.58 - t * 0.2, recoil * 0.16);
    rightArm.position.set(0.92 - t * 0.18, 0.58 - t * 0.2, recoil * 0.16);
    leftArm.rotation.x = t * 0.6 + recoil * 0.08;
    rightArm.rotation.x = t * 0.6 + recoil * 0.08;

    // Smoothly align firing muzzles between Mecha rifle/wrist emitter (t=0) and Ship twin rail pods (t=1)
    muzzleRight.position.set(
      THREE.MathUtils.lerp(1.16, 0.92, t),
      THREE.MathUtils.lerp(-0.62, 2.86, t),
      THREE.MathUtils.lerp(-2.12, 0.04, t),
    );
    muzzleLeft.position.set(
      THREE.MathUtils.lerp(-1.14, -0.92, t),
      THREE.MathUtils.lerp(-0.74, 2.86, t),
      THREE.MathUtils.lerp(-0.96, 0.04, t),
    );

    for (const disc of ankleDiscs) {
      disc.rotation.x += stepDt * (3.5 + thrust * 10 + boost * 20);
    }

    leftLeg.position.x = -0.38 - t * 0.15;
    rightLeg.position.x = 0.38 + t * 0.15;
    leftLeg.rotation.z = -invT * 0.1;
    rightLeg.rotation.z = invT * 0.09;
    leftLeg.rotation.x = invT * (-0.12 + thrust * 0.08 + 0.035 * Math.sin(elapsed * 2));
    rightLeg.rotation.x = invT * (0.1 + thrust * 0.2);

    // Wings: Razor-straight downward-swept (~38°) in Mecha Form (matching ex09-mecha.webp!)
    //        → Wide flat swept Star Hawk delta wings in Ship Form (matching ex09-ship.webp!)
    backpack.position.set(0, 0.42 - t * 0.68, 0.44 - t * 0.36);
    const wingAngleZ = invT * 0.58; // angles wing tips downward & outward cleanly from mid-back!
    const wingSweepY = invT * 0.22 + t * 0.04;
    const wingPitchX = 1.24 + 0.33 * t; // aligns flat with horizontal ship fuselage when t=1
    leftWingPivot.rotation.set(wingPitchX, wingSweepY, wingAngleZ, 'ZYX');
    rightWingPivot.rotation.set(wingPitchX, -wingSweepY, -wingAngleZ, 'ZYX');
    const wingScale = 1.0 + t * 0.22;
    leftWingPivot.scale.setScalar(wingScale);
    rightWingPivot.scale.setScalar(wingScale);

    const flicker = 0.88 + Math.sin(elapsed * 42) * 0.12;
    const mechaJetScale = (0.42 + thrust * 0.82 + boost * 1.1) * invT * flicker;
    for (const jet of jets) {
      jet.visible = invT > 0.2;
      jet.scale.set(1.0 + mechaJetScale * 0.45, 1.5 + mechaJetScale, 1);
      jet.position.y = -2.32 - mechaJetScale * 0.3;
    }
    for (const plume of mainPlumes) {
      plume.visible = invT > 0.2 && mechaJetScale > 0.12;
      plume.position.y = -2.23 - 0.74 * mechaJetScale;
      plume.scale.set(0.85 + boost * 0.32, mechaJetScale, 0.85 + boost * 0.32);
    }

    const packScale = (0.34 + thrust * 0.84 + boost * 1.15) * invT * flicker;
    for (const plume of packPlumes) {
      plume.visible = invT > 0.25 && packScale > 0.12;
      plume.scale.set(0.8 + boost * 0.3, packScale, 0.8 + boost * 0.3);
    }

    const shipJetScale = (0.55 + thrust * 0.95 + boost * 1.3) * shipGrow * flicker;
    for (const plume of shipPlumes) {
      plume.visible = shipGrow > 0.12;
      plume.position.y = -2.62 - 1.08 * shipJetScale;
      plume.scale.set(0.88 + boost * 0.36, shipJetScale, 0.88 + boost * 0.36);
    }

    ascentJet.visible = ascend;
    if (ascend) ascentJet.scale.set(1, 0.8 + flicker * 0.55, 1);
    descentJet.visible = descend;
    if (descend) descentJet.scale.set(1, 0.8 + flicker * 0.55, 1);

    if (hitTime > elapsed) hitTime = -10;
    if (shieldRatio < lastShield - 0.015) hitTime = elapsed;
    lastShield = shieldRatio;
    const pulse = Math.exp(-Math.max(0, elapsed - hitTime) * 10);
    if (skillAuraColor) {
      shieldShell.visible = true;
      shieldShellMat.color.setHex(skillAuraColor);
      shieldShellMat.opacity = 0.08 + Math.sin(elapsed * 5) * 0.03 + 0.23 * pulse;
      shieldShell.rotation.y = elapsed * 1.5;
      shieldShell.scale.setScalar(1.18);
    } else {
      shieldShellMat.color.setHex(glowHex);
      shieldShell.scale.setScalar(1.0);
      shieldShell.visible = pulse > 0.045;
      shieldShellMat.opacity = pulse * 0.32;
    }
  };

  // Distance LOD silhouette merge for non-hero remote units
  const distant: THREE.Mesh[] = [];
  if (!hero) {
    for (const form of [0, 1]) {
      applyMorph(form, 0, 0, 0, 0, 0, false, false, 1);
      root.updateMatrixWorld(true);
      const inverse = root.matrixWorld.clone().invert();
      const pieces: THREE.BufferGeometry[] = [];
      chassisPivot.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || !o.visible || o.material.transparent) return;
        let cur: THREE.Object3D | null = o.parent;
        while (cur && cur !== chassisPivot) {
          if (!cur.visible) return;
          cur = cur.parent;
        }
        const source = o.geometry;
        if (!source.boundingSphere) source.computeBoundingSphere();
        if (source.boundingSphere.radius < 0.24) return;
        const piece = source.index ? source.toNonIndexed() : source.clone();
        const transform = new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld);
        piece.applyMatrix4(transform);
        if (transform.determinant() < 0) {
          for (const attr of [piece.attributes.position, piece.attributes.normal]) {
            for (let i = 0; i < attr.count; i += 3) {
              const x = attr.getX(i),
                y = attr.getY(i),
                z = attr.getZ(i);
              attr.setXYZ(i, attr.getX(i + 1), attr.getY(i + 1), attr.getZ(i + 1));
              attr.setXYZ(i + 1, x, y, z);
            }
          }
        }
        piece.deleteAttribute('uv');
        const colors = new THREE.BufferAttribute(new Float32Array(piece.attributes.position.count * 3), 3);
        const tint = (o.material as THREE.MeshStandardMaterial).color ?? new THREE.Color(ceramicHex);
        for (let i = 0; i < colors.count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
        piece.setAttribute('color', colors);
        pieces.push(piece);
      });
      if (pieces.length > 0) {
        const mesh = new THREE.Mesh(mergeGeometries(pieces), new THREE.MeshStandardMaterial({ vertexColors: true }));
        mesh.visible = false;
        root.add(mesh);
        distant.push(mesh);
      }
    }
  }

  const setDetail = (near: boolean, t: number) => {
    if (hero || distant.length < 2) return;
    chassisPivot.visible = near;
    distant[0].visible = !near && t < 0.5;
    distant[1].visible = !near && t >= 0.5;
  };

  applyMorph(0, 0, 0, 0, 0, 0, false, false, 1);

  return { root, muzzleLeft, muzzleRight, cockpitNode, shieldShell, setDetail, applyMorph, updateTemperature };
}
