// SKYPORT 08 · 共用的米制地图数据。服务端只读取边界与出生点，无 three 依赖。
// 完整接入由 SkyportInstall.mjs 完成。手动引入此模块时，请同时更新客户端与服务端。
const definitions = {
  dust2:{
    halfX:66,halfZ:78, title:'风之谷沙城',tag:'132 × 156 m · 西侧长街 / 驿站岔路 / 东侧风道',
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
