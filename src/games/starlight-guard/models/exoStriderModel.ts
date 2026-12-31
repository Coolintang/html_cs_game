import { plateMap } from '../plating';
import * as T from 'three';
import { SwordMotion } from './swordMotion';
import type { StarlightTexturePack, TransformableUnitRig } from '../starlightModels';
import type { TeamId, UnitSpecDef } from '../starlightTypes';
import { panelGroup, silhouette, trim, type Finishes, type Armor } from './exoGeometry';
import * as parts from './exoPanels';
import * as fleet from './fleetArmor';
import * as systems from './fleetSystems';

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
export function buildFleetUnit(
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
  const kit = fleet.kit(spec.id);
  const k = kit?.kind;
  const wide = kit?.width ?? 1;
  const sword = k === 'blade' ? new SwordMotion() : null;
  let raging = false;
  const palette = kit
    ? new Map([
        [parts.white, kit.hull],
        [parts.pearl, kit.insert],
        [trim, kit.stripe],
      ])
    : undefined;
  const cold = new T.Color(red ? 0xff4927 : kit ? spec.glowColor : 0x53caf6);
  cold.lerp(new T.Color(0xf0f5ff), 0.12);
  const hot = new T.Color(0xff4719),
    coolant = new T.Color(0xe0fcff);
  const lamp = () => new T.MeshBasicMaterial({ color: cold, toneMapped: false });
  const heat = lamp(),
    weapon = lamp();
  const finishes: Finishes = {
    shell: new T.MeshStandardMaterial({
      vertexColors: true,
      color: red ? 0xe0dbd7 : 0xffffff,
      map: hero ? plateMap : null,
      metalness: 0.48,
      roughness: 0.365,
    }),
    metal: new T.MeshStandardMaterial({ color: 0x79838b, metalness: 0.74, roughness: 0.285 }),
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
    panelGroup(parent, spec.id + '/' + id, finishes, !hero, red, draw, palette);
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
  const torso = part(body, 'torso', (a) => {
    if (k) fleet.chest(a, k);
    else parts.torso(a);
    fleet.drivePack(a, k);
  });
  torso.scale.x = wide;
  const head = part(body, 'helmet', k ? (a) => fleet.helm(a, k) : parts.helmet);
  head.position.set(0, 1.015, -0.081);
  part(ship, 'flight deck', k ? (a) => systems.airframe(a, k) : parts.fuselage).scale.y = kit?.nose ?? 1;
  const cockpitNode = group(pivot);
  const limbs = [-1, 1].map((side) => {
    const half = group(body);
    half.scale.x = side;
    part(half, 'flank', k ? (a) => fleet.breast(a, k) : parts.flank).scale.x = wide;
    if (k === 'bastion' || (k === 'scope' && side === -1)) {
      part(half, 'equipment', (a) => systems.equipment(a, k)).position.x = k === 'scope' ? 0.771 : 0;
    }
    const ear = part(head, 'temple', k ? (a) => fleet.cheek(a, k) : parts.temple);
    ear.scale.x = side;
    part(half, 'pauldron', k ? (a) => fleet.shoulder(a, k) : parts.shoulder).position.set(0.744 * wide, 0.588, 0);
    const arm = part(half, 'upper arm', parts.upperArm);
    arm.position.set(0.746 * wide, 0.574, 0);
    arm.scale.x = wide;
    const elbow = part(arm, 'gauntlet', parts.gauntlet);
    elbow.position.set(0.14, -0.666, 0);
    const rifle = side === 1;
    const handGun = rifle || k === 'blade' || k === 'prism';
    const reach = kit?.reach ?? parts.barrelEnd;
    const mount = part(
      elbow,
      rifle ? 'primary' : 'secondary',
      k ? (a) => systems.weapon(a, k, rifle, reach) : rifle ? parts.carbine : parts.stabilizer,
    );
    if (handGun) mount.position.set(0, -0.831, -0.034);
    else if (k) mount.position.set(0.184, -0.49, -0.221);
    const port = handGun
      ? k === 'blade' ? group(mount, 0, 0.235, -1.931) : group(mount, 0, 0, -reach)
      : k
        ? group(mount, 0, 0, -0.231)
        : group(mount, 0.204, -0.814, -0.049);
    if (!kit && rifle) mount.name = 'rail carbine';
    const leg = part(half, 'thigh', parts.thigh);
    leg.position.set(0.317 * wide, -0.693, 0);
    leg.scale.x = 1.08 * (kit?.leg ?? 1);
    const knee = part(
      leg,
      'greave',
      k
        ? (a) => {
            parts.greave(a);
            fleet.shin(a, k);
          }
        : parts.greave,
    );
    knee.position.set(0, -1.013, 0);
    const ankleJet = plume(knee, 0, -1.405, 0.202);
    const backJet = plume(half, 0.36 * wide, -0.16, 0.738);
    const wing = part(detail, 'swing wing', k ? (a) => systems.wing(a, k) : parts.wing);
    const engine = part(ship, 'engine', k ? (a) => systems.engine(a, k) : parts.nacelle);
    engine.scale.x = side;
    const afterburner = plume(engine, 0.78, -2.563, 0.17);
    const cannon = group(engine, 0.965, k ? systems.cannonLength(k) : parts.cannonEnd, 0.047);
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
    if (raging) weapon.color.setHex(0xffdb9a);
    heat.color
      .copy(cold)
      .lerp(hot, smoothstep(hull, 0.32, 0.95))
      .lerp(coolant, vent);
    if (raging) heat.color.setHex(0xff8032);
    plumeMat.color.copy(heat.color).lerp(coolant, raging ? 0.19 : 0.38);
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
  let barrelAngle = 0,
    previousTime = 0;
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
    if (firing) barrelAngle = (barrelAngle + clamp(elapsed - previousTime, 0, 0.06) * 14) % (2 * Math.PI);
    previousTime = elapsed;
    const t = clamp(morph, 0, 1),
      tuck = smoothstep(t, 0.08, 0.81),
      open = smoothstep(t, 0.25, 0.96);
    raging = !!sword && aura === spec.skill.colorHex;
    const aim = firing && !sword ? 1 : clamp(0.63 * thrust + 0.28 * recoil + 0.24 * boost, 0, 1);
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
    sword?.pose(elapsed, t, body, head, pivot);
    const casting = aura === spec.skill.colorHex ? (1 - tuck) : 0;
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
      if (side === 1 || k === 'blade' || k === 'prism') {
        if (k) elbow.rotation.z = 0;
        elbow.rotation.x = 0.265 + 0.84 * aim + 0.12 * recoil + 0.45 * tuck;
        const rest = k === 'scope' ? -0.872 : k === 'blade' ? -0.921 : -1.34;
        mount.rotation.x = lerp(rest, -1.451, aim) - 0.077 * recoil + 0.14 * thrust;
        if (k === 'bastion') mount.rotation.z = barrelAngle;
      } else if (k) {
        elbow.rotation.x = 0.13 + 0.18 * aim;
        mount.rotation.set(-0.24 - 0.27 * aim, -0.42 + 0.31 * aim, 0);
        mount.position.z = -0.29 - 0.22 * aim;
      }
      leg.rotation.set(0.052 + side * 0.049 + 0.12 * thrust + 0.38 * tuck, -0.107, 0.149 - 0.087 * tuck);
      knee.rotation.x = -0.089 - 0.23 * thrust - 1.83 * tuck;
      wing.position.set(side * 0.196 * (1 - open), 0.329 * (1 - open), 0.5 * (1 - open));
      wing.scale.set(side * lerp(0.401, 0.91, open), lerp(0.424, 1, open), lerp(0.62, 1, open));
      wing.rotation.y = -side * 0.122 * (1 - open);
      if (kit) {
        const folded =
          k === 'prism' ? 0.688 : k === 'blade' ? 0.548 : k === 'scope' ? 0.57 : k === 'bastion' ? 0.467 : 0.505;
        wing.scale.set(
          side * lerp(folded, kit.span, open),
          lerp(k === 'prism' ? 0.577 : 0.568, 1, open),
          lerp(0.73, 1, open),
        );
        wing.position.set(side * 0.064 * (1 - open), 0.46 * (1 - open), 0.546 * (1 - open));
        wing.rotation.z =
          side * (1 - open) * (k === 'prism' ? 0.091 : k === 'blade' ? 0.214 : k === 'scope' ? -0.297 : -0.097);
        if (k === 'prism') wing.rotation.z += side * 0.055 * Math.sin(elapsed * 2) * (1 - open);
      }
      // Offset the legs against the main thrust axis. Keep the weapon
      // chain independent and blend back to the original flight fold.
      const brace = (1 - tuck) * (k === 'blade' ? 1 : 0.6);
      leg.rotation.x += brace * (0.23 + side * 0.17);
      knee.rotation.x -= brace * (0.36 + side * 0.14);
      sword?.limb(side, arm, elbow, mount, leg, knee, wing);
      // Deploy the appropriate hardware instead of sharing one casting pose.
      if (casting) {
        if (k === 'bastion' && side === -1) {
          arm.rotation.x += 0.72 * casting;
          elbow.rotation.x += 0.22 * casting;
          mount.rotation.y += 0.36 * casting;
        } else if (k === 'rescue' && side === -1) {
          arm.rotation.z += 0.93 * casting;
          arm.rotation.x += 0.46 * casting;
          mount.rotation.z = 0.32 * Math.sin(elapsed * 4) * casting;
        } else if (k === 'scope') {
          wing.rotation.z += side * casting * (0.36 + 0.1 * Math.sin(elapsed * 5));
        } else if (k === 'prism') {
          arm.rotation.set(0.46, 0, 0.09);
          elbow.rotation.x = 0.91;
          mount.rotation.x = -1.37;
          wing.rotation.z += side * casting * 0.39;
        } else if (!k) {
          wing.rotation.y -= side * casting * 0.5;
          knee.rotation.x -= 0.32 * casting;
        }
      }
      ankleJet.scale.set(0.071, 0.98 * power, 0.071);
      backJet.rotation.x = -0.46;
      backJet.scale.set(0.118, power * 0.87 + (raging ? 1.68 : 0.13), 0.118);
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
      const mesh = new T.Mesh(silhouette(detail, spec.id + team + form), matte);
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
    strike: sword ? (cut, time, rage) => sword.strike(cut, time, rage) : undefined,
    muzzleLeft: limbs[0].muzzle,
    muzzleRight: limbs[1].muzzle,
    cockpitNode,
    shieldShell,
    applyMorph,
    updateTemperature,
    setDetail,
  };
}

export const buildExoStriderUnit = buildFleetUnit;
