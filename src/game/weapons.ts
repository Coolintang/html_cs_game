import * as THREE from 'three';
import { finishFirearms } from './weaponFinish';
import type { ArenaMaterials } from './materials';
import type { GrenadeType, WeaponKey } from './types';

export type HeldViewItem = WeaponKey | `grenade_${GrenadeType}`;

export type KnifeSwingMode = 'light-left' | 'light-right' | 'heavy';

export interface KnifeCameraImpulse {
  pitch: number;
  yaw: number;
  roll: number;
}

export interface WeaponRig {
  pivot: THREE.Group;
  muzzleLight: THREE.PointLight;
  muzzleFlash: THREE.Group;
  setHeldItem: (item: HeldViewItem) => void;
  triggerMuzzleFlash: (silenced?: boolean) => void;
  updateMuzzleFlash: (dt: number) => void;
  triggerKnifeSwing: (mode: KnifeSwingMode) => void;
  triggerKnifeDraw: () => void;
  updateKnifeAnim: (dt: number, inspectPhase: number) => KnifeCameraImpulse;
  dispose: () => void;
}

/**
 * Procedural soft-feathered 16-point Windpost golden starburst texture.
 * Alpha reaches 0 well inside the canvas boundary so NO white/hard square edge can EVER appear!
 */
function createMuzzleStarburstTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft outer warm amber bloom (strictly zero alpha before edge)
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.46);
  halo.addColorStop(0.0, 'rgba(255, 245, 190, 0.85)');
  halo.addColorStop(0.28, 'rgba(255, 198, 72, 0.55)');
  halo.addColorStop(0.62, 'rgba(255, 134, 34, 0.18)');
  halo.addColorStop(1.0, 'rgba(255, 110, 20, 0.0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
  ctx.fill();

  // Crisp Windpost 12-point golden starburst petals
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  const spikes = 12;
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i * Math.PI) / spikes;
    const isLong = i % 4 === 0;
    const r = i % 2 === 0 ? (isLong ? size * 0.44 : size * 0.31) : size * 0.105;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const starGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 0.44);
  starGrad.addColorStop(0.0, 'rgba(255, 252, 224, 0.98)');
  starGrad.addColorStop(0.35, 'rgba(255, 214, 96, 0.88)');
  starGrad.addColorStop(0.78, 'rgba(255, 148, 42, 0.42)');
  starGrad.addColorStop(1.0, 'rgba(255, 120, 28, 0.0)');
  ctx.fillStyle = starGrad;
  ctx.fill();

  // Soft warm cream core
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.15);
  core.addColorStop(0.0, 'rgba(255, 254, 238, 0.96)');
  core.addColorStop(0.6, 'rgba(255, 236, 152, 0.65)');
  core.addColorStop(1.0, 'rgba(255, 210, 90, 0.0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Side-profile elongated flame plume texture (feathered alpha, zero square edges) */
function createMuzzlePlumeTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.12, h / 2);
  const grad = ctx.createRadialGradient(w * 0.18, 0, 2, w * 0.25, 0, w * 0.72);
  grad.addColorStop(0.0, 'rgba(255, 250, 212, 0.95)');
  grad.addColorStop(0.35, 'rgba(255, 198, 72, 0.72)');
  grad.addColorStop(0.7, 'rgba(255, 122, 32, 0.26)');
  grad.addColorStop(1.0, 'rgba(255, 100, 18, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(w * 0.25, -h * 0.42, w * 0.84, 0);
  ctx.quadraticCurveTo(w * 0.25, h * 0.42, 0, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Feathered anime crescent blade slash-trail texture (zero square edges, additive glow) */
function createSlashArcTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Curved crescent blade sweep with bright razor edge & tapered wind wake
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(14, h * 0.78);
  ctx.quadraticCurveTo(w * 0.5, h * 0.04, w - 14, h * 0.72);
  ctx.quadraticCurveTo(w * 0.5, h * 0.34, 14, h * 0.78);
  ctx.closePath();

  const grad = ctx.createLinearGradient(14, 0, w - 14, 0);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.28, 'rgba(200, 246, 255, 0.55)');
  grad.addColorStop(0.72, 'rgba(255, 252, 232, 0.98)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fill();

  // Sharp specular leading edge highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(28, h * 0.7);
  ctx.quadraticCurveTo(w * 0.5, h * 0.1, w - 24, h * 0.68);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWeaponRig(parent: THREE.Object3D, mats: ArenaMaterials): WeaponRig {
  const pivot = new THREE.Group();
  parent.add(pivot);

  const geometries: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const extraTex: THREE.Texture[] = [];

  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    extraMats.push(m);
    return m;
  };

  // Shared sculpted hand/finger primitives
  const fingerGeo = track(new THREE.CapsuleGeometry(0.0085, 0.024, 5, 8));
  const thumbGeo = track(new THREE.CapsuleGeometry(0.01, 0.026, 5, 8));
  const palmGeo = track(new THREE.SphereGeometry(0.036, 10, 8));
  const knuckleGeo = track(new THREE.SphereGeometry(0.011, 8, 6));

  /** Build a smooth tapered limb segment accurately connecting point A -> point B */
  const addLimbSegment = (
    target: THREE.Group,
    from: [number, number, number],
    to: [number, number, number],
    rFrom: number,
    rTo: number,
    mat: THREE.Material
  ) => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.001) return;
    const cyl = new THREE.Mesh(track(new THREE.CylinderGeometry(rTo, rFrom, len, 12)), mat);
    cyl.position.copy(a).addScaledVector(dir, 0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    target.add(cyl);
  };

  /** Add a neat cuff ring between forearm sleeve and leather glove */
  const addCuffRing = (
    target: THREE.Group,
    from: [number, number, number],
    to: [number, number, number],
    tFrac: number,
    radius: number
  ) => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = new THREE.Vector3().subVectors(b, a);
    const pos = a.clone().addScaledVector(dir, tFrac);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize()
    );

    const creamBand = new THREE.Mesh(
      track(new THREE.CylinderGeometry(radius * 1.08, radius * 1.12, 0.024, 12)),
      mats.gloveCuff
    );
    creamBand.position.copy(pos);
    creamBand.quaternion.copy(quat);

    const brassTrim = new THREE.Mesh(
      track(new THREE.TorusGeometry(radius * 1.07, 0.0042, 6, 14)),
      mats.gunGold
    );
    brassTrim.position.copy(pos);
    brassTrim.quaternion.copy(quat);
    brassTrim.rotateX(Math.PI / 2);

    target.add(creamBand, brassTrim);
  };

  /**
   * Anatomically grounded Windpost Aviator Hands & Sleeves:
   * Forearms anchor cleanly off-screen bottom-right & bottom-left so they NEVER float.
   * Leather gloves wrap the pistol grip & forend with sculpted palms, thumbs, and curled fingers.
   */
  const addAviatorHands = (
    g: THREE.Group,
    rightGrip: [number, number, number],
    leftForend?: [number, number, number],
    mode: 'rifle' | 'pistol' | 'melee' | 'grenade' = 'rifle'
  ) => {
    const [rx, ry, rz] = rightGrip;

    // Right wrist -> sculpted leather palm wrapping the grip
    const rWrist: [number, number, number] = [rx + 0.032, ry - 0.036, rz + 0.072];
    const rElbow: [number, number, number] = [rx + 0.24, ry - 0.29, rz + 0.38];

    // Tailored navy aviator sleeve + cream/brass cuff + leather gauntlet wrist
    addLimbSegment(g, rElbow, rWrist, 0.056, 0.039, mats.sleeveFabric);
    addCuffRing(g, rElbow, rWrist, 0.86, 0.04);
    addLimbSegment(g, rWrist, [rx + 0.012, ry - 0.008, rz + 0.022], 0.036, 0.03, mats.gloveFabric);

    // Sculpted palm hugging right side/back of grip
    const rPalm = new THREE.Mesh(palmGeo, mats.gloveFabric);
    rPalm.scale.set(0.92, 1.02, 1.12);
    rPalm.position.set(rx + 0.014, ry - 0.004, rz + 0.016);
    g.add(rPalm);

    // Thumb wrapped over left-upper side of grip
    const rThumb = new THREE.Mesh(thumbGeo, mats.gloveFabric);
    rThumb.position.set(rx - 0.022, ry + 0.026, rz - 0.012);
    rThumb.rotation.set(1.15, 0.35, -0.45);
    g.add(rThumb);

    const holdingGun = mode === 'pistol' || mode === 'rifle';
    if (holdingGun) {
      const thumbBase = new THREE.Mesh(palmGeo, mats.gloveFabric);
      thumbBase.scale.set(0.66, 0.76, 0.85);
      thumbBase.position.set(rx - 0.019, ry - 0.004, rz + 0.031);
      thumbBase.rotation.x = 0.62;
      g.add(thumbBase);
      addLimbSegment(
        g,
        [rx - 0.022, ry + 0.022, rz - 0.008],
        [rx - 0.027, ry + 0.008, rz + 0.032],
        0.011,
        0.016,
        mats.gloveFabric
      );
      addLimbSegment(
        g,
        [rx - 0.027, ry + 0.008, rz + 0.032],
        [rx + 0.015, ry - 0.012, rz + 0.045],
        0.016,
        0.025,
        mats.gloveFabric
      );
    }

    // Trigger finger reaching forward (or curled on knife/grenade)
    const triggerFinger = new THREE.Mesh(fingerGeo, mats.gloveFabric);
    if (mode === 'rifle' || mode === 'pistol') {
      triggerFinger.position.set(rx + 0.014, ry + 0.022, rz - 0.044);
      triggerFinger.rotation.set(1.48, -0.18, 0.12);
    } else {
      triggerFinger.position.set(rx - 0.012, ry + 0.016, rz - 0.018);
      triggerFinger.rotation.set(0.2, 0, Math.PI / 2);
    }
    g.add(triggerFinger);

    // Three curled grip fingers wrapping the front of the grip with leather knuckle detail
    for (let i = 0; i < 3; i++) {
      const fy = ry + 0.002 - i * 0.018;
      const fz = rz - 0.022 + i * 0.004;
      const finger = new THREE.Mesh(fingerGeo, mats.gloveFabric);
      finger.position.set(rx - 0.004, fy, fz);
      finger.rotation.set(0.12, 0.1, Math.PI / 2);
      const knuckle = new THREE.Mesh(knuckleGeo, mats.gloveFabric);
      knuckle.position.set(rx + 0.026, fy + 0.003, fz + 0.01);
      if (holdingGun) {
        // Bent fingertips wrap past the left edge of the grip during inspection.
        finger.scale.set(1.17, 1.2, 1.17);
        const tip = new THREE.Mesh(fingerGeo, mats.gloveFabric);
        tip.scale.set(1.1, 0.88, 1.1);
        tip.position.set(rx - 0.022, fy, fz + 0.014);
        tip.rotation.set(1.55, 0.15, 0.04);
        g.add(tip);
      }
      g.add(finger, knuckle);
    }

    // Left support arm & hand (cradling forend on two-handed weapons, or supporting pistol grip)
    if (leftForend) {
      const [lx, ly, lz] = leftForend;
      const lWrist: [number, number, number] = [lx - 0.055, ly - 0.042, lz + 0.088];
      const lElbow: [number, number, number] = [lx - 0.34, ly - 0.28, lz + 0.44];

      addLimbSegment(g, lElbow, lWrist, 0.056, 0.038, mats.sleeveFabric);
      addCuffRing(g, lElbow, lWrist, 0.85, 0.039);
      addLimbSegment(g, lWrist, [lx - 0.016, ly - 0.014, lz + 0.018], 0.035, 0.029, mats.gloveFabric);

      const lPalm = new THREE.Mesh(palmGeo, mats.gloveFabric);
      lPalm.scale.set(0.96, 0.78, 1.15);
      lPalm.position.set(lx - 0.012, ly - 0.016, lz + 0.005);
      g.add(lPalm);

      // Left thumb pressing along top-left rail of handguard
      const lThumb = new THREE.Mesh(thumbGeo, mats.gloveFabric);
      lThumb.position.set(lx - 0.028, ly + 0.016, lz - 0.016);
      lThumb.rotation.set(1.25, -0.35, 0.3);
      g.add(lThumb);
      if (mode === 'pistol') {
        lThumb.position.set(lx - 0.014, ly + 0.013, lz - 0.004);
        lThumb.rotation.set(1.34, 0.11, 0.06);
        lPalm.position.set(lx - 0.014, ly - 0.009, lz + 0.016);
        lPalm.scale.set(1.08, 0.96, 1.22);
        addLimbSegment(
          g,
          [lx - 0.016, ly + 0.01, lz - 0.008],
          [lx - 0.031, ly - 0.019, lz + 0.043],
          0.011,
          0.025,
          mats.gloveFabric
        );
      }
      if (mode === 'rifle') {
        // Padded glove, overlapping leather thumb joints and a wrist strap.
        lThumb.position.set(lx - 0.027, ly + 0.011, lz - 0.009);
        lThumb.rotation.set(1.26, 0.23, -0.12);
        lThumb.scale.set(1.28, 1.22, 1.28);
        const pad = new THREE.Mesh(palmGeo, mats.gloveFabric);
        pad.scale.set(0.84, 0.81, 1.52);
        pad.position.set(lx - 0.032, ly - 0.021, lz + 0.038);
        pad.rotation.set(0.38, -0.38, 0.12);
        g.add(pad);
        addLimbSegment(
          g,
          [lx - 0.028, ly + 0.01, lz - 0.009],
          [lx - 0.041, ly - 0.015, lz + 0.04],
          0.012,
          0.021,
          mats.gloveFabric
        );
        addLimbSegment(
          g,
          [lx - 0.051, ly - 0.038, lz + 0.078],
          [lx - 0.042, ly - 0.029, lz + 0.059],
          0.036,
          0.034,
          mats.gunGrip
        );
        addLimbSegment(
          g,
          [lx - 0.05, ly - 0.037, lz + 0.076],
          [lx - 0.049, ly - 0.036, lz + 0.073],
          0.0366,
          0.0365,
          mats.gunGold
        );
      }

      // Four curled fingers cradling underside & right flank of forend
      for (let i = 0; i < 4; i++) {
        const finger = new THREE.Mesh(fingerGeo, mats.gloveFabric);
        finger.position.set(lx + 0.014, ly - 0.004, lz + 0.022 - i * 0.016);
        finger.rotation.set(0.15, 0.08, -0.58);
        g.add(finger);
      }
    }
  };

  const models: Record<HeldViewItem, THREE.Group> = {
    usps: new THREE.Group(),
    glock: new THREE.Group(),
    fiveseven: new THREE.Group(),
    deagle: new THREE.Group(),
    revolver: new THREE.Group(),
    mac10: new THREE.Group(),
    mp9: new THREE.Group(),
    nova: new THREE.Group(),
    xm1014: new THREE.Group(),
    p90: new THREE.Group(),
    famas: new THREE.Group(),
    m4a1s: new THREE.Group(),
    ak47: new THREE.Group(),
    aug: new THREE.Group(),
    negev: new THREE.Group(),
    ssg08: new THREE.Group(),
    awp: new THREE.Group(),
    scar20: new THREE.Group(),
    laser_cannon: new THREE.Group(),
    knife: new THREE.Group(),
    grenade_smoke: new THREE.Group(),
    grenade_flash: new THREE.Group(),
    grenade_molotov: new THREE.Group(),
    grenade_frag: new THREE.Group(),
  };

  // Shared unit primitives to avoid duplicating BufferGeometries across new viewmodels
  const unitBox = track(new THREE.BoxGeometry(1, 1, 1));
  const unitCyl = track(new THREE.CylinderGeometry(1, 1, 1, 10));
  const addUBox = (
    target: THREE.Group,
    sx: number,
    sy: number,
    sz: number,
    px: number,
    py: number,
    pz: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(unitBox, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(px, py, pz);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    target.add(m);
    return m;
  };
  const addUCyl = (
    target: THREE.Group,
    r: number,
    len: number,
    px: number,
    py: number,
    pz: number,
    mat: THREE.Material,
    rx = Math.PI / 2,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(unitCyl, mat);
    m.scale.set(r, len, r);
    m.position.set(px, py, pz);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    target.add(m);
    return m;
  };

  // Exact muzzle positions inside each weapon's local coordinates (transformed to pivot space later!)
  const muzzleLocalPos: Partial<Record<HeldViewItem, THREE.Vector3>> = {};

  // Helper to add crisp glowing tritium iron sights
  const addIronSights = (g: THREE.Group, yTop: number, zRear: number, zFront: number, width = 0.014) => {
    const postGeo = track(new THREE.BoxGeometry(0.005, 0.011, 0.008));
    const dotGeo = track(new THREE.BoxGeometry(0.0036, 0.0036, 0.003));
    const lRear = new THREE.Mesh(postGeo, mats.gunDarkSteel);
    lRear.position.set(-width, yTop + 0.005, zRear);
    const rRear = new THREE.Mesh(postGeo, mats.gunDarkSteel);
    rRear.position.set(width, yTop + 0.005, zRear);
    const lDot = new THREE.Mesh(dotGeo, mats.gunHolo);
    lDot.position.set(-width, yTop + 0.006, zRear + 0.004);
    const rDot = new THREE.Mesh(dotGeo, mats.gunHolo);
    rDot.position.set(width, yTop + 0.006, zRear + 0.004);
    const fPost = new THREE.Mesh(postGeo, mats.gunDarkSteel);
    fPost.position.set(0, yTop + 0.006, zFront);
    const fDot = new THREE.Mesh(dotGeo, mats.gunGold);
    fDot.position.set(0, yTop + 0.008, zFront + 0.004);
    g.add(lRear, rRear, lDot, rDot, fPost, fDot);
  };

  // Helper to add a sculpted trigger guard + trigger
  const addTriggerAssembly = (g: THREE.Group, yBase: number, zCenter: number) => {
    const bot = new THREE.Mesh(track(new THREE.BoxGeometry(0.014, 0.007, 0.052)), mats.gunDarkSteel);
    bot.position.set(0, yBase - 0.032, zCenter);
    const front = new THREE.Mesh(track(new THREE.BoxGeometry(0.014, 0.034, 0.007)), mats.gunDarkSteel);
    front.position.set(0, yBase - 0.016, zCenter - 0.024);
    const trig = new THREE.Mesh(track(new THREE.BoxGeometry(0.006, 0.022, 0.007)), mats.gunChrome);
    trig.position.set(0, yBase - 0.014, zCenter + 0.003);
    trig.rotation.x = 0.25;
    g.add(bot, front, trig);
  };

  // ==================== 1. USP-S Tactical Silenced Pistol ====================
  {
    const g = models.usps;
    const slide = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.04, 0.235)), mats.gunMetal);
    slide.position.set(0, 0.022, -0.052);
    const slideTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.009, 0.232)), mats.gunDarkSteel);
    slideTop.position.set(0, 0.044, -0.052);
    const ejectPort = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.016, 0.048)), mats.gunChrome);
    ejectPort.position.set(0.001, 0.028, -0.045);

    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(0.033, 0.024, 0.21)), mats.gunGrip);
    frame.position.set(0, -0.008, -0.044);
    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.031, 0.115, 0.052)), mats.gunGrip);
    grip.position.set(0, -0.072, 0.028);
    grip.rotation.x = 0.23;
    const magPlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.014, 0.056)), mats.gunGold);
    magPlate.position.set(0, -0.128, 0.042);
    magPlate.rotation.x = 0.23;

    // Sleek matte suppressor with brass collar
    const supCollar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.017, 0.017, 0.018, 12)), mats.gunGold);
    supCollar.rotation.x = Math.PI / 2;
    supCollar.position.set(0, 0.02, -0.175);
    const suppressor = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.016, 0.185, 14)), mats.gunDarkSteel);
    suppressor.rotation.x = Math.PI / 2;
    suppressor.position.set(0, 0.02, -0.275);

    addIronSights(g, 0.048, 0.054, -0.155, 0.011);
    addTriggerAssembly(g, -0.012, -0.024);
    g.add(slide, slideTop, ejectPort, frame, grip, magPlate, supCollar, suppressor);
    addAviatorHands(g, [0, -0.068, 0.026], [-0.018, -0.078, 0.015], 'pistol');

    g.position.set(0.21, -0.185, -0.44);
    g.rotation.set(0.02, 0.06, -0.015);
    muzzleLocalPos.usps = new THREE.Vector3(0, 0.02, -0.375);
  }

  // ==================== 2. Glock-18 Tactical Pistol ====================
  {
    const g = models.glock;
    const slide = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.038, 0.235)), mats.gunDarkSteel);
    slide.position.set(0, 0.022, -0.055);
    const eject = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.015, 0.046)), mats.gunChrome);
    eject.position.set(0.001, 0.028, -0.048);
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(0.033, 0.022, 0.22)), mats.gunOlive);
    frame.position.set(0, -0.007, -0.048);
    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.031, 0.118, 0.054)), mats.gunGrip);
    grip.position.set(0, -0.072, 0.026);
    grip.rotation.x = 0.24;
    const extMag = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.038, 0.042)), mats.gunMetal);
    extMag.position.set(0, -0.142, 0.044);
    extMag.rotation.x = 0.24;
    const barrelTip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.01, 0.03, 10)), mats.gunChrome);
    barrelTip.rotation.x = Math.PI / 2;
    barrelTip.position.set(0, 0.022, -0.182);

    addIronSights(g, 0.042, 0.05, -0.16, 0.011);
    addTriggerAssembly(g, -0.012, -0.024);
    g.add(slide, eject, frame, grip, extMag, barrelTip);
    addAviatorHands(g, [0, -0.068, 0.026], [-0.018, -0.078, 0.015], 'pistol');

    g.position.set(0.21, -0.185, -0.44);
    g.rotation.set(0.02, 0.06, -0.015);
    muzzleLocalPos.glock = new THREE.Vector3(0, 0.022, -0.205);
  }

  // ==================== 3. Desert Eagle .50 AE Heavy Pistol ====================
  {
    const g = models.deagle;
    const barrel = new THREE.Mesh(track(new THREE.BoxGeometry(0.044, 0.048, 0.285)), mats.gunChrome);
    barrel.position.set(0, 0.026, -0.075);
    const topRib = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.012, 0.275)), mats.gunMetal);
    topRib.position.set(0, 0.053, -0.075);
    const goldInlay = new THREE.Mesh(track(new THREE.BoxGeometry(0.046, 0.008, 0.16)), mats.gunGold);
    goldInlay.position.set(0, 0.026, -0.11);
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(0.039, 0.028, 0.225)), mats.gunDarkSteel);
    frame.position.set(0, -0.01, -0.045);
    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.122, 0.06)), mats.gunWood);
    grip.position.set(0, -0.076, 0.034);
    grip.rotation.x = 0.25;
    const hammer = new THREE.Mesh(track(new THREE.BoxGeometry(0.014, 0.024, 0.022)), mats.gunGold);
    hammer.position.set(0, 0.026, 0.072);
    hammer.rotation.x = -0.35;

    addIronSights(g, 0.058, 0.052, -0.205, 0.013);
    addTriggerAssembly(g, -0.014, -0.024);
    g.add(barrel, topRib, goldInlay, frame, grip, hammer);
    addAviatorHands(g, [0, -0.072, 0.032], [-0.02, -0.082, 0.02], 'pistol');

    g.position.set(0.215, -0.19, -0.44);
    g.rotation.set(0.02, 0.06, -0.015);
    muzzleLocalPos.deagle = new THREE.Vector3(0, 0.026, -0.228);
  }

  // ==================== 4. MP9 High-ROF Compact SMG ====================
  {
    const g = models.mp9;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.048, 0.068, 0.34)), mats.gunDarkSteel);
    body.position.set(0, 0.014, -0.065);
    const upperRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.012, 0.31)), mats.gunMetal);
    upperRail.position.set(0, 0.052, -0.065);
    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 10)), mats.gunChrome);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.016, -0.27);
    const muzzleCollar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.016, 0.026, 10)), mats.gunGold);
    muzzleCollar.rotation.x = Math.PI / 2;
    muzzleCollar.position.set(0, 0.016, -0.32);

    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.11, 0.048)), mats.gunGrip);
    grip.position.set(0, -0.072, 0.025);
    grip.rotation.x = 0.2;
    const mag = new THREE.Mesh(track(new THREE.BoxGeometry(0.024, 0.185, 0.038)), mats.gunMetal);
    mag.position.set(0, -0.145, 0.038);
    mag.rotation.x = 0.2;
    const foregrip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.016, 0.095, 10)), mats.gunGrip);
    foregrip.position.set(0, -0.062, -0.18);
    foregrip.rotation.x = -0.14;

    addTriggerAssembly(g, -0.018, -0.022);
    g.add(body, upperRail, barrel, muzzleCollar, grip, mag, foregrip);
    addAviatorHands(g, [0, -0.068, 0.025], [0, -0.055, -0.178], 'rifle');

    g.position.set(0.22, -0.205, -0.44);
    g.rotation.set(0.015, 0.055, -0.01);
    muzzleLocalPos.mp9 = new THREE.Vector3(0, 0.016, -0.345);
  }

  // ==================== 5. Nova Pump-Action Shotgun ====================
  {
    const g = models.nova;
    const receiver = new THREE.Mesh(track(new THREE.BoxGeometry(0.054, 0.074, 0.28)), mats.gunDarkSteel);
    receiver.position.set(0, 0.008, -0.035);
    const boltPort = new THREE.Mesh(track(new THREE.BoxGeometry(0.056, 0.024, 0.075)), mats.gunChrome);
    boltPort.position.set(0.002, 0.018, -0.045);

    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.018, 0.54, 12)), mats.gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.032, -0.42);
    const tube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, 0.45, 10)), mats.gunDarkSteel);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.0, -0.38);
    const clampBand = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.056, 0.022)), mats.gunGold);
    clampBand.position.set(0, 0.016, -0.56);

    // Ribbed walnut pump forend
    const pump = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.027, 0.21, 12)), mats.gunWood);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, -0.002, -0.33);
    const stock = new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.088, 0.26)), mats.gunWood);
    stock.position.set(0, -0.042, 0.19);
    stock.rotation.x = -0.18;

    const frontBead = new THREE.Mesh(track(new THREE.SphereGeometry(0.006, 8, 6)), mats.gunGold);
    frontBead.position.set(0, 0.052, -0.665);

    addTriggerAssembly(g, -0.024, 0.02);
    g.add(receiver, boltPort, barrel, tube, clampBand, pump, stock, frontBead);
    addAviatorHands(g, [0, -0.045, 0.105], [0, -0.02, -0.33], 'rifle');

    g.position.set(0.22, -0.21, -0.44);
    g.rotation.set(0.015, 0.05, -0.01);
    muzzleLocalPos.nova = new THREE.Vector3(0, 0.032, -0.7);
  }

  // ==================== 6. P90 Bullpup 50-Round PDW ====================
  {
    const g = models.p90;
    const hull = new THREE.Mesh(track(new THREE.BoxGeometry(0.058, 0.105, 0.48)), mats.gunOlive);
    hull.position.set(0, -0.008, -0.035);
    const upper = new THREE.Mesh(track(new THREE.BoxGeometry(0.048, 0.034, 0.34)), mats.gunDarkSteel);
    upper.position.set(0, 0.058, -0.12);
    // Iconic horizontal top magazine with visible brass rounds band
    const topMag = new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.024, 0.28)), mats.gunMetal);
    topMag.position.set(0, 0.052, 0.06);
    const brassStrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.044, 0.01, 0.22)), mats.gunGold);
    brassStrip.position.set(0, 0.052, 0.06);
    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.014, 0.08, 10)), mats.gunChrome);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.018, -0.31);

    g.add(hull, upper, topMag, brassStrip, barrel);
    addAviatorHands(g, [0, -0.052, -0.035], [0, -0.05, -0.215], 'rifle');

    g.position.set(0.22, -0.21, -0.44);
    g.rotation.set(0.015, 0.055, -0.01);
    muzzleLocalPos.p90 = new THREE.Vector3(0, 0.018, -0.36);
  }

  // ==================== 7. M4A1-S Silenced Tactical Carbine ====================
  {
    const g = models.m4a1s;
    const upper = new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.056, 0.28)), mats.gunMetal);
    upper.position.set(0, 0.02, -0.055);
    const lower = new THREE.Mesh(track(new THREE.BoxGeometry(0.046, 0.04, 0.24)), mats.gunDarkSteel);
    lower.position.set(0, -0.02, -0.045);
    const picRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.01, 0.44)), mats.gunDarkSteel);
    picRail.position.set(0, 0.052, -0.14);

    // Ventilated quad-rail handguard
    const handguard = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.029, 0.28, 8)), mats.gunDarkSteel);
    handguard.rotation.x = Math.PI / 2;
    handguard.position.set(0, 0.016, -0.315);
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(track(new THREE.CylinderGeometry(0.031, 0.031, 0.012, 8)), mats.gunMetal);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 0.016, -0.22 - i * 0.062);
      g.add(band);
    }

    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.013, 0.14, 10)), mats.gunChrome);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.5);
    const suppressor = new THREE.Mesh(track(new THREE.CylinderGeometry(0.019, 0.019, 0.22, 14)), mats.gunDarkSteel);
    suppressor.rotation.x = Math.PI / 2;
    suppressor.position.set(0, 0.02, -0.66);
    const supRing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.021, 0.021, 0.014, 14)), mats.gunGold);
    supRing.rotation.x = Math.PI / 2;
    supRing.position.set(0, 0.02, -0.56);

    const stock = new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.095, 0.24)), mats.gunGrip);
    stock.position.set(0, -0.012, 0.2);
    const mag = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.145, 0.058)), mats.gunMetal);
    mag.position.set(0, -0.102, -0.115);
    mag.rotation.x = -0.14;
    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.105, 0.044)), mats.gunGrip);
    grip.position.set(0, -0.075, 0.032);
    grip.rotation.x = 0.26;

    // Holographic sight with glowing cyan lens
    const holoBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.016, 0.088)), mats.gunDarkSteel);
    holoBase.position.set(0, 0.064, -0.045);
    addTriggerAssembly(g, -0.03, -0.025);
    g.add(upper, lower, picRail, handguard, barrel, suppressor, supRing, stock, mag, grip, holoBase);
    addAviatorHands(g, [0, -0.072, 0.032], [0, -0.018, -0.305], 'rifle');

    g.position.set(0.22, -0.205, -0.43);
    g.rotation.set(0.015, 0.055, -0.01);
    muzzleLocalPos.m4a1s = new THREE.Vector3(0, 0.02, -0.78);
  }

  // ==================== 8. AK-47 Walnut & Brushed Steel Assault Rifle ====================
  {
    const g = models.ak47;
    const receiver = new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.068, 0.31)), mats.gunDarkSteel);
    receiver.position.set(0, 0.006, -0.055);
    const dustCover = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.026, 0.27, 10)), mats.gunMetal);
    dustCover.rotation.x = Math.PI / 2;
    dustCover.position.set(0, 0.038, -0.045);
    const boltHandle = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.012, 0.024)), mats.gunChrome);
    boltHandle.position.set(0.032, 0.022, -0.095);

    // Rich oiled walnut buttstock & two-piece handguard
    const stock = new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.092, 0.26)), mats.gunWood);
    stock.position.set(0, -0.032, 0.21);
    stock.rotation.x = -0.14;
    const lowerGuard = new THREE.Mesh(track(new THREE.BoxGeometry(0.048, 0.044, 0.22)), mats.gunWood);
    lowerGuard.position.set(0, -0.004, -0.315);
    const upperGuard = new THREE.Mesh(track(new THREE.CylinderGeometry(0.019, 0.019, 0.19, 10)), mats.gunWood);
    upperGuard.rotation.x = Math.PI / 2;
    upperGuard.position.set(0, 0.032, -0.31);
    const brassCollar = new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.052, 0.016)), mats.gunGold);
    brassCollar.position.set(0, 0.004, -0.42);

    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.013, 0.32, 10)), mats.gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.54);
    const gasTube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 8)), mats.gunDarkSteel);
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.036, -0.47);
    const frontSightBlock = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.052, 0.026)), mats.gunDarkSteel);
    frontSightBlock.position.set(0, 0.036, -0.64);
    const comp = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.014, 0.046, 10)), mats.gunGold);
    comp.rotation.x = Math.PI / 2;
    comp.position.set(0, 0.012, -0.71);

    // Iconic curved banana magazine
    const magUpper = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.1, 0.06)), mats.gunDarkSteel);
    magUpper.position.set(0, -0.072, -0.145);
    magUpper.rotation.x = 0.18;
    const magLower = new THREE.Mesh(track(new THREE.BoxGeometry(0.027, 0.105, 0.058)), mats.gunMetal);
    magLower.position.set(0, -0.155, -0.175);
    magLower.rotation.x = 0.44;

    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.105, 0.044)), mats.gunWood);
    grip.position.set(0, -0.072, 0.042);
    grip.rotation.x = 0.25;

    addIronSights(g, 0.056, -0.17, -0.64, 0.01);
    addTriggerAssembly(g, -0.028, -0.018);
    g.add(
      receiver,
      dustCover,
      boltHandle,
      stock,
      lowerGuard,
      upperGuard,
      brassCollar,
      barrel,
      gasTube,
      frontSightBlock,
      comp,
      magUpper,
      magLower,
      grip
    );
    addAviatorHands(g, [0, -0.068, 0.042], [0, -0.022, -0.31], 'rifle');

    g.position.set(0.22, -0.205, -0.43);
    g.rotation.set(0.015, 0.055, -0.01);
    muzzleLocalPos.ak47 = new THREE.Vector3(0, 0.012, -0.745);
  }

  // ==================== 9. Negev Belt-Fed Light Machine Gun ====================
  {
    const g = models.negev;
    const receiver = new THREE.Mesh(track(new THREE.BoxGeometry(0.076, 0.09, 0.38)), mats.gunDarkSteel);
    receiver.position.set(0, 0.012, -0.06);
    const feedTray = new THREE.Mesh(track(new THREE.BoxGeometry(0.082, 0.022, 0.22)), mats.gunMetal);
    feedTray.position.set(0, 0.062, -0.07);

    // 100-round olive ammo box + gleaming brass bullet belt
    const ammoBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.095, 0.13, 0.13)), mats.gunOlive);
    ammoBox.position.set(-0.026, -0.088, -0.14);
    for (let i = 0; i < 5; i++) {
      const bullet = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0055, 0.0055, 0.036, 6)), mats.gunGold);
      bullet.rotation.z = Math.PI / 2;
      bullet.position.set(-0.042, 0.008 + i * 0.01, -0.14 + (i - 2) * 0.016);
      g.add(bullet);
    }

    // Perforated barrel shroud + heavy barrel + muzzle brake
    const shroud = new THREE.Mesh(track(new THREE.CylinderGeometry(0.034, 0.036, 0.28, 10)), mats.gunMetal);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.016, -0.38);
    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.018, 0.34, 10)), mats.gunChrome);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.018, -0.58);
    const brake = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.02, 0.055, 10)), mats.gunGold);
    brake.rotation.x = Math.PI / 2;
    brake.position.set(0, 0.018, -0.75);

    const stock = new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.09, 0.22)), mats.gunGrip);
    stock.position.set(0, -0.014, 0.22);
    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.11, 0.048)), mats.gunGrip);
    grip.position.set(0, -0.075, 0.052);
    grip.rotation.x = 0.22;

    addIronSights(g, 0.074, 0.03, -0.5, 0.014);
    addTriggerAssembly(g, -0.032, -0.01);
    g.add(receiver, feedTray, ammoBox, shroud, barrel, brake, stock, grip);
    addAviatorHands(g, [0, -0.072, 0.052], [0, -0.025, -0.34], 'rifle');

    g.position.set(0.24, -0.225, -0.44);
    g.rotation.set(0.015, 0.055, -0.01);
    muzzleLocalPos.negev = new THREE.Vector3(0, 0.018, -0.79);
  }

  // ==================== 10. AWP Precision Bolt-Action Sniper Rifle ====================
  {
    const g = models.awp;
    const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(0.054, 0.072, 0.5)), mats.gunOlive);
    chassis.position.set(0, -0.002, -0.09);
    const stock = new THREE.Mesh(track(new THREE.BoxGeometry(0.044, 0.098, 0.26)), mats.gunOlive);
    stock.position.set(0, -0.022, 0.24);
    const cheekRest = new THREE.Mesh(track(new THREE.BoxGeometry(0.048, 0.028, 0.14)), mats.gunGrip);
    cheekRest.position.set(0, 0.032, 0.22);
    const action = new THREE.Mesh(track(new THREE.BoxGeometry(0.046, 0.038, 0.22)), mats.gunDarkSteel);
    action.position.set(0, 0.04, -0.055);
    const boltKnob = new THREE.Mesh(track(new THREE.SphereGeometry(0.013, 8, 8)), mats.gunGold);
    boltKnob.position.set(0.046, 0.032, 0.012);
    const boltStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0045, 0.0045, 0.032, 6)), mats.gunChrome);
    boltStem.rotation.z = Math.PI / 2;
    boltStem.position.set(0.03, 0.035, 0.012);

    // Fluted heavy sniper barrel + dual-port muzzle brake
    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.018, 0.62, 12)), mats.gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.034, -0.58);
    const muzzleBrake = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.028, 0.068)), mats.gunDarkSteel);
    muzzleBrake.position.set(0, 0.034, -0.9);
    const muzzleGold = new THREE.Mesh(track(new THREE.CylinderGeometry(0.019, 0.019, 0.014, 10)), mats.gunGold);
    muzzleGold.rotation.x = Math.PI / 2;
    muzzleGold.position.set(0, 0.034, -0.86);

    // Windpost brass-trimmed optical telescopic scope with teal glass lenses
    const mountA = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.038, 0.022)), mats.gunGold);
    mountA.position.set(0, 0.072, -0.01);
    const mountB = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.038, 0.022)), mats.gunGold);
    mountB.position.set(0, 0.072, -0.145);
    const scopeTube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 14)), mats.gunDarkSteel);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.096, -0.08);
    const scopeObj = new THREE.Mesh(track(new THREE.CylinderGeometry(0.031, 0.022, 0.088, 14)), mats.gunMetal);
    scopeObj.rotation.x = Math.PI / 2;
    scopeObj.position.set(0, 0.096, -0.22);
    const scopeObjRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.031, 0.004, 6, 16)), mats.gunGold);
    scopeObjRing.position.set(0, 0.096, -0.262);
    const scopeEye = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.021, 0.06, 14)), mats.gunMetal);
    scopeEye.rotation.x = Math.PI / 2;
    scopeEye.position.set(0, 0.096, 0.06);
    const scopeEyeLens = new THREE.Mesh(track(new THREE.CircleGeometry(0.022, 14)), mats.scopeLens);
    scopeEyeLens.position.set(0, 0.096, 0.091);

    const mag = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.078, 0.072)), mats.gunDarkSteel);
    mag.position.set(0, -0.065, -0.105);
    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.105, 0.048)), mats.gunGrip);
    grip.position.set(0, -0.068, 0.065);
    grip.rotation.x = 0.25;

    addTriggerAssembly(g, -0.028, 0.008);
    g.add(
      chassis,
      stock,
      cheekRest,
      action,
      boltKnob,
      boltStem,
      barrel,
      muzzleBrake,
      muzzleGold,
      mountA,
      mountB,
      scopeTube,
      scopeObj,
      scopeObjRing,
      scopeEye,
      scopeEyeLens,
      mag,
      grip
    );
    addAviatorHands(g, [0, -0.064, 0.065], [0, -0.026, -0.295], 'rifle');

    g.position.set(0.22, -0.21, -0.43);
    g.rotation.set(0.015, 0.055, -0.01);
    muzzleLocalPos.awp = new THREE.Vector3(0, 0.034, -0.95);
  }

  // ==================== 11. Tactical M9 Bayonet Knife (Detailed Bowie Blade + Animated Two-Handed Stance) ====================
  const knifeBladeRig = new THREE.Group();
  const knifeLeftGuard = new THREE.Group();
  {
    const g = models.knife;

    // Right hand + M9 Bayonet sub-rig (pivots realistically for light slash, heavy stab, draw & spin inspect)
    const bladeMain = new THREE.Mesh(track(new THREE.BoxGeometry(0.0055, 0.038, 0.22)), mats.gunChrome);
    bladeMain.position.set(0, 0.003, -0.135);
    // Razor lower cutting edge bevel
    const bladeEdge = new THREE.Mesh(track(new THREE.BoxGeometry(0.0028, 0.009, 0.215)), mats.gunGold);
    bladeEdge.position.set(0, -0.017, -0.135);
    // Blood groove fuller
    const fuller = new THREE.Mesh(track(new THREE.BoxGeometry(0.0072, 0.01, 0.15)), mats.gunDarkSteel);
    fuller.position.set(0, 0.009, -0.12);
    // Dorsal sawtooth serrations along M9 spine
    const toothGeo = track(new THREE.BoxGeometry(0.006, 0.006, 0.011));
    for (let tIdx = 0; tIdx < 6; tIdx++) {
      const tooth = new THREE.Mesh(toothGeo, mats.gunDarkSteel);
      tooth.position.set(0, 0.024, -0.06 - tIdx * 0.02);
      knifeBladeRig.add(tooth);
    }
    // Sculpted Bowie clip-point tip
    const bladeTip = new THREE.Mesh(track(new THREE.ConeGeometry(0.024, 0.078, 4)), mats.gunChrome);
    bladeTip.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    bladeTip.scale.set(0.24, 1, 1);
    bladeTip.position.set(0, 0.003, -0.282);
    // Brass crossguard + tactical bayonet barrel ring
    const guard = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.078, 0.014)), mats.gunGold);
    guard.position.set(0, 0.002, -0.022);
    const barrelRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.014, 0.0036, 6, 14)), mats.gunDarkSteel);
    barrelRing.position.set(0, 0.044, -0.022);
    // Ribbed tactical grip + brass bolster & pommel
    const handle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.017, 0.0195, 0.128, 12)), mats.gunWood);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0, 0.048);
    for (let r = 0; r < 4; r++) {
      const rib = new THREE.Mesh(track(new THREE.TorusGeometry(0.019, 0.0028, 6, 12)), mats.gunGrip);
      rib.position.set(0, 0, 0.01 + r * 0.026);
      knifeBladeRig.add(rib);
    }
    const pommel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.021, 0.021, 0.02, 12)), mats.gunGold);
    pommel.rotation.x = Math.PI / 2;
    pommel.position.set(0, 0, 0.118);

    knifeBladeRig.add(bladeMain, bladeEdge, fuller, bladeTip, guard, barrelRing, handle, pommel);
    addAviatorHands(knifeBladeRig, [0.004, -0.012, 0.05], undefined, 'melee');
    knifeBladeRig.position.set(0.22, -0.19, -0.37);
    knifeBladeRig.rotation.set(0.1, 0.28, -0.14);

    // Left counter-balance combat guard hand (pulls back / extends authentically during knife strikes!)
    const lgElbow: [number, number, number] = [-0.46, -0.44, 0.18];
    const lgWrist: [number, number, number] = [-0.24, -0.24, -0.22];
    addLimbSegment(knifeLeftGuard, lgElbow, lgWrist, 0.054, 0.037, mats.sleeveFabric);
    addCuffRing(knifeLeftGuard, lgElbow, lgWrist, 0.85, 0.038);
    addLimbSegment(knifeLeftGuard, lgWrist, [-0.19, -0.2, -0.31], 0.034, 0.028, mats.gloveFabric);
    const lgPalm = new THREE.Mesh(palmGeo, mats.gloveFabric);
    lgPalm.scale.set(0.88, 1.04, 1.1);
    lgPalm.position.set(-0.185, -0.195, -0.325);
    const lgThumb = new THREE.Mesh(thumbGeo, mats.gloveFabric);
    lgThumb.position.set(-0.158, -0.168, -0.34);
    lgThumb.rotation.set(0.95, -0.3, 0.45);
    knifeLeftGuard.add(lgPalm, lgThumb);
    for (let fi = 0; fi < 4; fi++) {
      const f = new THREE.Mesh(fingerGeo, mats.gloveFabric);
      f.position.set(-0.185 + fi * 0.004, -0.178 - fi * 0.014, -0.365 + fi * 0.005);
      f.rotation.set(1.2, -0.2, 0.18);
      knifeLeftGuard.add(f);
    }

    g.add(knifeBladeRig, knifeLeftGuard);
  }

  // ==================== Tactical Grenades in Hand ====================
  const buildCanister = (g: THREE.Group, bodyMat: THREE.Material, stripeHex: number) => {
    const can = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.036, 0.132, 16)), bodyMat);
    const topBevel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.036, 0.022, 14)), mats.gunMetal);
    topBevel.position.y = 0.077;
    const fuse = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.016, 0.026, 10)), mats.gunDarkSteel);
    fuse.position.y = 0.098;
    const spoon = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.096, 0.014)), mats.gunChrome);
    spoon.position.set(0.04, 0.025, 0);
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.015, 0.0032, 6, 14)), mats.gunGold);
    ring.position.set(-0.026, 0.09, 0);
    const stripeMat = trackMat(
      new THREE.MeshStandardMaterial({ color: stripeHex, roughness: 0.45, metalness: 0.15 })
    );
    const stripe = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0372, 0.0372, 0.022, 16)), stripeMat);
    stripe.position.y = 0.014;

    g.add(can, topBevel, fuse, spoon, ring, stripe);
    addAviatorHands(g, [0.012, -0.026, 0.02], undefined, 'grenade');
    g.position.set(0.21, -0.205, -0.39);
    g.rotation.set(0.14, 0.12, -0.16);
  };

  buildCanister(models.grenade_smoke, mats.smokeCanMat, 0x2ef2a8);
  buildCanister(models.grenade_flash, mats.flashCanMat, 0x38bdf8);

  // Molotov Glass Bottle + Lit Wick Rag
  {
    const g = models.grenade_molotov;
    const bottle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.039, 0.135, 16)), mats.molotovGlassMat);
    const shoulder = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.036, 0.044, 14)), mats.molotovGlassMat);
    shoulder.position.y = 0.088;
    const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.015, 0.042, 12)), mats.molotovGlassMat);
    neck.position.y = 0.126;
    const rag = new THREE.Mesh(track(new THREE.ConeGeometry(0.024, 0.082, 8)), mats.molotovClothMat);
    rag.position.set(0, 0.18, 0);
    rag.rotation.z = -0.22;

    g.add(bottle, shoulder, neck, rag);
    addAviatorHands(g, [0.012, -0.028, 0.02], undefined, 'grenade');
    g.position.set(0.21, -0.215, -0.4);
    g.rotation.set(0.12, 0.12, -0.14);
  }

  // HE Frag Grenade (Sculpted Segmented Oval Shell + Striker Spoon + Brass Safety Pin)
  {
    const g = models.grenade_frag;
    const shell = new THREE.Mesh(track(new THREE.SphereGeometry(0.046, 14, 12)), mats.fragCanMat);
    shell.scale.set(0.95, 1.18, 0.95);
    const bandMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.4, metalness: 0.2 })
    );
    const warnBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.044, 0.0045, 6, 16)), bandMat);
    warnBand.rotation.x = Math.PI / 2;
    warnBand.position.y = 0.024;
    for (const ry of [-0.024, 0, 0.01]) {
      const rib = new THREE.Mesh(
        track(new THREE.TorusGeometry(ry === 0 ? 0.045 : 0.041, 0.0034, 6, 14)),
        mats.gunDarkSteel
      );
      rib.rotation.x = Math.PI / 2;
      rib.position.y = ry;
      g.add(rib);
    }
    const fuseNeck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.021, 0.032, 10)), mats.gunDarkSteel);
    fuseNeck.position.y = 0.062;
    const fuseCap = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.014, 0.022)), mats.gunMetal);
    fuseCap.position.set(0.005, 0.08, 0);
    const spoon = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.095, 0.015)), mats.gunOlive);
    spoon.position.set(0.043, 0.022, 0);
    spoon.rotation.z = -0.14;
    const pinRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.015, 0.0032, 6, 14)), mats.gunGold);
    pinRing.position.set(-0.024, 0.075, 0);

    g.add(shell, warnBand, fuseNeck, fuseCap, spoon, pinRing);
    addAviatorHands(g, [0.012, -0.026, 0.02], undefined, 'grenade');
    g.position.set(0.21, -0.205, -0.39);
    g.rotation.set(0.14, 0.14, -0.16);
  }

  // ==================== 12. Nuclear Orbital Laser Cannon (MK-Ω Superweapon) ====================
  {
    const g = models.laser_cannon;
    // Heavy main dark-steel housing
    const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(0.086, 0.105, 0.46)), mats.gunDarkSteel);
    chassis.position.set(0, 0.012, -0.16);
    const topShroud = new THREE.Mesh(track(new THREE.BoxGeometry(0.068, 0.028, 0.42)), mats.gunMetal);
    topShroud.position.set(0, 0.074, -0.17);
    const rearStock = new THREE.Mesh(track(new THREE.BoxGeometry(0.064, 0.098, 0.2)), mats.gunMetal);
    rearStock.position.set(0, -0.01, 0.15);

    // Glowing nuclear plasma core drum (single-shot high-energy cell)
    const coreDrum = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.036, 0.16, 14)), mats.laserCoreMat);
    coreDrum.rotation.x = Math.PI / 2;
    coreDrum.position.set(0, 0.018, -0.19);
    const coreCageA = new THREE.Mesh(track(new THREE.TorusGeometry(0.044, 0.006, 6, 16)), mats.gunGold);
    coreCageA.position.set(0, 0.018, -0.13);
    const coreCageB = new THREE.Mesh(track(new THREE.TorusGeometry(0.044, 0.006, 6, 16)), mats.gunGold);
    coreCageB.position.set(0, 0.018, -0.25);

    // Twin parallel accelerator rails + glowing plasma conduit
    const railL = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.036, 0.44)), mats.gunMetal);
    railL.position.set(-0.034, 0.024, -0.56);
    const railR = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.036, 0.44)), mats.gunMetal);
    railR.position.set(0.034, 0.024, -0.56);
    const railBot = new THREE.Mesh(track(new THREE.BoxGeometry(0.056, 0.022, 0.36)), mats.gunDarkSteel);
    railBot.position.set(0, -0.026, -0.52);
    const plasmaConduit = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 10)), mats.laserCoreMat);
    plasmaConduit.rotation.x = Math.PI / 2;
    plasmaConduit.position.set(0, 0.024, -0.55);

    // Brass radiator heat-sink fins along accelerator
    const finGeo = track(new THREE.BoxGeometry(0.098, 0.012, 0.018));
    for (let i = 0; i < 5; i++) {
      const fin = new THREE.Mesh(finGeo, mats.gunGold);
      fin.position.set(0, 0.024, -0.4 - i * 0.078);
      g.add(fin);
    }

    // Forward emitter muzzle ring
    const emitterRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.04, 0.008, 8, 16)), mats.gunChrome);
    emitterRing.position.set(0, 0.024, -0.785);
    const emitterCore = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.028, 0.03, 12)), mats.laserCoreMat);
    emitterCore.rotation.x = Math.PI / 2;
    emitterCore.position.set(0, 0.024, -0.78);

    // Grip + trigger
    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.12, 0.052)), mats.gunGrip);
    grip.position.set(0, -0.088, 0.02);
    grip.rotation.x = 0.24;
    addTriggerAssembly(g, -0.04, -0.03);

    g.add(
      chassis,
      topShroud,
      rearStock,
      coreDrum,
      coreCageA,
      coreCageB,
      railL,
      railR,
      railBot,
      plasmaConduit,
      emitterRing,
      emitterCore,
      grip
    );
    addAviatorHands(g, [0.004, -0.095, 0.02], [-0.015, -0.048, -0.42], 'rifle');
    g.position.set(0.245, -0.235, -0.43);
    g.rotation.set(0.02, 0.04, 0);
    muzzleLocalPos.laser_cannon = new THREE.Vector3(0, 0.024, -0.82);
  }

  // ==================== 13. Five-SeveN (Armor-Piercing Tactical Pistol) ====================
  {
    const g = models.fiveseven;
    addUBox(g, 0.036, 0.04, 0.255, 0, 0.026, -0.055, mats.gunDarkSteel);
    addUBox(g, 0.038, 0.012, 0.22, 0, 0.045, -0.055, mats.gunChrome);
    addUBox(g, 0.034, 0.028, 0.23, 0, -0.002, -0.048, mats.gunMetal);
    addUBox(g, 0.032, 0.118, 0.054, 0, -0.068, 0.036, mats.gunGrip, 0.23);
    addUBox(g, 0.028, 0.016, 0.052, 0, -0.128, 0.05, mats.gunGold, 0.23);
    addUCyl(g, 0.009, 0.06, 0, 0.026, -0.195, mats.gunChrome);
    addIronSights(g, 0.052, 0.055, -0.168, 0.01);
    addTriggerAssembly(g, -0.028, -0.018);
    addAviatorHands(g, [0.004, -0.068, 0.04], [-.019,-.081,.024], 'pistol');
    g.position.set(0.22, -0.225, -0.42);
    g.rotation.set(0.02, 0.05, 0);
    muzzleLocalPos.fiveseven = new THREE.Vector3(0, 0.026, -0.23);
  }

  // ==================== 14. R8 Revolver (Heavy Hand Cannon) ====================
  {
    const g = models.revolver;
    // Frame + ventilated heavy top rib barrel
    addUBox(g, 0.034, 0.052, 0.15, 0, 0.01, -0.01, mats.gunDarkSteel);
    addUBox(g, 0.028, 0.044, 0.21, 0, 0.026, -0.185, mats.gunChrome);
    addUBox(g, 0.032, 0.014, 0.19, 0, 0.05, -0.178, mats.gunDarkSteel);
    addUCyl(g, 0.011, 0.22, 0, 0.03, -0.195, mats.gunMetal);
    // Iconic 6-chamber revolving cylinder drum + brass flutes
    addUCyl(g, 0.027, 0.068, 0, 0.018, -0.042, mats.gunChrome);
    addUCyl(g, 0.0285, 0.012, 0, 0.018, -0.042, mats.gunGold);
    // Sculpted wooden revolver grip
    addUBox(g, 0.032, 0.125, 0.052, 0, -0.062, 0.062, mats.gunWood, 0.34);
    addUBox(g, 0.036, 0.018, 0.056, 0, -0.12, 0.084, mats.gunGold, 0.34);
    // Exposed hammer spur
    addUBox(g, 0.012, 0.022, 0.024, 0, 0.042, 0.058, mats.gunChrome, -0.45);
    addIronSights(g, 0.057, 0.035, -0.275, 0.009);
    addTriggerAssembly(g, -0.017, -0.01);
    addAviatorHands(g, [0.004, -0.066, 0.064], [-.018,-.083,.047], 'pistol');
    g.position.set(0.225, -0.22, -0.43);
    g.rotation.set(0.02, 0.048, 0);
    muzzleLocalPos.revolver = new THREE.Vector3(0, 0.03, -0.31);
  }

  // ==================== 15. MAC-10 (Ultra-Compact High-RPM SMG) ====================
  {
    const g = models.mac10;
    addUBox(g, 0.056, 0.072, 0.27, 0, 0.02, -0.06, mats.gunDarkSteel);
    addUBox(g, 0.046, 0.016, 0.24, 0, 0.06, -0.06, mats.gunMetal);
    // Retractable wire stock struts
    addUCyl(g, 0.005, 0.16, -0.022, 0.018, 0.135, mats.gunChrome);
    addUCyl(g, 0.005, 0.16, 0.022, 0.018, 0.135, mats.gunChrome);
    addUBox(g, 0.052, 0.058, 0.016, 0, 0.012, 0.215, mats.gunDarkSteel);
    // Stubby threaded barrel + front strap loop
    addUCyl(g, 0.014, 0.095, 0, 0.022, -0.23, mats.gunMetal);
    addUCyl(g, 0.017, 0.022, 0, 0.022, -0.272, mats.gunGold);
    // Integrated grip + long 30-round vertical stick mag
    addUBox(g, 0.034, 0.115, 0.046, 0, -0.064, 0.01, mats.gunGrip, 0.08);
    addUBox(g, 0.026, 0.175, 0.036, 0, -0.145, 0.018, mats.gunDarkSteel, 0.08);
    addIronSights(g, 0.068, 0.055, -0.17, 0.012);
    addTriggerAssembly(g, -0.028, -0.042);
    addAviatorHands(g, [0.004, -0.064, 0.012], [-0.012, -0.024, -0.17], 'rifle');
    g.position.set(0.21, -0.215, -0.4);
    g.rotation.set(0.02, 0.05, 0);
    muzzleLocalPos.mac10 = new THREE.Vector3(0, 0.022, -0.29);
  }

  // ==================== 16. XM1014 (Auto Tactical Shotgun) ====================
  {
    const g = models.xm1014;
    addUBox(g, 0.058, 0.072, 0.34, 0, 0.018, -0.04, mats.gunDarkSteel);
    addUBox(g, 0.046, 0.016, 0.3, 0, 0.058, -0.05, mats.gunMetal);
    // Collapsible tactical stock
    addUBox(g, 0.044, 0.086, 0.24, 0, -0.008, 0.24, mats.gunGrip);
    addUBox(g, 0.048, 0.095, 0.022, 0, -0.008, 0.36, mats.gunDarkSteel);
    // Heavy barrel + underbarrel tubular magazine + ribbed forend
    addUCyl(g, 0.017, 0.56, 0, 0.032, -0.46, mats.gunDarkSteel);
    addUCyl(g, 0.015, 0.5, 0, 0.0, -0.43, mats.gunMetal);
    addUBox(g, 0.056, 0.048, 0.23, 0, -0.004, -0.34, mats.gunOlive);
    addUBox(g, 0.034, 0.11, 0.048, 0, -0.068, 0.085, mats.gunGrip, 0.26);
    addIronSights(g, 0.066, 0.08, -0.68, 0.012);
    addTriggerAssembly(g, -0.03, 0.025);
    addAviatorHands(g, [0.004, -0.068, 0.085], [-0.012, -0.034, -0.34], 'rifle');
    g.position.set(0.225, -0.215, -0.42);
    g.rotation.set(0.015, 0.048, 0);
    muzzleLocalPos.xm1014 = new THREE.Vector3(0, 0.032, -0.75);
  }

  // ==================== 17. FAMAS F1 (Iconic Bullpup Carry-Handle Rifle) ====================
  {
    const g = models.famas;
    // Compact bullpup receiver & rear stock/mag
    addUBox(g, 0.056, 0.082, 0.52, 0, 0.01, 0.02, mats.gunDarkSteel);
    addUBox(g, 0.058, 0.068, 0.18, 0, 0.005, 0.24, mats.gunGrip);
    // Iconic elevated FAMAS carry handle bridge
    addUBox(g, 0.036, 0.024, 0.36, 0, 0.092, -0.04, mats.gunDarkSteel);
    addUBox(g, 0.034, 0.052, 0.036, 0, 0.065, -0.2, mats.gunMetal);
    addUBox(g, 0.034, 0.052, 0.036, 0, 0.065, 0.12, mats.gunMetal);
    // Rear bullpup magazine behind pistol grip
    addUBox(g, 0.028, 0.145, 0.062, 0, -0.075, 0.155, mats.gunMetal, 0.06);
    // Forward grip + trigger guard
    addUBox(g, 0.034, 0.105, 0.046, 0, -0.066, -0.055, mats.gunGrip, 0.2);
    addUCyl(g, 0.012, 0.28, 0, 0.022, -0.36, mats.gunMetal);
    addUCyl(g, 0.015, 0.045, 0, 0.022, -0.5, mats.gunDarkSteel);
    addIronSights(g, 0.105, 0.1, -0.19, 0.011);
    addTriggerAssembly(g, -0.032, -0.105);
    addAviatorHands(g, [0.004, -0.066, -0.055], [0, -0.029, -0.213], 'rifle');
    g.position.set(0.22, -0.22, -0.41);
    g.rotation.set(0.015, 0.048, 0);
    muzzleLocalPos.famas = new THREE.Vector3(0, 0.022, -0.53);
  }

  // ==================== 18. AUG A3 (Bullpup Tactical Scoped Rifle) ====================
  {
    const g = models.aug;
    // Signature olive-green bullpup polymer chassis
    addUBox(g, 0.058, 0.088, 0.56, 0, 0.005, 0.04, mats.gunOlive);
    addUBox(g, 0.048, 0.048, 0.34, 0, 0.048, -0.06, mats.gunDarkSteel);
    // Rear translucent-amber bullpup magazine
    addUBox(g, 0.028, 0.148, 0.066, 0, -0.078, 0.18, mats.gunWood, 0.12);
    // Signature folding vertical foregrip
    addUBox(g, 0.034, 0.105, 0.046, 0, -0.068, -0.045, mats.gunOlive, 0.18);
    addUCyl(g, 0.014, 0.108, 0, -0.072, -0.275, mats.gunDarkSteel, 0.14);
    // Barrel + flash hider
    addUCyl(g, 0.012, 0.34, 0, 0.032, -0.38, mats.gunDarkSteel);
    addUCyl(g, 0.016, 0.05, 0, 0.032, -0.56, mats.gunChrome);
    // Integrated ACOG tactical optic scope
    addUBox(g, 0.024, 0.028, 0.16, 0, 0.078, -0.07, mats.gunDarkSteel);
    addUCyl(g, 0.022, 0.19, 0, 0.104, -0.07, mats.gunDarkSteel);
    addUCyl(g, 0.026, 0.034, 0, 0.104, -0.16, mats.gunGold);
    addUCyl(g, 0.021, 0.008, 0, 0.104, 0.026, mats.scopeLens);
    addTriggerAssembly(g, -0.034, -0.095);
    addAviatorHands(g, [0.004, -0.068, -0.045], [0, -0.063, -0.275], 'rifle');
    g.position.set(0.22, -0.22, -0.41);
    g.rotation.set(0.015, 0.048, 0);
    muzzleLocalPos.aug = new THREE.Vector3(0, 0.032, -0.59);
  }

  // ==================== 19. SSG 08 (Lightweight Scout Bolt-Action Sniper) ====================
  {
    const g = models.ssg08;
    // Sleek steel-grey scout chassis
    addUBox(g, 0.048, 0.064, 0.44, 0, 0.004, -0.1, mats.gunMetal);
    addUBox(g, 0.042, 0.088, 0.28, 0, -0.01, 0.24, mats.gunMetal);
    addUBox(g, 0.046, 0.028, 0.16, 0, 0.04, 0.22, mats.gunGrip);
    // Thin free-floating long precision barrel + bolt handle
    addUCyl(g, 0.012, 0.62, 0, 0.03, -0.56, mats.gunDarkSteel);
    addUCyl(g, 0.016, 0.04, 0, 0.03, -0.87, mats.gunChrome);
    addUCyl(g, 0.012, 0.018, 0.042, 0.034, 0.025, mats.gunChrome, 0, 0, Math.PI / 2);
    // High-clarity sniper scope
    addUBox(g, 0.02, 0.032, 0.022, 0, 0.062, -0.04, mats.gunDarkSteel);
    addUBox(g, 0.02, 0.032, 0.022, 0, 0.062, -0.18, mats.gunDarkSteel);
    addUCyl(g, 0.02, 0.34, 0, 0.092, -0.11, mats.gunDarkSteel);
    addUCyl(g, 0.028, 0.065, 0, 0.092, -0.28, mats.gunDarkSteel);
    addUCyl(g, 0.029, 0.012, 0, 0.092, -0.31, mats.gunGold);
    addUCyl(g, 0.02, 0.008, 0, 0.092, 0.062, mats.scopeLens);
    addUBox(g, 0.028, 0.062, 0.066, 0, -0.046, -0.1, mats.gunDarkSteel);
    addUBox(g, 0.032, 0.105, 0.046, 0, -0.068, 0.06, mats.gunGrip, 0.24);
    addTriggerAssembly(g, -0.028, 0.005);
    addAviatorHands(g, [0, -0.066, 0.06], [0, -0.026, -0.28], 'rifle');
    g.position.set(0.215, -0.21, -0.42);
    g.rotation.set(0.015, 0.052, -0.01);
    muzzleLocalPos.ssg08 = new THREE.Vector3(0, 0.03, -0.9);
  }

  // ==================== 20. SCAR-20 (Precision Semi-Auto DMR Sniper) ====================
  {
    const g = models.scar20;
    // Iconic tan/sand SCAR upper + monolithic rail + heavy cheek stock
    addUBox(g, 0.062, 0.08, 0.52, 0, 0.018, -0.14, mats.gunWood);
    addUBox(g, 0.048, 0.016, 0.48, 0, 0.062, -0.14, mats.gunDarkSteel);
    addUBox(g, 0.052, 0.096, 0.25, 0, -0.004, 0.23, mats.gunWood);
    addUBox(g, 0.056, 0.032, 0.16, 0, 0.048, 0.21, mats.gunGrip);
    // Heavy precision barrel + twin muzzle brake
    addUCyl(g, 0.014, 0.46, 0, 0.026, -0.6, mats.gunDarkSteel);
    addUBox(g, 0.028, 0.028, 0.065, 0, 0.026, -0.84, mats.gunChrome);
    // Large 20-round 7.62 box magazine
    addUBox(g, 0.034, 0.138, 0.078, 0, -0.075, -0.12, mats.gunDarkSteel);
    addUBox(g, 0.036, 0.016, 0.08, 0, -0.145, -0.12, mats.gunGold);
    // Long-range optic scope
    addUBox(g, 0.022, 0.03, 0.024, 0, 0.078, -0.04, mats.gunDarkSteel);
    addUBox(g, 0.022, 0.03, 0.024, 0, 0.078, -0.2, mats.gunDarkSteel);
    addUCyl(g, 0.022, 0.34, 0, 0.106, -0.12, mats.gunDarkSteel);
    addUCyl(g, 0.028, 0.068, 0, 0.106, -0.29, mats.gunDarkSteel);
    addUCyl(g, 0.029, 0.012, 0, 0.106, -0.32, mats.gunGold);
    addUCyl(g, 0.021, 0.008, 0, 0.106, 0.052, mats.scopeLens);
    addUBox(g, 0.034, 0.108, 0.048, 0, -0.07, 0.045, mats.gunGrip, 0.25);
    addTriggerAssembly(g, -0.032, -0.012);
    addAviatorHands(g, [0, -0.068, 0.045], [-0.01, -0.03, -0.31], 'rifle');
    g.position.set(0.225, -0.215, -0.43);
    g.rotation.set(0.015, 0.05, -0.01);
    muzzleLocalPos.scar20 = new THREE.Vector3(0, 0.026, -0.88);
  }

  finishFirearms(models, mats, geometries, extraMats, extraTex);

  Object.values(models).forEach((m, idx) => {
    m.visible = idx === 0;
    pivot.add(m);
  });

  // ==================== Soft-Feathered Windpost Starburst Muzzle Flash (ZERO White Squares!) ====================
  const starTex = createMuzzleStarburstTexture();
  const plumeTex = createMuzzlePlumeTexture();
  extraTex.push(starTex, plumeTex);

  const starMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: starTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  const plumeMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: plumeTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );

  const muzzleFlash = new THREE.Group();
  // Front-facing golden starburst disc perpendicular to barrel
  const frontStar = new THREE.Mesh(track(new THREE.PlaneGeometry(0.28, 0.28)), starMat);
  // Two crossed forward flame plumes extending along -Z from barrel tip
  const plumeH = new THREE.Mesh(track(new THREE.PlaneGeometry(0.32, 0.14)), plumeMat);
  plumeH.rotation.y = Math.PI / 2;
  plumeH.position.z = -0.12;
  const plumeV = new THREE.Mesh(track(new THREE.PlaneGeometry(0.32, 0.14)), plumeMat);
  plumeV.rotation.y = Math.PI / 2;
  plumeV.rotation.x = Math.PI / 2;
  plumeV.position.z = -0.12;

  muzzleFlash.add(frontStar, plumeH, plumeV);
  muzzleFlash.visible = false;
  // Mounted directly inside pivot so muzzle flash recoils accurately with the barrel!
  pivot.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffca52, 0, 6.5);
  muzzleLight.position.set(0.22, -0.16, -0.8);
  pivot.add(muzzleLight);

  // ==================== Anime Blade Slash-Arc & Heavy Thrust Trail VFX (Viewmodel Pass) ====================
  const slashTex = createSlashArcTexture();
  extraTex.push(slashTex);
  const slashMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: slashTex,
      color: 0xd8f8ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  const slashArcMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(0.66, 0.28)), slashMat);
  slashArcMesh.position.set(0.0, -0.04, -0.52);
  slashArcMesh.visible = false;
  slashArcMesh.renderOrder = 25;
  pivot.add(slashArcMesh);

  // Heavy thrust piercing cone aura
  const thrustMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffc857,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  const thrustCone = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.42, 12, 1, true)), thrustMat);
  thrustCone.rotation.x = -Math.PI / 2;
  thrustCone.position.set(0.04, -0.05, -0.58);
  thrustCone.visible = false;
  thrustCone.renderOrder = 25;
  pivot.add(thrustCone);

  // Realistic Knife Swing / Heavy Stab / Draw Choreography State
  const knifeRestPos = new THREE.Vector3(0.22, -0.19, -0.37);
  const knifeRestRot = new THREE.Euler(0.1, 0.28, -0.14);
  let knifeSwingActive = false;
  let knifeSwingMode: KnifeSwingMode = 'light-left';
  let knifeSwingElapsed = 0;
  let knifeSwingDur = 0.34;
  let knifeDrawTimer = 0;
  const knifeCamImpulse: KnifeCameraImpulse = { pitch: 0, yaw: 0, roll: 0 };

  let flashTimer = 0;
  let flashMax = 0.055;
  let flashBaseScale = 1.0;
  let flashPeakLight = 5.5;

  const updateMuzzleAnchor = (item: HeldViewItem) => {
    const m = models[item];
    const localTip = muzzleLocalPos[item];
    if (!m || !localTip) {
      muzzleFlash.position.set(0.22, -0.18, -0.82);
      muzzleLight.position.set(0.22, -0.16, -0.82);
      return;
    }
    m.updateMatrix();
    const pivotTip = localTip.clone().applyMatrix4(m.matrix);
    muzzleFlash.position.copy(pivotTip);
    muzzleLight.position.copy(pivotTip).add(new THREE.Vector3(0, 0.03, -0.05));
  };

  updateMuzzleAnchor('usps');

  return {
    pivot,
    muzzleLight,
    muzzleFlash,
    setHeldItem: (item: HeldViewItem) => {
      (Object.keys(models) as HeldViewItem[]).forEach((k) => {
        models[k].visible = k === item;
      });
      updateMuzzleAnchor(item);
      // Clear lingering flash & slash VFX on weapon swap
      flashTimer = 0;
      muzzleFlash.visible = false;
      muzzleLight.intensity = 0;
      knifeSwingActive = false;
      slashArcMesh.visible = false;
      thrustCone.visible = false;
    },
    triggerMuzzleFlash: (silenced = false) => {
      flashMax = silenced ? 0.035 : 0.055;
      flashTimer = flashMax;
      flashBaseScale = silenced ? 0.32 : 0.85 + Math.random() * 0.38;
      flashPeakLight = silenced ? 1.4 : 5.8;

      muzzleFlash.visible = true;
      frontStar.rotation.z = Math.random() * Math.PI * 2;
      plumeH.rotation.z = (Math.random() - 0.5) * 0.35;
      plumeV.rotation.z = (Math.random() - 0.5) * 0.35;
      muzzleFlash.scale.setScalar(flashBaseScale);
      starMat.opacity = silenced ? 0.42 : 0.96;
      plumeMat.opacity = silenced ? 0.25 : 0.86;
      muzzleLight.intensity = flashPeakLight;
    },
    updateMuzzleFlash: (dt: number) => {
      if (flashTimer <= 0) return;
      flashTimer = Math.max(0, flashTimer - dt);
      const frac = flashTimer / Math.max(0.001, flashMax);
      if (frac <= 0.001) {
        muzzleFlash.visible = false;
        muzzleLight.intensity = 0;
        starMat.opacity = 0;
        plumeMat.opacity = 0;
        return;
      }
      const ease = frac * frac;
      muzzleFlash.scale.setScalar(flashBaseScale * (0.55 + 0.45 * frac));
      starMat.opacity = ease * 0.96;
      plumeMat.opacity = ease * 0.84;
      muzzleLight.intensity = flashPeakLight * ease;
    },
    triggerKnifeDraw: () => {
      knifeDrawTimer = 0.42;
      knifeSwingActive = false;
    },
    triggerKnifeSwing: (mode: KnifeSwingMode) => {
      knifeSwingActive = true;
      knifeSwingMode = mode;
      knifeSwingElapsed = 0;
      knifeSwingDur = mode === 'heavy' ? 0.66 : 0.34;
      knifeDrawTimer = 0;
    },
    updateKnifeAnim: (dt: number, inspectPhase: number): KnifeCameraImpulse => {
      knifeCamImpulse.pitch = 0;
      knifeCamImpulse.yaw = 0;
      knifeCamImpulse.roll = 0;

      if (!models.knife.visible) {
        slashArcMesh.visible = false;
        thrustCone.visible = false;
        return knifeCamImpulse;
      }

      let px = knifeRestPos.x;
      let py = knifeRestPos.y;
      let pz = knifeRestPos.z;
      let rx = knifeRestRot.x;
      let ry = knifeRestRot.y;
      let rz = knifeRestRot.z;

      let lgx = 0;
      let lgy = 0;
      let lgz = 0;
      let lgrz = 0;

      slashArcMesh.visible = false;
      thrustCone.visible = false;

      if (knifeSwingActive) {
        knifeSwingElapsed += dt;
        const p = Math.min(1, knifeSwingElapsed / knifeSwingDur);

        if (knifeSwingMode === 'light-left') {
          // Forehand diagonal slash: upper-right -> sweeping across center to lower-left
          if (p < 0.18) {
            const k = p / 0.18;
            const s = k * k;
            px += 0.14 * s;
            py += 0.12 * s;
            pz += 0.08 * s;
            rx += 0.25 * s;
            ry -= 0.48 * s;
            rz -= 0.55 * s;
            lgx -= 0.04 * s;
            lgz += 0.05 * s;
          } else if (p < 0.52) {
            const k = (p - 0.18) / 0.34;
            const ease = 1 - Math.pow(1 - k, 3);
            px += THREE.MathUtils.lerp(0.14, -0.34, ease);
            py += THREE.MathUtils.lerp(0.12, -0.06, ease);
            pz += THREE.MathUtils.lerp(0.08, -0.18, Math.sin(ease * Math.PI));
            rx += THREE.MathUtils.lerp(0.25, -0.38, ease);
            ry += THREE.MathUtils.lerp(-0.48, 1.32, ease);
            rz += THREE.MathUtils.lerp(-0.55, 1.48, ease);
            lgx += THREE.MathUtils.lerp(-0.04, -0.12, ease);
            lgy -= 0.06 * ease;
            lgz += 0.08 * ease;

            // Camera subtle directional cut follow-through
            const pulse = Math.sin(k * Math.PI);
            knifeCamImpulse.yaw = 0.018 * pulse;
            knifeCamImpulse.pitch = -0.012 * pulse;
            knifeCamImpulse.roll = 0.026 * pulse;

            // Crisp cyan-silver anime crescent slash ribbon
            slashArcMesh.visible = true;
            slashMat.color.setHex(0xc8f6ff);
            slashMat.opacity = Math.sin(k * Math.PI) * 0.92;
            slashArcMesh.position.set(THREE.MathUtils.lerp(0.16, -0.14, ease), -0.02, -0.5);
            slashArcMesh.rotation.set(0.12, 0.18, -0.44);
            slashArcMesh.scale.set(1.0 + 0.28 * ease, 0.95, 1);
          } else {
            const k = (p - 0.52) / 0.48;
            const s = 1 - Math.pow(1 - k, 2);
            px += THREE.MathUtils.lerp(-0.34, 0, s);
            py += THREE.MathUtils.lerp(-0.06, 0, s);
            rx += THREE.MathUtils.lerp(-0.38, 0, s);
            ry += THREE.MathUtils.lerp(1.32, 0, s);
            rz += THREE.MathUtils.lerp(1.48, 0, s);
            lgx += THREE.MathUtils.lerp(-0.12, 0, s);
            lgy += THREE.MathUtils.lerp(-0.06, 0, s);
            lgz += THREE.MathUtils.lerp(0.08, 0, s);
          }
        } else if (knifeSwingMode === 'light-right') {
          // Backhand diagonal slash: lower-left -> whipping upward to upper-right
          if (p < 0.18) {
            const k = p / 0.18;
            const s = k * k;
            px -= 0.28 * s;
            py -= 0.06 * s;
            pz += 0.06 * s;
            rx -= 0.2 * s;
            ry += 1.05 * s;
            rz += 1.25 * s;
            lgx -= 0.1 * s;
            lgz += 0.07 * s;
          } else if (p < 0.52) {
            const k = (p - 0.18) / 0.34;
            const ease = 1 - Math.pow(1 - k, 3);
            px += THREE.MathUtils.lerp(-0.28, 0.18, ease);
            py += THREE.MathUtils.lerp(-0.06, 0.12, ease);
            pz += THREE.MathUtils.lerp(0.06, -0.19, Math.sin(ease * Math.PI));
            rx += THREE.MathUtils.lerp(-0.2, 0.24, ease);
            ry += THREE.MathUtils.lerp(1.05, -0.58, ease);
            rz += THREE.MathUtils.lerp(1.25, -0.82, ease);
            lgx += THREE.MathUtils.lerp(-0.1, 0.03, ease);
            lgy += 0.04 * ease;

            const pulse = Math.sin(k * Math.PI);
            knifeCamImpulse.yaw = -0.018 * pulse;
            knifeCamImpulse.pitch = 0.012 * pulse;
            knifeCamImpulse.roll = -0.026 * pulse;

            slashArcMesh.visible = true;
            slashMat.color.setHex(0xffe7a8);
            slashMat.opacity = Math.sin(k * Math.PI) * 0.92;
            slashArcMesh.position.set(THREE.MathUtils.lerp(-0.14, 0.14, ease), -0.01, -0.5);
            slashArcMesh.rotation.set(-0.12, -0.18, 0.38);
            slashArcMesh.scale.set(-1.05 - 0.25 * ease, 0.95, 1);
          } else {
            const k = (p - 0.52) / 0.48;
            const s = 1 - Math.pow(1 - k, 2);
            px += THREE.MathUtils.lerp(0.18, 0, s);
            py += THREE.MathUtils.lerp(0.12, 0, s);
            rx += THREE.MathUtils.lerp(0.24, 0, s);
            ry += THREE.MathUtils.lerp(-0.58, 0, s);
            rz += THREE.MathUtils.lerp(-0.82, 0, s);
            lgx += THREE.MathUtils.lerp(0.03, 0, s);
            lgy += THREE.MathUtils.lerp(0.04, 0, s);
          }
        } else {
          // HEAVY STAB (右键重击): Muscular cock-back + reverse-edge rotation -> violent deep lunge thrust!
          if (p < 0.24) {
            const k = p / 0.24;
            const ease = 1 - Math.pow(1 - k, 2);
            // Pull back right & high, twist blade horizontal-downward for piercing stab
            px += 0.1 * ease;
            py += 0.14 * ease;
            pz += 0.14 * ease;
            rx += 0.42 * ease;
            ry -= 0.26 * ease;
            rz += 1.15 * ease;
            // Left guard hand extends forward for martial lunge counterbalance
            lgx += 0.07 * ease;
            lgy += 0.04 * ease;
            lgz -= 0.08 * ease;
            lgrz -= 0.25 * ease;

            knifeCamImpulse.pitch = 0.016 * ease;
            knifeCamImpulse.roll = -0.022 * ease;
          } else if (p < 0.46) {
            const k = (p - 0.24) / 0.22;
            const slam = 1 - Math.pow(1 - k, 4); // ultra-explosive strike velocity
            px += THREE.MathUtils.lerp(0.1, -0.17, slam);
            py += THREE.MathUtils.lerp(0.14, 0.04, slam);
            pz += THREE.MathUtils.lerp(0.14, -0.34, slam);
            rx += THREE.MathUtils.lerp(0.42, -0.52, slam);
            ry += THREE.MathUtils.lerp(-0.26, 0.22, slam);
            rz += THREE.MathUtils.lerp(1.15, 1.56, slam);
            // Left hand whips back as right shoulder plunges forward!
            lgx += THREE.MathUtils.lerp(0.07, -0.14, slam);
            lgy += THREE.MathUtils.lerp(0.04, -0.08, slam);
            lgz += THREE.MathUtils.lerp(-0.08, 0.14, slam);

            const pulse = Math.sin(k * Math.PI);
            knifeCamImpulse.pitch = -0.036 * pulse;
            knifeCamImpulse.roll = 0.042 * pulse;

            // Radiant golden-crimson piercing cone + high-energy horizontal slash gleam
            thrustCone.visible = true;
            thrustMat.opacity = Math.sin(k * Math.PI) * 0.85;
            thrustCone.position.set(0.02, -0.03, -0.52 - 0.18 * slam);
            thrustCone.scale.set(0.85 + 0.45 * slam, 0.9 + 0.55 * slam, 0.85 + 0.45 * slam);

            slashArcMesh.visible = true;
            slashMat.color.setHex(0xffb454);
            slashMat.opacity = Math.sin(k * Math.PI) * 0.78;
            slashArcMesh.position.set(0.0, -0.02, -0.56);
            slashArcMesh.rotation.set(0.05, 0, Math.PI * 0.48);
            slashArcMesh.scale.set(0.75 + 0.4 * slam, 1.1, 1);
          } else if (p < 0.6) {
            // Brief heavy impact hold/recoil tremor at peak extension
            const k = (p - 0.46) / 0.14;
            const shake = Math.sin(k * Math.PI * 5) * (1 - k) * 0.012;
            px += -0.17 + shake;
            py += 0.04 - k * 0.03;
            pz += -0.34 + k * 0.06;
            rx += -0.52;
            ry += 0.22;
            rz += 1.56;
            lgx += -0.14;
            lgy += -0.08;
            lgz += 0.14;
          } else {
            // Weighted pull-back recovery to combat guard
            const k = (p - 0.6) / 0.4;
            const smooth = k * k * (3 - 2 * k);
            px += THREE.MathUtils.lerp(-0.17, 0, smooth);
            py += THREE.MathUtils.lerp(0.01, 0, smooth);
            pz += THREE.MathUtils.lerp(-0.28, 0, smooth);
            rx += THREE.MathUtils.lerp(-0.52, 0, smooth);
            ry += THREE.MathUtils.lerp(0.22, 0, smooth);
            rz += THREE.MathUtils.lerp(1.56, 0, smooth);
            lgx += THREE.MathUtils.lerp(-0.14, 0, smooth);
            lgy += THREE.MathUtils.lerp(-0.08, 0, smooth);
            lgz += THREE.MathUtils.lerp(0.14, 0, smooth);
          }
        }

        if (p >= 1) {
          knifeSwingActive = false;
        }
      } else if (knifeDrawTimer > 0) {
        // CS-style crisp quick-draw flourish spin when pulling out the M9 Bayonet!
        knifeDrawTimer = Math.max(0, knifeDrawTimer - dt);
        const f = knifeDrawTimer / 0.42;
        const ease = f * f;
        py -= 0.22 * ease;
        pz += 0.12 * ease;
        rx -= 0.7 * ease;
        rz += Math.PI * 2 * (1 - f) * 0.85 * Math.min(1, f * 2.2);
        lgy -= 0.16 * ease;
      } else if (inspectPhase > 0.001) {
        // F-key knife twirl & gleaming blade inspection showcase!
        px -= 0.12 * inspectPhase;
        py += 0.06 * inspectPhase;
        pz -= 0.06 * inspectPhase;
        rx += 0.28 * inspectPhase;
        ry += 0.95 * inspectPhase;
        rz += Math.sin(inspectPhase * Math.PI * 2) * 0.85;
        lgx += 0.06 * inspectPhase;
        lgy += 0.04 * inspectPhase;
      }

      knifeBladeRig.position.set(px, py, pz);
      knifeBladeRig.rotation.set(rx, ry, rz);
      knifeLeftGuard.position.set(lgx, lgy, lgz);
      knifeLeftGuard.rotation.z = lgrz;

      return knifeCamImpulse;
    },
    dispose: () => {
      parent.remove(pivot);
      geometries.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
      extraTex.forEach((t) => t.dispose());
    },
  };
}
