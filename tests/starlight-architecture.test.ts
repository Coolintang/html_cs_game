import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  buildCarrierCitadel,
  buildShuttleFreighter,
  buildStationArchitecture,
} from '../src/games/starlight-guard/orbitalArchitecture.ts';
import { installationFactory, resourceCore } from '../src/games/starlight-guard/resourceWorks.ts';
import { buildStarlightArena } from '../src/games/starlight-guard/starlightArena.ts';
import { StarlightConvoyVisuals } from '../src/games/starlight-guard/starlightConvoy.ts';
import {
  classifyHitFeedbackKind,
  estimateMarkerRect,
  resolveMarkerOverlaps,
} from '../src/games/starlight-guard/engine/StarlightHudProjector.ts';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import { BLUE_CARRIER_POS, RED_CARRIER_POS } from '../src/shared/starlight/simConfig.ts';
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

function extractOpaqueTriangles(root: THREE.Object3D): THREE.Triangle[] {
  root.updateMatrixWorld(true);
  const out: THREE.Triangle[] = [];
  root.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    if (!mat || mat.transparent) return;
    const pos = node.geometry.attributes.position;
    if (!pos) return;
    const idx = node.geometry.index;
    const count = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < count; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      out.push(
        new THREE.Triangle(
          new THREE.Vector3().fromBufferAttribute(pos, i0).applyMatrix4(node.matrixWorld),
          new THREE.Vector3().fromBufferAttribute(pos, i1).applyMatrix4(node.matrixWorld),
          new THREE.Vector3().fromBufferAttribute(pos, i2).applyMatrix4(node.matrixWorld),
        ),
      );
    }
  });
  return out;
}

/**
 * Software rasterizer projecting opaque triangles into a 96x96 binary silhouette buffer
 * from an arbitrary orthographic viewing direction (simulating the 96px grayscale silhouette check).
 */
function rasterizeSilhouette96(
  root: THREE.Object3D,
  viewDir: THREE.Vector3,
  upHint: THREE.Vector3,
  extent = 46,
  ignoreEmissive = false,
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
    if (!mat || mat.transparent) return;
    if (ignoreEmissive && mat instanceof THREE.MeshBasicMaterial) return;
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

test('Stations A, B, C have unmistakably distinct 96px silhouettes (including unlit/no-emissive) and layered tonal contrast', () => {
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

  assert.ok(mA.opaqueSize.y >= 65, `Station A should be tall vertical spire, got H=${mA.opaqueSize.y}`);
  assert.ok(mB.opaqueSize.x >= 78, `Station B should be wide horizontal mega-port, got W=${mB.opaqueSize.x}`);
  assert.ok(mC.opaqueBox.min.y <= -24, `Station C should extend deep below with captured asteroid, got minY=${mC.opaqueBox.min.y}`);

  assert.ok(mA.drawCalls <= 20, `Station A drawCalls=${mA.drawCalls} > 20`);
  assert.ok(mB.drawCalls <= 20, `Station B drawCalls=${mB.drawCalls} > 20`);
  assert.ok(mC.drawCalls <= 24, `Station C drawCalls=${mC.drawCalls} > 24`);

  // Verify Station B has zero floating torus hoops outside the portal
  let stationBTorusCount = 0;
  stB.traverseVisible((node) => {
    if (node instanceof THREE.Mesh && node.geometry instanceof THREE.TorusGeometry) {
      stationBTorusCount += 1;
    }
  });
  assert.equal(stationBTorusCount, 0, 'Station B must not rely on floating TorusGeometry hoops');

  // Verify dark structural metal vs light ceramic vertex-color contrast survives without emissive
  for (const [label, grp] of [['A', stA], ['B', stB], ['C', stC]] as const) {
    let minLum = 1;
    let maxLum = 0;
    grp.traverseVisible((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const col = node.geometry.attributes.color;
      if (!col) return;
      for (let i = 0; i < col.count; i++) {
        const lum = 0.2126 * col.getX(i) + 0.7152 * col.getY(i) + 0.0722 * col.getZ(i);
        if (lum < minLum) minLum = lum;
        if (lum > maxLum) maxLum = lum;
      }
    });
    assert.ok(
      maxLum - minLum >= 0.35,
      `Station ${label} unlit tonal contrast too flat (min=${minLum.toFixed(2)}, max=${maxLum.toFixed(2)})`,
    );
  }

  const views: Array<{ name: string; dir: THREE.Vector3; up: THREE.Vector3 }> = [
    { name: 'blue_approach(+Z)', dir: new THREE.Vector3(0, 0.04, 1), up: new THREE.Vector3(0, 1, 0) },
    { name: 'red_approach(-Z)', dir: new THREE.Vector3(0, 0.04, -1), up: new THREE.Vector3(0, 1, 0) },
    { name: 'top_down(+Y)', dir: new THREE.Vector3(0, 1, 0.02), up: new THREE.Vector3(0, 0, -1) },
    { name: 'bottom_up(-Y)', dir: new THREE.Vector3(0, -1, 0.02), up: new THREE.Vector3(0, 0, 1) },
  ];

  for (const v of views) {
    const sA = rasterizeSilhouette96(stA, v.dir, v.up, 46, true);
    const sB = rasterizeSilhouette96(stB, v.dir, v.up, 46, true);
    const sC = rasterizeSilhouette96(stC, v.dir, v.up, 46, true);
    const iouAB = silhouetteIoU(sA, sB);
    const iouBC = silhouetteIoU(sB, sC);
    const iouAC = silhouetteIoU(sA, sC);
    console.log(
      `[UNLIT SILHOUETTE 96px ${v.name}] IoU(A,B)=${iouAB.toFixed(3)} IoU(B,C)=${iouBC.toFixed(3)} IoU(A,C)=${iouAC.toFixed(3)}`,
    );
    assert.ok(iouAB < 0.62, `${v.name}: A and B silhouette IoU too high (${iouAB.toFixed(3)})`);
    assert.ok(iouBC < 0.62, `${v.name}: B and C silhouette IoU too high (${iouBC.toFixed(3)})`);
    assert.ok(iouAC < 0.62, `${v.name}: A and C silhouette IoU too high (${iouAC.toFixed(3)})`);
  }
});

test('Full 6-route fine-step shuttle audit: nozzle/plume/bridge alignment, pitch, transitions, reconnect, and zero hull clipping', () => {
  const tex = stubTextures();
  const arena = buildStarlightArena(tex);
  const routes: Array<{ id: ControlPointId; team: 'blue' | 'red' }> = [
    { id: 'A', team: 'blue' },
    { id: 'A', team: 'red' },
    { id: 'B', team: 'blue' },
    { id: 'B', team: 'red' },
    { id: 'C', team: 'blue' },
    { id: 'C', team: 'red' },
  ];

  const vNozzle = new THREE.Vector3();
  const vTip = new THREE.Vector3();
  const vBridge = new THREE.Vector3();
  const vStern = new THREE.Vector3();
  const vAxis = new THREE.Vector3();
  const vVel = new THREE.Vector3();

  for (const { id, team } of routes) {
    const sim = new StarlightWarSim({ roomId: 'audit', enableAi: false, seed: 123, firstEventDelaySec: 200 });
    const st = sim.stations.find((s) => s.id === id)!;
    st.owner = team;
    st.stock = st.stockCap;

    const convoy = new StarlightConvoyVisuals(tex);
    const point = arena.controlPoints.find((p) => p.id === id)!;
    const carrier = buildCarrierCitadel(team, tex);
    carrier.position.copy(team === 'blue' ? BLUE_CARRIER_POS : RED_CARRIER_POS);
    carrier.rotation.y = team === 'blue' ? 0 : Math.PI;
    const staticTris = [
      ...extractOpaqueTriangles(point.ringMesh.parent!),
      ...extractOpaqueTriangles(carrier),
    ];

    const dt = 0.05; // 5x finer than audit-starlight.mjs!
    let shuttleId = '';
    let prevPos: THREE.Vector3 | null = null;
    let prevStatus: string | null = null;
    let prevYaw: number | null = null;
    let launchTransitionChecked = false;
    let dockingChecked = false;
    let slopeChecked = false;
    let midRouteSnap: ReturnType<StarlightWarSim['getSnapshot']> | null = null;
    let midRouteVel = new THREE.Vector3();
    let enRouteFrames = 0;
    let loadingFrames = 0;
    let dockingFrames = 0;
    const zeroVec = new THREE.Vector3();

    for (let step = 0; step < 2000; step++) {
      sim.step(dt);
      const snap = sim.getSnapshot();
      convoy.syncAndAnimate(dt, sim.matchTime, snap, '', zeroVec);

      const sh = snap.shuttles.find((s) => s.originStationId === id && s.team === team);
      if (!sh) {
        if (shuttleId) break; // completed delivery!
        continue;
      }
      if (sh.status === 'delivered') break;
      shuttleId = sh.id;
      const vis = (convoy as unknown as { shuttles: Map<string, any> }).shuttles.get(sh.id);
      assert.ok(vis, `Missing shuttle visual for ${id}->${team}`);
      vis.group.updateMatrixWorld(true);

      // 1. Fine-step swept hull clearance against station + carrier
      const hullBox = new THREE.Box3();
      vis.group.traverseVisible((node: THREE.Object3D) => {
        if (!(node instanceof THREE.Mesh)) return;
        const mat = Array.isArray(node.material) ? node.material[0] : node.material;
        if (!mat || mat.transparent) return;
        const pos = node.geometry.attributes.position;
        if (!pos) return;
        const p = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          hullBox.expandByPoint(p.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld));
        }
      });

      const nearStation = Math.hypot(sh.position.x - point.position.x, sh.position.z - point.position.z) < 75;
      const nearCarrier = Math.hypot(sh.position.x - carrier.position.x, sh.position.z - carrier.position.z) < 90;
      if (nearStation || nearCarrier) {
        for (const tri of staticTris) {
          assert.equal(
            hullBox.intersectsTriangle(tri),
            false,
            `Hull triangle hit on ${id}->${team} (${sh.status}) at (${sh.position.x.toFixed(1)}, ${sh.position.y.toFixed(1)}, ${sh.position.z.toFixed(1)})`,
          );
        }
      }

      // 2. Loading vs En-Route vs Docking state continuity
      if (sh.status === 'loading') {
        loadingFrames += 1;
        assert.equal(vis.beamMesh.visible, true, `${id}->${team} loading must show cargo beam`);
        assert.ok(vis.plumeMeshes[0].scale.z < 0.38, `${id}->${team} loading plumes must stay retracted`);
        assert.ok(vis.plumeMat.opacity <= 0.25, `${id}->${team} loading plumes must stay dimmed`);
      } else if (sh.status === 'docking') {
        dockingFrames += 1;
        dockingChecked = true;
        assert.equal(vis.beamMesh.visible, true, `${id}->${team} docking should engage cargo offload transfer beam`);
        assert.ok(vis.plumeMat.opacity <= 0.25, `${id}->${team} docking plumes must dim immediately`);
        if (dockingFrames >= 8) {
          assert.ok(vis.plumeMeshes[0].scale.z < 0.4, `${id}->${team} docking plumes must smoothly retract`);
        }
      } else if (sh.status === 'en_route') {
        enRouteFrames += 1;
        assert.equal(vis.beamMesh.visible, false, `${id}->${team} en_route must hide loading beam`);
        if (prevStatus === 'loading' && prevYaw !== null) {
          let dYaw = (vis.currentYaw - prevYaw + Math.PI) % (Math.PI * 2);
          if (dYaw < 0) dYaw += Math.PI * 2;
          dYaw = Math.abs(dYaw - Math.PI);
          assert.ok(
            dYaw < 0.35,
            `${id}->${team} had launch yaw snap of ${dYaw.toFixed(2)} rad on loading->en_route`,
          );
          launchTransitionChecked = true;
        }

        if (prevPos) {
          vVel.set(sh.position.x - prevPos.x, sh.position.y - prevPos.y, sh.position.z - prevPos.z);
          const speed = vVel.length() / dt;
          if (speed > 20) {
            const velDir = vVel.clone().normalize();
            // Wait 0.4s after launch/waypoint turn to settle smoothing before strict 0.95 alignment check
            if (enRouteFrames > 10 && enRouteFrames % 5 === 0) {
              // Check every individual nozzle -> plumeTip vector points opposite velocity
              for (let k = 0; k < vis.markers.nozzles.length; k++) {
                vis.markers.nozzles[k].getWorldPosition(vNozzle);
                vis.markers.plumeTips[k].getWorldPosition(vTip);
                const exhaustDot = vAxis.subVectors(vTip, vNozzle).normalize().dot(velDir);
                assert.ok(
                  exhaustDot < -0.92,
                  `${id}->${team} nozzle[${k}] exhaust misaligned (dot=${exhaustDot.toFixed(3)})`,
                );
              }
              // Check stern -> bridge vector points along velocity
              vis.markers.stern.getWorldPosition(vStern);
              vis.markers.bridge.getWorldPosition(vBridge);
              const noseDot = vAxis.subVectors(vBridge, vStern).normalize().dot(velDir);
              assert.ok(
                noseDot > 0.92,
                `${id}->${team} stern->bridge misaligned (dot=${noseDot.toFixed(3)})`,
              );
              if (Math.abs(velDir.y) > 0.08) {
                assert.ok(
                  Math.sign(vis.currentPitch) === Math.sign(velDir.y),
                  `${id}->${team} pitch (${vis.currentPitch.toFixed(3)}) disagrees with climb/dive vel.y=${velDir.y.toFixed(3)}`,
                );
                slopeChecked = true;
              }
            }
            if (!midRouteSnap && enRouteFrames === 80) {
              midRouteSnap = structuredClone(snap);
              midRouteVel.copy(velDir);
            }
          }
        }
      }

      prevPos = new THREE.Vector3(sh.position.x, sh.position.y, sh.position.z);
      prevStatus = sh.status;
      prevYaw = vis.currentYaw;
    }

    assert.ok(loadingFrames > 5, `${id}->${team} never observed loading phase`);
    assert.ok(launchTransitionChecked, `${id}->${team} never observed loading->en_route transition`);
    assert.ok(dockingChecked, `${id}->${team} never observed docking phase`);
    assert.ok(enRouteFrames > 80, `${id}->${team} en_route too short`);
    if (id !== 'B') {
      assert.ok(slopeChecked, `${id}->${team} should verify non-zero pitch on climbing/descending corridor`);
    }

    // 3. First-frame reconnect check: fresh StarlightConvoyVisuals joining mid-en_route
    assert.ok(midRouteSnap, `${id}->${team} missing mid-route snapshot for reconnect test`);
    const freshConvoy = new StarlightConvoyVisuals(tex);
    freshConvoy.syncAndAnimate(0.016, 12.5, midRouteSnap, '', zeroVec);
    const freshVis = (freshConvoy as unknown as { shuttles: Map<string, any> }).shuttles.get(shuttleId);
    assert.ok(freshVis, `${id}->${team} reconnect shuttle missing on first frame`);
    freshVis.group.updateMatrixWorld(true);
    freshVis.markers.stern.getWorldPosition(vStern);
    freshVis.markers.bridge.getWorldPosition(vBridge);
    const reconNoseDot = vAxis.subVectors(vBridge, vStern).normalize().dot(midRouteVel);
    assert.ok(reconNoseDot > 0.95, `${id}->${team} reconnect frame-0 bridge dot=${reconNoseDot.toFixed(3)} < 0.95`);
    for (let k = 0; k < freshVis.markers.nozzles.length; k++) {
      freshVis.markers.nozzles[k].getWorldPosition(vNozzle);
      freshVis.markers.plumeTips[k].getWorldPosition(vTip);
      const reconPlumeDot = vAxis.subVectors(vTip, vNozzle).normalize().dot(midRouteVel);
      assert.ok(
        reconPlumeDot < -0.95,
        `${id}->${team} reconnect frame-0 nozzle[${k}] dot=${reconPlumeDot.toFixed(3)} > -0.95`,
      );
    }
    assert.ok(freshVis.plumeMat.opacity >= 0.5, `${id}->${team} reconnect mid-en_route plumes should be lit`);
  }
});

test('Blue & Red carriers have distinct silhouettes, clear docks, and preserved arena colliders', () => {
  const tex = stubTextures();
  const blueCarrier = buildCarrierCitadel('blue', tex);
  const redCarrier = buildCarrierCitadel('red', tex);
  const mBlue = measureGroup(blueCarrier);
  const mRed = measureGroup(redCarrier);

  console.log(
    `[ARCH METRICS] Blue Carrier: ${mBlue.drawCalls} DC, ${mBlue.triangles} tris, box ${mBlue.opaqueSize.x.toFixed(1)}x${mBlue.opaqueSize.y.toFixed(1)}x${mBlue.opaqueSize.z.toFixed(1)}`,
  );
  console.log(
    `[ARCH METRICS] Red Carrier:  ${mRed.drawCalls} DC, ${mRed.triangles} tris, box ${mRed.opaqueSize.x.toFixed(1)}x${mRed.opaqueSize.y.toFixed(1)}x${mRed.opaqueSize.z.toFixed(1)}`,
  );
  assert.ok(mBlue.drawCalls <= 16 && mRed.drawCalls <= 16, 'Carrier drawCalls > 16');
  assert.ok(mBlue.opaqueSize.x >= 60 && mBlue.opaqueSize.z >= 58, 'Carrier must have grand drydock footprint');

  // Verify Blue (asymmetric twin-tower) vs Red (central forward-swept citadel + V-fins) differ in silhouette!
  const blueFront = rasterizeSilhouette96(blueCarrier, new THREE.Vector3(0, 0.05, -1), new THREE.Vector3(0, 1, 0), 54, true);
  const redFront = rasterizeSilhouette96(redCarrier, new THREE.Vector3(0, 0.05, -1), new THREE.Vector3(0, 1, 0), 54, true);
  const carrierIoU = silhouetteIoU(blueFront, redFront);
  console.log(`[CARRIER SILHOUETTE 96px] Front IoU(Blue,Red)=${carrierIoU.toFixed(3)}`);
  assert.ok(carrierIoU < 0.88, `Blue and Red carriers should have distinct silhouettes, got IoU=${carrierIoU.toFixed(3)}`);

  // Shuttle & installations draw-call budgets
  const shuttle = buildShuttleFreighter('blue');
  const mShuttle = measureGroup(shuttle.group);
  console.log(
    `[ARCH METRICS] Transport Shuttle: ${mShuttle.drawCalls} DC, ${mShuttle.triangles} tris, box ${mShuttle.opaqueSize.x.toFixed(1)}x${mShuttle.opaqueSize.y.toFixed(1)}x${mShuttle.opaqueSize.z.toFixed(1)}`,
  );
  assert.ok(mShuttle.drawCalls <= 12, `Shuttle drawCalls=${mShuttle.drawCalls} > 12`);
  assert.ok(shuttle.shieldMesh.scale.x >= 9 && shuttle.shieldMesh.scale.z >= 12, 'Shuttle shield must wrap full ellipsoid hull');
  assert.equal(shuttle.markers.nozzles.length, 2, 'Shuttle should expose 2 main nozzle markers');
  assert.equal(shuttle.markers.plumeTips.length, 2, 'Shuttle should expose 2 plume tip markers');

  // Full Arena Collider Preservation Check
  const arena = buildStarlightArena(tex);
  const expectedStatic = [
    { x: -18, y: 16, z: 1092, radius: 10.5 },
    { x: 18, y: 16, z: 1092, radius: 10.5 },
    { x: 18, y: 16, z: -1092, radius: 10.5 },
    { x: -18, y: 16, z: -1092, radius: 10.5 },
    { x: -855, y: 62, z: -101.25, radius: 5.5 },
    { x: 0, y: 0, z: 0, radius: 5.5 },
    { x: 855, y: -54, z: 101.25, radius: 5.5 },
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

test('HUD text-rect anti-overlap handles long Chinese callsigns across 1366x768, 844x390, and 390x844, plus hit feedback & CSS checks', () => {
  const longStacked: ProjectedMarker[] = [
    { id: 'ev-1', label: '预警 · 富矿陨石带核心', subLabel: '210m · 24s', x: 0.5, y: 0.5, distance: 210, kind: 'event' },
    { id: 'sh-1', label: '蓝方运输艇 (240)', subLabel: '护航中 · 220m', x: 0.51, y: 0.502, distance: 220, kind: 'shuttle', owner: 'blue', hpRatio: 0.9 },
    { id: 'rp-1', label: '星穹守望者·深空巡航一号', subLabel: '145m', x: 0.505, y: 0.504, distance: 145, kind: 'remote_player', owner: 'blue', hpRatio: 1 },
    { id: 'ai-enemy', label: '赤焰游隼突击队长 [突击]', subLabel: '92m', x: 0.5, y: 0.502, distance: 92, kind: 'ai_unit', owner: 'red', hpRatio: 0.7 },
    { id: 'ping-1', label: '集火拦截 · 星穹守望者一号', subLabel: '180m · 8s', x: 0.94, y: 0.5, distance: 180, kind: 'ping', owner: 'blue' },
  ];

  for (const [vw, vh] of [[1366, 768], [844, 390], [390, 844]] as const) {
    const resolved = resolveMarkerOverlaps(longStacked, 'blue', vw, vh);
    assert.equal(resolved.length, longStacked.length);

    // Every resolved label must stay inside viewport bounds and not overlap any peer's text rect
    for (let i = 0; i < resolved.length; i++) {
      const a = resolved[i];
      const ra = estimateMarkerRect(a, Boolean(a.compact), vw, vh);
      assert.ok(
        a.x - ra.halfW >= 0.005 && a.x + ra.halfW <= 0.995,
        `${vw}x${vh}: marker ${a.id} clips horizontally (x=${a.x.toFixed(3)}, halfW=${ra.halfW.toFixed(3)})`,
      );
      for (let j = i + 1; j < resolved.length; j++) {
        const b = resolved[j];
        const rb = estimateMarkerRect(b, Boolean(b.compact), vw, vh);
        const overlapX = Math.abs(a.x - b.x) < ra.halfW + rb.halfW - 1e-4;
        const overlapY = Math.abs(a.y - b.y) < ra.halfH + rb.halfH - 1e-4;
        assert.ok(
          !(overlapX && overlapY),
          `${vw}x${vh}: text rects for ${a.id} and ${b.id} still overlap`,
        );
      }
    }

    const ev = resolved.find((m) => m.id === 'ev-1')!;
    const enemy = resolved.find((m) => m.id === 'ai-enemy')!;
    assert.equal(ev.nearCenter, true, `${vw}x${vh}: non-hostile marker near crosshair should flag nearCenter`);
    assert.equal(enemy.nearCenter, false, `${vw}x${vh}: hostile marker must NOT fade near crosshair`);
  }

  // Hit receipt feedback classification: non-critical trait hits MUST NOT map to 'critical'
  assert.equal(classifyHitFeedbackKind({ hit: false }), null);
  assert.equal(classifyHitFeedbackKind({ hit: true }), 'normal');
  assert.equal(classifyHitFeedbackKind({ hit: true, trait: 'blade', critical: false }), 'trait');
  assert.equal(classifyHitFeedbackKind({ hit: true, trait: 'siege', critical: false }), 'trait');
  assert.equal(classifyHitFeedbackKind({ hit: true, trait: 'focus', critical: false }), 'trait');
  assert.equal(classifyHitFeedbackKind({ hit: true, trait: 'focus', critical: true }), 'critical');
  assert.equal(classifyHitFeedbackKind({ hit: true, guarded: true, critical: true }), 'guarded');

  // Verify flight.css contains responsive anti-overlap & wrap constraints for 844x390 and 390x844
  const css = fs.readFileSync(path.resolve('src/games/starlight-guard/flight.css'), 'utf8');
  assert.ok(css.includes('flex-wrap: wrap'), 'flight.css .sg-actions must allow wrapping on narrow viewports');
  assert.ok(css.includes('calc(100vw - 38vw - 32px)'), 'flight.css must bound .sg-nav between .sg-port and .sg-starboard at 844x390');
  assert.ok(css.includes('bottom: 78px'), 'flight.css must elevate .sg-port/.sg-starboard above wrapped .sg-nav at 390x844');
});

test('Transfer verification (untuned object): sentry_turret azimuth gap, +Z lookAt aiming alignment, and damaged state integrity', () => {
  const tex = stubTextures();
  const install = installationFactory(tex.flare);
  const root = new THREE.Group();
  root.position.set(120, 24, -85);
  const glow = new THREE.MeshStandardMaterial({ color: 0x243447, emissive: 0x38bdf8, emissiveIntensity: 1.0 });
  const spinPart = install('sentry_turret', root, glow);

  const m = measureGroup(root);
  console.log(
    `[TRANSFER VERIFY] sentry_turret: ${m.drawCalls} DC, ${m.triangles} tris, box ${m.opaqueSize.x.toFixed(1)}x${m.opaqueSize.y.toFixed(1)}x${m.opaqueSize.z.toFixed(1)}`,
  );
  assert.ok(m.drawCalls <= 4, `sentry_turret drawCalls=${m.drawCalls} > 4`);
  assert.notEqual(spinPart, root, 'sentry_turret must separate static base from rotating azimuth/elevation head');

  // Verify muzzle geometry extends along local +Z so Three.js Object3D.lookAt(targetPos) points barrels at target
  spinPart.updateMatrixWorld(true);
  const localBox = new THREE.Box3();
  const v = new THREE.Vector3();
  spinPart.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const pos = node.geometry.attributes.position;
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      localBox.expandByPoint(v.fromBufferAttribute(pos, i));
    }
  });
  assert.ok(
    localBox.max.z > Math.abs(localBox.min.z) + 1.5,
    `sentry_turret barrels must extend forward along +Z for lookAt() (minZ=${localBox.min.z.toFixed(2)}, maxZ=${localBox.max.z.toFixed(2)})`,
  );

  // Aim at 3 distinct 3D targets (level, high-above, oblique-below) and confirm barrel +Z axis matches target vector
  const muzzleLocal = new THREE.Vector3(0, 0, localBox.max.z);
  const originWorld = new THREE.Vector3();
  const muzzleWorld = new THREE.Vector3();
  const targets = [
    new THREE.Vector3(240, 24, -85),
    new THREE.Vector3(80, 95, -20),
    new THREE.Vector3(160, -30, -210),
  ];
  for (const target of targets) {
    spinPart.rotation.order = 'YXZ';
    spinPart.lookAt(target);
    root.updateMatrixWorld(true);
    spinPart.getWorldPosition(originWorld);
    muzzleWorld.copy(muzzleLocal).applyMatrix4(spinPart.matrixWorld);
    const barrelDir = muzzleWorld.sub(originWorld).normalize();
    const targetDir = target.clone().sub(originWorld).normalize();
    const dot = barrelDir.dot(targetDir);
    assert.ok(dot > 0.999, `sentry_turret lookAt barrel alignment failed (dot=${dot.toFixed(4)})`);
  }

  // Confirm arena sentry_turret nodes carry valid hp/maxHp/spinPart/alive state for damage & destruction transitions
  const arena = buildStarlightArena(tex);
  const turrets = arena.destructibles.filter((d) => d.kind === 'sentry_turret');
  assert.ok(turrets.length >= 4, `Expected >= 4 arena sentry_turret nodes, found ${turrets.length}`);
  for (const t of turrets) {
    assert.equal(t.alive, true);
    assert.ok(t.hp > 0 && t.maxHp >= t.hp);
    assert.ok(t.spinPart && t.spinPart !== t.group);
  }
});


test('Recon overlay draws the remaining enemy path, then hides it immediately on switch', () => {
  const sim = new StarlightWarSim({ seed: 91, enableAi: false });
  const { player } = sim.joinOrReconnect({
    name: 'recon', sessionToken: 'intel-overlay', team: 'blue', unitId: 'valkyrie-vx42',
  });
  sim.stations[0].owner = 'red';
  sim.stations[1].owner = 'blue';
  for (const st of sim.stations.slice(0, 2)) st.stock = 150;
  const visual = new StarlightConvoyVisuals(stubTextures());
  const lines = (visual as unknown as { intelLines: THREE.Line[] }).intelLines;
  const draw = () => visual.syncAndAnimate(1 / 30, sim.matchTime,
    sim.getSnapshotForPlayer(player.id), player.id, new THREE.Vector3());
  sim.step(1 / 30);
  draw();
  assert.equal(lines.filter(l => l.visible).length, 1);
  assert.equal(lines[0].geometry.drawRange.count, 5);
  for (let i = 0; i < 700; i++) sim.step(1 / 30);
  draw();
  const sh = sim.shuttles.find(s => s.team === 'red')!;
  assert.ok(sh.waypointIndex > 0);
  assert.equal(lines[0].geometry.drawRange.count, 5 - sh.waypointIndex);
  const start = new THREE.Vector3().fromBufferAttribute(lines[0].geometry.getAttribute('position'), 0);
  assert.ok(start.distanceTo(new THREE.Vector3().copy(sh.position)) < 0.1);
  assert.ok(sim.selectUnit(player.id, 'aegis-mk1').ok);
  draw();
  assert.ok(lines.every(l => !l.visible));
});
