import {createSkyport,animateSkyport,crew,items,motions,disposeSkyport,mountSkyport} from './Skyport.mjs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
for(const id of [...crew,...items]){
 const bytes=readFileSync('GLB/'+id+'.glb')
 const {scene,animations}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
 const ref=createSkyport(id)
 assert.deepEqual(animations.map(c=>c.name),crew.includes(id)?Object.keys(motions):[])
 let max=0
 function compare(){
  ref.updateMatrixWorld(true);scene.updateMatrixWorld(true)
  ref.traverse(n=>{
   const gl=scene.getObjectByName(n.name)
   assert.ok(gl,n.name)
   if(n.isMesh){
    assert.equal(gl.geometry.index.count,n.geometry.index.count)
    for(const a of ['position','color','normal'])assert.deepEqual(gl.geometry.attributes[a].array,n.geometry.attributes[a].array)
   }
   const delta=n.getWorldPosition(new T.Vector3()).distanceTo(gl.getWorldPosition(new T.Vector3()))
   max=Math.max(max,delta)
  })
 }
 compare()
 for(let a of animations){
  const mixer=new T.AnimationMixer(scene)
  mixer.clipAction(a).setLoop(T.LoopOnce,1).play().clampWhenFinished=true
  for(let t of a.tracks[0].times){mixer.setTime(t);animateSkyport(ref,a.name,t);compare()}
  mixer.stopAllAction()
 }
 assert.ok(max<.0001,'GLB pose mismatch: '+max)
 console.log(id,'OK',animations.length,'clips, max error (m)',max.toExponential(2))
 disposeSkyport(ref)
}
const ent={group:new T.Group(),bodyMesh:new T.Mesh(new T.SphereGeometry(.41)),headMesh:new T.Mesh(new T.SphereGeometry(.255))}
const old=ent.headMesh.material,leg=new T.Mesh(),badge=new T.Sprite()
ent.group.add(ent.bodyMesh,ent.headMesh,leg,badge)
const skin=mountSkyport(ent,'piper')
assert.equal(ent.headMesh.visible,true);assert.equal(leg.visible,false);assert.equal(badge.visible,true)
assert.ok(new T.Raycaster(new T.Vector3(0,0,2),new T.Vector3(0,0,-1)).intersectObjects([ent.headMesh],false).length)
skin.play('Run',.5);skin.flash(.7);skin.release()
assert.equal(ent.headMesh.material,old);assert.equal(leg.visible,true);assert.equal(ent.group.children.length,4)
console.log('Raycast and reversible swap OK')
