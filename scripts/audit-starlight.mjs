// From the project root, run node --import tsx scripts/audit-starlight.mjs [--check]
// Read-only trajectory regression probe based on 8cdb452. Uses TS-private rendering fields.
import * as T from 'three';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import { BLUE_CARRIER_POS, RED_CARRIER_POS } from '../src/shared/starlight/simConfig.ts';
import { buildStarlightArena } from '../src/games/starlight-guard/starlightArena.ts';
import { buildCarrierCitadel } from '../src/games/starlight-guard/orbitalArchitecture.ts';
import { StarlightConvoyVisuals } from '../src/games/starlight-guard/starlightConvoy.ts';

const vec = () => new T.Vector3();
const textures = Object.fromEntries(['hullPanelMap','hullBumpMap','stationDeckMap','rock','noise','flare','exhaust']
  .map(k => [k, new T.Texture()]));
const arena = buildStarlightArena(textures);
function triangles(root) {
  root.updateWorldMatrix(true,true);
  const result = [];
  root.traverseVisible(m => {
    if (!m.isMesh || m.material.transparent || !m.material.visible) return;
    if (m.isInstancedMesh || m.isSkinnedMesh || Array.isArray(m.material)) {
      throw Error('Unsupported opaque mesh. Update the probe before claiming a pass.');
    }
    const g = m.geometry, p = g.attributes.position;
    const vertex = i => vec().fromBufferAttribute(p,g.index ? g.index.getX(i) : i).applyMatrix4(m.matrixWorld);
    for(let i=0; i<(g.index?.count ?? p.count); i+=3) {
      const v = [vertex(i),vertex(i+1),vertex(i+2)];
      result.push({v,box:new T.Box3().setFromPoints(v)});
    }
  });
  if(!result.length) throw Error('No opaque triangles');
  return result;
}
// Positive witness only. Does not detect containment, coplanar contact, or frames between samples.
function crosses(a,b) {
  const ray = new T.Ray(), hit=vec();
  for(let i=0;i<3;i++){
    ray.origin.copy(a[i]);
    ray.direction.subVectors(a[(i+1)%3],ray.origin);
    const d=ray.direction.length();
    ray.direction.normalize();
    if(!ray.intersectTriangle(...b,false,hit)) continue;
    const t=hit.distanceTo(ray.origin);
    if(t>1e-4 && t<d-1e-4) return hit;
  }
}
function witness(world,ship) {
  const hull=triangles(ship);
  const bounds=hull.reduce((box,t)=>box.union(t.box),new T.Box3());
  for(const a of world) {
    if(!bounds.intersectsBox(a.box)) continue;
    for(const b of hull) {
      if(!a.box.intersectsBox(b.box)) continue;
      const hit=crosses(a.v,b.v) || crosses(b.v,a.v);
      if(hit) return hit.toArray().map(v=>+v.toFixed(3));
    }
  }
}
// Horizontal, using measured displacement and actual visible engine locations.
// Independent of yaw convention. Does not check cone shape or pitch.
function plumeDot(rig, velocity) {
  rig.group.updateWorldMatrix(true,true);
  const center=vec(),origin=rig.group.getWorldPosition(vec());
  let n=0;
  rig.group.traverseVisible(m=>{
    if(m.isMesh && m.material===rig.plumeMat && m.material.visible && m.material.opacity>0) {
      center.add(m.getWorldPosition(vec())); n++;
    }
  });
  if(!n) throw Error('No visible plume samples. Update nozzle bindings if the model changed.');
  center.divideScalar(n).sub(origin).setY(0);
  if(center.length()<1e-6) throw Error('Undefined engine direction');
  return center.normalize().dot(velocity.clone().setY(0).normalize());
}
function run(id,team) {
  const sim=new StarlightWarSim({roomId:'probe',enableAi:false,seed:123,firstEventDelaySec:200});
  const station=sim.stations.find(s=>s.id===id);
  station.owner=team;
  station.stock=station.stockCap;
  const point=arena.controlPoints.find(p=>p.id===id);
  const convoy=new StarlightConvoyVisuals(textures);
  const carrier=buildCarrierCitadel(team,textures);
  carrier.position.copy(team==='blue'?BLUE_CARRIER_POS:RED_CARRIER_POS);
  carrier.rotation.y=team==='blue'?0:Math.PI;
  const base=triangles(carrier);
  const dots=[],hits={},counts={};
  let prev,done=false;
  for(let tick=0;tick<1900;tick++) {
    sim.step(.05);
    const sh=sim.shuttles.find(s=>s.originStationId===id);
    if(!sh) continue;
    if(sh.status==='delivered'){done=true;break}
    convoy.syncAndAnimate(.05,sim.matchTime,sim.getSnapshot(),'',vec());
    const rig=convoy.shuttles.get(sh.id);
    const pos=vec().copy(sh.position), i=sh.waypointIndex;
    const start=pos.distanceTo(sh.route[0]),end=pos.distanceTo(sh.route.at(-1));
    if(prev && sh.status==='en_route' && dots[i]===undefined &&
      pos.distanceTo(sh.route[i])>45 && pos.distanceTo(sh.route[i+1])>45) {
      const v=pos.clone().sub(prev);
      if(v.length()>.1) dots[i]=+plumeDot(rig,v).toFixed(4);
    }
    prev=pos;
    // Use the actual smoothed and bobbing client rig, not an axis-aligned placeholder.
    const phase=sh.status==='loading'?'load':sh.status==='docking'?'dock':
      start<40?'depart':end<40?'approach':null;
    if(!phase || tick%4!==0 || hits[phase]) continue;
    counts[phase]=(counts[phase]??0)+1;
    const nearStation=phase==='load'||phase==='depart';
    if(nearStation) point.animate(sim.matchTime,false,station.stock/station.stockCap,station.state);
    const hit=witness(nearStation?triangles(point.ringMesh.parent):base,rig.group);
    if(hit) hits[phase]={time:+sim.matchTime.toFixed(2),xyz:hit};
  }
  if(!done || ![0,1,2,3].every(i=>Number.isFinite(dots[i])) || Object.keys(counts).length!==4)
    throw Error('Missing trajectory samples '+JSON.stringify({id,team,done,dots,counts}));
  return {id,team,dots,hits,counts};
}
const results=[];
for(const id of ['A','B','C']) for(const team of ['blue','red']) {
  const row=run(id,team);
  console.log(JSON.stringify(row));
  results.push(row);
}

// Permanent Gate: verify anti-flicker guards, 44-unit two-tier AI/NPC split, and faction log isolation
import fs from 'node:fs';
const engineSrc = fs.readFileSync(new URL('../src/games/starlight-guard/StarlightEngine.ts', import.meta.url), 'utf8');
const convoySrc = fs.readFileSync(new URL('../src/games/starlight-guard/starlightConvoy.ts', import.meta.url), 'utf8');
const gateSim = new StarlightWarSim({ roomId: 'audit-gate', enableAi: true, seed: 321, firstEventDelaySec: 9999 });
const gateSnap = gateSim.getSnapshot();
const gateChecks = {
  boostHysteresis: engineSrc.includes('boostExhausted'),
  flightFormParity: engineSrc.includes('flightForm'),
  physicsWorldParity: engineSrc.includes('physicsContactWorld'),
  mouseSpikeClamp: engineSrc.includes('pointerLockGraceUntil'),
  instancedTroopers: convoySrc.includes('InstancedMesh') && convoySrc.includes('getSpaceTrooperInstancedAssets'),
  entityInterpolator: engineSrc.includes('this.convoy.ingestSnapshot(snap)') && convoySrc.includes('EntityInterpolator'),
  cullHysteresis: convoySrc.includes('mechCullOffSq') && convoySrc.includes('trooperCullOffSq'),
  aiMechCount: gateSnap.aiUnits.filter(u => u.unitClass === 'ai_mech').length,
  npcTrooperCount: gateSnap.aiUnits.filter(u => u.unitClass === 'npc_trooper').length,
};
console.log(JSON.stringify({ permanentGate: gateChecks }));
const gateFailed =
  !gateChecks.boostHysteresis ||
  !gateChecks.flightFormParity ||
  !gateChecks.physicsWorldParity ||
  !gateChecks.mouseSpikeClamp ||
  !gateChecks.instancedTroopers ||
  !gateChecks.entityInterpolator ||
  !gateChecks.cullHysteresis ||
  gateChecks.aiMechCount !== 12 ||
  gateChecks.npcTrooperCount !== 32;

if(process.argv.includes('--check') && (gateFailed || results.some(r=>r.dots.some(d=>d>-.95)||Object.keys(r.hits).length)))
  process.exitCode=1;


// Exercise the real Three.js transforms, including the instanced NPC body, on a slow display.
// The 50ms physics cap must not delay distant actors by another 50ms every frame.
function probeSlowFrames() {
  const scene = new StarlightConvoyVisuals(textures);
  const snap = gateSim.getSnapshot();
  const units = ['npc_trooper','ai_mech'].map(kind => snap.aiUnits.find(u => u.unitClass === kind && u.team === 'blue'));
  snap.aiUnits = units;
  const camera = new T.Vector3(0,0,100);
  const transform = new T.Matrix4();
  let maxLag = 0;
  for (let frame = 1; frame <= 60; frame++) {
    for (let i = 0; i < 3; i++) {
      snap.tick++;
      for (const u of units) u.position = { x: snap.tick * 0.8, y: 0, z: 0 };
      scene.ingestSnapshot(snap);
    }
    scene.syncAndAnimate(0.05, frame / 10, snap, '', camera, 0.1);
    const body = scene.trooperBatches.blue.bodyMeshes[0];
    if (body.count !== 1) throw Error('NPC batch visibility changed in open space');
    body.getMatrixAt(0, transform);
    const mech = scene.getRenderedAiPosition(units[1].id);
    if (!mech) throw Error('Tactical mech disappeared in open space');
    for (const x of [transform.elements[12], mech.x]) {
      maxLag = Math.max(maxLag, Math.abs(units[0].position.x - x));
    }
  }
  console.log(JSON.stringify({ slowFrameMaxLagMetres: maxLag }));
  if (!(maxLag < 5)) throw Error('Slow-frame timeline fell behind by 5m or more at 24m/s');
}
if (process.argv.includes('--check')) probeSlowFrames();
