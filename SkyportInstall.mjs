// Gemini / Node 安装入口。目标 Coolintang/html_cs_game main 9e6e514。
// 此文件内置两个运行模块。将本文件放在仓库根目录执行 node SkyportInstall.mjs --check
// 然后 node SkyportInstall.mjs --apply，再 npm run lint 和 npm run build。
// 运行 node --import tsx SkyportInstall.mjs --verify 检查地图和动作（已安装项目依赖）。
// W+X 冲刺，Shift 静步，Z 向前翻滚，松键或反向急停，按住 M 查看全图。
// 仅改本地工作树，不提交、不联网。--undo 恢复本次安装前文件，拒绝覆盖后续编辑。
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
const root=process.cwd(),cache='.skyport08-backup'
const mode=process.argv[2]||'--check'
const read=f=>fs.readFileSync(f,'utf8')
const hash=s=>createHash('sha256').update(s).digest('hex')
if(!fs.existsSync('src/game/Skyport.mjs')||!fs.existsSync('server.ts'))throw Error('请在 html_cs_game 仓库根目录运行')
if(mode==='--verify'){await verify();process.exit(0)}
if(mode==='--undo'){
 const list=JSON.parse(read(cache+'/index.json'))
 for(const p of list)if(!/^(src\/(game|components)\/[a-zA-Z0-9]+\.(mjs|ts|tsx)|server\.ts)$/.test(p.file)||hash(read(p.file))!==p.hash)throw Error('文件已变化，保留现场，请手动比对 '+p.file)
 for(const p of list)if(p.old)fs.copyFileSync(cache+'/'+p.file,p.file);else fs.unlinkSync(p.file)
 fs.renameSync(cache,cache+'-restored-'+Date.now())
 console.log('已还原');process.exit(0)
}
if(!['--check','--apply'].includes(mode))throw Error('可用 --check / --apply / --verify / --undo')
const sources={
'SkyportMaps.mjs': String.raw`// SKYPORT 08 · 共用的米制地图数据。服务端只读取边界与出生点，无 three 依赖。
// 完整接入由 SkyportInstall.mjs 完成。手动引入此模块时，请同时更新客户端与服务端。
const definitions = {
  dust2:{
    halfX:66,halfZ:78, title:'盐线沙垒',tag:'132 × 156 m · 沙袋包点 / 立柱拉枪 / 跳上掩体',
    zones:['西门长街','沙钟驿站','东市风道','北崖营地','南门商队'],
    start:[[-39,66],[-34,69],[-29,66],[-6,69],[4,69],[27,66],[34,69],[40,66]],
    sites:[[-45,-18],[42,19]],
    roads:[[-48,0,9,148],[48,0,8,148],[0,0,12,141],[0,-39,115,8],[0,39,115,8],[0,0,112,7]],
    // 单侧掩体 [x,z,宽,深,高,种类]，绕中心复制一份。外侧角度、通路宽度各不相同
    pair:[
      [0,57,27,5,6],[-34,56,23,5,5.2],[34,56,22,6,5.2],
      [-55,47,8,6,4],[55,48,10,8,6],[18,47,4,5,2.3,'crate'],
      [-30,31,20,8,7.4],[-21,16,5,20,6],[-36,11,6,13,4.3],
      [31,33,20,6,6],[22,21,5,18,6.5],[38,9,16,5,5.2],
      [57,26,11,6,6],[54,6,5,9,3.8],[-55,18,8,6,5],
      [-43,23,4,5,1.14,'crate'],[46,38,4,4,1.26,'crate'],
      [-8,27,14,5,4.9],[11,18,6,14,5.6],[-10,9,7,6,2.5,'crate'],
      [28,0,3,4,1.28,'crate'],[-60,65,5,6,3,'crate'],[5,44,4,4,1.24,'crate']
    ],
    single:[[0,0,8,8,8.6]],vents:[[-60,0,20,'z'],[60,0,20,'z']],
    bridges:[],pads:[],exits:[[51,-66],[-51,66]],
    loot:[[0,0,7,3],[-48,0,-9,3],[42,0,19,2],[-45,0,-18,2],[-15,0,36,1],[15,0,-36,1],[29,0,21,2],[-29,0,-21,2],[-53,0,35,1],[53,0,-35,1],[0,0,49,1],[0,0,-49,1]],
    goals:[[0,8],[0,-8],[-46,2],[46,-2],[31,19],[-31,-19]]
  },
  warehouse:{
    halfX:72,halfZ:48,title:'天空工坊港',tag:'144 × 96 m · 交错货柜 / 近距抢门 / 两翼绕仓',
    zones:['西吊机','装卸闸口','东货场','北堆场','南堆场'],
    start:[[-40,40],[-34,37],[-28,40],[-5,38],[4,38],[26,40],[34,37],[40,40]],
    sites:[[-51,-8],[51,8]],
    roads:[[0,0,8,88],[-48,0,7,88],[48,0,7,88],[0,-22,136,6],[0,22,136,6],[0,0,135,5]],
    pair:[
      [0,31,21,3.6,3.4,'blue'],[33,30,22,4,4.8,'rust'],[-34,30,22,4,4.8,'blue'],
      [17,24,4,15,3.3,'olive'],[-16,22,4,13,4,'rust'],
      [-6,14,18,3.6,3.4,'blue'],[8,8,4,12,3.4,'rust'],
      [-17,4,14,4,3.4,'olive'],[0,4,5,3,1.98,'crate'],
      [31,14,17,4,3.4,'blue'],[38,3,4,11,3.4,'olive'],[27,2,4,10,3.4,'rust'],
      [51,23,11,4,3.4,'rust'],[-54,13,14,4,3.4,'blue'],
      [-62,31,6,8,5],[61,8,4,12,4,'olive'],[63,37,6,4,2.4,'crate'],
      [-48,38,4,5,2.1,'crate'],[-43,19,4,5,1.17,'crate'],[22,10,3,4,1.22,'crate'],
      [50,1,5,3,1.23,'crate'],[-67,6,4,4,2.4,'crate'],[-29,19,3,4,2.3,'crate']
    ],
    single:[],vents:[[0,22,16,'x'],[0,-22,16,'x']],bridges:[],pads:[],
    exits:[[-62,-20],[62,20]],
    loot:[[0,0,0,3],[-32,0,6,3],[-50,0,-8,2],[50,0,8,2],[-57,0,24,1],[57,0,-24,1],[11,0,19,2],[-11,0,-19,2],[62,0,29,1],[-62,0,-29,1],[-22,0,24,1],[22,0,-24,1]],
    goals:[[-4,0],[4,0],[-32,6],[32,-6],[46,-7],[-46,7]]
  },
  mirage:{
    halfX:64,halfZ:68,title:'晚霞空中庭院',tag:'128 × 136 m · 东西开局 / 双层飞廊 / 侧庭跃升',
    zones:['西庭','悬月飞廊','东庭','北莲池','南钟楼'],
    start:[[55,-32],[58,-25],[55,-19],[55,-5],[55,5],[55,19],[58,25],[55,32]],
    sites:[[-18,-39],[18,39]],
    roads:[[0,0,116,10],[0,41,112,8],[0,-41,112,8],[0,0,10,85],[-35,0,6,124],[35,0,6,124]],
    pair:[
      [46,0,5,21,6.4],[45,26,6,22,6.6],[45,-26,6,22,6.6],
      [54,48,14,5,5.6],[-27,52,5,19,6],[24,46,5,15,6],
      [0,54,13,6,7.2],[10,36,6,12,5.6],[-12,33,5,12,6.6],
      [30,24,7,18,5.8],[18,13,15,4,5.2],[-21,25,5,7,4.5],
      [29,4,12,5,4.8],[10,4,4,4,5.5],[-13,18,5,4,2.35,'crate'],
      [-34,40,4,4,1.18,'crate'],[55,14,4,4,1.25,'crate'],[14,57,4,4,2.4,'crate'],
      [33,57,7,4,3.2],[-57,58,4,5,3.8]
    ],
    single:[],vents:[],
    // 空中走廊与下层横穿道，坡道可步行，跳板仅作快速侧入
    bridges:[[0,4.2,0,6,44]],pads:[[-6,0,10,13.9,6,0],[6,0,-10,13.9,-6,0]],
    exits:[[-40,-57],[40,57]],
    loot:[[0,4.2,0,3],[0,0,0,3],[0,4.2,17,2],[0,4.2,-17,2],[-18,0,-39,2],[18,0,39,2],[-38,0,14,1],[38,0,-14,1],[38,0,38,1],[-38,0,-38,1],[0,0,46,1],[0,0,-46,1]],
    goals:[[0,0],[0,12],[-18,-39],[18,39],[34,-16],[-34,16]]
  }
}
for(const [id,m] of Object.entries(definitions)){
  m.blocks=[...m.single,...m.pair,...m.pair.map(([x,z,...r])=>[-x,-z,...r])]
  m.spawns=[1,-1].flatMap(s=>m.start.map(([x,z])=>({
    x:x*s,y:0,z:z*s,yaw:Math.atan2(x*s,z*s),team:s===1?'CT':'T'
  })))
  m.limitX=m.halfX-.65;m.limitZ=m.halfZ-.65
  m.storm=Math.ceil(Math.hypot(m.halfX,m.halfZ))
  m.extraction={
    crates:m.loot.map(([x,y,z,tier],i)=>({id:id+'-08-'+i,x,y,z,tier,label:['','旅人补给箱','军备箱','遗物金箱'][tier]+' · '+(y>0?'上层':callout(id,x,z))})),
    extractionZones:m.exits.map(([x,z],i)=>({id:'ex-'+id+i,name:callout(id,x,z)+'撤离点',x,y:0,z,radius:3.4}))
  }
}
export function field(id){return definitions[id]??definitions.dust2}
export function callout(id,x,z){
 const m=field(id)
 for(let i=0;i<m.sites.length;i++)if(Math.hypot(x-m.sites[i][0],z-m.sites[i][1])<8)return (i?'B':'A')+' 区'
 return m.zones[Math.abs(z)>m.halfZ*.52?(z<0?3:4):Math.abs(x)>m.halfX*.32?(x<0?0:2):1]
}
// 在原 arena.ts 的入口注册碰撞、射线、坡道和雷达。装饰件用顶点实例色批量绘制。
export function drawField(id,c){
 const {T,arenaRoot,mats,trackGeo,extraMaterials,addWall,addCrate,addContainer,addSkybridge,addRamp,addVentTunnel,addJumpPad,addSkyportProp}=c
 const m=field(id),X=m.halfX,Z=m.halfZ,port=id==='warehouse',garden=id==='mirage'
 const brass=0xe3a24b,iron=0x284653,ivory=0xffe1a4,rust=0xc35b39,teal=0x287d83
 const bins=[[],[],[]],obj=new T.Object3D(),paint=new T.Color()
 const box=(x,y,z,w,h,d,col,angle=0,shape=0)=>bins[shape].push([x,y,z,w,h,d,col,angle])
 const post=(x,y,z,r,h,col)=>box(x,y,z,r,h,r,col,0,1)
 const beacon=(x,y,z,s=1)=>{
  post(x,y+s*1.15,z,s*.22,s*2.3,iron)
  post(x,y+s*2.5,z,s*.74,s*.6,brass)
  post(x,y+s*3.2,z,s*.59,s*1.05,ivory)
  box(x,y+s*4.25,z,s*1.1,s*1.2,s*1.1,teal,0,2)
 }
 for(const sign of [-1,1]){
  addWall(0,0,sign*(Z+1),X*2+4,8,2,false,false)
  addWall(sign*(X+1),0,0,2,8,Z*2,false,false)
  for(let j=-X+3;j<X;j+=9)box(j,4,sign*Z,.44,8.5,.38,iron)
  for(let j=-Z+3;j<Z;j+=9)box(sign*X,4,j,.38,8.5,.44,iron)
  for(const b of [-1,1]){
   const x=sign*(X+2.7),z=b*(Z+2.7)
   box(x,6,z,5.4,12,5.4,port?iron:ivory)
   box(x,12,z,6.3,.6,6.3,brass)
   box(x,14,z,4.9,4.5,4.9,garden?teal:rust,Math.PI/4,2)
   beacon(x,16,z,.8)
  }
 }
 let i=0
 for(const [x,z,w,d,h,kind] of m.blocks){
  // 两面可读的站牌和门廊。浅浮雕贴墙放置，避免在交战通道里添加隐形碰撞。
  const along=w>=d,span=along?w:d
  if(span>=6&&h>2.7){
   const accent=(x<0||x===0&&z<0)?rust:teal
   for(const sign of [-1,1]){
    function strip(u,v,f,width,height,depth,color){
     const front=sign*((along?d:w)*.5+f)
     box(x+(along?u:front),v,z+(along?front:u),along?width:depth,height,along?depth:width,color)
    }
    for(const k of [-1,1]){
     strip(k*(span/2-.34),h*.48,.062,.25,h*.96,.17,port?brass:accent)
     strip(k*(span/2-.34),.55,.11,.38,1.1,.22,iron)
    }
    if(port){
     strip(0,1.63,.11,3.6,1.53,.09,iron)
     for(let t=-1;t<=1;t++){
      strip(t*.86,1.63,.173,.53,.84,.04,t?ivory:brass)
      strip(t*.86,1.63,.21,.19,.42,.05,iron)
     }
    }else{
     strip(0,1.45,.078,2.7,2.85,.175,iron)
     for(const k of [-1,1]){
      strip(.59*k,1.32,.18,1.12,2.54,.1,garden?teal:0x894629)
      for(const v of [.52,2.12])strip(.61*k,v,.24,1.06,.095,.07,brass)
      strip(.16*k,1.24,.28,.12,.35,.1,ivory)
     }
     for(let t=-3;t<=3;t++){
      const colour=t%2?accent:ivory
      strip(t*.5,2.93,.45,.51,.18,.99,colour)
      strip(t*.5,2.76,.89,.5,.24,.09,colour)
     }
     if(span>9)for(const k of [-1,1]){
      const u=k*(span/2-1.52)
      strip(u,1.73,.06,1.35,1.55,.12,iron)
      strip(u,1.73,.147,1.15,1.35,.08,accent)
      strip(u,1.73,.204,.82,.1,.055,ivory)
      strip(u,1.73,.208,.1,.82,.05,ivory)
     }
    }
   }
  }
  if(kind==='crate'){
   addCrate(x,0,z,w,h,d)
   for(const a of [-1,1])for(const b of [-1,1])box(x+a*(w/2-.08),h/2,z+b*(d/2-.08),.21,h,.21,iron)
  }else if(kind){
   addContainer(x,0,z,w,h,d,kind)
   const long=w>d
   for(let k=1;k<Math.max(w,d)-.5;k+=1.6){
    const off=k-Math.max(w,d)*.5
    box(x+(long?off:0),h/2,z+(long?0:off),long?.11:w+.05,h-.38,long?d+.05:.11,iron)
   }
   for(const s of [-1,1])box(x,h-.34,z+s*d/2,w*.56,.16,.055,kind==='rust'?ivory:brass)
  }else{
   addWall(x,0,z,w,h,d,true,true)
   box(x,.27,z,w+.14,.54,d+.14,iron)
   box(x,h-.24,z,w+.21,.24,d+.21,garden?teal:rust)
   if(garden){
    box(x,h+.56,z,w+.35,.55,d+.35,teal)
    for(const a of [-1,1])for(const b of [-1,1])post(x+a*(w/2-.24),h+.99,z+b*(d/2-.24),.21,.52,brass)
   }
   if(h>=5.5&&i++%3===0 && (x!==0||z!==0))beacon(x,h+.8,z)
  }
 }
 for(const [x,z,len,axis] of m.vents)addVentTunnel('duct'+x+'_'+z,x,z,len,axis,3.8,1.62)
 for(const [x,y,z,w,d] of m.bridges){
  addSkybridge(x,y,z,w,d,'z')
  addRamp(x-w/2,x+w/2,z-d/2-13,z-d/2,0,y,'z')
  addRamp(x-w/2,x+w/2,z+d/2,z+d/2+13,y,0,'z')
  for(let k=-16;k<=16;k+=8)for(const a of [-1,1]){
   box(a*2.8,4.01,k,.25,.36,6,brass)
   post(a*2.88,5.12,k,.13,1.75,iron)
   post(a*2.88,6.13,k,.33,.49,ivory)
  }
 }
 m.pads.forEach(([x,y,z,v,vx,vz],j)=>addJumpPad('lift-'+j,x,y,z,v,vx,vz))
 for(const [j,[x,z]] of m.sites.entries()){
  const decal=new T.Mesh(trackGeo(new T.PlaneGeometry(5.3,5.3)),j?mats.siteBDecal:mats.siteADecal)
  decal.rotation.x=-Math.PI/2;decal.position.set(x,.025,z);arenaRoot.add(decal)
  for(const side of [-1,1])box(x+side*3,.014,z,.16,.02,5,j?teal:brass)
 }
 // 以地面标线预告转角和移动方向
 for(const [x,z,w,d] of m.roads){
  for(let j=-Math.max(w,d)/2+1;j<Math.max(w,d)/2-1;j+=4){
   box(x+(w>d?j:0),.007,z+(w>d?0:j),w>d?1.25:.12,.01,w>d?.12:1.25,port?brass:ivory)
  }
 }
 for(const a of [-1,1]){
  const x=garden?a*46:0,z=garden?0:a*(port?31:57)
  addSkyportProp('cargo',x,port?3.4:garden?7.44:6.28,z,.3,1.4)
  addSkyportProp('lantern',x+1.34,port?3.4:garden?7.44:6.28,z,0,1.4)
  if(port){
   // 两端龙门吊与警示条
   const cx=a*48
   for(const b of [-1,1]){
    box(cx,6,49*b,2.2,12,2.4,iron)
    box(cx,8,49*b,2.45,1.6,2.5,brass)
   }
   box(cx,12,0,2.7,1.85,101,brass)
   box(cx,13.4,0,1.6,1.2,101,iron)
   for(let k=-45;k<=45;k+=4)box(cx,12,k,2.9,2,1.1,rust)
   box(cx,10.6,a*6,4,2.7,5,teal)
   for(const b of [-1,1])post(cx,8.6,a*6+b,.075,3.8,iron)
   box(cx,6.7,a*6,1,.5,4,brass)
  }else if(garden){
   for(let k=-4;k<=4;k++){
    const x=k*7
    const y=10+1.7*(k/4)**2
    post(x,y,a*42,.42,1.2,rust);post(x,y+.72,a*42,.52,.22,brass)
    post(x,y-.72,a*42,.39,.22,brass);post(x,12+y/2-6,a*42,.04,12-y,iron)
   }
   box(0,12,a*42,93,.11,.12,iron)
  }else{
   for(let k=-2;k<=2;k++){
    const x=a*31+k*1.7
    box(x,4.2,a*36.4,1.68,.16,1.25,k%2?ivory:rust)
    box(x,3.97,a*37,1.68,.47,.11,k%2?ivory:rust)
   }
  }
 }
 if(id==='dust2'){
  post(0,10.4,0,3.1,3.3,ivory);post(0,12,0,3.55,.43,iron)
  box(0,14.2,0,4.55,4.4,4.55,rust,Math.PI/4,2);beacon(0,16,0,.72)
  for(const a of [-1,1])box(0,10.45,a*3.05,1.5,1.5,.18,teal,0)
 }
 const geometries=[new T.BoxGeometry(),new T.CylinderGeometry(1,1,1,9),new T.ConeGeometry(1,1,4)]
 const mat=new T.MeshStandardMaterial({roughness:.85});extraMaterials.push(mat)
 geometries.forEach((g,j)=>{
  trackGeo(g);const rows=bins[j];if(!rows.length)return
  const mesh=new T.InstancedMesh(g,mat,rows.length)
  rows.forEach(([x,y,z,w,h,d,color,yaw],i)=>{
   obj.position.set(x,y,z);obj.rotation.set(0,yaw,0);obj.scale.set(w,h,d);obj.updateMatrix()
   mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,paint.setHex(color))
  })
  mesh.receiveShadow=true;mesh.computeBoundingSphere();arenaRoot.add(mesh)
 })
}
// Group repeated static decorations, retaining originals for raycasts and animated groups.
export function batchDetails(T,root,walls,animated){
 const skip=new Set([...walls,...animated]),batches=new Map()
 const scan=o=>{
  if(skip.has(o)||o.isInstancedMesh||o.isSprite||!o.visible)return
  if(o.isMesh&&!o.children.length&&!Array.isArray(o.material)&&!o.material.transparent&&!o.material.map?.isCanvasTexture){
   const key=o.geometry.uuid+'-'+o.material.uuid
   if(!batches.has(key))batches.set(key,[])
   batches.get(key).push(o)
  }
  for(const ch of o.children)scan(ch)
 }
 root.updateMatrixWorld(true);scan(root)
 const inv=root.matrixWorld.clone().invert(),tmp=new T.Matrix4()
 for(const rows of batches.values()){
  if(rows.length<4)continue
  const mesh=new T.InstancedMesh(rows[0].geometry,rows[0].material,rows.length)
  rows.forEach((obj,i)=>{mesh.setMatrixAt(i,tmp.multiplyMatrices(inv,obj.matrixWorld));obj.removeFromParent()})
  mesh.castShadow=rows[0].castShadow;mesh.receiveShadow=rows[0].receiveShadow;mesh.computeBoundingSphere();root.add(mesh)
 }
}

// 地面巡逻共用六张距离场。每次建图算一次，运行时查相邻格。Bot 不走需要跳跃或蹲伏的路线。
export function groundPlanner(id,colliders,ramps){
 const m=field(id),X=m.halfX,Z=m.halfZ, W=X*2+1, H=Z*2+1, n=W*H
 const index=(x,z)=>Math.round(x)+X+(Math.round(z)+Z)*W
 const clear=new Uint8Array(n).fill(1)
 for(const b of [...colliders.filter(b=>b.minY<1.88&&b.maxY>.1),...ramps]){
  for(let z=Math.max(-Z,Math.ceil(b.minZ-.94));z<=Math.min(Z,b.maxZ+.94);z++)
   for(let x=Math.max(-X,Math.ceil(b.minX-.94));x<=Math.min(X,b.maxX+.94);x++)clear[index(x,z)]=0
 }
 const offsets=[1,-1,W,-W,1+W,1-W,-1+W,-1-W]
 function edge(k,i){
  if(!clear[k+i])return false
  if(Math.abs(i)===1||Math.abs(i)===W)return true
  const r=Math.sign(i)*W
  return !!(clear[k+r]&&clear[k+i-r])
 }
 const queue=new Int32Array(n)
 function flood(x,z){
  const d=new Int32Array(n).fill(-1),start=index(x,z)
  if(!clear[start])return d
  let head=0,tail=1;queue[0]=start;d[start]=0
  while(head<tail){
   const p=queue[head++]
   for(const i of offsets)if(d[p+i]===-1&&edge(p,i)){d[p+i]=d[p]+1;queue[tail++]=p+i}
  }
  return d
 }
 const fields=m.goals.map(([x,z])=>flood(x,z)),states=new WeakMap()
 function direct(ent){
  const {x,z}=ent.pos
  let state=states.get(ent)
  if(!state){
   state={goal:[...String(ent.id)].reduce((v,c)=>v*31+c.charCodeAt(0)|0,0)>>>0}
   state.goal%=fields.length;states.set(ent,state)
  }
  const k=index(x,z)
  if(!clear[k])return false
  let d=fields[state.goal]
  if(d[k]<3){state.goal=(state.goal+1)%fields.length;d=fields[state.goal]}
  if(d[k]<1)return false
  let best=-Infinity,ix=0,iz=0
  for(const off of offsets){
   if(d[k+off]!==d[k]-1||!edge(k,off))continue
   const dx=(k+off)%W-X-x,dz=Math.floor((k+off)/W)-Z-z
   const [gx,gz]=m.goals[state.goal]
   const len=Math.hypot(dx,dz)||1,score=((gx-x)*dx+(gz-z)*dz)/len
   if(score>best){best=score;ix=dx/len;iz=dz/len}
  }
  if(!Number.isFinite(best))return false
  ent.aiDir.set(ix,0,iz);return true
 }
 return {direct,clear,index,fields,flood,W,H}
}
`,
'SkyportMotion.mjs': String.raw`// SKYPORT 08 · 客户端动作。与原有 Skyport.mjs 并存，使用原模型层级，不创建第二套角色。
import * as T from 'three'
import {animateSkyport} from './Skyport.mjs'
const clamp=x=>Math.min(1,Math.max(0,x))
const smooth=x=>{const p=clamp(x);return p*p*(3-2*p)}
const pi=Math.PI
export const rollTime=.64,brakeTime=.255,sprintCycle=.49
// 1..100 冲刺，101..200 翻滚，201..300 急停。0 沿用基础动画。沿用原 25Hz 快照。
export class Footwork{
 constructor(){this.bank=0;this.dip=0;this.fov=0;this.pull=0;this.drop=0;this.pitch=0;this.cant=0;this.accel=16;this.reset()}
 reset(){
  this.roll=-1;this.brake=-1;this.cool=0;this.run=0;this.sprint=0
  this.dx=0;this.dz=0;this.request=0;this.lock=0;this.lastSpeed=0;this.net=0
  this.bank=this.dip=this.fov=this.pull=this.drop=this.pitch=this.cant=0
  this.side=1;this.blocked=false;this.accel=16
 }
 tap(){this.request=.115}
 cancelRun(){this.lock=.26;this.sprint=0}
 step(dt,p,dir,keys,active,normalSpeed,busy,low,walking,trigger,reduced=false){
  dt=Math.min(.05,Math.max(0,dt))
  if(!active||!p.alive){this.reset();return normalSpeed}
  const moving=dir.lengthSq()>.1,ground=p.onGround,speed=Math.hypot(p.vel.x,p.vel.z)
  const forward=-dir.x*Math.sin(p.yaw)-dir.z*Math.cos(p.yaw)
  const reverse=moving&&speed>3&&dir.x*p.vel.x+dir.z*p.vel.z<-.38*speed
  this.cool=Math.max(0,this.cool-dt);this.lock=Math.max(0,this.lock-dt)
  if(trigger)this.cancelRun()
  if(this.roll>=0){
   this.roll+=dt
   if(this.roll>=rollTime||low||busy||(!ground&&p.vel.y>2)){this.roll=-1;this.lock=.14}
  }
  if(this.request>0&&this.cool===0&&ground&&!busy&&!low&&!trigger&&!walking&&!keys.Space){
   this.dx=-Math.sin(p.yaw);this.dz=-Math.cos(p.yaw)
   this.roll=0;this.cool=1.55;this.brake=-1;this.request=0
  }
  this.request=Math.max(0,this.request-dt);this.blocked=this.roll>=0
  const run=!this.blocked&&!busy&&!low&&!walking&&!this.lock&&ground&&forward>.62&&keys.KeyX
  if(this.brake>=0&&(this.brake+=dt)>=brakeTime)this.brake=-1
  if(!this.blocked&&ground&&!low&&!busy&&this.brake<0&&this.lastSpeed>5.6&&(!moving||reverse)){
   this.brake=0
   this.side=(p.vel.x*Math.cos(p.yaw)-p.vel.z*Math.sin(p.yaw))<0?-1:1
  }
  if(this.blocked||!ground||low||busy)this.brake=-1
  if(this.blocked)dir.set(this.dx,0,this.dz)
  this.lastSpeed=speed
  this.sprint=T.MathUtils.damp(this.sprint,run?1:0,run?12:21,dt)
  if(this.blocked||busy)this.sprint=0
  this.run=(this.run+dt/sprintCycle)%1
  const q=clamp(this.roll/rollTime),u=clamp(this.brake/brakeTime)
  const roll=Math.sin(pi*q)**2,brake=Math.sin(pi*u)*(1-u*.66)
  const weight=this.sprint,beat=Math.sin(this.run*2*pi),flow=reduced?0:1
  this.accel=this.blocked?34:this.brake>=0&&u<.4?32:ground?16:3.2
  this.net=this.blocked?101+Math.round(q*99):this.brake>=0?201+Math.round(u*99):run?1+Math.floor(this.run*100):0
  // 限制第一人称滚转，保留准星方向。weaponRig 独立收枪，避免镜头做整圈翻转。
  this.bank=flow*(.146*roll*Math.sin(1.7*pi*q)+.014*weight*beat+.034*brake*this.side)
  this.dip=flow*(.33*roll+.048*brake+weight*(.018-.018*Math.cos(this.run*4*pi)))
  this.fov=flow*(weight*6+roll*3.6-1.5*brake)
  this.pull=.056*weight+.115*roll-.046*brake
  this.drop=-weight*(.071+.012*beat)-.137*roll-.019*brake
  this.pitch=-.23*weight-.61*roll+.115*brake
  this.cant=weight*(.48+.065*beat)+.94*roll-.14*brake*this.side
  return this.blocked?4.2+7.5*Math.sin(pi*q):normalSpeed*(1+(run?.29*this.sprint:0))
 }
}
const bindings=new WeakMap()
function bind(model){
 const b={};model.traverse(o=>{if(o.isGroup)b[o.name]=o})
 b.inv=new T.Matrix4();b.q=new T.Quaternion();b.tmp=new T.Vector3();b.scale=new T.Vector3()
 b.tmpMatrix=new T.Matrix4();bindings.set(model,b);return b
}
const rig=model=>bindings.get(model)||bind(model)
// 基础动作每帧重新采样，调整胸、腿和枪臂，不累加上帧的欧拉角。
export function pose(model,action,seconds,weight=1){
 const j=rig(model)
 if(!j.Hips||!j.Head)return
 const run=action==='Sprint',roll=action==='Roll',brake=action==='Brake'
 const t=clamp(seconds/(roll?rollTime:brake?brakeTime:sprintCycle))
 const phase=run?(seconds/sprintCycle)%1:t
 animateSkyport(model,run?'Run':'Idle',run?phase*.64:0)
 j.Hips.position.z=0
 const p=phase*2*pi,lean=run?weight:roll?1:brake?Math.sin(pi*t)*(1-.52*t):0
 if(run){
  j.Torso.rotation.x+=.16*lean;j.Torso.rotation.y+=.105*Math.sin(p)*lean
  j.Head.rotation.x-=.135*lean
  j.Hips.position.y-=.025*lean
  for(const a of [1,-1]){
   const thigh=a>0?j.ThighL:j.ThighR,shin=a>0?j.ShinL:j.ShinR
   const lift=Math.max(0,a*Math.cos(p))
   thigh.rotation.x-=lean*(.135*a*Math.sin(p)+.14*lift)
   shin.rotation.x+=.26*lift*lean
  }
 }else if(brake){
  j.Hips.position.y-=.145*lean
  j.Torso.rotation.x-=.26*lean;j.Head.rotation.x+=.126*lean
  j.ThighL.rotation.x-=.99*lean;j.ShinL.rotation.x+=.94*lean
  j.ThighR.rotation.x-=.14*lean;j.ShinR.rotation.x+=1.13*lean
  j.Torso.rotation.y+=.22*lean
 }else if(roll){
  const tuck=smooth(t/.26)*smooth((1-t)/.26)
  const turn=smooth((t-.06)/.88)*2*pi
  j.Hips.rotation.x=turn
  j.Torso.rotation.x+=.89*tuck
  j.Torso.rotation.z-=.19*tuck
  j.Head.rotation.x+=.48*tuck
  j.ThighL.rotation.x-=2.13*tuck;j.ThighR.rotation.x-=1.91*tuck
  j.ShinL.rotation.x+=2.30*tuck;j.ShinR.rotation.x+=2.18*tuck
  // 以团身后的重心为轴，收膝、肩背着地、蹬地起身。
  j.Hips.position.z=-.28*Math.cos(turn)*tuck
  j.Hips.position.y=.883+(.645+.28*Math.sin(turn)-.883)*tuck
 }
 if(roll||run){
  const fold=roll?smooth(t/.24)*smooth((1-t)/.24):weight
  for(const a of [j.ArmL,j.ArmR])a.rotateOnWorldAxis(axis,.32*fold)
 }
 const heights=roll?(support[model.name.slice(8)]||support.piper):support[action]
 if(heights){
  const frame=phase*96,index=Math.min(95,Math.floor(frame))
  const lift=T.MathUtils.lerp(heights[index],heights[index+1],frame-index)*.001
  j.Hips.position.y+=run?Math.max(lift,-.014):lift
 }
}
const axis=new T.Vector3(1,0,0)
// 基于实际网格每段采样 97 帧的脚底、鞋尖与背包支撑高度（毫米），运行时只插值。
const support={"piper":[3,5,8,13,19,24,27,29,28,26,21,12,-1,-16,-35,-57,-81,-107,-135,-163,-190,-207,-221,-241,-264,-290,-309,-288,-240,-194,-151,-101,-47,4,49,88,122,149,167,177,194,209,215,217,216,206,187,157,117,68,13,-47,-88,-92,-102,-106,-116,-131,-142,-157,-177,-198,-202,-205,-210,-219,-232,-247,-263,-280,-291,-264,-243,-234,-235,-244,-261,-283,-278,-249,-212,-170,-128,-90,-56,-26,-3,13,22,27,27,24,19,13,8,5,3],"Brake":[3,13,23,32,40,47,54,61,67,72,77,82,86,89,92,95,97,99,101,102,104,105,105,106,106,106,107,107,106,106,106,106,106,106,105,105,105,105,105,105,105,105,105,105,105,105,105,105,105,105,106,106,106,106,106,106,106,107,107,107,106,106,106,105,105,104,103,102,101,100,98,97,95,93,91,88,86,83,80,77,74,70,66,63,59,55,50,46,42,37,32,28,23,18,13,8,3],"Sprint":[28,35,41,45,47,47,45,41,36,30,23,15,6,-2,-11,-20,-27,-34,-40,-46,-50,-52,-54,-54,-53,-47,-40,-33,-27,-21,-15,-10,-6,-2,2,4,5,5,5,7,14,20,25,28,29,28,25,21,28,35,41,45,47,47,45,41,36,30,23,15,6,-2,-11,-20,-27,-34,-40,-46,-50,-52,-54,-54,-53,-47,-40,-33,-27,-21,-15,-10,-6,-2,2,4,5,5,5,7,14,20,25,28,29,28,25,21,28],"forge":[4,5,9,14,19,24,27,29,28,26,21,12,0,-16,-35,-57,-81,-107,-134,-162,-190,-207,-221,-241,-264,-290,-309,-321,-270,-221,-174,-118,-55,4,57,105,147,181,206,222,229,226,227,229,221,202,173,141,101,52,30,0,-38,-82,-102,-106,-116,-131,-140,-151,-166,-184,-202,-205,-210,-219,-232,-247,-263,-280,-291,-264,-243,-234,-235,-244,-261,-283,-277,-247,-210,-169,-127,-89,-55,-26,-3,13,22,27,27,24,19,14,9,5,4],"moss":[3,5,8,13,19,24,27,29,28,26,21,12,-1,-16,-35,-57,-81,-107,-135,-163,-190,-207,-221,-241,-264,-290,-309,-325,-288,-239,-187,-133,-82,-35,7,48,91,149,200,244,278,301,314,315,304,282,249,205,150,105,61,19,-31,-76,-128,-102,-58,-20,10,32,48,55,56,49,37,18,-5,-34,-64,-96,-131,-169,-208,-234,-235,-244,-261,-283,-278,-249,-212,-170,-128,-90,-56,-26,-3,13,22,27,27,24,19,13,8,5,3]}

// 对齐原射线头部和躯干对象，保留对象身份、材质、userData 与可见性。
function follow(bone,mesh,j,dy){
 bone.updateWorldMatrix(true,false);mesh.parent.updateWorldMatrix(true,false)
 j.inv.copy(mesh.parent.matrixWorld).invert();j.tmpMatrix.multiplyMatrices(j.inv,bone.matrixWorld)
 j.tmpMatrix.decompose(mesh.position,mesh.quaternion,j.scale)
 mesh.position.add(j.tmp.set(0,dy,0).applyQuaternion(mesh.quaternion))
 mesh.updateMatrixWorld(true)
}
export function animateEntity(ent,base,time,dt){
 const model=ent.skyportSkin.model,j=rig(model)
 const n=ent.alive&&!ent.crouching?ent.tactical||0:0
 const mode=n>200?'Brake':n>100?'Roll':n>0?'Sprint':''
 const span=mode==='Roll'?rollTime:mode==='Brake'?brakeTime:sprintCycle
 const sample=((n-1)%100)/99
 if(n!==j.last||!mode){j.t=sample*span;j.last=n;j.age=0}
 else {j.t+=dt;j.age+=dt}
 j.Hips.position.z=0
 if(mode&&j.age<.18&&(mode==='Roll'||base!=='Fire'&&base!=='Hit')){
  pose(model,mode,j.t)
 }else ent.skyportSkin.play(base,time)
 // 用屈膝承接蹲姿，头部与射线同步，不把靴子整体埋入地面。
 if(ent.alive&&ent.crouchBlend>.001){
  const c=ent.crouchBlend
  j.Hips.position.y-=.32*c;j.Torso.rotation.x+=.39*c;j.Head.rotation.x-=.31*c
  for(const [hip,knee] of [[j.ThighL,j.ShinL],[j.ThighR,j.ShinR]]){
   hip.rotation.x=hip.rotation.x*(1-.68*c)-.875*c
   knee.rotation.x=knee.rotation.x*(1-.68*c)+1.76*c
  }
 }
 if(ent.alive){follow(j.Head,ent.headMesh,j,0);follow(j.Torso,ent.bodyMesh,j,-.06)}
}
`,
}
const edits=new Map()
for(const f of ['SkyportMaps.mjs','SkyportMotion.mjs']){
 const name='src/game/'+f,source=sources[f]
 if(fs.existsSync(name)&&read(name)!==source)throw Error(name+' 已存在且内容不同，请先比对')
 if(!fs.existsSync(name))edits.set(name,source)
}
if(read('server.ts').includes('SKYPORT08')){if(edits.size)throw Error('安装不完整，请恢复后再试');console.log('SKYPORT08 已安装');process.exit(0)}
function change(file,imports,fn){
 let s=read(file).replaceAll('\r\n','\n')
 function idx(mark,from=0){let k=s.indexOf(mark,from);if(k<0)throw Error(file+' 找不到 '+mark+'，请核对版本');return k}
 function rep(a,b,all=false){
  idx(a);if(!all&&s.indexOf(a,s.indexOf(a)+a.length)>=0)throw Error(file+' 多处匹配 '+a)
  s=all?s.split(a).join(b):s.replace(a,()=>b)
 }
 function span(a,b,str){const start=idx(a);s=s.slice(0,start)+str+s.slice(idx(b,start+a.length))}
 fn(rep,span)
 edits.set(file,'// SKYPORT08\n'+imports+'\n'+s)
}
change('src/game/arena.ts',"import {field,drawField,batchDetails} from './SkyportMaps.mjs';",(r,cut)=>{
 r('const faces = Math.abs(x) > 40 || Math.abs(z) > 40','const faces = !onRadar')
 r('new THREE.PlaneGeometry(88, 88)','new THREE.PlaneGeometry(2*field(mapId).halfX, 2*field(mapId).halfZ)')
 cut('  // Decorative Windpost wall-mounted','  const addWindpostCottage =',`
  const layout = field(mapId)
  const X = layout.halfX, Z = layout.halfZ
  drawField(mapId,{T:THREE,arenaRoot,mats,trackGeo,extraMaterials,addWall,addCrate,addContainer,addSkybridge,addRamp,addVentTunnel,addJumpPad,addSkyportProp})
  const spawnPoints = layout.spawns.map((s: any)=>({pos:new THREE.Vector3(s.x,0,s.z), yaw:s.yaw,team:s.team as TeamId}))

`)
 cut('  // Place iconic Windmill','  // 5. Single-draw-call',`
  addWindmill(mapId==='warehouse'?-10:8,-Z-17,.18)
  for(const a of [1,-1]){
    addWindpostCottage(a*(X+15),a*18,-a*Math.PI/2,10,6.2,7.6,a===1)
    addWindpostCottage(a*26,a*(Z+16),a===1?Math.PI-.1:.12,10,6,7.5,a===-1)
    if(mapId==='dust2')addBuntingString(-X,9,a*39,X,9,a*39,24)
    addFenceRun(-28,a*(Z+9),28,a*(Z+9))
  }

`)
 r('hill.position.set(hx, -2.5, hz)','hill.position.set(hx*1.4, -2.5, hz*1.4)')
 r('addGhibliTree(tx, tz, sc, false)','addGhibliTree(tx*X/44, tz*Z/44, sc, false)')
 r('return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };','return { x: Math.cos(angle) * r*X/44, z: Math.sin(angle) * r*Z/44 };')
 cut('  const spawnPoints: Array<','  // Windpost-calibrated', '  batchDetails(THREE,arenaRoot,wallMeshes,animatedProps);\n\n')
 r('      scene.remove(arenaRoot);','      arenaRoot.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose()});\n      scene.remove(arenaRoot);')
})
change('server.ts',"import {field} from './src/game/SkyportMaps.mjs';",(r,cut)=>{
 cut('// South side spawns','const rooms =','')
 r('  const pool =\n    room && room.gameMode', "  const SPAWN_POINTS: SpawnPoint[] = field(room?.mapId ?? 'dust2').spawns;\n  const pool =\n    room && room.gameMode")
 r("      if (msg.type === 'state') {","      const bounds08 = field(rooms.get(player.roomId)?.mapId ?? 'dust2');\n      if (msg.type === 'state') {")
 for(const [k,i] of [['x','0'],['z','2']]){
  const limit='bounds08.limit'+k.toUpperCase()
  r('msg.'+k+', -46, 46','msg.'+k+', -'+limit+', '+limit)
  for(const [s,n] of [['from',60],['origin',50]])r('msg.'+s+'['+i+'], -'+n+', '+n,'msg.'+s+'['+i+'], -'+limit+'-2, '+limit+'+2')
 }
 r('  crouching: boolean;','  crouching: boolean;\n  tactical?: number;')
 r('player.crouching = Boolean(msg.crouching);','player.crouching = Boolean(msg.crouching);\n        player.tactical = Math.round(clampNum(msg.m,0,300,0));')
 r('crouching: p.crouching,','crouching: p.crouching,\n          ...(p.alive && p.tactical ? {m:p.tactical} : {}),')

 r("        // Only room creator", "        const changedMap08 = room.mapId !== requestedMap && room.players.size===1 && room.players.has(player.id);\n        // Only room creator")
 r("if (switchingRoom || switchingTeam) {","if (switchingRoom || switchingTeam || changedMap08) {")
 r('target.hp = 100;', 'target.tactical=0; target.hp = 100;')
 r('player.hp = 100;', 'player.tactical=0; player.hp = 100;')
})
change('src/game/extractionData.ts',"import {field} from './SkyportMaps.mjs';",(r,cut)=>{
 cut('/** Curated collider-free','export function createInitialLootStates',`export const MAP_EXTRACTION_BLUEPRINTS: Record<MapId, MapExtractionBlueprint> = {
  dust2:field('dust2').extraction, warehouse:field('warehouse').extraction, mirage:field('mirage').extraction
};

`)
})
change('src/game/entities.ts',"import {animateEntity} from './SkyportMotion.mjs';",(r)=>{
 r('  skyportId: SkyportCrewId;', '  tactical?: number;\n  skyportId: SkyportCrewId;')
 r('skin.model.position.y = entity.alive ? -0.18 * entity.crouchBlend : 0;', 'skin.model.position.y = 0;')
 r('skin.play(currentAction, playTime);','animateEntity(entity,currentAction,playTime,dt);')
 r("entity.skyportSkin?.play('Idle', 0);","entity.tactical=0; entity.skyportSkin?.play('Idle', 0);")
})
change('src/game/engine.ts',`import {field,groundPlanner} from './SkyportMaps.mjs';
import {Footwork} from './SkyportMotion.mjs';`,(r,cut)=>{
 r('  private cameraRoll = 0;',`  private cameraRoll = 0;
  private footwork = new Footwork();
  private reducedMotion08 = typeof matchMedia!=='undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private planner08?: ReturnType<typeof groundPlanner>;`)
 r('    this.spawnPoints = arena.spawnPoints;','    this.spawnPoints = arena.spawnPoints;\n    this.footwork.reset(); this.planner08=groundPlanner(mapId,arena.colliders,arena.ramps);')
 for(const axis of ['x','z'])for(const scale of [6,8]){
   r('THREE.MathUtils.clamp(sp.pos.'+axis+' + (Math.random() - 0.5) * '+scale+', -37, 37)','sp.pos.'+axis+' + (Math.random() - 0.5) * 2.6')
 }
 r('const d = 56;', 'const d = 98;')
 for(const axis of ['x','z']){
  const a='field(this.mapId).limit'+axis.toUpperCase()
  for(const arg of ['pos.'+axis,axis,'c'+axis+' + Math.'+(axis==='x'?'cos':'sin')+'(ang) * dist'])
   r('clamp('+arg+', -40, 40)','clamp('+arg+', -'+a+', '+a+')')
  r('this.player.pos.'+axis+', -42.8, 42.8','this.player.pos.'+axis+', -'+a+', '+a)
  r('Math.abs(n'+axis+') < 40','Math.abs(n'+axis+') < '+a)
 }
 r('EXTRACTION_CONFIG.STORM_MAX_RADIUS','field(this.mapId).storm',true)
 r('  private resetLocalVitals() {','  private resetLocalVitals() {\n    this.footwork.reset();')
 r('      this.renderer.setSize(vw, vh, false);\n    } else if (preset', `      const swScale08 = preset === 'auto' ? Math.min(1,800/vw,480/vh) : 1;
      this.renderer.setSize(Math.round(vw*swScale08),Math.round(vh*swScale08),false);
    } else if (preset`)
 r('    // Clamp cleanly inside outer compound walls',`    if (fw.blocked && Math.hypot(this.player.vel.x, this.player.vel.z)<.5) {
      fw.roll=-1; fw.net=0; fw.blocked=false; fw.lock=.18;
    }
    // Clamp cleanly inside outer compound walls`)
 r('const radius = 38;', 'const radius = 50;')
 r('16.2 + Math.sin(this.lobbyAngle', '23.2 + Math.sin(this.lobbyAngle')
 r('          crouching?: boolean;', '          crouching?: boolean;\n          m?: number;')
 r('ent.crouching = Boolean(p.crouching);','ent.crouching = Boolean(p.crouching);\n          ent.tactical = p.m ?? 0;')
 r('          crouching: this.player.crouching,\n          weaponKey: activeKey,','          crouching: this.player.crouching,\n          ...(this.footwork.net?{m:this.footwork.net}:{}),\n          weaponKey: activeKey,')
 r('    const horizDamp = this.player.onGround ? 16 : 3.2;',`
    const fw = this.footwork;
    moveSpeed=fw.step(dt,this.player,_moveDir,this.keys,active,moveSpeed,
       this.loadout.scopeLevel>0 || this.weaponCtrl.isReloading() || this.loadout.grenadeCharging!=='none' || this.loadout.inspectTimer>0,
       wantCrouch,isWalking,this.mouseDown || this.weaponCtrl.isTriggerHeld(),this.reducedMotion08)
    const horizDamp=fw.accel;`)
 r("if (active && this.keys['Space'] && this.player.onGround)", "if (active && !fw.blocked && this.keys['Space'] && this.player.onGround)")
 r("baseFov + this.fovImpulse;", "baseFov + this.fovImpulse + this.footwork.fov;")
 r('this.player.eyeHeight - this.landingDip,','this.player.eyeHeight - this.landingDip - fw.dip,')
 r('this.cameraRoll + knifeCam.roll;', 'this.cameraRoll + knifeCam.roll + fw.bank;')
 for(const [target,e] of [['targetY','drop'],['targetZ','pull'],['targetRotX','pitch'],['targetRotZ','cant']])
   r(', '+target+', ', ', '+target+' + fw.'+e+', ')
 r('      canFireNow: () =>','      canFireNow: () => !this.footwork.blocked &&')
 r('  private handleMouseDown = (e: MouseEvent) => {', '  private handleMouseDown = (e: MouseEvent) => {\n    if (this.footwork.blocked) return;\n    this.footwork.cancelRun();')
 r("    if (e.code === 'KeyR') this.startReload();",`    if (e.code === 'KeyZ' && !e.repeat && this.isControlActive()) this.footwork.tap();
    if(this.footwork.blocked) return;
    if (e.code === 'KeyR') this.startReload();`)

 cut('        ent.aiTimer = 1.6 + Math.random()', '      const prevBotX',`        ent.aiTimer = .13;
        if(!this.planner08?.direct(ent)){
          const angle=Math.random()*Math.PI*2;
          ent.aiDir.set(Math.cos(angle),0,Math.sin(angle));
        }
      }

`)
 r('      const speed = ent.blindTimer > 0 ? 1.8 : 4.2;',`      const closing=ent.pos.distanceTo(this.player.pos)>27 && ent.blindTimer<=0;
      const speed=ent.blindTimer>0?1.8:closing?7.6:4.2;
      ent.tactical=closing ? 1+Math.floor((ent.walkPhase%4.41)/4.41*99) : 0;`)
 r('let bestDist = 36;', "let bestDist = this.mapId==='dust2'?54:this.mapId==='warehouse'?29:40;")
})
change('src/components/GameHud.tsx',"import {field,callout} from '../game/SkyportMaps.mjs';",(r,cut)=>{
 cut('function getZoneCallout(', 'function TacticalRadar(', '')
 r('import { useEffect, useMemo, useRef }', 'import { useEffect, useMemo, useRef, useState }')
 r('  const zoneName = getZoneCallout', `
  const [open08,set08]=useState(false)
  const full08=useRef<HTMLCanvasElement | null>(null)
  useEffect(()=>{
    const close=()=>set08(false)
    const press=(e:KeyboardEvent)=>{
      if(e.code!=='KeyM'||e.ctrlKey||e.metaKey||e.altKey)return
      if(e.type==='keyup')close()
      else if(!e.repeat&&!/input|textarea|select/i.test((e.target as HTMLElement)?.tagName||''))set08(true)
    }
    window.addEventListener('keydown',press)
    window.addEventListener('keyup',press)
    window.addEventListener('blur',close)
    return ()=>{window.removeEventListener('keydown',press);window.removeEventListener('keyup',press);window.removeEventListener('blur',close)}
  },[])
  useEffect(()=>{
    const g=full08.current?.getContext('2d')
    if(!g||!bakedChart||!open08)return
    g.drawImage(bakedChart,0,0)
    g.save()
    g.translate(chartHalf,chartHalf)
    for(const b of hud.radarBlips){
      if(b.kind!=='ally'&&b.kind!=='extract')continue
      g.fillStyle=b.kind==='ally'?'#97efff':'#68efaf'
      g.beginPath();g.arc(b.x*worldToPx,b.z*worldToPx,b.kind==='ally'?4:10,0,Math.PI*2);g.fill()
    }
    if(hud.gameMode==='extraction'){
      g.strokeStyle='#a497fa';g.lineWidth=2;g.beginPath();g.arc(0,0,hud.stormRadius*worldToPx,0,Math.PI*2);g.stroke()
    }
    g.translate(hud.playerX*worldToPx,hud.playerZ*worldToPx)
    g.rotate(-hud.playerYaw);g.fillStyle='#fff4a0';g.strokeStyle='#123136';g.lineWidth=2
    g.beginPath();g.moveTo(0,-12);g.lineTo(8,8);g.lineTo(0,5);g.lineTo(-8,8);g.closePath();g.fill();g.stroke();g.restore()
  },[bakedChart,open08,hud.playerX,hud.playerZ,hud.playerYaw,hud.radarBlips,hud.stormRadius,hud.gameMode])
  const zoneName = getZoneCallout`)
 r('{MAPS[hud.mapId].name} · {zoneName}',`{MAPS[hud.mapId].name} · {zoneName} · M
        {open08 && <div style={{position:'fixed',top:'48%',left:'50%',transform:'translate(-50%,-50%)',background:'#112e34f7',padding:14,border:'1px solid #ffdb87',borderRadius:12,zIndex:65,fontSize:13,textAlign:'center'}}>
          <div style={{display:'flex',justifyContent:'space-between',paddingBottom:6}}><b>{MAPS[hud.mapId].name}</b><span>北 ↑</span></div>
          <canvas ref={full08} width={chartSize} height={chartSize} style={{width:'min(60vh,84vw)',display:'block'}}/>
          <div style={{marginTop:6}}>{layout08.tag}</div>
          <div style={{fontWeight:400,marginTop:3}}>黄箭头 · 自己　蓝点 · 队友　{layout08.vents.length?'V · 风道':'虚线 · 高架　↑ · 跳板'}</div>
        </div>}`)
 r('getZoneCallout(hud.playerX, hud.playerZ)','callout(hud.mapId,hud.playerX,hud.playerZ)')
 r('const chartSize = 360;', 'const layout08=field(hud.mapId);\n  const chartSize = 560;')
 r('const arenaHalfPx = 44 * worldToPx;', 'const rx08=layout08.halfX*worldToPx,rz08=layout08.halfZ*worldToPx;')
 r('chartHalf - arenaHalfPx, chartHalf - arenaHalfPx, arenaHalfPx * 2, arenaHalfPx * 2','chartHalf-rx08,chartHalf-rz08,2*rx08,2*rz08',true)
 cut('    drawRoad(0, 0, 10.5', '    // 3. Subtle', '    for (const [x,z,w,d] of layout08.roads) drawRoad(x,z,w,d);\n')
 cut('    // 5. Perimeter oak', '    // 6. Color-coded', '')
 cut("    drawSite(-28, -24,", '    return c;', `    layout08.sites.forEach(([x,z]:number[],i:number)=>drawSite(x,z,i?'B':'A',i?'#78d2f2':'#ffcf6b'))
    for (const [x,,z,w,d] of layout08.bridges){
      g.strokeStyle='#9af7e3';g.lineWidth=2;g.setLineDash([5,4])
      g.strokeRect(chartHalf+(x-w/2)*worldToPx,chartHalf+(z-d/2-13)*worldToPx,w*worldToPx,(d+26)*worldToPx)
      g.setLineDash([])
    }
    for(const [x,,z] of layout08.pads) drawSite(x,z,'↑','#88fcde')
    for(const [x,z] of layout08.vents) drawSite(x,z,'V','#f4bd78')
`)
})
change('src/game/materials.ts',"import {field} from './SkyportMaps.mjs';",(r,cut)=>{
 r('  // Map world coordinates [-44..44] -> [0..1024]',`  // Canvas 使用标准化坐标，按真实地图反算路线。
  const layout08=field(mapId);
  const routes08: number[][] = layout08.roads.concat(layout08.sites.map(([x,z]:number[])=>[x,z,10,10])).map(([x,z,w,d]:number[])=>[x*44/layout08.halfX,z*44/layout08.halfZ,w*44/layout08.halfX,d*44/layout08.halfZ]);`)
 cut('    // Warm sunlit pier promenade roads','      g.fillStyle = \'#d9c89f','    for (const [x,z,w,d] of routes08){\n')
 cut('    // Sunlit central courtyard & avenue runners','      g.fillStyle = \'#f5dbb0','    for (const [x,z,w,d] of routes08){\n')
 cut('    const roads: Array<[number, number, number, number]> = [','    for (const [x, z, w, d] of roads)', '    const roads = routes08;\n')
})
change('src/game/types.ts',"import {field} from './SkyportMaps.mjs';",(r,cut)=>{
 for(const [id,start] of [['dust2','晴空积雨云'],['warehouse','碧空港湾'],['mirage','暖金晚霞']])
  cut("    tagline: '"+start,'    accentHex:',"    tagline: field('"+id+"').tag,\n")
})
change('src/components/LobbyOverlay.tsx','',(r)=>{
 r('<span>{MAP_WEATHER[mapId]}</span>', '<span>{MAP_WEATHER[mapId]}</span></div><div className="mt-2 text-xs text-[#fff4c8]">{currentMap.tagline}')
 r('下蹲 — 穿行宽畅地下风道','W + X 冲刺 · Z 前滚 · 松键急停')
})
console.log([...edits.keys()].join('\n'))
if(mode==='--check'){console.log('结构检查通过，尚未写入');process.exit(0)}
fs.mkdirSync(cache)
const records=[]
for(const [file,s] of edits){
 const old=fs.existsSync(file)
 if(old){fs.mkdirSync(path.dirname(cache+'/'+file),{recursive:true});fs.copyFileSync(file,cache+'/'+file)}
 records.push({file,old,hash:hash(s)})
}
fs.writeFileSync(cache+'/index.json',JSON.stringify(records))
try{for(const [file,s] of edits)fs.writeFileSync(file,s)}
catch(e){for(const p of records)if(p.old)fs.copyFileSync(cache+'/'+p.file,p.file);else fs.rmSync(p.file,{force:true});throw e}
console.log('SKYPORT08 已写入，请运行 npm run lint 和 npm run build。原文件备份在 '+cache+'，不要提交此目录。')

async function verify(){
 const load=f=>import(pathToFileURL(path.join(root,'src/game',f)).href)
 const {createRequire}=await import('node:module')
 const requireHere=createRequire(path.join(root,'package.json'))
 const T=await import(pathToFileURL(path.join(path.dirname(requireHere.resolve('three')),'three.module.js')).href)
 const {buildArenaMap}=await load('arena.ts')
 const {field,groundPlanner}=await load('SkyportMaps.mjs')
 const {Footwork,animateEntity}=await load('SkyportMotion.mjs')
 const {createSkyport,animateSkyport}=await load('Skyport.mjs')
 const {default:assert}=await import('node:assert/strict')
const mat=new Proxy({},{get:(o,k)=>o[k]??(o[k]=new T.MeshStandardMaterial())})
for(const id of ['dust2','warehouse','mirage','berth4']){
 let m=field(id),scene=new T.Scene(),a=buildArenaMap(scene,mat,id)
 scene.updateMatrixWorld(true)
 let count=0;scene.traverseVisible(t=>{if(t.isMesh)count++})
 let {colliders:B,ramps:R,spawnPoints:S}=a,nav=groundPlanner(id,B,R)
 console.log(id,'meshes',count,'walls',a.wallMeshes.length,'boxes',B.length,'goals',nav.fields.map(d=>d[nav.index(S[0].pos.x,S[0].pos.z)]))
 const blocked=(x,z,y=0,r=.64)=>B.filter(b=>x>b.minX-r&&x<b.maxX+r&&z>b.minZ-r&&z<b.maxZ+r&&b.maxY>y+.04&&b.minY<y+1.8)
 for(let [x,y,z] of [...m.spawns.map(s=>[s.x,0,s.z]),...m.loot,...m.sites.map(([x,z])=>[x,0,z]),...m.goals.map(([x,z])=>[x,0,z])]){
  let col=blocked(x,z,y)
  assert.equal(col.length,0,id+' 碰撞重叠 '+[x,y,z])
  if(!y)assert(nav.fields.every(d=>d[nav.index(x,z)]>=0),id+' 路线不通 '+[x,z])
 }
 for(const [x,z] of m.exits)assert(!blocked(x,z,0,3.4).length,'撤离区碰撞重叠')
 const rays=new T.Raycaster()
 const line=(p,q)=>{
  const d=q.clone().sub(p);rays.set(p,d.clone().normalize());rays.far=d.length()
  return !rays.intersectObjects(a.wallMeshes,false).length
 }
 const v=s=>new T.Vector3(s.pos.x,1.58,s.pos.z)
 let ct=S.filter(s=>s.team==='CT'),ts=S.filter(s=>s.team==='T')
 for(let p of ct)for(let q of ts)assert(!line(v(p),v(q)),id+' 敌对出生点互相可见')
 let ok=0
 for(let j=0;j<16;j++){
  const e={pos:S[j].pos.clone(),id:'bot'+j,aiDir:new T.Vector3()}
  let min=Infinity
  for(let t=0;t<160;t++){
    if(!nav.direct(e))break
    for(let k=0;k<6;k++)e.pos.addScaledVector(e.aiDir,.153)
    if(blocked(e.pos.x,e.pos.z).length)break
    min=Math.min(min,...m.goals.map(([x,z])=>Math.hypot(e.pos.x-x,e.pos.z-z)))
    if(min<=3){ok++;break}
  }
 }
 assert.equal(ok,16);console.log('通过全部 16 个出生点与 64 组敌对视线检查')
 a.dispose()
}

for(let hz of [30,60,120,144]){
 const f=new Footwork(),p={vel:new T.Vector3(),yaw:0,onGround:true,alive:true}
 const dt=1/hz,dir=new T.Vector3(),keys={KeyX:true}
 function tick(move,busy=false,low=false){
  dir.set(0,0,-move)
  const speed=f.step(dt,p,dir,keys,true,8.4,busy,low,false,false)
  p.vel.z=T.MathUtils.damp(p.vel.z,dir.z*speed,f.accel,dt)
  return -dt*p.vel.z
 }
 for(let i=0;i<hz;i++)tick(1)
 assert(-p.vel.z>10.6&&f.net>0&&f.net<=100)
 let max=-p.vel.z
 tick(0);assert(f.net>200);for(let i=0;i<hz/2;i++)tick(0)
 const brake=-p.vel.z;assert(brake<.05)
 f.tap();let dist=0
 for(let i=0;i<.8*hz;i++){dist+=tick(0);if(!i)assert(f.net>100&&f.net<201)}
 f.tap();tick(0);assert(!f.blocked)
 for(let i=0;i<hz;i++)tick(0)
 f.tap();tick(0,true);assert(!f.blocked)
 f.tap();tick(0,false,true);assert(!f.blocked)
 console.log(hz,max.toFixed(2),dist.toFixed(2))
}
for(const id of ['piper','forge','moss']){
 const root=new T.Group(),model=createSkyport(id),headMesh=new T.Mesh(),bodyMesh=new T.Mesh()
 root.add(model,headMesh,bodyMesh);root.position.set(17,3,-6);root.rotation.y=1.32
 const ent={skyportSkin:{model,play:(a,t)=>animateSkyport(model,a,t)},alive:true,crouchBlend:0,headMesh,bodyMesh}
 let min=0,maxErr=0
 for(let j=0;j<=300;j++){
  ent.tactical=j;animateEntity(ent,'Idle',0,.016)
  const a=headMesh.getWorldPosition(new T.Vector3()),b=model.getObjectByName('Head').getWorldPosition(new T.Vector3())
  maxErr=Math.max(maxErr,a.distanceTo(b))
  if(j>100&&j<=200)min=Math.min(min,new T.Box3().setFromObject(model,true).min.y-3)
 }
 console.log(id,'max alignment error',maxErr,'roll min Y',min)
 assert(maxErr<.0001&&min>-.045)
}

 console.log('SKYPORT08 验证通过')
}
