import {buildConvoyRoute} from '../src/shared/starlight/simConfig.ts'
// node --import tsx scripts/audit-corridor.mjs [--check] (Node 24, repo dependencies)
// Supplement only. Tests tactical asteroids and steady heading. Uses TS-private rendering fields.
import * as T from 'three';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';

import { buildStarlightArena } from '../src/games/starlight-guard/starlightArena.ts';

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
const rocks=arena.group.children.filter(c=>c.isInstancedMesh && c.castShadow)[0]
if (!rocks?.count || rocks.geometry.type!=="IcosahedronGeometry") throw Error("Check rock mesh binding")
let failed=false
const R=[]
for(let i=0;i<rocks.count;i++){
 const mat=new T.Matrix4();rocks.getMatrixAt(i,mat)
 const m=new T.Mesh(rocks.geometry,rocks.material)
 mat.decompose(m.position,m.quaternion,m.scale)
 R.push(m)
}
for(const id of ['A','B','C'])for(const team of ['blue','red']){
 const pts=buildConvoyRoute(id,team).map(p=>vec().copy(p))
 const route=pts.slice(1).map((v,i)=>new T.Line3(pts[i],v))
 const dist=p=>Math.min(...route.map(l=>l.closestPointToPoint(p,true,vec()).distanceTo(p)))
 const nearby=R.map((m,i)=>({i,m,dist:dist(m.position),r:m.scale.x})).filter(o=>o.dist<o.r*1.3+13)
 const curve=new T.CatmullRomCurve3(pts)
 console.log(id,team,'nearest',nearby.map(({i,dist,r})=>[i,dist.toFixed(2),r.toFixed(2)]),'beacon off route',[.35,.68].map(t=>dist(curve.getPointAt(t)).toFixed(3)),'max line off route',Math.max(...curve.getPoints(36).map(dist)).toFixed(2))
 const sim=new StarlightWarSim({roomId:'probe',enableAi:false,seed:123,firstEventDelaySec:200})
 const st=sim.stations.find(s=>s.id===id);st.owner=team;st.stock=st.stockCap
 const convoy=new StarlightConvoyVisuals(textures)
 let prev,checks=0,done=false,minD=1,tipMax=-1,bad=0,flameDistance=0
 for(let tick=0;tick<1100;tick++){
  sim.step(.05)
  const sh=sim.shuttles.find(s=>s.originStationId===id)
  if(!sh)continue
  if(sh.status==='delivered'){done=true;break}
  convoy.syncAndAnimate(.05,sim.matchTime,sim.getSnapshot(),'',vec())
  const rig=convoy.shuttles.get(sh.id);rig.group.updateWorldMatrix(true,true)
  const pos=vec().copy(sh.position),v=prev&&pos.clone().sub(prev);prev=pos
  if(rig.markers && sh.status==='en_route'&&v.length()>.05&&Math.min(...pts.map(p=>pos.distanceTo(p)))>15){
   v.normalize()
   const d=rig.markers.bridge.getWorldPosition(vec()).sub(rig.markers.stern.getWorldPosition(vec())).normalize().dot(v)
   minD=Math.min(minD,d)
   if(rig.plumeMeshes.length!==2)throw Error("Check actual engine count")
   for(const [k,m] of rig.plumeMeshes.entries()){
    const ps=m.geometry.attributes.position
    let tip=vec()
    for(let i=0;i<ps.count;i++)if(ps.getZ(i)>tip.z)tip.fromBufferAttribute(ps,i)
    tip.applyMatrix4(m.matrixWorld)
    flameDistance=Math.max(flameDistance,tip.distanceTo(rig.markers.plumeTips[k].getWorldPosition(vec())))
    const dt=tip.sub(rig.markers.nozzles[k].getWorldPosition(vec())).normalize().dot(v)
    tipMax=Math.max(tipMax,dt);if(dt>=-.95||d<=.95)bad++
   }
   checks++
  }
  for(const a of nearby){
   if(a.hit||a.m.position.distanceTo(rig.group.position)>a.r*1.3+13)continue
   const hit=witness(a.tris??=triangles(a.m),rig.group)
   if(hit){
    const c=arena.colliders.find(c=>a.m.position.distanceTo(c)<.001)
    console.log('ROCK HIT',id,team,a.i,+sim.matchTime.toFixed(3),hit,{center:a.m.position.toArray(),radius:c?.radius})
    a.hit=hit;failed=true
   }
  }
 }
 if(!done)throw Error('No complete delivery')
 if(!checks)console.log('No heading markers, asteroid check only')
 else console.log({checks,minD,tipMax,flameDistance,bad})
 if(!checks||bad||flameDistance>1e-4)failed=true
}

if(failed && process.argv.includes('--check'))process.exitCode=1
