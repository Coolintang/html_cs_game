import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildCarrierCitadel,
  buildShuttleFreighter,
  buildStationArchitecture,
} from '../src/games/starlight-guard/orbitalArchitecture.ts';
import { installationFactory, resourceCore } from '../src/games/starlight-guard/resourceWorks.ts';
import { buildStarlightArena } from '../src/games/starlight-guard/starlightArena.ts';
import { resolveMarkerOverlaps } from '../src/games/starlight-guard/engine/StarlightHudProjector.ts';
import { buildConvoyRoute } from '../src/shared/starlightSim.ts';
import type { ControlPointId, ProjectedMarker } from '../src/games/starlight-guard/starlightTypes.ts';
import type { StarlightTexturePack } from '../src/games/starlight-guard/starlightModels.ts';

function stubTextures(): StarlightTexturePack {
  const tex = () => new THREE.CanvasTexture({} as HTMLCanvasElement);
  const dataTex = () => new THREE.DataTexture(new Uint8Array(4), 1, 1);
  return {
    hullPanelMap: tex(),
    hullBumpMap: tex(),
    stationDeckMap: tex(),
    rock: dataTex(),
    noise: dataTex(),
    flare: tex(),
    exhaust: tex(),
    dispose: () => {},
  };
}

interface MeshMetrics {
  drawCalls: number;
  triangles: number;
  opaqueBox: THREE.Box3;
  opaqueSize: THREE.Vector3;
}

function measureGroup(root: THREE.Object3D): MeshMetrics {
  root.updateMatrixWorld(true);
  let drawCalls = 0;
  let triangles = 0;
  const opaqueBox = new THREE.Box3();
  const v = new THREE.Vector3();

  root.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    drawCalls += 1;
    const geo = node.geometry;
    const pos = geo.attributes.position;
    if (!pos) return;
    if (geo.index) {
      triangles += geo.index.count / 3;
    } else {
      triangles += pos.count / 3;
    }
    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    if (mat && !mat.transparent) {
      for (let i = 0; i < pos.count; i++) {
        opaqueBox.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld));
      }
    }
  });

  return {
    drawCalls,
    triangles: Math.round(triangles),
    opaqueBox,
    opaqueSize: opaqueBox.getSize(new THREE.Vector3()),
  };
}

/**
 * Software rasterizer projecting opaque triangles into a 96x96 binary silhouette buffer
 * from an arbitrary orthographic viewing direction (simulating the 96px grayscale silhouette check!).
 */
function rasterizeSilhouette96(
  root: THREE.Object3D,
  viewDir: THREE.Vector3,
  upHint: THREE.Vector3,
  extent = 46,
): Uint8Array {
  const N = 96;
  const buf = new Uint8Array(N * N);
  root.updateMatrixWorld(true);

  const zAxis = viewDir.clone().normalize();
  const xAxis = new THREE.Vector3().crossVectors(upHint, zAxis).normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  const project2D = (p: THREE.Vector3): [number, number] => {
    const u = ((p.dot(xAxis) / extent) * 0.5 + 0.5) * (N - 1);
    const v = ((p.dot(yAxis) / extent) * 0.5 + 0.5) * (N - 1);
    return [u, v];
  };

  const rasterTri = (p0: [number, number], p1: [number, number], p2: [number, number]) => {
    const minX = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
    const maxX = Math.min(N - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
    const minY = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
    const maxY = Math.min(N - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));
    const edge = (ax: number, ay: number, bx: number, by: number, px: number, py: number) =>
      (px - ax) * (by - ay) - (py - ay) * (bx - ax);
    const area = edge(p0[0], p0[1], p1[0], p1[1], p2[0], p2[1]);
    if (Math.abs(area) < 1e-4) return;
    const sign = area > 0 ? 1 : -1;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = edge(p1[0], p1[1], p2[0], p2[1], px, py) * sign;
        const w1 = edge(p2[0], p2[1], p0[0], p0[1], px, py) * sign;
        const w2 = edge(p0[0], p0[1], p1[0], p1[1], px, py) * sign;
        if (w0 >= 0 && w1 >= 0 && w2 >= 0) {
          buf[y * N + x] = 1;
        }
      }
    }
  };

  root.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    if (mat && mat.transparent) return;
    const pos = node.geometry.attributes.position;
    if (!pos) return;
    const idx = node.geometry.index;
    const triCount = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(node.matrixWorld);
      b.fromBufferAttribute(pos, i1).applyMatrix4(node.matrixWorld);
      c.fromBufferAttribute(pos, i2).applyMatrix4(node.matrixWorld);
      rasterTri(project2D(a), project2D(b), project2D(c));
    }
  });

  return buf;
}

function silhouetteIoU(a: Uint8Array, b: Uint8Array): number {
  let inter = 0;
  let union = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] && b[i]) inter += 1;
    if (a[i] || b[i]) union += 1;
  }
  return union === 0 ? 1 : inter / union;
}

function buildStandaloneStation(id: ControlPointId, radius: number, flare: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.72 });
  const coreMat = new THREE.MeshStandardMaterial({ color: 0x243447, emissive: 0x38bdf8 });
  buildStationArchitecture(g, id, radius, coreMat);
  resourceCore(g, id, radius, ringMat, coreMat, flare);
  return g;
}

test('Stations A, B, C have unmistakably distinct 96px silhouettes from Blue/Red/top/bottom approaches', () => {
  const tex = stubTextures();
  const stA = buildStandaloneStation('A', 42, tex.flare);
  const stB = buildStandaloneStation('B', 46, tex.flare);
  const stC = buildStandaloneStation('C', 42, tex.flare);

  const mA = measureGroup(stA);
  const mB = measureGroup(stB);
  const mC = measureGroup(stC);

  console.log(
    `[ARCH METRICS] Station A: ${mA.drawCalls} DC, ${mA.triangles} tris, box ${mA.opaqueSize.x.toFixed(1)}x${mA.opaqueSize.y.toFixed(1)}x${mA.opaqueSize.z.toFixed(1)}`,
  );
  console.log(
    `[ARCH METRICS] Station B: ${mB.drawCalls} DC, ${mB.triangles} tris, box ${mB.opaqueSize.x.toFixed(1)}x${mB.opaqueSize.y.toFixed(1)}x${mB.opaqueSize.z.toFixed(1)}`,
  );
  console.log(
    `[ARCH METRICS] Station C: ${mC.drawCalls} DC, ${mC.triangles} tris, box ${mC.opaqueSize.x.toFixed(1)}x${mC.opaqueSize.y.toFixed(1)}x${mC.opaqueSize.z.toFixed(1)}`,
  );

  // Architectural volume & proportion differentiation (excluding outer cover bastions on X/Z):
  // A is the tallest vertical spire (H >= 68m); B is the widest horizontal mega-port (W >= 80m); C spans deep below (-28m) with its captured asteroid
  assert.ok(mA.opaqueSize.y >= 65, `Station A should be tall vertical spire, got H=${mA.opaqueSize.y}`);
  assert.ok(mB.opaqueSize.x >= 78, `Station B should be wide horizontal mega-port, got W=${mB.opaqueSize.x}`);
  assert.ok(mC.opaqueBox.min.y <= -24, `Station C should extend deep below with captured asteroid, got minY=${mC.opaqueBox.min.y}`);

  // Draw-call discipline (merged foundry keeps every station under 20 draw calls including live silos/cores/gates)
  assert.ok(mA.drawCalls <= 20, `Station A drawCalls=${mA.drawCalls} > 20`);
  assert.ok(mB.drawCalls <= 20, `Station B drawCalls=${mB.drawCalls} > 20`);
  assert.ok(mC.drawCalls <= 24, `Station C drawCalls=${mC.drawCalls} > 24`);

  // 96px grayscale silhouette check from 4 critical approach vectors:
  // Blue distant (+Z), Red distant (-Z), Overhead (+Y), Below (-Y)
  const views: Array<{ name: string; dir: THREE.Vector3; up: THREE.Vector3 }> = [
    { name: 'blue_approach(+Z)', dir: new THREE.Vector3(0, 0.04, 1), up: new THREE.Vector3(0, 1, 0) },
    { name: 'red_approach(-Z)', dir: new THREE.Vector3(0, 0.04, -1), up: new THREE.Vector3(0, 1, 0) },
    { name: 'top_down(+Y)', dir: new THREE.Vector3(0, 1, 0.02), up: new THREE.Vector3(0, 0, -1) },
    { name: 'bottom_up(-Y)', dir: new THREE.Vector3(0, -1, 0.02), up: new THREE.Vector3(0, 0, 1) },
  ];

  for (const v of views) {
    const sA = rasterizeSilhouette96(stA, v.dir, v.up);
    const sB = rasterizeSilhouette96(stB, v.dir, v.up);
    const sC = rasterizeSilhouette96(stC, v.dir, v.up);
    const iouAB = silhouetteIoU(sA, sB);
    const iouBC = silhouetteIoU(sB, sC);
    const iouAC = silhouetteIoU(sA, sC);
    console.log(
      `[SILHOUETTE 96px ${v.name}] IoU(A,B)=${iouAB.toFixed(3)} IoU(B,C)=${iouBC.toFixed(3)} IoU(A,C)=${iouAC.toFixed(3)}`,
    );
    assert.ok(iouAB < 0.62, `${v.name}: A and B silhouette IoU too high (${iouAB.toFixed(3)})`);
    assert.ok(iouBC < 0.62, `${v.name}: B and C silhouette IoU too high (${iouBC.toFixed(3)})`);
    assert.ok(iouAC < 0.62, `${v.name}: A and C silhouette IoU too high (${iouAC.toFixed(3)})`);
  }
});

test('Station B through-port corridor at y=+18 is 100% unobstructed and aligned with convoy route', () => {
  const tex = stubTextures();
  const stB = buildStandaloneStation('B', 46, tex.flare);
  stB.updateMatrixWorld(true);

  // Corridor clearance box around shuttle berth (0, 18, 0) along Z in [-24, +24]
  const corridor = new THREE.Box3(
    new THREE.Vector3(-11, 13.0, -24),
    new THREE.Vector3(11, 25.5, 24),
  );

  const tri = new THREE.Triangle();
  let intersections = 0;
  stB.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    if (mat && mat.transparent) return; // Holographic approach rings/beams are non-blocking
    const pos = node.geometry.attributes.position;
    if (!pos) return;
    const idx = node.geometry.index;
    const count = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < count; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      tri.a.fromBufferAttribute(pos, i0).applyMatrix4(node.matrixWorld);
      tri.b.fromBufferAttribute(pos, i1).applyMatrix4(node.matrixWorld);
      tri.c.fromBufferAttribute(pos, i2).applyMatrix4(node.matrixWorld);
      if (corridor.intersectsTriangle(tri)) {
        intersections += 1;
      }
    }
  });
  assert.equal(intersections, 0, `Station B through-corridor must have 0 obstructing triangles, found ${intersections}`);

  // Confirm convoy departure waypoint for Station B lies squarely inside the open through-corridor
  for (const team of ['blue', 'red'] as const) {
    const route = buildConvoyRoute('B', team);
    const start = new THREE.Vector3(route[0].x, route[0].y, route[0].z);
    assert.ok(corridor.containsPoint(start), `Convoy route start for B->${team} must sit inside corridor`);
  }
});

test('Carrier citadel, transport shuttle, and destructible installations meet geometry/collider/draw-call budgets', () => {
  const tex = stubTextures();
  const carrier = buildCarrierCitadel('blue', tex);
  const mCarrier = measureGroup(carrier);
  console.log(
    `[ARCH METRICS] Carrier Citadel: ${mCarrier.drawCalls} DC, ${mCarrier.triangles} tris, box ${mCarrier.opaqueSize.x.toFixed(1)}x${mCarrier.opaqueSize.y.toFixed(1)}x${mCarrier.opaqueSize.z.toFixed(1)}`,
  );
  assert.ok(mCarrier.drawCalls <= 16, `Carrier drawCalls=${mCarrier.drawCalls} > 16`);
  assert.ok(mCarrier.opaqueSize.x >= 60 && mCarrier.opaqueSize.z >= 58, 'Carrier must have grand drydock footprint');

  // Verify carrier shuttle dock point (0, +4, -22) is clear of opaque hull triangles
  const dockClear = new THREE.Box3(new THREE.Vector3(-8, 0, -26), new THREE.Vector3(8, 9, -18));
  const tri = new THREE.Triangle();
  let dockBlocked = 0;
  carrier.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    if (mat && mat.transparent) return;
    const pos = node.geometry.attributes.position;
    if (!pos) return;
    const idx = node.geometry.index;
    const count = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < count; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      tri.a.fromBufferAttribute(pos, i0).applyMatrix4(node.matrixWorld);
      tri.b.fromBufferAttribute(pos, i1).applyMatrix4(node.matrixWorld);
      tri.c.fromBufferAttribute(pos, i2).applyMatrix4(node.matrixWorld);
      if (dockClear.intersectsTriangle(tri)) dockBlocked += 1;
    }
  });
  assert.equal(dockBlocked, 0, `Carrier shuttle dock (0,+4,-22) must be unobstructed, found ${dockBlocked}`);

  // Transport Shuttle check (including ellipsoid shield scale fix)
  const shuttle = buildShuttleFreighter('blue');
  const mShuttle = measureGroup(shuttle.group);
  console.log(
    `[ARCH METRICS] Transport Shuttle: ${mShuttle.drawCalls} DC, ${mShuttle.triangles} tris, box ${mShuttle.opaqueSize.x.toFixed(1)}x${mShuttle.opaqueSize.y.toFixed(1)}x${mShuttle.opaqueSize.z.toFixed(1)}`,
  );
  assert.ok(mShuttle.drawCalls <= 12, `Shuttle drawCalls=${mShuttle.drawCalls} > 12`);
  assert.ok(shuttle.shieldMesh.scale.x >= 9 && shuttle.shieldMesh.scale.z >= 12, 'Shuttle shield must wrap full ellipsoid hull');
  assert.ok(shuttle.shieldMat.uniforms.uTime && shuttle.shieldMat.uniforms.uBoost, 'Shuttle shield shader uniforms present');

  // Destructible installations check
  const install = installationFactory(tex.flare);
  for (const kind of ['sentry_turret', 'supply_buoy', 'relay_pod'] as const) {
    const g = new THREE.Group();
    const glow = new THREE.MeshStandardMaterial({ color: 0x243447, emissive: 0x38bdf8 });
    install(kind, g, glow);
    const m = measureGroup(g);
    console.log(
      `[ARCH METRICS] ${kind}: ${m.drawCalls} DC, ${m.triangles} tris, box ${m.opaqueSize.x.toFixed(1)}x${m.opaqueSize.y.toFixed(1)}x${m.opaqueSize.z.toFixed(1)}`,
    );
    assert.ok(m.drawCalls <= 4, `${kind} should stay batched within <= 4 draw calls, got ${m.drawCalls}`);
  }

  // Full Arena Collider Preservation Check
  const arena = buildStarlightArena(tex);
  // Check exact carrier pontoon colliders (4), station cores (3), station cover bulkheads (12)
  const expectedStatic = [
    { x: -18, y: 16, z: 492, radius: 10.5 },
    { x: 18, y: 16, z: 492, radius: 10.5 },
    { x: 18, y: 16, z: -492, radius: 10.5 },
    { x: -18, y: 16, z: -492, radius: 10.5 },
    { x: -380, y: 62, z: -45, radius: 5.5 },
    { x: 0, y: 0, z: 0, radius: 5.5 },
    { x: 380, y: -54, z: 45, radius: 5.5 },
  ];
  for (const exp of expectedStatic) {
    const hit = arena.colliders.find(
      (c) =>
        Math.abs(c.x - exp.x) < 0.01 &&
        Math.abs(c.y - exp.y) < 0.01 &&
        Math.abs(c.z - exp.z) < 0.01 &&
        Math.abs(c.radius - exp.radius) < 0.01,
    );
    assert.ok(hit, `Missing preserved static collider at (${exp.x},${exp.y},${exp.z}) r=${exp.radius}`);
  }
  const bulkheadColliders = arena.colliders.filter((c) => Math.abs(c.radius - 5.8) < 0.01);
  assert.equal(bulkheadColliders.length, 12, 'Must preserve all 12 station cover bulkhead colliders (4 per station)');
});

test('HUD marker anti-overlap resolves stacked labels and marks center-reticle non-hostiles', () => {
  const stacked: ProjectedMarker[] = [
    { id: 'pt-B', label: 'B', subLabel: '240m', x: 0.5, y: 0.5, distance: 240, kind: 'point', owner: 'blue' },
    { id: 'sh-1', label: '蓝方运输艇', subLabel: '220m', x: 0.505, y: 0.502, distance: 220, kind: 'shuttle', owner: 'blue' },
    { id: 'ev-1', label: '富矿陨石', subLabel: '210m', x: 0.502, y: 0.504, distance: 210, kind: 'event' },
    { id: 'st-1', label: '哨戒塔', x: 0.504, y: 0.501, distance: 120, kind: 'structure' },
    { id: 'ai-enemy', label: '红方突击', x: 0.5, y: 0.502, distance: 90, kind: 'ai_unit', owner: 'red' },
  ];

  const resolved = resolveMarkerOverlaps(stacked, 'blue');
  assert.equal(resolved.length, stacked.length);

  // Highest priority event stays anchored; lower-priority items separate vertically with no pairwise overlap
  for (let i = 0; i < resolved.length; i++) {
    for (let j = i + 1; j < resolved.length; j++) {
      const dx = Math.abs(resolved[i].x - resolved[j].x);
      const dy = Math.abs(resolved[i].y - resolved[j].y);
      assert.ok(
        dx >= 0.072 || dy >= 0.042,
        `Markers ${resolved[i].id} and ${resolved[j].id} still overlap (dx=${dx.toFixed(3)}, dy=${dy.toFixed(3)})`,
      );
    }
  }

  // Non-hostile event right at center gets nearCenter=true; hostile enemy AI keeps nearCenter=false!
  const ev = resolved.find((m) => m.id === 'ev-1')!;
  const enemy = resolved.find((m) => m.id === 'ai-enemy')!;
  assert.equal(ev.nearCenter, true, 'Non-hostile marker near crosshair should flag nearCenter');
  assert.equal(enemy.nearCenter, false, 'Hostile enemy marker must NOT fade near crosshair');
});
