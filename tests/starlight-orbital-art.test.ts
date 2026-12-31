import { staticBatchView } from '../src/games/starlight-guard/visibleInstances';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { buildOrbitalYard } from '../src/games/starlight-guard/orbitalYard';
import { plateMap } from '../src/games/starlight-guard/plating';
import { STARLIGHT_UNITS, getUnitSpec } from '../src/games/starlight-guard/starlightTypes';
import { buildFleetUnit } from '../src/games/starlight-guard/models/exoStriderModel';
import { SkillSpectacle } from '../src/games/starlight-guard/skillSpectacle';
import { EnergyLines } from '../src/games/starlight-guard/energyLines';

test('Scenic yard remains a single static draw beyond the arena on both approaches', () => {
  const yard = buildOrbitalYard();
  assert.ok(yard.isInstancedMesh && !Array.isArray(yard.material));
  assert.ok(yard.count > 0 && (yard.count * yard.geometry.index!.count) / 3 < 15000);
  yard.updateMatrixWorld();
  const transform = new T.Matrix4();
  const box = new T.Box3();
  const center = new T.Vector3();
  yard.geometry.computeBoundingBox();
  for (let i = 0; i < yard.count; i++) {
    yard.getMatrixAt(i, transform);
    box.copy(yard.geometry.boundingBox!).applyMatrix4(transform.premultiply(yard.matrixWorld));
    assert.ok(box.distanceToPoint(center) > 2500);
  }
});

test('All six deployed suits reuse a single mipmapped surface, with stable UVs during folding', () => {
  const exhaust = new T.CanvasTexture({} as HTMLCanvasElement);
  assert.ok(plateMap.generateMipmaps);
  for (const spec of STARLIGHT_UNITS) {
    const rig = buildFleetUnit(spec, 'blue', { exhaust }, true);
    const surfaces = new Set<T.BufferGeometry>();
    rig.root.traverse((node) => {
      if (!(node instanceof T.Mesh) || node.material.map !== plateMap) return;
      surfaces.add(node.geometry);
      const { uv, position } = node.geometry.attributes;
      assert.equal(uv.count, position.count);
      assert.ok(uv.array.every(Number.isFinite));
    });
    assert.ok(surfaces.size > 0);
    for (const form of [0, 0.25, 0.5, 0.75, 1]) {
      rig.applyMorph(form, form, 1, 0, 0, 0, false, false, 1);
      let painted = 0;
      rig.root.traverseVisible((node) => {
        if (node instanceof T.Mesh && surfaces.has(node.geometry)) painted++;
      });
      assert.ok(painted > 0, spec.id + ' ' + form);
    }
  }
});

test('RX overdrive vents behind the pilot and leaves the cockpit sightline open', () => {
  const scene = new T.Scene();
  const lines = new EnergyLines(scene);
  const fx = new SkillSpectacle(scene, lines);
  const spec = getUnitSpec('zephyr-rx07');
  const camera = new T.PerspectiveCamera();
  const origin = new T.Vector3();
  const beam = new T.Group();
  for (const cockpit of [false, true]) {
    let traces = 0;
    lines.line = (a, b) => {
      for (const point of [a, b]) {
        if (cockpit) assert.ok(Math.abs(point.x) > 4);
        else assert.ok(point.z > 0);
      }
      traces++;
    };
    fx.draw('berserk', spec, 2, origin, camera, [], beam, cockpit);
    assert.equal(traces, 64);
    fx.draw('berserk', spec, 0, origin, camera, [], beam, cockpit);
    assert.equal(traces, 64);
  }
});

test('Culling retains off-screen casters and restores positions and tints after a turn', () => {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 3);
  mesh.castShadow = true;
  for (let i = 0; i < 3; i++) {
    mesh.setMatrixAt(i, new T.Matrix4().makeTranslation((i - 1) * 10, 0, 0));
    mesh.setColorAt(i, new T.Color(i / 2, 0, 1 - i / 2));
  }
  const viewAt = (x: number) => {
    const camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
    camera.position.set(x, 0, 10);
    camera.updateMatrixWorld();
    return new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
  };
  const update = staticBatchView(mesh);
  const check = (indices: number[]) => {
    assert.equal(mesh.count, indices.length);
    indices.forEach((source, i) => {
      const matrix = new T.Matrix4(),
        color = new T.Color();
      mesh.getMatrixAt(i, matrix);
      mesh.getColorAt(i, color);
      assert.equal(matrix.elements[12], (source - 1) * 10);
      assert.equal(color.r, source / 2);
    });
  };
  update(viewAt(10), null);
  check([2]);
  update(viewAt(0), viewAt(-10));
  check([0, 1]);
  update(viewAt(-100), null);
  check([]);
  update(viewAt(-10), viewAt(10));
  check([0, 2]);
  const version = mesh.instanceMatrix.version;
  update(viewAt(-10), viewAt(10));
  assert.equal(mesh.instanceMatrix.version, version);
});
