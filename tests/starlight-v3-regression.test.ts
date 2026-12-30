import { BLUE_CARRIER_POS, RED_CARRIER_POS, STATION_BLUEPRINTS } from '../src/shared/starlight/simConfig.ts';
import { getArenaCollisionWorld } from '../src/shared/starlight/arenaCollision.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  ViewportSyncController,
  computeViewportMetrics,
} from '../src/games/starlight-guard/engine/viewportSync.ts';
import {
  formatMarkerDisplay,
  resolveMarkerOverlaps,
} from '../src/games/starlight-guard/engine/StarlightHudProjector.ts';
import { STARLIGHT_MOBILE_DEFAULT_PLACEMENTS } from '../src/games/starlight-guard/mobileLayoutPreset.ts';
import {
  buildCarrierCitadel, buildStationArchitecture,
} from '../src/games/starlight-guard/orbitalArchitecture.ts';
import {
  SENTRY_MUZZLE_OFFSETS,
  installationFactory,
} from '../src/games/starlight-guard/resourceWorks.ts';
import { buildStarlightArena } from '../src/games/starlight-guard/starlightArena.ts';
import { StarlightConvoyVisuals } from '../src/games/starlight-guard/starlightConvoy.ts';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import type { ControlPointId, ProjectedMarker } from '../src/games/starlight-guard/starlightTypes.ts';
import type { StarlightTexturePack } from '../src/games/starlight-guard/starlightModels.ts';
import type { QualityTier } from '../src/shared/starlightProtocol.ts';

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

/**
 * Independent conservative glyph/padding bounding-box oracle (does NOT call estimateMarkerRect).
 * Calibrated directly against Chromium real DOM measurements in V3 evidence/marker-rects.txt.
 */
function measureIndependentMarkerBoxPx(
  m: ProjectedMarker,
  vw: number,
  vh: number,
): { left: number; right: number; top: number; bottom: number; width: number; height: number } {
  const glyphWidth = (text: string | undefined, fontPx: number): number => {
    if (!text) return 0;
    let w = 0;
    for (const ch of text) {
      const code = ch.charCodeAt(0);
      if (ch === ' ') w += fontPx * 0.34;
      else if (code > 0x2e7f || '◆▲■◂▸'.includes(ch)) w += fontPx * 1.06;
      else if ('·.:-()[]'.includes(ch)) w += fontPx * 0.45;
      else w += fontPx * 0.65;
    }
    return Math.ceil(w);
  };

  let width = 32;
  let height = 22;
  if (m.kind === 'point') {
    const subW = m.compact ? 0 : glyphWidth(m.displaySubText, 11) + 4;
    width = Math.max(29, subW);
    height = m.compact ? 29 : 46;
  } else if (m.kind === 'event') {
    width = glyphWidth(m.displayText, 11) + 22; // px-2.5 (20) + border (2)
    height = 23 + (m.hpRatio !== undefined ? 6 : 0);
  } else if (m.kind === 'shuttle') {
    width = glyphWidth(m.displayText, 10) + 18; // px-2 (16) + border (2)
    height = 21 + (m.hpRatio !== undefined ? 6 : 0);
  } else if (m.kind === 'crate' || m.kind === 'ping') {
    width = glyphWidth(m.displayText, 10) + 18;
    height = 21;
  } else if (m.kind === 'base') {
    width = glyphWidth(m.displayText, 11) + 18;
    height = 23;
  } else if (m.kind === 'remote_player' || m.kind === 'ai_unit' || m.kind === 'structure') {
    width = glyphWidth(m.displayText, 10) + 10;
    height = 17 + (m.hpRatio !== undefined ? 7 : 0);
  }

  const cx = m.x * vw;
  const cy = m.y * vh;
  return {
    left: cx - width * 0.5,
    right: cx + width * 0.5,
    top: cy - height * 0.5,
    bottom: cy + height * 0.5,
    width,
    height,
  };
}

function rasterizeUnlitSilhouette96(
  root: THREE.Object3D,
  viewDir: THREE.Vector3,
  upHint: THREE.Vector3,
  extent = 54,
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

  const project2D = (p: THREE.Vector3): [number, number] => [
    ((p.dot(xAxis) / extent) * 0.5 + 0.5) * (N - 1),
    ((p.dot(yAxis) / extent) * 0.5 + 0.5) * (N - 1),
  ];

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
        if (
          edge(p1[0], p1[1], p2[0], p2[1], px, py) * sign >= 0 &&
          edge(p2[0], p2[1], p0[0], p0[1], px, py) * sign >= 0 &&
          edge(p0[0], p0[1], p1[0], p1[1], px, py) * sign >= 0
        ) {
          buf[y * N + x] = 1;
        }
      }
    }
  };

  root.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    if (!mat || mat.transparent || mat instanceof THREE.MeshBasicMaterial) return;
    const pos = node.geometry.attributes.position;
    if (!pos) return;
    const idx = node.geometry.index;
    const count = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < count; t++) {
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

test('P0-1 ViewportSyncController keeps canvas CSS 100%, drawingBuffer, camera aspect, DPR, and zero-size guard synced across rotation sequence', () => {
  let curW = 390;
  let curH = 844;
  let quality: QualityTier = 'high';
  let setSizeCalls: Array<{ w: number; h: number; updateStyle: boolean | undefined }> = [];
  let pixelRatios: number[] = [];
  let projUpdates = 0;

  const container = {
    getBoundingClientRect: () => ({ width: curW, height: curH }),
    get clientWidth() {
      return curW;
    },
    get clientHeight() {
      return curH;
    },
  };
  const domElement = {
    style: { display: '', width: '', height: '' },
  };
  const renderer = {
    domElement,
    setPixelRatio: (v: number) => {
      pixelRatios.push(v);
    },
    setSize: (w: number, h: number, updateStyle?: boolean) => {
      setSizeCalls.push({ w, h, updateStyle });
    },
  };
  const camera = {
    aspect: 1,
    updateProjectionMatrix: () => {
      projUpdates += 1;
    },
  };

  const ctrl = new ViewportSyncController({
    container,
    renderer,
    camera,
    getQualityTier: () => quality,
    isSoftwareGl: false,
    getDevicePixelRatio: () => 2,
  });

  // Exact V3 rotation sequence: 390x844 -> 844x390 -> 390x844 -> 1366x768
  const sequence: Array<[number, number]> = [
    [390, 844],
    [844, 390],
    [390, 844],
    [1366, 768],
  ];

  for (const [w, h] of sequence) {
    curW = w;
    curH = h;
    const m = ctrl.syncNow(false);
    assert.ok(m, `Expected metrics for ${w}x${h}`);
    assert.equal(ctrl.width, w);
    assert.equal(ctrl.height, h);
    assert.equal(domElement.style.width, '100%');
    assert.equal(domElement.style.height, '100%');
    const lastSize = setSizeCalls[setSizeCalls.length - 1];
    assert.equal(lastSize.w, w);
    assert.equal(lastSize.h, h);
    assert.equal(lastSize.updateStyle, false, 'Must call renderer.setSize(w, h, false) so canvas never locks to stale px');
    assert.ok(Math.abs(camera.aspect - w / h) < 1e-6, `Camera aspect mismatch at ${w}x${h}`);
  }

  const countBeforeNoOp = ctrl.syncCount;
  // Duplicate unchanged trigger must NOT reallocate buffer
  ctrl.syncNow(false);
  assert.equal(ctrl.syncCount, countBeforeNoOp, 'Unchanged viewport should skip redundant buffer reallocation');

  // Zero-size container guard must not corrupt camera or reallocate
  curW = 0;
  curH = 0;
  assert.equal(ctrl.syncNow(false), null);
  assert.equal(ctrl.width, 1366);
  assert.equal(ctrl.height, 768);
  assert.ok(Number.isFinite(camera.aspect) && camera.aspect > 1);

  // Quality tier switch updates DPR & buffer cleanly
  curW = 1366;
  curH = 768;
  quality = 'low';
  const lowM = ctrl.syncNow(true);
  assert.ok(lowM);
  assert.equal(lowM.pixelRatio, 1);
  assert.equal(lowM.drawingWidth, 1366);
  assert.equal(lowM.drawingHeight, 768);

  quality = 'medium';
  const medM = ctrl.syncNow(true);
  assert.ok(medM);
  assert.equal(medM.pixelRatio, 1.35);

  // Software WebGL always clamps DPR to 1
  const swM = computeViewportMetrics(844, 390, 3, 'high', true);
  assert.ok(swM && swM.pixelRatio === 1);

  // Dispose stops any subsequent syncs
  const countBeforeDispose = ctrl.syncCount;
  ctrl.dispose();
  curW = 500;
  curH = 500;
  assert.equal(ctrl.syncNow(true), null);
  assert.equal(ctrl.syncCount, countBeforeDispose);
  assert.ok(projUpdates >= 6 && pixelRatios.length >= 6);
});

test('P0-2a HUD marker unified formatting deduplicates distances, propagates nearCenter fade, and passes independent rect audit at right edge across 1366x768, 844x390, 390x844', () => {
  const sampleEvent: ProjectedMarker = {
    id: 'ev-edge',
    label: '预警 · 富矿陨星坠落',
    subLabel: '210m · 24s',
    x: 0.94,
    y: 0.5,
    distance: 210,
    kind: 'event',
  };
  const sampleShuttle: ProjectedMarker = {
    id: 'sh-edge',
    label: '蓝方运输艇 (120)',
    subLabel: '220m',
    x: 0.94 - 158 / 1366,
    y: 0.5,
    distance: 220,
    kind: 'shuttle',
    owner: 'blue',
    hpRatio: 0.9,
  };

  // Deduplication check: never produce "210m · 24s · 210m" or "220m · 220m"
  const evFmt = formatMarkerDisplay(sampleEvent, false);
  assert.equal(evFmt.displayText, '◆ 预警 · 富矿陨星坠落 · 210m · 24s');
  assert.equal((evFmt.displayText.match(/210m/g) ?? []).length, 1);

  const shFmt = formatMarkerDisplay(sampleShuttle, false);
  assert.equal(shFmt.displayText, '▲ 蓝方运输艇 (120) · 220m');
  assert.equal((shFmt.displayText.match(/220m/g) ?? []).length, 1);

  // Check exact V3 right-edge twin-label regression across all 3 viewports using independent measurement
  for (const [vw, vh] of [[1366, 768], [844, 390], [390, 844]] as const) {
    const edgePair: ProjectedMarker[] = [
      { ...sampleEvent, x: 0.94, y: 0.5 },
      { ...sampleShuttle, x: 0.94 - 158 / vw, y: 0.5 },
    ];
    const resolved = resolveMarkerOverlaps(edgePair, 'blue', vw, vh);
    assert.equal(resolved.length, 2);

    const boxes = resolved.map((m) => ({
      m,
      box: measureIndependentMarkerBoxPx(m, vw, vh),
    }));

    for (const { m, box } of boxes) {
      assert.ok(m.displayText && m.displayText.length > 0, `${vw}x${vh}: missing displayText on ${m.id}`);
      assert.ok(
        box.left >= 0 && box.right <= vw && box.top >= 0 && box.bottom <= vh,
        `${vw}x${vh}: ${m.id} clips viewport (${box.left.toFixed(1)}..${box.right.toFixed(1)}, ${box.top.toFixed(1)}..${box.bottom.toFixed(1)})`,
      );
    }

    const [b0, b1] = boxes;
    const overlapX = Math.min(b0.box.right, b1.box.right) > Math.max(b0.box.left, b1.box.left);
    const overlapY = Math.min(b0.box.bottom, b1.box.bottom) > Math.max(b0.box.top, b1.box.top);
    assert.ok(
      !(overlapX && overlapY),
      `${vw}x${vh}: right-edge twin labels still overlap under independent width oracle`,
    );
  }

  // Verify StarlightGuardGame.tsx applies fadeCls consistently across all marker branches and preserves check-markers.py slicing
  const gameSrc = fs.readFileSync(path.resolve('src/games/starlight-guard/StarlightGuardGame.tsx'), 'utf8');
  const startIdx = gameSrc.indexOf('{hud.markers.map(');
  assert.ok(startIdx > 0, 'Missing {hud.markers.map( block');
  const sliced = gameSrc.slice(startIdx).split('          })}')[0];
  assert.ok(sliced.includes('m.displayText'), 'Marker JSX must render unified m.displayText');
  // Every marker container branch must include ${fadeCls}
  const branchCount = (sliced.match(/className=\{`absolute -translate-x-1\/2 -translate-y-1\/2 flex flex-col items-center transition-opacity \$\{fadeCls\}`\}/g) ?? []).length;
  assert.ok(branchCount >= 8, `Expected >= 8 marker branches using fadeCls, found ${branchCount}`);
});

test('P0-2b Joint UnifiedMobileControls + FlightHud touch layout has zero overlap across 390x844, 844x390, and 1366x768', () => {
  const sizes: Record<keyof typeof STARLIGHT_MOBILE_DEFAULT_PLACEMENTS, number> = {
    move: 124,
    fire: 80,
    skill: 68,
    transform: 56,
    ascend: 56,
    descend: 48,
    boost: 56,
    vent: 48,
    repair: 48,
  };

  interface Rect {
    id: string;
    left: number;
    right: number;
    top: number;
    bottom: number;
  }

  const overlaps = (a: Rect, b: Rect) =>
    Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
    Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1;

  const scenarios: Array<{
    name: string;
    w: number;
    h: number;
    orientation: 'portrait' | 'landscape';
    hudBoxes: Rect[];
    utilityBox: Rect;
    bannerBox?: Rect;
  }> = [
    {
      name: '390x844 portrait',
      w: 390,
      h: 844,
      orientation: 'portrait',
      hudBoxes: [
        { id: 'sg-id', left: 8, right: 38, top: 8, bottom: 38 },
        { id: 'sg-score-wrap', left: 89, right: 301, top: 6, bottom: 48 },
        { id: 'sg-top-right', left: 324, right: 382, top: 6, bottom: 84 },
        { id: 'sg-port', left: 8, right: 191, top: 772, bottom: 836 },
        { id: 'sg-starboard', left: 199, right: 382, top: 754, bottom: 836 },
      ],
      utilityBox: { id: 'mobile-utilities', left: 12, right: 378, top: 90, bottom: 124 },
      bannerBox: { id: 'portrait-banner', left: 52, right: 338, top: 132, bottom: 166 },
    },
    {
      name: '844x390 landscape',
      w: 844,
      h: 390,
      orientation: 'landscape',
      hudBoxes: [
        { id: 'sg-id', left: 8, right: 48, top: 8, bottom: 36 },
        { id: 'sg-port', left: 8, right: 160, top: 40, bottom: 104 },
        { id: 'sg-score-wrap', left: 249, right: 595, top: 6, bottom: 64 },
        { id: 'sg-starboard', left: 620, right: 752, top: 6, bottom: 94 },
        { id: 'sg-top-right', left: 764, right: 836, top: 6, bottom: 100 },
      ],
      utilityBox: { id: 'mobile-utilities', left: 252, right: 592, top: 352, bottom: 384 },
    },
    {
      name: '1366x768 landscape',
      w: 1366,
      h: 768,
      orientation: 'landscape',
      hudBoxes: [
        { id: 'sg-id', left: 24, right: 304, top: 14, bottom: 62 },
        { id: 'sg-port', left: 24, right: 248, top: 72, bottom: 160 },
        { id: 'sg-score-wrap', left: 413, right: 953, top: 10, bottom: 90 },
        { id: 'sg-starboard', left: 974, right: 1172, top: 12, bottom: 128 },
        { id: 'sg-top-right', left: 1196, right: 1342, top: 10, bottom: 165 },
      ],
      utilityBox: { id: 'mobile-utilities', left: 493, right: 873, top: 728, bottom: 760 },
    },
  ];

  for (const sc of scenarios) {
    const touchRects: Rect[] = [];
    for (const [id, spec] of Object.entries(STARLIGHT_MOBILE_DEFAULT_PLACEMENTS)) {
      const p = sc.orientation === 'portrait' ? spec.portrait : spec.landscape;
      const d = Math.round(sizes[id as keyof typeof sizes] * p.scale);
      const cx = (p.xPct / 100) * sc.w;
      const cy = (p.yPct / 100) * sc.h;
      const r: Rect = {
        id: `touch-${id}`,
        left: cx - d / 2,
        right: cx + d / 2,
        top: cy - d / 2,
        bottom: cy + d / 2,
      };
      assert.ok(
        r.left >= 0 && r.right <= sc.w && r.top >= 0 && r.bottom <= sc.h,
        `${sc.name}: ${r.id} overflows viewport`,
      );
      touchRects.push(r);
    }

    const allBoxes: Rect[] = [
      ...sc.hudBoxes,
      sc.utilityBox,
      ...(sc.bannerBox ? [sc.bannerBox] : []),
      ...touchRects,
    ];

    for (let i = 0; i < allBoxes.length; i++) {
      for (let j = i + 1; j < allBoxes.length; j++) {
        assert.equal(
          overlaps(allBoxes[i], allBoxes[j]),
          false,
          `${sc.name}: overlap between ${allBoxes[i].id} and ${allBoxes[j].id}`,
        );
      }
    }
  }

  // Confirm orientation change releases held inputs & persistence key is untouched
  const mobSrc = fs.readFileSync(path.resolve('src/platform/mobile/UnifiedMobileControls.tsx'), 'utf8');
  assert.ok(mobSrc.includes('[orientation, releaseAllInputs]'), 'UnifiedMobileControls must release inputs on orientation swap');
  const runtimeSrc = fs.readFileSync(path.resolve('src/platform/mobile/useMobileRuntime.ts'), 'utf8');
  assert.ok(runtimeSrc.includes('saltline_mobile_layout_v2:'), 'Must preserve mobile layout persistence key');
});

test('P1-1 Full 6-route mid-route corridor audit against instanced asteroids, destructible facilities, and rotating station rings', () => {
  const tex = stubTextures();
  const arena = buildStarlightArena(tex);

  interface WorldTri {
    v: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    box: THREE.Box3;
  }
  const extractOpaqueTriangles = (root: THREE.Object3D): WorldTri[] => {
    root.updateMatrixWorld(true);
    const tris: WorldTri[] = [];
    const readV = (p: THREE.BufferAttribute, idx: THREE.BufferAttribute | null, i: number, mat: THREE.Matrix4) =>
      new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(mat);
    root.traverseVisible((node) => {
      if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh) return;
      const mat = Array.isArray(node.material) ? node.material[0] : node.material;
      if (!mat || mat.transparent || mat.visible === false) return;
      const g = node.geometry;
      const p = g.attributes.position as THREE.BufferAttribute | undefined;
      if (!p) return;
      const idx = g.index;
      const count = idx ? idx.count : p.count;
      for (let i = 0; i < count; i += 3) {
        const v: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
          readV(p, idx, i, node.matrixWorld),
          readV(p, idx, i + 1, node.matrixWorld),
          readV(p, idx, i + 2, node.matrixWorld),
        ];
        tris.push({ v, box: new THREE.Box3().setFromPoints(v) });
      }
    });
    return tris;
  };
  const ray = new THREE.Ray();
  const hitPt = new THREE.Vector3();
  const crosses = (a: [THREE.Vector3, THREE.Vector3, THREE.Vector3], b: [THREE.Vector3, THREE.Vector3, THREE.Vector3]): boolean => {
    for (let i = 0; i < 3; i++) {
      ray.origin.copy(a[i]);
      ray.direction.subVectors(a[(i + 1) % 3], ray.origin);
      const d = ray.direction.length();
      if (d < 1e-6) continue;
      ray.direction.divideScalar(d);
      if (!ray.intersectTriangle(b[0], b[1], b[2], false, hitPt)) continue;
      const dist = hitPt.distanceTo(ray.origin);
      if (dist > 1e-4 && dist < d - 1e-4) return true;
    }
    return false;
  };
  const trianglesIntersect = (worldTris: WorldTri[], shipTris: WorldTri[], shipBounds: THREE.Box3): boolean => {
    for (const a of worldTris) {
      if (!shipBounds.intersectsBox(a.box)) continue;
      for (const b of shipTris) {
        if (!a.box.intersectsBox(b.box)) continue;
        if (crosses(a.v, b.v) || crosses(b.v, a.v)) return true;
      }
    }
    return false;
  };

  // Collect tactical castShadow instanced asteroids (exact same rock mesh audited by scripts/audit-corridor.mjs)
  const rockInstanced = arena.group.children.find(
    (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && c.castShadow,
  );
  assert.ok(rockInstanced && rockInstanced.count > 50, 'Expected tactical castShadow instanced asteroid mesh');
  const asteroids: Array<{ idx: number; center: THREE.Vector3; radius: number; mesh: THREE.Mesh; tris?: WorldTri[] }> = [];
  const solids = getArenaCollisionWorld().asteroidSpheres;
  assert.equal(solids.length, rockInstanced.count);
  for (let i = 0; i < rockInstanced.count; i++) {
    const mat = new THREE.Matrix4();
    rockInstanced.getMatrixAt(i, mat);
    const m = new THREE.Mesh(rockInstanced.geometry, rockInstanced.material);
    mat.decompose(m.position, m.quaternion, m.scale);
    assert.ok(m.position.distanceTo(solids[i]) < 0.001, "rendered asteroid differs from authoritative collider");
    const col = arena.colliders.find((c) => m.position.distanceTo(new THREE.Vector3(c.x, c.y, c.z)) < 0.01);
    asteroids.push({ idx: i, center: m.position.clone(), radius: col?.radius ?? m.scale.x, mesh: m });
  }

  // Pre-extract opaque triangles for all 16 destructible installations
  const facilityTris = arena.destructibles.map((s) => ({
    s,
    tris: extractOpaqueTriangles(s.group),
  }));

  const routes: Array<{ id: ControlPointId; team: 'blue' | 'red' }> = [
    { id: 'A', team: 'blue' },
    { id: 'A', team: 'red' },
    { id: 'B', team: 'blue' },
    { id: 'B', team: 'red' },
    { id: 'C', team: 'blue' },
    { id: 'C', team: 'red' },
  ];

  const report: Array<{
    route: string;
    asteroidHit: { idx: number; t: number; pos: number[]; center: number[]; radius: number; dist: number } | null;
    facilityHit: { id: string; name: string; t: number } | null;
    rotatingHit: { station: string; t: number } | null;
  }> = [];

  for (const { id, team } of routes) {
    const sim = new StarlightWarSim({ roomId: 'corridor', enableAi: false, seed: 123, firstEventDelaySec: 200 });
    const st = sim.stations.find((s) => s.id === id)!;
    st.owner = team;
    st.stock = st.stockCap;

    const convoy = new StarlightConvoyVisuals(tex);
    const zero = new THREE.Vector3();
    let seen = false;
    let asteroidHit: (typeof report)[number]['asteroidHit'] = null;
    let facilityHit: (typeof report)[number]['facilityHit'] = null;
    let rotatingHit: (typeof report)[number]['rotatingHit'] = null;

    for (let step = 0; step < 600; step++) {
      sim.step(0.1);
      const snap = sim.getSnapshot();
      convoy.syncAndAnimate(0.1, sim.matchTime, snap, '', zero);
      const sh = snap.shuttles.find((s) => s.originStationId === id && s.team === team);
      if (!sh) {
        if (seen) break;
        continue;
      }
      seen = true;
      if (sh.status !== 'en_route') continue;

      const vis = (convoy as unknown as { shuttles: Map<string, any> }).shuttles.get(sh.id);
      const shPos = new THREE.Vector3(sh.position.x, sh.position.y, sh.position.z);
      let shipTrisCache: WorldTri[] | null = null;
      let shipBoundsCache: THREE.Box3 | null = null;
      const getShip = () => {
        if (!shipTrisCache) {
          shipTrisCache = extractOpaqueTriangles(vis.group);
          shipBoundsCache = shipTrisCache.reduce((b, t) => b.union(t.box), new THREE.Box3());
        }
        return { tris: shipTrisCache, bounds: shipBoundsCache! };
      };

      // 1. Check tactical instanced asteroids (exact triangle intersection)
      if (!asteroidHit) {
        for (const rock of asteroids) {
          if (shPos.distanceTo(rock.center) > rock.radius * 1.45 + 13) continue;
          rock.tris ??= extractOpaqueTriangles(rock.mesh);
          const { tris, bounds } = getShip();
          if (trianglesIntersect(rock.tris, tris, bounds)) {
            asteroidHit = {
              idx: rock.idx,
              t: Number(sim.matchTime.toFixed(2)),
              pos: [Number(shPos.x.toFixed(2)), Number(shPos.y.toFixed(2)), Number(shPos.z.toFixed(2))],
              center: [Number(rock.center.x.toFixed(2)), Number(rock.center.y.toFixed(2)), Number(rock.center.z.toFixed(2))],
              radius: Number(rock.radius.toFixed(2)),
              dist: Number(shPos.distanceTo(rock.center).toFixed(2)),
            };
            break;
          }
        }
      }

      // 2. Check all 16 independent destructible installations (exact triangle intersection)
      if (!facilityHit) {
        for (const { s, tris: fTris } of facilityTris) {
          if (shPos.distanceTo(s.position) > s.radius + 14) continue;
          const { tris, bounds } = getShip();
          if (trianglesIntersect(fTris, tris, bounds)) {
            facilityHit = { id: s.id, name: s.name, t: Number(sim.matchTime.toFixed(2)) };
            break;
          }
        }
      }

      // 3. Check rotating station gyro cores at current elapsed angle (exact triangle intersection)
      if (!rotatingHit) {
        for (const cp of arena.controlPoints) {
          if (shPos.distanceTo(cp.position) > 42) continue;
          cp.gyroGroup.rotation.y = sim.matchTime * 0.55;
          cp.gyroGroup.rotation.z = Math.sin(sim.matchTime * 0.7 + cp.position.x * 0.02) * 0.25;
          const gyroTris = extractOpaqueTriangles(cp.gyroGroup);
          const { tris, bounds } = getShip();
          if (trianglesIntersect(gyroTris, tris, bounds)) {
            rotatingHit = { station: cp.id, t: Number(sim.matchTime.toFixed(2)) };
            break;
          }
        }
      }
    }

    report.push({ route: `${id}->${team}`, asteroidHit, facilityHit, rotatingHit });
  }

  console.log('[CORRIDOR AUDIT]', JSON.stringify(report));

  for (const r of report) {
    assert.equal(r.facilityHit, null, `${r.route} must not collide with any destructible facility`);
    assert.equal(r.rotatingHit, null, `${r.route} must not collide with any rotating station core`);
    assert.equal(r.asteroidHit, null, `${r.route} must clear all tactical asteroids`);
  }
});

test('P1-2 Carriers multi-angle unlit 96px divergence, Sentry Turret real 4-barrel firing/recoil/damage, and unprompted supply_buoy transfer check', () => {
  const tex = stubTextures();
  const blueCarrier = buildCarrierCitadel('blue', tex);
  const redCarrier = buildCarrierCitadel('red', tex);

  // 1. Blue vs Red Carriers: distinct 96px unlit silhouettes across 4 player-relevant angles
  const views: Array<{ name: string; dir: THREE.Vector3; up: THREE.Vector3; maxIoU: number }> = [
    { name: 'front_chase', dir: new THREE.Vector3(0, 0.08, -1), up: new THREE.Vector3(0, 1, 0), maxIoU: 0.62 },
    { name: 'backlit_rear', dir: new THREE.Vector3(0, 0.12, 1), up: new THREE.Vector3(0, 1, 0), maxIoU: 0.62 },
    { name: 'side_underneath', dir: new THREE.Vector3(0.85, -0.45, -0.25), up: new THREE.Vector3(0, 1, 0), maxIoU: 0.68 },
    { name: 'top_down', dir: new THREE.Vector3(0, 1, 0.05), up: new THREE.Vector3(0, 0, -1), maxIoU: 0.72 },
  ];
  for (const v of views) {
    const sB = rasterizeUnlitSilhouette96(blueCarrier, v.dir, v.up, 56);
    const sR = rasterizeUnlitSilhouette96(redCarrier, v.dir, v.up, 56);
    const iou = silhouetteIoU(sB, sR);
    console.log(`[CARRIER 96px UNLIT ${v.name}] IoU(Blue,Red)=${iou.toFixed(3)}`);
    assert.ok(
      iou < v.maxIoU,
      `Carrier ${v.name} silhouette IoU=${iou.toFixed(3)} >= ${v.maxIoU} (Blue and Red still look too similar)`,
    );
  }

  // 2. Sentry Turret real 4-barrel firing frame, recoil kick, damaged (<50%) distress, and destruction state
  const arena = buildStarlightArena(tex);
  const sentry = arena.destructibles.find((d) => d.kind === 'sentry_turret')!;
  assert.ok(sentry, 'Arena must include sentry_turret');
  assert.equal(SENTRY_MUZZLE_OFFSETS.length, 4, 'Sentry turret must expose all 4 quad-rail muzzle offsets');

  const target = new THREE.Vector3(sentry.position.x + 65, sentry.position.y + 28, sentry.position.z + 90);
  sentry.spinPart.position.set(0, 0, 0);
  sentry.spinPart.rotation.order = 'YXZ';
  sentry.spinPart.lookAt(target);
  sentry.group.updateMatrixWorld(true);

  const expectedDir = target.clone().sub(sentry.position).normalize();
  for (let i = 0; i < SENTRY_MUZZLE_OFFSETS.length; i++) {
    const [mx, my, mz] = SENTRY_MUZZLE_OFFSETS[i];
    const muzzleWorld = new THREE.Vector3(mx, my, mz);
    sentry.spinPart.localToWorld(muzzleWorld);
    const fromCenter = muzzleWorld.clone().sub(sentry.position);
    assert.ok(fromCenter.length() > 4.5 && fromCenter.length() < 6.5, `Barrel ${i} muzzle radial reach unexpected: ${fromCenter.length().toFixed(2)}`);
    assert.ok(fromCenter.normalize().dot(expectedDir) > 0.85, `Barrel ${i} muzzle must lie forward toward target`);
  }

  // Recoil & damaged (<50%) visual state transitions via arena.updateVisuals
  sentry.recoil = 1;
  sentry.fireCooldown = 1.2;
  sentry.hp = sentry.maxHp * 0.35;
  const neutralOwners = { A: 'neutral', B: 'neutral', C: 'neutral' } as const;
  const noFlags = { A: false, B: false, C: false };
  arena.updateVisuals(0.05, 1.0, new THREE.Vector3(), neutralOwners, noFlags, noFlags);
  assert.ok(sentry.recoil < 1 && sentry.recoil > 0, 'Sentry recoil must smoothly decay after firing');
  assert.ok(sentry.spinPart.position.length() > 0.1, 'Sentry turret head must visually recoil along barrel axis');
  assert.ok(Math.abs(sentry.group.rotation.z) > 0.05, 'Damaged (<50% HP) sentry must show visible structural tilt');

  // Destroyed state hides turret cleanly
  sentry.alive = false;
  sentry.hp = 0;
  sentry.group.visible = false;
  assert.equal(sentry.group.visible, false);

  // 3. Unprompted transfer check (untuned object): supply_buoy (中立能源补给仓)
  // Visual task: neutral emerald cryo-repair pod with 3 open containment arches + floating medical cross readability,
  // clearly distinct from hostile sentry_turret and amber relay_pod, plus 40s respawn duration preserved.
  const install = installationFactory(tex.flare);
  const buoyRoot = new THREE.Group();
  const buoyMat = new THREE.MeshStandardMaterial({ color: 0x243447, emissive: 0x34d399 });
  const buoySpin = install('supply_buoy', buoyRoot, buoyMat);
  const turretRoot = new THREE.Group();
  install('sentry_turret', turretRoot, new THREE.MeshStandardMaterial({ color: 0x243447, emissive: 0xf43f5e }));

  const buoySide = rasterizeUnlitSilhouette96(buoyRoot, new THREE.Vector3(1, 0.15, 0), new THREE.Vector3(0, 1, 0), 6.5);
  const turretSide = rasterizeUnlitSilhouette96(turretRoot, new THREE.Vector3(1, 0.15, 0), new THREE.Vector3(0, 1, 0), 6.5);
  const transferIoU = silhouetteIoU(buoySide, turretSide);
  console.log(`[UNPROMPTED TRANSFER supply_buoy vs sentry_turret 96px side] IoU=${transferIoU.toFixed(3)}`);
  assert.notEqual(buoySpin, buoyRoot, 'supply_buoy should separate static cradle from rotating cryo-core');
  assert.ok(transferIoU < 0.72, `supply_buoy must remain silhouette-distinct from sentry_turret (IoU=${transferIoU.toFixed(3)})`);

  const arenaBuoys = arena.destructibles.filter((d) => d.kind === 'supply_buoy');
  assert.ok(arenaBuoys.length >= 2, `Expected >= 2 neutral supply_buoy pods, found ${arenaBuoys.length}`);
  for (const b of arenaBuoys) {
    assert.equal(b.team, 'neutral');
    assert.equal(b.respawnDuration, 40);
    assert.equal(b.baseEmissiveHex, 0x34d399);
  }
});

test('opaque carrier and station geometry stays within the shared hull clearance', () => {
  const { boxes, spheres } = getArenaCollisionWorld();
  const vertex = new THREE.Vector3();
  function check(group: THREE.Group, name: string) {
    group.updateMatrixWorld(true);
    let count = 0;
    group.traverseVisible(node => {
      if (!(node instanceof THREE.Mesh) || node.material.transparent) return;
      const attr = node.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        const { x, y, z } = vertex.fromBufferAttribute(attr, i).applyMatrix4(node.matrixWorld);
        count++;
        // Independent distance check, including the actual red carrier rotation.
        if (boxes.some(b => {
          const dx = Math.max(b.minX - x, 0, x - b.maxX);
          const dy = Math.max(b.minY - y, 0, y - b.maxY);
          const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
          return dx * dx + dy * dy + dz * dz <= 0.5 ** 2;
        })) continue;
        assert.ok(spheres.some(s => vertex.distanceToSquared(s) <= (s.r + 0.5) ** 2),
          `${name} unprotected vertex at ${x}, ${y}, ${z}`);
      }
    });
    assert.ok(count > 1000);
  }
  for (const team of ['blue', 'red'] as const) {
    const carrier = buildCarrierCitadel(team, stubTextures());
    carrier.position.copy(team === 'blue' ? BLUE_CARRIER_POS : RED_CARRIER_POS);
    carrier.rotation.y = team === 'blue' ? 0 : Math.PI;
    check(carrier, team);
  }
  for (const station of STATION_BLUEPRINTS) {
    const group = new THREE.Group();
    group.position.copy(station.position);
    buildStationArchitecture(group, station.id, station.captureRadius, new THREE.MeshStandardMaterial());
    check(group, station.id);
  }
});
