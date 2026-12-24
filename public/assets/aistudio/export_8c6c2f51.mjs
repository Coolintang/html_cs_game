import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {createSkyport,animateSkyport,crew,items,motions} from './Skyport.mjs'
import fs from 'node:fs'
import validator from 'gltf-validator'
globalThis.FileReader=class {
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.()}
 async readAsDataURL(blob){this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onloadend?.()}
}
fs.mkdirSync('GLB',{recursive:true})
let stats={}
for(let id of [...crew,...items]){
 const ob=createSkyport(id),animations=[]
 if(crew.includes(id))for(const [name,dur] of Object.entries(motions)){
  let keys={},tt=[],steps=Math.ceil(dur*(dur<.6?48:22))
  ob.traverse(n=>{if(n.isGroup&&!['Forward','GripL','GripR','Muzzle',ob.name].includes(n.name))keys[n.name+'.quaternion']=[]})
  keys['Hips.position']=[]
  for(let i=0;i<=steps;i++){
   let t=i*dur/steps;tt.push(t);animateSkyport(ob,name,t)
   for(let [key,values] of Object.entries(keys)){
    let [node,prop]=key.split('.'),val=ob.getObjectByName(node)[prop].toArray()
    if(prop==='quaternion'&&values.length&&val.reduce((s,v,j)=>s+v*values[values.length-4+j],0)<0)val=val.map(x=>-x)
    values.push(...val)
   }
  }
  animations.push(new T.AnimationClip(name,dur,Object.entries(keys).map(([key,values])=>new (key.endsWith('position')?T.VectorKeyframeTrack:T.QuaternionKeyframeTrack)(key,tt,values))))
 }
 animateSkyport(ob,'Idle',0)
 let tris=0,meshes=0
 ob.traverse(n=>{if(n.isMesh){meshes++;tris+=n.geometry.index.count/3}})
 let data=await new GLTFExporter().parseAsync(ob,{binary:true,animations,trs:true})
 let result=await validator.validateBytes(new Uint8Array(data))
 console.log(id,data.byteLength,result.issues.numErrors,result.issues.numWarnings,result.issues.messages[0]||'')
 if(result.issues.numErrors)throw Error(id)
 fs.writeFileSync('GLB/'+id+'.glb',Buffer.from(data))
 stats[id]={bytes:data.byteLength,triangles:tris,meshes,clips:animations.map(a=>a.name),errors:result.issues.numErrors,warnings:result.issues.numWarnings}
}
fs.writeFileSync('manifest.json',JSON.stringify(stats,null,2))
