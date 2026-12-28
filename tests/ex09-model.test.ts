import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildExoStriderUnit } from '../src/games/starlight-guard/models/exoStriderModel.ts';
import { getUnitSpec } from '../src/games/starlight-guard/starlightTypes.ts';

const spec = getUnitSpec('exoskeleton-ex09');
const exhaust = new THREE.CanvasTexture({} as HTMLCanvasElement);
function model(hero = true, red = false) {
  return buildExoStriderUnit(spec, red ? 'red' : 'blue', { exhaust }, hero);
}
function measure(root: THREE.Group) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const meshes: THREE.Mesh[] = [];
  root.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh) || node.material.transparent) return;
    meshes.push(node);
    const positions = node.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < positions.count; i++) {
      box.expandByPoint(v.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld));
    }
  });
  return { box, meshes, size: box.getSize(new THREE.Vector3()) };
}

test('EX-09 keeps the compact upright silhouette and deploys horizontal wings', () => {
  const rig = model();
  const suit = measure(rig.root);
  assert.ok(suit.size.x / suit.size.y > 0.56 && suit.size.x / suit.size.y < 0.73);
  assert.ok(suit.meshes.length < 55);
  rig.applyMorph(1, 0, 0, 0, 0, 0, false, false, 1);
  const ship = measure(rig.root);
  assert.ok(ship.size.x > suit.size.x * 1.6 && ship.size.z > ship.size.x && ship.size.y < 2);
  assert.ok(ship.meshes.length < 20);
  for (const muzzle of [rig.muzzleLeft, rig.muzzleRight]) {
    const p = muzzle.getWorldPosition(new THREE.Vector3());
    assert.ok(p.z < -2.8 && Math.abs(p.y) < 0.1);
  }
});

test('EX-09 follows the carbine through aim, recoil and fold, including first person', () => {
  const rig = model();
  const barrel = rig.root.getObjectByName('rail carbine')!;
  rig.root.visible = false;
  rig.root.position.set(200, 16, -80);
  rig.root.rotation.y = 0.67;
  for (const recoil of [0, 0.5, 1]) {
    rig.applyMorph(0, 2, 0.5, 0, 0.22, recoil, false, false, 1, null, true);
    rig.root.updateMatrixWorld(true);
    const muzzle = rig.muzzleRight.getWorldPosition(new THREE.Vector3());
    assert.ok(muzzle.distanceTo(barrel.localToWorld(new THREE.Vector3(0, 0, -1.22))) < 1e-5);
  }
  for (let i = 0; i <= 40; i++) {
    rig.applyMorph(i / 40, 2 + i / 40, 1, 1, 0.1, 0, false, false, 1);
    for (const port of [rig.muzzleLeft, rig.muzzleRight]) {
      const point = port.getWorldPosition(new THREE.Vector3());
      assert.ok(point.distanceTo(rig.root.position) < 4);
    }
  }
});

test('EX-09 caches one far mesh per team and form, keeping independent heat and shields', () => {
  const rig = model(false),
    other = model(false),
    red = model(false, true);
  for (const t of [0, 1]) {
    for (const unit of [rig, other, red]) {
      unit.applyMorph(t, 0, 0, 0, 0, 0, false, false, 1);
      unit.setDetail(false, t);
    }
    const far = measure(rig.root);
    assert.equal(far.meshes.length, 1);
    assert.equal(far.meshes[0].geometry, measure(other.root).meshes[0].geometry);
    assert.notEqual(far.meshes[0].geometry, measure(red.root).meshes[0].geometry);
    rig.setDetail(true, t);
    assert.ok(far.size.distanceTo(measure(rig.root).size) < 0.1);
  }
  rig.applyMorph(0.5, 1, 0, 0, 0, 0, false, false, 0.4);
  rig.setDetail(false, 0.5);
  assert.ok(measure(rig.root).meshes.length > 1);
  assert.equal(rig.shieldShell.visible, true);
  assert.equal(other.shieldShell.visible, false);
  rig.updateTemperature(1, 1, 0);
  const colors = (r: typeof rig) => {
    const t = new Set<number>();
    r.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material.isMeshBasicMaterial) t.add(o.material.color.getHex());
    });
    return t;
  };
  assert.ok(colors(rig).has(0xff4719));
  assert.ok(!colors(other).has(0xff4719));
});
