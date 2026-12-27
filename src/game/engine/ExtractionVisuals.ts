import * as THREE from 'three';
import { callout, field } from '../SkyportMaps.mjs';
import type { ArenaMaterials } from '../materials';
import type { ExtractionZoneDef, LootCrateState, MapId } from '../types';
import type { LootCrateVisual, NukeDropInfo } from './engineTypes';

export function buildLootCrateVisual(
  state: LootCrateState,
  mats: ArenaMaterials,
  isSoftwareGl: boolean,
  extractionGeos: THREE.BufferGeometry[],
  extractionMats: THREE.Material[],
  extractionRoot: THREE.Group | null
): LootCrateVisual {
  const group = new THREE.Group();
  group.position.set(state.x, state.y, state.z);

  const tierMat =
    state.tier === 3 ? mats.lootEpic : state.tier === 2 ? mats.lootRare : mats.lootCommon;
  const w = state.isDropBag ? 0.68 : 0.96;
  const h = state.isDropBag ? 0.42 : 0.56;
  const d = state.isDropBag ? 0.56 : 0.72;

  const baseGeo = new THREE.BoxGeometry(w, h, d);
  extractionGeos.push(baseGeo);
  const base = new THREE.Mesh(baseGeo, tierMat);
  base.position.y = h / 2;
  base.castShadow = !isSoftwareGl;
  const baseShell = new THREE.Mesh(baseGeo, mats.inkOutlineMat);
  baseShell.scale.setScalar(1.06);
  base.add(baseShell);

  const lidGeo = new THREE.BoxGeometry(w + 0.05, 0.14, d + 0.05);
  extractionGeos.push(lidGeo);
  const lid = new THREE.Mesh(lidGeo, mats.crateTrim);
  lid.position.set(0, h + 0.06, 0);

  const claspGeo = new THREE.BoxGeometry(0.18, 0.16, 0.08);
  extractionGeos.push(claspGeo);
  const clasp = new THREE.Mesh(claspGeo, mats.gunGold);
  clasp.position.set(0, h - 0.02, d / 2 + 0.03);

  const markerColor = state.tier === 3 ? 0xfbbf24 : state.tier === 2 ? 0x60a5fa : 0x6ee7b7;
  const markerGeo = new THREE.OctahedronGeometry(state.tier === 3 ? 0.24 : 0.18, 0);
  extractionGeos.push(markerGeo);
  const markerMat = new THREE.MeshBasicMaterial({ color: markerColor });
  extractionMats.push(markerMat);
  const marker = new THREE.Mesh(markerGeo, markerMat);
  marker.position.y = h + 0.68;

  const beamGeo = new THREE.CylinderGeometry(0.16, 0.42, 4.2, 12, 1, true);
  extractionGeos.push(beamGeo);
  const beamMat = new THREE.MeshBasicMaterial({
    color: markerColor,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  extractionMats.push(beamMat);
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.y = h + 2.05;
  beamMesh.visible = false;

  group.add(base, lid, clasp, marker, beamMesh);
  if (state.opened) {
    lid.rotation.x = -1.18;
    lid.position.set(0, h + 0.24, -d * 0.35);
    marker.visible = false;
  }

  extractionRoot?.add(group);
  return {
    state,
    group,
    lid,
    marker,
    beamMesh,
    beamMat,
    openAnim: state.opened ? 1 : 0,
    beamLife: 0,
    vanishTimer: state.opened ? 0.01 : -1,
  };
}

export function generateOfflineExtractionZones(
  mapId: MapId,
  safeRadius: number,
  findSafePosition: (x: number, y: number, z: number, radius?: number) => THREE.Vector3,
  nextSeq: () => number
): ExtractionZoneDef[] {
  const m = field(mapId);
  const maxR = Math.max(6.5, safeRadius - 4.0);
  const candidates: Array<[number, number]> = [];
  for (const [gx, gz] of [...(m.sites ?? []), ...(m.goals ?? []), ...(m.exits ?? [])]) {
    if (Math.hypot(gx, gz) <= maxR) candidates.push([gx, gz]);
  }
  for (let i = 0; i < 30; i++) {
    const ang = Math.random() * Math.PI * 2;
    const minRad = Math.min(maxR * 0.35, 5);
    const rad = minRad + Math.random() * Math.max(1.5, maxR - minRad);
    candidates.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const targetCount = safeRadius >= 24 ? 2 : 1;
  const minSep = maxR >= 22 ? 14 : 7.5;
  const chosen: Array<{ x: number; y: number; z: number }> = [];

  for (const [cx, cz] of candidates) {
    if (chosen.length >= targetCount) break;
    const safe = findSafePosition(cx, 0, cz, 1.4);
    if (Math.hypot(safe.x, safe.z) > maxR + 0.6) continue;
    if (chosen.some((p) => Math.hypot(p.x - safe.x, p.z - safe.z) < minSep)) continue;
    chosen.push({ x: safe.x, y: safe.y, z: safe.z });
  }

  if (chosen.length === 0) {
    const fallback = findSafePosition(0, 0, 0, 1.2);
    chosen.push({ x: fallback.x, y: fallback.y, z: fallback.z });
  }

  const nameCounts = new Map<string, number>();
  return chosen.map((pt) => {
    const base = `${callout(mapId, pt.x, pt.z)}撤离点`;
    const seen = (nameCounts.get(base) ?? 0) + 1;
    nameCounts.set(base, seen);
    return {
      id: `local-ex-${mapId}-${Date.now()}-${nextSeq()}`,
      name: seen > 1 ? `${base}#${seen}` : base,
      x: pt.x,
      y: pt.y,
      z: pt.z,
      radius: 3.4,
    };
  });
}

export function buildExtractionZoneGroup(
  zones: ExtractionZoneDef[],
  mats: ArenaMaterials,
  extractionZoneGeos: THREE.BufferGeometry[]
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ExtractionZones';
  const pillarGeo = new THREE.CylinderGeometry(2.7, 3.1, 24, 18, 1, true);
  const ringGeo = new THREE.RingGeometry(2.6, 3.3, 24);
  extractionZoneGeos.push(pillarGeo, ringGeo);

  for (const ez of zones) {
    const zGroup = new THREE.Group();
    zGroup.position.set(ez.x, ez.y, ez.z);

    const pillar = new THREE.Mesh(pillarGeo, mats.extractGlow);
    pillar.position.y = 12;

    const ring = new THREE.Mesh(ringGeo, mats.extractGlow);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;

    zGroup.add(pillar, ring);
    group.add(zGroup);
  }
  return group;
}

export function buildNukeDropGroup(
  drop: NukeDropInfo,
  altitude: number,
  mats: ArenaMaterials
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(drop.x, drop.y + altitude, drop.z);

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.78, 0.88), mats.gunDarkSteel);
  body.position.y = 0.42;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.14, 0.94), mats.gunGold);
  cap.position.y = 0.86;
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.96, 12), mats.laserCoreMat);
  core.rotation.z = Math.PI / 2;
  core.position.y = 0.48;

  const skyBeamMat = new THREE.MeshBasicMaterial({
    color: 0xff2a6d,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const skyBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 1.35, 48, 14, 1, true),
    skyBeamMat
  );
  skyBeam.position.y = 24;
  skyBeam.name = 'nukeSkyBeam';

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffc857,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.95, 24), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  ring.name = 'nukeRing';

  const beaconLight = new THREE.PointLight(0xff2a6d, 9, 20);
  beaconLight.position.y = 2.0;

  group.add(body, cap, core, skyBeam, ring, beaconLight);
  return group;
}
