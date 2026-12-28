import * as T from 'three';
import type { StarlightTexturePack, TransformableUnitRig } from '../starlightModels';
import type { TeamId, UnitSpecDef } from '../starlightTypes';
import { panelGroup, silhouette, type Finishes, type Armor } from './exoGeometry';
import * as parts from './exoPanels';

const shieldGeo = new T.IcosahedronGeometry(1, 2);
const plumeGeo = new T.ConeGeometry(1, 1, 14, 1, true).rotateZ(Math.PI).translate(0, -0.5, 0);
const { smoothstep, lerp, clamp } = T.MathUtils;
function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// Fixed color breaks stay legible under the arena's warm key and cool rim.
// Red fleet retains light ceramic plates with vermilion identification marks.
export function buildExoStriderUnit(
  spec: UnitSpecDef,
  team: TeamId,
  textures: Pick<StarlightTexturePack, 'exhaust'>,
  hero = false,
): TransformableUnitRig {
  const root = new T.Group();
  root.scale.setScalar(spec.scale);
  const pivot = group(root);
  const detail = group(pivot);
  const body = group(detail);
  const ship = group(detail);
  const red = team === 'red';
  const cold = new T.Color(red ? 0xff4927 : 0x00eaf8);
  const hot = new T.Color(0xff4719),
    coolant = new T.Color(0xe0fcff);
  const lamp = () => new T.MeshBasicMaterial({ color: cold, toneMapped: false });
  const heat = lamp(),
    weapon = lamp();
  const finishes: Finishes = {
    shell: new T.MeshStandardMaterial({
      vertexColors: true,
      color: red ? 0xb2b8c7 : 0xffffff,
      metalness: 0.27,
      roughness: 0.43,
    }),
    metal: new T.MeshStandardMaterial({ color: 0x475767, metalness: 0.74, roughness: 0.285 }),
    glass: new T.MeshPhysicalMaterial({
      color: red ? 0x260d14 : 0x041122,
      metalness: 0.38,
      roughness: 0.17,
      clearcoat: 1,
      clearcoatRoughness: 0.095,
    }),
    light: lamp(),
    heat,
    weapon,
  };
  const part = (parent: T.Object3D, id: string, draw: (a: Armor) => void) =>
    panelGroup(parent, id, finishes, !hero, red, draw);
  const plumeMat = new T.MeshBasicMaterial({
    map: textures.exhaust,
    color: cold,
    transparent: true,
    opacity: 0.77,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    toneMapped: false,
  });
  plumeMat.forceSinglePass = true;
  function plume(parent: T.Object3D, x: number, y: number, z: number) {
    const jet = new T.Mesh(plumeGeo, plumeMat);
    jet.position.set(x, y, z);
    parent.add(jet);
    return jet;
  }
  part(body, 'torso', parts.torso);
  const head = part(body, 'helmet', parts.helmet);
  head.position.set(0, 1.015, -0.081);
  part(ship, 'flight deck', parts.fuselage);
  const cockpitNode = group(pivot);
  const limbs = [-1, 1].map((side) => {
    const half = group(body);
    half.scale.x = side;
    part(half, 'flank', parts.flank);
    const ear = part(head, 'temple', parts.temple);
    ear.scale.x = side;
    part(half, 'pauldron', parts.shoulder).position.set(0.744, 0.588, 0);
    const arm = part(half, 'upper arm', parts.upperArm);
    arm.position.set(0.746, 0.574, 0);
    const elbow = part(arm, 'gauntlet', parts.gauntlet);
    elbow.position.set(0.14, -0.666, 0);
    const rifle = side === 1;
    const mount = part(elbow, rifle ? 'rail carbine' : 'stabilizer', rifle ? parts.carbine : parts.stabilizer);
    if (rifle) mount.position.set(0, -0.831, -0.034);
    const port = rifle ? group(mount, 0, 0, -parts.barrelEnd) : group(mount, 0.204, -0.814, -0.049);
    const leg = part(half, 'thigh', parts.thigh);
    leg.position.set(0.317, -0.693, 0);
    leg.scale.x = 1.08;
    const knee = part(leg, 'greave', parts.greave);
    knee.position.set(0, -1.013, 0);
    const ankleJet = plume(knee, 0, -1.405, 0.202);
    const backJet = plume(half, 0.39, -0.083, 0.412);
    const wing = part(detail, 'swing wing', parts.wing);
    const engine = part(ship, 'engine', parts.nacelle);
    engine.scale.x = side;
    const afterburner = plume(engine, 0.78, -2.563, 0.17);
    const cannon = group(engine, 0.965, parts.cannonEnd, 0.047);
    const muzzle = group(pivot);
    return { side, arm, elbow, mount, port, leg, knee, wing, ankleJet, backJet, afterburner, cannon, muzzle };
  });
  const ascent = plume(root, 0, -1.05, 0.18);
  const descent = plume(root, 0, 1.18, 0.18);
  descent.rotation.z = Math.PI;
  const shieldMat = new T.MeshBasicMaterial({
    color: cold,
    transparent: true,
    opacity: 0,
    side: T.BackSide,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const shieldShell = new T.Mesh(shieldGeo, shieldMat);
  root.add(shieldShell);
  let lastShield = 1,
    hitTime = -10;
  const updateTemperature = (barrel: number, hull: number, vent: number) => {
    weapon.color
      .copy(cold)
      .lerp(hot, smoothstep(barrel, 0.2, 1))
      .lerp(coolant, vent);
    heat.color
      .copy(cold)
      .lerp(hot, smoothstep(hull, 0.32, 0.95))
      .lerp(coolant, vent);
    plumeMat.color.copy(heat.color);
  };
  // Work in pivot space, even when the pilot root is hidden in first person.
  // Both weapons follow the actual articulated tips instead of fixed offsets.
  function tip(out: T.Vector3, node: T.Object3D) {
    out.set(0, 0, 0);
    for (let p: T.Object3D | null = node; p && p !== pivot; p = p.parent) {
      out.multiply(p.scale).applyQuaternion(p.quaternion).add(p.position);
    }
    return out;
  }
  const otherTip = new T.Vector3();
  const applyMorph: TransformableUnitRig['applyMorph'] = (
    morph,
    elapsed,
    thrust,
    boost,
    roll,
    recoil,
    ascend,
    descend,
    shield,
    aura = null,
    firing = false,
  ) => {
    const t = clamp(morph, 0, 1),
      tuck = smoothstep(t, 0.08, 0.81),
      open = smoothstep(t, 0.25, 0.96);
    const aim = firing ? 1 : clamp(0.63 * thrust + 0.28 * recoil + 0.24 * boost, 0, 1);
    pivot.position.y = Math.sin(elapsed * 2.15) * lerp(0.073, 0.023, t);
    pivot.rotation.set((-t * Math.PI) / 2 - 0.14 * thrust * (1 - t), 0, roll);
    body.visible = tuck < 1;
    body.scale.set(1 - 0.62 * tuck, 1 - 0.53 * tuck, 1 - 0.68 * tuck);
    body.scale.multiplyScalar(1 - smoothstep(t, 0.62, 0.81));
    ship.visible = open > 0;
    ship.scale.set(0.34 + 0.66 * open, 0.28 + 0.72 * open, 0.34 + 0.66 * open);
    ship.scale.multiplyScalar(smoothstep(t, 0.25, 0.41));
    head.rotation.x = 0.1 * thrust - 0.31 * tuck;
    head.position.y = 1.015 - 0.37 * tuck;
    cockpitNode.position.set(0, lerp(1.04, 1.72, t), lerp(-0.29, 0.38, t));
    const power = (0.23 + 0.84 * thrust + 1.14 * boost) * (0.95 + 0.05 * Math.sin(42 * elapsed));
    for (const {
      side,
      arm,
      elbow,
      mount,
      port,
      leg,
      knee,
      wing,
      ankleJet,
      backJet,
      afterburner,
      cannon,
      muzzle,
    } of limbs) {
      arm.rotation.set(0.026 + 0.32 * aim - 0.62 * tuck, 0.024, 0.113 - 0.13 * tuck);
      elbow.rotation.x = 0.265 + (side === 1 ? 0.84 : 1.0 + 0.14 * thrust) * aim + 0.12 * recoil + 0.45 * tuck;
      if (side === 1) mount.rotation.x = -1.34 - 0.111 * aim - 0.077 * recoil + 0.14 * thrust;
      leg.rotation.set(0.052 + side * 0.049 + 0.12 * thrust + 0.38 * tuck, -0.107, 0.149 - 0.087 * tuck);
      knee.rotation.x = -0.089 - 0.23 * thrust - 1.83 * tuck;
      wing.position.set(side * 0.196 * (1 - open), 0.329 * (1 - open), 0.5 * (1 - open));
      wing.scale.set(side * lerp(0.401, 0.91, open), lerp(0.424, 1, open), lerp(0.62, 1, open));
      wing.rotation.y = -side * 0.122 * (1 - open);
      ankleJet.scale.set(0.071, 0.98 * power, 0.071);
      backJet.scale.set(0.092, power * 0.73, 0.092);
      afterburner.scale.set(0.167, 1.114 * power + 0.345, 0.167);
      const blend = smoothstep(t, 0.29, 0.72);
      tip(muzzle.position, port).lerp(tip(otherTip, cannon), blend);
    }
    ascent.visible = ascend;
    descent.visible = descend;
    ascent.scale.set(0.118, 1.25, 0.118);
    descent.scale.set(0.118, 0.74, 0.118);
    if (hitTime > elapsed) hitTime = -10;
    if (shield < lastShield - 0.015) hitTime = elapsed;
    lastShield = shield;
    const pulse = Math.exp(-Math.max(0, elapsed - hitTime) * 10);
    shieldShell.visible = aura != null || pulse > 0.045;
    shieldMat.color.set(aura ?? cold);
    shieldMat.opacity = aura != null ? 0.072 + 0.023 * Math.sin(elapsed * 5) + 0.23 * pulse : pulse * 0.32;
    shieldShell.position.y = -0.71 * (1 - t);
    shieldShell.scale.setScalar((2.73 + 0.86 * t) * (aura != null ? 1.1 : 1));
  };
  const distant: T.Mesh[] = [];
  if (!hero) {
    const matte = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.54 });
    for (const form of [0, 1]) {
      applyMorph(form, 0, 0, 0, 0, 0, false, false, 1);
      const mesh = new T.Mesh(silhouette(detail, team + form), matte);
      mesh.visible = false;
      distant.push(mesh);
    }
    pivot.add(...distant);
  }
  const setDetail = (near: boolean, t: number) => {
    if (hero) return;
    // A mid-fold pose does not match either baked endpoint.
    detail.visible = near || (t > 0.06 && t < 0.94);
    distant[0].visible = !detail.visible && t <= 0.06;
    distant[1].visible = !detail.visible && t >= 0.94;
  };
  applyMorph(0, 0, 0, 0, 0, 0, false, false, 1);
  return {
    root,
    muzzleLeft: limbs[0].muzzle,
    muzzleRight: limbs[1].muzzle,
    cockpitNode,
    shieldShell,
    applyMorph,
    updateTemperature,
    setDetail,
  };
}
