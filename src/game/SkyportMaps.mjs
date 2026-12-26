// SKYPORT 08 · 共用的米制地图数据。服务端只读取边界与出生点，无 three 依赖。
// 完整接入由 SkyportInstall.mjs 完成。手动引入此模块时，请同时更新客户端与服务端。
const definitions = {
  dust2:{
    halfX:66,halfZ:78, title:'盐线沙垒',tag:'132 × 156 m · 红蓝制高点 / 中路架枪 / 穿透木箱 / 破碎玻璃',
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
      [28,0,3,4,1.28,'crate'],[-60,65,5,6,3,'crate'],[5,44,4,4,1.24,'crate'],
      // 中路两级可踩跳架枪木箱（可穿射）
      [-4.5,16,2.2,2.2,2.1,'crate'],[-4.5,13.8,1.8,1.5,1.12,'crate']
    ],
    single:[[0,0,8,8,8.6],
      [-41,-13,3.6,0.9,1.12,'bag'],[-49,-22,0.9,3.4,1.12,'bag'],[-36,-25,0.58,0.58,2.05,'post'],
      [38,15,3.4,0.85,1.12,'bag'],[47,24,0.85,3.0,1.12,'bag'],[34,27,0.58,0.58,2.05,'post'],
      [9,16,2.4,0.72,1.12,'bag'],[-10,-14,0.72,2.2,1.12,'bag'],
      [-44,24,2.2,0.72,1.12,'bag'],[44,-20,0.72,2.2,1.12,'bag']],vents:[[-60,0,20,'z'],[60,0,20,'z']],
    vantages:[
      {x:-16,z:44,y:3.1,w:7,d:5.6,team:'CT',faceDir:'N',rampSide:'W',rampLen:7.6,rampW:3.2},
      {x:16,z:-44,y:3.1,w:7,d:5.6,team:'T',faceDir:'S',rampSide:'E',rampLen:7.6,rampW:3.2}
    ],
    glassWindows:[
      [-5.5,0,0,0.22,2.5,3.4],[5.5,0,0,0.22,2.5,3.4],
      [-1.4,0,14.5,2.6,2.4,0.22],[1.4,0,-14.5,2.6,2.4,0.22],
      [-45.2,0,12,2.6,2.4,0.22],[45.2,0,-12,2.6,2.4,0.22]
    ],
    bridges:[],pads:[],exits:[[51,-66],[-51,66]],
    loot:[[0,0,7,3],[-48,0,-9,3],[42,0,19,2],[-45,0,-18,2],[-15,0,36,1],[15,0,-36,1],[29,0,21,2],[-29,0,-21,2],[-53,0,35,1],[53,0,-35,1],[0,0,49,1],[0,0,-49,1]],
    goals:[[0,8],[0,-8],[-46,2],[46,-2],[31,19],[-31,-19]]
  },
  warehouse:{
    halfX:72,halfZ:48,title:'铜坞港栈',tag:'144 × 96 m · 红蓝狙击高台 / 检票玻璃 / 穿透木箱',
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
      [50,1,5,3,1.23,'crate'],[-67,6,4,4,2.4,'crate'],[-29,19,3,4,2.3,'crate'],
      // 中路检票口两级架枪木箱（可穿射）
      [-3.5,9,2.1,2.1,2.05,'crate'],[-1.6,9,1.4,1.6,1.12,'crate']
    ],
    single:[
      [-46,-3,2.8,0.82,1.1,'bag'],[49,5,0.82,2.6,1.1,'bag'],
      [-58,8,0.55,0.55,2.05,'post'],[56,-8,0.55,0.55,2.05,'post'],
      [2,14,2.6,0.7,1.1,'bag'],[-16,-10,0.7,2.2,1.1,'bag']
    ],vents:[[0,22,16,'x'],[0,-22,16,'x']],
    vantages:[
      {x:-16,z:36,y:3.0,w:6.4,d:4.8,team:'CT',faceDir:'N',rampSide:'W',rampLen:7.2,rampW:3.0},
      {x:16,z:-36,y:3.0,w:6.4,d:4.8,team:'T',faceDir:'S',rampSide:'E',rampLen:7.2,rampW:3.0}
    ],
    glassWindows:[
      [2.2,0,8.8,2.5,2.4,0.22],[-2.2,0,-8.8,2.5,2.4,0.22],
      [-45.6,0,16,2.5,2.4,0.22],[45.6,0,-16,2.5,2.4,0.22]
    ],
    bridges:[],pads:[],
    exits:[[-62,-20],[62,20]],
    loot:[[0,0,0,3],[-32,0,6,3],[-50,0,-8,2],[50,0,8,2],[-57,0,24,1],[57,0,-24,1],[11,0,19,2],[-11,0,-19,2],[62,0,29,1],[-62,0,-29,1],[-22,0,24,1],[22,0,-24,1]],
    goals:[[-4,0],[4,0],[-32,6],[32,-6],[46,-7],[-46,7]]
  },
  mirage:{
    halfX:64,halfZ:68,title:'烬色庭院',tag:'128 × 136 m · 飞廊狙击玻璃 / 红蓝高台 / 穿透木箱',
    zones:['西庭','悬月飞廊','东庭','北莲池','南钟楼'],
    start:[[-2,38],[2,38],[-2,43],[2,43],[-2,48],[2,48],[-11,44],[10,46]],
    sites:[[-18,-39],[18,39]],
    roads:[[0,0,116,10],[0,41,112,8],[0,-41,112,8],[0,0,10,85],[-35,0,6,124],[35,0,6,124]],
    pair:[
      [46,0,5,21,6.4],[45,26,6,22,6.6],[45,-26,6,22,6.6],
      [54,48,14,5,5.6],[-27,52,5,19,6],[24,46,5,15,6],
      [0,54,13,6,7.2],[10,36,6,12,5.6],[-12,33,5,12,6.6],
      [30,24,7,18,5.8],[18,13,15,4,5.2],[-21,25,5,7,4.5],
      [29,4,12,5,4.8],[10,4,4,4,5.5],[-13,18,5,4,2.35,'crate'],
      [-34,40,4,4,1.18,'crate'],[55,14,4,4,1.25,'crate'],[14,57,4,4,2.4,'crate'],
      [33,57,7,4,3.2],[-57,58,4,5,3.8],
      // 飞廊下中路架枪两级木箱（可穿射）
      [6.5,15,2.2,2.2,2.1,'crate'],[6.5,13.1,1.8,1.5,1.12,'crate']
    ],
    single:[
      [-15,-34,3.2,0.78,1.12,'bag'],[16,33,0.78,3.0,1.12,'bag'],
      [7,7,0.55,0.55,2.1,'post'],[-8,-9,0.55,0.55,2.1,'post'],
      [22,-6,2.2,0.7,1.12,'bag'],[-21,12,0.7,2.2,1.12,'bag']
    ],vents:[],
    vantages:[
      {x:-20,z:48,y:3.3,w:6.8,d:5.2,team:'CT',faceDir:'N',rampSide:'S',rampLen:7.6,rampW:3.2},
      {x:20,z:-48,y:3.3,w:6.8,d:5.2,team:'T',faceDir:'S',rampSide:'N',rampLen:7.6,rampW:3.2}
    ],
    glassWindows:[
      [-2.88,5.15,4,0.18,1.45,3.6],[2.88,5.15,4,0.18,1.45,3.6],
      [-2.88,5.15,-4,0.18,1.45,3.6],[2.88,5.15,-4,0.18,1.45,3.6],
      [-5.4,0,0,0.22,2.4,2.8],[5.4,0,0,0.22,2.4,2.8],
      [-32.8,0,0,2.4,2.4,0.22],[32.8,0,0,2.4,2.4,0.22]
    ],
    // 空中走廊与下层横穿道，坡道可步行，跳板跃升高度可直接越过护栏上桥
    bridges:[[0,4.2,0,6,44]],pads:[[-6,0,10,17.8,5.2,0],[6,0,-10,17.8,-5.2,0]],
    exits:[[-40,-57],[40,57]],
    loot:[[0,4.2,0,3],[0,0,0,3],[0,4.2,17,2],[0,4.2,-17,2],[-18,0,-39,2],[18,0,39,2],[-38,0,14,1],[38,0,-14,1],[38,0,38,1],[-38,0,-38,1],[0,0,46,1],[0,0,-46,1]],
    goals:[[0,0],[0,12],[-18,-39],[18,39],[34,-16],[-34,16]]
  },
  berth4:{
    halfX:68,halfZ:56,title:'暗雨四号泊位',tag:'136 × 112 m · 暴雨晨光港区 / 龙门吊泊位 / 撤离货轮 / 穿透木箱',
    zones:['西门检查站','集装箱堆场','东侧龙门泊位','四号维修车间','南侧冷链货场'],
    start:[[-38,47],[-32,49],[-26,47],[-6,49],[6,49],[26,47],[32,49],[38,47]],
    sites:[[-44,-14],[44,14]],
    roads:[[0,0,10,104],[-46,0,8,104],[46,0,8,104],[0,-28,124,7],[0,28,124,7],[0,0,122,6]],
    pair:[
      [0,38,18,3.4,3.6,'blue'],[34,37,16,3.6,4.6,'rust'],[-36,35,14,3.6,4.4,'olive'],
      [54,34,8,4.2,4.8,'blue'],[-55,38,8,5,4.2,'rust'],
      [-22,22,14,3.6,3.6,'blue'],[20,22,14,3.6,3.6,'rust'],
      [-34,12,3.6,13,3.6,'olive'],[34,14,3.6,14,3.6,'blue'],
      [-10,14,3.6,12,3.6,'rust'],[11,10,3.6,12,3.6,'olive'],
      [56,14,4,12,3.8,'rust'],[-56,10,4,12,3.8,'blue'],
      // 堆场战术木箱与中路两级架枪木箱（可穿射）
      [-3.2,12,2.2,2.2,2.1,'crate'],[-3.2,9.8,1.8,1.5,1.12,'crate'],
      [24,4,3.2,3.2,1.25,'crate'],[-46,22,3.4,3.4,1.24,'crate'],
      [48,24,3.2,3.6,2.2,'crate'],[-24,6,3.4,2.8,2.2,'crate'],
      [0,24,4.2,2.8,1.24,'crate']
    ],
    single:[
      [0,0,5.4,5.4,4.2,'blue'],
      [-40,-10,3.2,0.85,1.12,'bag'],[40,10,3.2,0.85,1.12,'bag'],
      [-48,-18,0.85,3.0,1.12,'bag'],[48,18,0.85,3.0,1.12,'bag'],
      [7,15,0.56,0.56,2.05,'post'],[-7,-15,0.56,0.56,2.05,'post'],
      [-24,0,2.6,0.78,1.12,'bag'],[24,0,2.6,0.78,1.12,'bag']
    ],
    vents:[[-61,0,18,'z'],[61,0,18,'z']],
    vantages:[
      {x:-16,z:39,y:3.1,w:6.6,d:4.8,team:'CT',faceDir:'N',rampSide:'W',rampLen:7.4,rampW:3.0},
      {x:16,z:-39,y:3.1,w:6.6,d:4.8,team:'T',faceDir:'S',rampSide:'E',rampLen:7.4,rampW:3.0}
    ],
    glassWindows:[
      [-4.4,0,0,0.22,2.4,3.0],[4.4,0,0,0.22,2.4,3.0],
      [1.8,0,11.5,2.5,2.4,0.22],[-1.8,0,-11.5,2.5,2.4,0.22],
      [-44.5,0,12,2.6,2.4,0.22],[44.5,0,-12,2.6,2.4,0.22]
    ],
    bridges:[],pads:[],
    exits:[[-56,-46],[56,46]],
    loot:[[0,0,7,3],[0,0,-7,3],[-44,0,-14,2],[44,0,14,2],[-26,0,30,1],[26,0,-30,1],[28,0,12,2],[-28,0,-12,2],[-50,0,26,1],[50,0,-26,1],[0,0,32,1],[0,0,-32,1]],
    goals:[[0,7],[0,-7],[-44,-14],[44,14],[28,10],[-28,-10]]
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
  for(const v of (m.vantages||[])){
   if(Math.hypot(x-v.x,z-v.z)<Math.max(v.w,v.d)*0.85){
    return v.team==='CT'?'蓝方狙击高台':'红方狙击高台'
   }
  }
  for(let i=0;i<m.sites.length;i++){
  if(Math.hypot(x-m.sites[i][0],z-m.sites[i][1])<9){
   if(id==='dust2')return i?'B区·东市风塔':'A区·西门红拱'
   if(id==='warehouse')return i?'B区·青钢船坞':'A区·琥珀泊位'
   if(id==='berth4')return i?'B区·东龙门泊位':'A区·北维修坪'
   return i?'B区·南东庭':'A区·北西庭'
  }
 }
 // 四个角落按独特地标精准报点
 if(Math.abs(x)>m.halfX*.46&&Math.abs(z)>m.halfZ*.46){
  const nw=x<0&&z<0,ne=x>=0&&z<0,sw=x<0&&z>=0
  if(id==='dust2')return nw?'西北风帆磨坊':ne?'东北绿洲水塔':sw?'西南蓝穹市集':'东南赤岩烽火台'
  if(id==='warehouse')return nw?'西北红白灯塔':ne?'东北双子油罐':sw?'西南黄塔吊坞':'东南蒸汽烟囱'
  if(id==='berth4')return nw?'西北维修车间':ne?'东北龙门吊台':sw?'西南检查岗亭':'东南撤离船坞'
  return nw?'西北青瓦茶亭':ne?'东北星象仪台':sw?'西南翠枫石塔':'东南晚霞金钟楼'
 }
 return m.zones[Math.abs(z)>m.halfZ*.52?(z<0?3:4):Math.abs(x)>m.halfX*.32?(x<0?0:2):1]
}
// 在原 arena.ts 的入口注册碰撞、射线、坡道和雷达。装饰件用顶点实例色批量绘制。
export function drawField(id,c){
 const {T,arenaRoot,mats,trackGeo,extraMaterials,extraTextures,addWall,addCrate,addContainer,addSandbag,addPeekPost,addGlassWindow,addVantageTower,addSkybridge,addRamp,addVentTunnel,addJumpPad,addSkyportProp,registerBox,addChainlinkFence,createHarborSignTexture}=c
 const m=field(id),X=m.halfX,Z=m.halfZ,port=id==='warehouse',berth=id==='berth4',garden=id==='mirage'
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
 const gold=0xf4c451,cobalt=0x1e5c8b,crimson=0xb8352a,emerald=0x388e6c,slate=0x6f7f8c,sand=0xe7c68c
 if(berth){
  // 暗雨四号泊位：彻底敞开东侧海岸线与西/南工业围网视野（保留外围安全碰撞边界，绝不遮挡海面、货轮与破晓天际）
  if(registerBox){
   registerBox(X+1,0,0,2,8,Z*2,false)       // 东岸隐形海边安全界
   registerBox(-X-1,0,0,2,8,Z*2,false)      // 西侧围网安全界
   registerBox(0,0,Z+1,X*2+4,8,2,false)     // 南侧围网安全界
   registerBox(0,0,-Z-1,X*2+4,8,2,false)    // 北侧四号维修车间外墙界
  }
  if(addChainlinkFence){
   addChainlinkFence(-X-0.3,0,Z*2,'z',3.1)
   addChainlinkFence(0,Z+0.3,X*2,'x',3.1)
  }
  // 西/南镀锌围网立柱与顶部铁丝网斜臂
  const galvPost=0x76828d
  for(let j=-Z+4;j<=Z-4;j+=6){
   post(-X-0.3,2.0,j,.075,4.0,galvPost)
   box(-X-0.5,4.15,j,.45,.07,.07,galvPost)
  }
  for(let j=-X+4;j<=X-4;j+=6){
   post(j,2.0,Z+0.3,.075,4.0,galvPost)
   box(j,4.15,Z+0.5,.07,.07,.45,galvPost)
  }
  // 北侧低矮工业挡墙底座（与四号维修车间无缝衔接）
  for(let j=-X+6;j<X;j+=12)box(j,3.6,-Z-0.6,.48,7.2,.48,0x232a32)
 }else{
  for(const sign of [-1,1]){
   addWall(0,0,sign*(Z+1),X*2+4,8,2,false,false)
   addWall(sign*(X+1),0,0,2,8,Z*2,false,false)
   for(let j=-X+3;j<X;j+=9)box(j,4,sign*Z,.44,8.5,.38,iron)
   for(let j=-Z+3;j<Z;j+=9)box(sign*X,4,j,.38,8.5,.44,iron)
  }
 }
 // ==================== 每张地图四角 + 关键点位专属地标（均置于外围墙外或高空，不占通道碰撞） ====================
 if(id==='dust2'){
  // NW (-X,-Z): 西北风帆磨坊（白石高塔 + 四叶木质大风车）
  {
   const cx=-X-3.4,cz=-Z-3.4
   post(cx,7.5,cz,3.3,15,ivory);post(cx,15.2,cz,3.6,.7,brass)
   box(cx,17.4,cz,4.8,4.2,4.8,rust,Math.PI/4,2)
   // 面向沙城内侧的四叶斜风帆
   post(cx+2.4,12.2,cz+2.4,.55,1.6,iron)
   for(let k=0;k<4;k++){
    const ang=k*Math.PI/2+.35
    const sx=Math.cos(ang)*3.6,sy=Math.sin(ang)*3.6
    box(cx+2.8+sx*.45,12.2+sy,cz+2.8-sx*.45,1.2,6.4,.28,k%2?ivory:brass,Math.PI/4)
   }
  }
  // NE (+X,-Z): 东北绿洲水塔（高架铁腿 + 青铜箍大储水桶 + 铜顶）
  {
   const cx=X+3.4,cz=-Z-3.4
   for(const a of [-1,1])for(const b of [-1,1])post(cx+a*2.1,5,cz+b*2.1,.32,10,iron)
   box(cx,9.8,cz,5.6,.5,5.6,iron)
   post(cx,12.8,cz,3.2,5.6,rust)
   for(const y of [11.2,12.8,14.4])post(cx,y,cz,3.38,.28,teal)
   box(cx,16.9,cz,4.9,3.1,4.9,teal,Math.PI/4,2);post(cx,18.9,cz,.25,1.4,gold)
  }
  // SW (-X,+Z): 西南蓝穹市集（钴蓝大穹顶 + 金月尖顶 + 彩棚拱柱）
  {
   const cx=-X-3.4,cz=Z+3.4
   box(cx,5,cz,7.2,10,7.2,sand)
   box(cx,10.2,cz,7.8,.6,7.8,brass)
   post(cx,12.4,cz,3.2,3.8,cobalt);post(cx,15.1,cz,2.3,2.2,cobalt)
   box(cx,17.2,cz,2.8,2.6,2.8,gold,Math.PI/4,2);post(cx,19.1,cz,.22,1.6,gold)
   for(let t=-2;t<=2;t++)box(cx+t*1.3,8.5,cz-3.9,1.15,.55,1.4,t%2?cobalt:crimson)
  }
  // SE (+X,+Z): 东南赤岩烽火台（阶梯红砂岩堡垒 + 顶部金火盆 + 飘扬战旗）
  {
   const cx=X+3.4,cz=Z+3.4
   box(cx,4.5,cz,7.6,9,7.6,rust);box(cx,10.6,cz,5.8,3.6,5.8,sand)
   for(const a of [-1,1])for(const b of [-1,1])box(cx+a*2.6,13.1,cz+b*2.6,1.2,1.5,1.2,rust)
   post(cx,13.2,cz,1.5,1.1,iron);box(cx,14.6,cz,1.8,2.2,1.8,gold,Math.PI/4,2)
   post(cx-2.4,15.6,cz-2.4,.14,5.5,iron);box(cx-2.4,17.4,cz-3.4,.16,1.6,2.2,crimson)
  }
  // A区西门红拱 & B区东市风塔（外墙顶上醒目标志）
  box(-X-1.2,10.8,-18,2.4,5.6,10.5,crimson);box(-X-1.2,13.8,-18,2.8,.8,11.6,gold)
  box(-X-1.2,15.4,-18,1.8,2.4,1.8,gold,Math.PI/4,2)
  box(X+1.2,11.8,19,4.2,7.6,4.6,teal);box(X+1.2,16,19,4.8,.7,5.2,ivory)
  for(let k=-1;k<=1;k++)box(X-.95,12.2,19+k*1.2,.25,3.8,.55,iron)
 }else if(id==='warehouse'){
  // NW (-X,-Z): 西北红白灯塔（高耸红白环纹灯塔 + 金色旋转灯室）
  {
   const cx=-X-3.4,cz=-Z-3.4
   for(let s=0;s<6;s++)post(cx,2+s*3,cz,2.8-s*.16,3,s%2?ivory:crimson)
   post(cx,19.4,cz,2.6,.5,iron);post(cx,20.8,cz,1.75,2.2,gold)
   box(cx,23.2,cz,2.8,2.8,2.8,crimson,Math.PI/4,2)
  }
  // NE (+X,-Z): 东北双子油罐（双银青巨型储油罐 + 高空黄黑管桥）
  {
   const cx=X+3.4,cz=-Z-3.4
   for(const dz of [-2.4,3.2]){
    post(cx,6.8,cz+dz,3.1,13.6,slate)
    post(cx,11.2,cz+dz,3.22,.85,teal);post(cx,13.8,cz+dz,2.9,.5,brass)
   }
   box(cx,14.5,cz+.4,1.4,.5,6.8,gold);box(cx-1.5,12.5,cz+.4,.5,.5,6.4,rust)
  }
  // SW (-X,+Z): 西南黄塔吊坞（高耸工业黄塔吊 + 悬臂吊杆 + 驾驶室）
  {
   const cx=-X-3.4,cz=Z+3.4
   box(cx,9.5,cz,2.6,19,2.6,brass)
   for(let y=3;y<=17;y+=3.5)box(cx,y,cz,3.1,.45,3.1,iron)
   box(cx+1.6,17.2,cz-1.4,3.4,2.6,3.4,teal) // 吊车驾驶室
   box(cx+5.5,19.6,cz-5.5,16,1.3,1.5,gold,Math.PI/4) // 悬挑长吊臂
   post(cx+9.2,14.2,cz-9.2,.14,9.6,iron);box(cx+9.2,9.1,cz-9.2,1.6,.9,1.6,crimson)
  }
  // SE (+X,+Z): 东南蒸汽烟囱（双高烟囱 + 黄铜压环 + 锯齿锅炉房顶）
  {
   const cx=X+3.4,cz=Z+3.4
   box(cx,4.8,cz,7.8,9.6,7.8,iron)
   post(cx-1.6,13.5,cz-1.6,1.25,15,rust);post(cx+1.8,11.5,cz+1.4,1.1,11,slate)
   for(const y of [13,17,20])post(cx-1.6,y,cz-1.6,1.4,.45,brass)
   for(const y of [12,15.5])post(cx+1.8,y,cz+1.4,1.25,.42,brass)
  }
  // A/B 泊位外墙双色巨型航标柱
  box(-X-1.1,11.5,-8,1.8,7,5.2,gold);box(-X-1.1,15.4,-8,2.2,.8,5.8,crimson)
  box(X+1.1,11.5,8,1.8,7,5.2,teal);box(X+1.1,15.4,8,2.2,.8,5.8,ivory)
 }else if(id==='berth4'){
  // 暗雨四号泊位（写实工业暗雨美学）：敞开东岸海景 + 双巨型岸桥龙门吊 + 靠泊货轮 + 四号维修车间 + 体积雾高杆投光灯塔
  const hullDark=0x161d24,hullRed=0x621e17,craneSteel=0x2d3845,hazardYellow=0xb98a1c,galv=0x7c8791,shedDark=0x222931,darkSteel=0x1d232b,bridgeWhite=0xaeb4b8
  const glowAmberMat=new T.MeshBasicMaterial({color:0xffcc78,fog:false})
  const glowRedMat=new T.MeshBasicMaterial({color:0xff3c28,fog:false})
  const glowWindowMat=new T.MeshBasicMaterial({color:0xffb85c})
  const lightConeMat=new T.MeshBasicMaterial({
   color:0xffb85c,transparent:true,opacity:0.085,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending
  })
  extraMaterials.push(glowAmberMat,glowRedMat,glowWindowMat,lightConeMat)
  const addEmissive=(x,y,z,w,h,d,mat)=>{
   const msh=new T.Mesh(trackGeo(new T.BoxGeometry(w,h,d)),mat)
   msh.position.set(x,y,z);arenaRoot.add(msh)
  }
  const addSignPlate=(text,sub,x,y,z,w,h,rotY=0)=>{
   if(!createHarborSignTexture)return
   const tex=createHarborSignTexture(text,sub)
   if(!tex)return
   if(extraTextures)extraTextures.push(tex)
   const sm=new T.MeshStandardMaterial({map:tex,roughness:0.48,metalness:0.15})
   extraMaterials.push(sm)
   const plate=new T.Mesh(trackGeo(new T.PlaneGeometry(w,h)),sm)
   plate.position.set(x,y,z);plate.rotation.y=rotY
   arenaRoot.add(plate)
  }

  // 1. 东岸双座巨型岸桥龙门吊「盐线04号」（跨立于东岸轨道上，长悬臂横跨货轮与海面）
  for(const cz of [-20,22]){
   const cx=X+2.4
   for(const dz of [-5.2,5.2]){
    for(const dx of [-3.6,3.6]){
     box(cx+dx,12.2,cz+dz,1.15,24.4,1.15,craneSteel)
     box(cx+dx,1.1,cz+dz,1.9,2.2,2.1,hazardYellow) // 底部轮箱防撞黄涂装
    }
    box(cx,13.5,cz+dz,8.2,.95,.95,craneSteel)
    box(cx,23.2,cz+dz,8.8,1.35,1.25,craneSteel)
    // 斜撑钢桁架
    box(cx,18.2,cz+dz,9.8,.52,.52,darkSteel,.72)
    box(cx,18.2,cz+dz,9.8,.52,.52,darkSteel,-.72)
   }
   // 门腿纵向联结梁
   for(const dx of [-3.6,3.6])box(cx+dx,13.5,cz,.85,.95,10.8,craneSteel)
   // 顶部巨型悬挑钢臂（向海面延伸 28 米） + 机房 + 红色航空障碍灯
   box(cx+8.5,24.8,cz,42,1.65,2.4,craneSteel)
   box(cx+8.5,25.9,cz,42,.38,2.65,hazardYellow)
   box(cx-4.2,27.4,cz,7.2,3.6,6.8,0x49535e) // 顶部机械室
   box(cx-3.6,31.4,cz,1.1,6.2,10.8,craneSteel) // A字拉索顶塔
   // 前后斜拉钢索
   box(cx+9.5,29.6,cz,28,.16,.16,darkSteel,-.24)
   box(cx-10.5,29.2,cz,15,.16,.16,darkSteel,.36)
   addEmissive(cx-3.6,34.8,cz,.9,.9,.9,glowRedMat) // 红色航标灯
   // 黄色吊车小车 + 钢索 + 吊具 + 悬吊集装箱
   box(cx+13.5,23.1,cz,3.8,1.9,3.2,hazardYellow)
   addEmissive(cx+13.5,22.0,cz,2.2,.25,1.4,glowAmberMat) // 吊车底工作灯
   for(const s of [-1.1,1.1])post(cx+13.5,17.2,cz+s,.08,10.2,darkSteel)
   box(cx+13.5,11.9,cz,2.8,.62,6.4,hazardYellow)
   box(cx+13.5,9.9,cz,2.45,2.6,6.06,cz<0?0x7d2219:0x1f3e66)
  }

  // 2. 东岸海面近距离靠泊货轮「盐线撤离艇」（位于 x=X+19.5，从场地东侧一眼可见全貌）
  {
   const sx=X+19.5,sz=4
   box(sx,1.6,sz,13.6,6.0,68,hullDark)        // 深暗钢板主船体
   box(sx,-1.1,sz,14.0,1.7,69,hullRed)        // 锈红水线船底
   box(sx,4.9,sz,14.2,.55,69,0x6e7882)        // 主甲板舷墙
   // 船首折线尖艏
   box(sx,1.9,sz+36.5,9.6,5.6,6.5,hullDark)
   box(sx,2.2,sz+40.8,5.4,5.2,4.6,hullDark)
   // 船尾白色多层驾驶楼与发亮暖琥珀舷窗
   box(sx,8.8,sz-24,11.2,7.4,13.2,bridgeWhite)
   box(sx,13.6,sz-24,9.0,3.2,9.6,bridgeWhite)
   box(sx,14.0,sz-21,12.4,1.2,2.2,bridgeWhite) // 驾驶台两翼望台
   addEmissive(sx-5.7,13.9,sz-24,.18,.95,7.2,glowWindowMat) // 面向码头的亮灯驾驶窗
   addEmissive(sx-5.7,10.2,sz-24,.18,.75,6.8,glowWindowMat)
   box(sx-2.2,16.8,sz-26.2,2.4,4.2,3.0,hullRed) // 暗红烟囱
   box(sx-2.2,19.1,sz-26.2,2.5,.75,3.1,darkSteel)
   post(sx+1.4,19.2,sz-23,.22,7.6,galv)
   box(sx+1.4,22.4,sz-23,3.8,.32,.32,galv)
   addEmissive(sx+1.4,23.2,sz-23,.55,.55,.55,glowRedMat)
   // 货船甲板写实多色堆叠集装箱阵（低饱和工业色）
   const deckCols=[0x7d2219,0x1f3e66,0x2c5944,0xb98a1c,0x1f5d63,0x525860,0xb0b5b8]
   for(let r=0;r<4;r++)for(let c=0;c<2;c++)for(let lv=0;lv<2;lv++){
    box(sx-2.7+c*5.4,6.45+lv*2.65,sz-5+r*10.6,4.5,2.52,9.4,deckCols[(r*3+c*2+lv)%deckCols.length])
   }
   addSignPlate('盐线撤离艇','SALTLINE BERTH-04 VESSEL',sx-6.95,3.2,sz+6,10.5,2.4,-Math.PI/2)
  }

  // 3. 北侧「四号泊位维修车间」大型暗色钢构厂房（贴北界 z=-Z-1.5，发光暖琥珀天窗与大卷帘门）
  {
   const cz=-Z-6.2
   box(0,7.2,cz,78,14.4,10.2,shedDark)
   box(0,15.0,cz,80,1.4,11.6,craneSteel)
   box(0,16.4,cz,58,1.3,7.6,0x36404a)
   for(let k=-28;k<=28;k+=14){
    box(k,4.2,cz+5.2,8.2,8.4,.35,darkSteel)        // 巨型卷帘维修闸门
    box(k,8.65,cz+5.3,8.6,.42,.38,hazardYellow)    // 门眉警示条
    addEmissive(k,12.2,cz+5.25,7.2,1.15,.22,glowWindowMat) // 暖琥珀高位厂房透光窗
    addEmissive(k,9.3,cz+5.45,3.2,.24,.28,glowAmberMat)    // 门头钠光灯
   }
   addSignPlate('四号泊位维修车间','MAINTENANCE SHED · SECTOR 04',0,10.4,cz+5.4,14.5,3.1,0)
  }

  // 4. 6座 15m 镀锌高杆港口探照灯塔（带真实发光钠灯排 + 柔和雾气光锥）
  const mastCoords=[
   [-X-2.2,-Z+4],[X-1.8,-Z+4],[-X-2.2,Z-4],[X-1.8,Z-4],
   [-32,-26],[28,24]
  ]
  const coneGeo=trackGeo(new T.ConeGeometry(8.5,14.8,14,1,true))
  for(const [sx,sz] of mastCoords){
   // 仅场地外围 4 根立柱落地；内场两盏仅挂高空横架或置边，不添碰撞障碍
   if(Math.abs(sx)>X-3){
    post(sx,7.5,sz,.28,15,galv)
    box(sx,15.1,sz,3.8,.72,1.1,darkSteel)
    addEmissive(sx,14.65,sz,3.3,.46,1.18,glowAmberMat)
    addEmissive(sx,15.7,sz,.42,.42,.42,glowRedMat)
   }
   const cone=new T.Mesh(coneGeo,lightConeMat)
   cone.position.set(sx,7.3,sz)
   arenaRoot.add(cone)
  }

  // 5. 西侧门卫岗亭「四号泊位安检口」与红白道闸
  box(-X-4.6,2.1,22,4.8,4.2,5.6,craneSteel)
  addEmissive(-X-2.1,2.45,22,.16,1.35,4.0,glowWindowMat)
  box(-X-4.6,4.45,22,5.6,.48,6.4,darkSteel)
  box(-X-2.1,1.1,16.5,.42,1.2,.42,0x7d2219)
  box(-X-2.1,1.55,14.2,.14,.16,4.6,hazardYellow)
  addSignPlate('四号泊位安检口','GATE 04 · AUTHORIZED ONLY',-X-2.05,3.55,22,4.8,1.15,Math.PI/2)

  // 6. 东侧敞开码头沿线：双排岸桥钢轨 + 铸铁系船柱 + 重型橡胶防撞护舷 + 黄色防撞墩
  for(const rx of [X-3.2,X-1.2])box(rx,.035,0,.2,.07,Z*2,darkSteel)
  for(let rz=-Z+5;rz<=Z-5;rz+=10){
   // 铸铁系船柱（立于岸边碰撞界外 0.35m，纯视觉不挡路）
   post(X+.25,.34,rz,.34,.68,darkSteel)
   post(X+.25,.72,rz,.44,.16,darkSteel)
   // 码头立面黑色橡胶护舷
   box(X+2.45,-.85,rz,.48,1.5,1.2,0x14181d)
  }
  for(let rz=-Z+9;rz<=Z-9;rz+=18){
   post(X-.35,.46,rz,.16,.92,hazardYellow)
  }
 }else{
  // mirage 晚霞空中庭院：四季与星月东方空中园林地标
  // NW (-X,-Z): 西北青瓦茶亭（三层飞檐青瓦阁楼）
  {
   const cx=-X-3.4,cz=-Z-3.4
   box(cx,4.5,cz,6.6,9,6.6,ivory)
   for(let lv=0;lv<3;lv++){
    const s=7.6-lv*1.7,y=9.6+lv*3.3
    box(cx,y,cz,s,.7,s,teal);box(cx,y+1.4,cz,s*.68,2.2,s*.68,lv===1?crimson:ivory)
   }
   box(cx,19.8,cz,3.2,2.8,3.2,teal,Math.PI/4,2);post(cx,21.8,cz,.24,1.5,gold)
  }
  // NE (+X,-Z): 东北星象仪台（石台 + 巨型金色星象圆环观星顶）
  {
   const cx=X+3.4,cz=-Z-3.4
   post(cx,6,cz,3.5,12,sand);post(cx,12.3,cz,4,.6,brass)
   for(let k=0;k<8;k++){
    const a=k*Math.PI/4
    box(cx+Math.cos(a)*2.9,16+Math.sin(a)*2.9,cz,1.15,.5,.5,gold,0)
    box(cx,16+Math.sin(a)*2.9,cz+Math.cos(a)*2.9,.5,.5,1.15,brass,0)
   }
   post(cx,16,cz,.65,1.4,teal)
  }
  // SW (-X,+Z): 西南翠枫石塔（五层翡翠石灯塔 + 红枫华盖）
  {
   const cx=-X-3.4,cz=Z+3.4
   for(let lv=0;lv<5;lv++){
    const w=5.6-lv*.75,y=2.2+lv*3.2
    box(cx,y,cz,w,2.2,w,lv===3?gold:ivory)
    box(cx,y+1.35,cz,w+1.1,.45,w+1.1,emerald)
   }
   box(cx+4.2,9.2,cz-2.4,4.2,2.6,4.2,crimson,Math.PI/4,2) // 悬出墙头的秋枫树冠
  }
  // SE (+X,+Z): 东南晚霞金钟楼（朱红钟楼柱廊 + 巨型青铜吊钟）
  {
   const cx=X+3.4,cz=Z+3.4
   box(cx,5,cz,6.8,10,6.8,crimson)
   for(const a of [-1,1])for(const b of [-1,1])post(cx+a*2.4,12.8,cz+b*2.4,.42,5.6,crimson)
   post(cx,12.6,cz,1.6,3.2,gold);post(cx,11.1,cz,1.95,.55,brass) // 悬吊巨钟
   box(cx,16.2,cz,8,.8,8,teal);box(cx,18.4,cz,5.8,3.8,5.8,teal,Math.PI/4,2)
  }
  // 中心悬月朱雀飞廊大门（横跨天桥中央上方，双柱立于桥栏外侧 ±3.35m，绝不挡路）
  for(const s of [-1,1]){
   post(s*3.35,6.8,0,.38,5.6,crimson);post(s*3.35,4.3,0,.52,.65,iron)
  }
  box(0,9.5,0,8.6,.55,.65,crimson);box(0,10.15,0,9.4,.42,.78,teal)
  box(0,8.7,0,2.2,.85,.32,gold)
  // 南北桥口地标阁顶区分（北莲池蓝阁 vs 南金钟朱阁）
  box(0,9.5,-54,9.6,3.2,4.4,teal);box(0,11.8,-54,7.6,2.2,3.4,ivory,Math.PI/4,2)
  box(0,9.5,54,9.6,3.2,4.4,crimson);box(0,11.8,54,7.6,2.2,3.4,gold,Math.PI/4,2)
 }
 const wood=0x7c4a2d,jade=0x2e8a6b,sky=0x4da8d8,ochre=0xd99b43,brick=0xa6493a,cream=0xf5ecd6,steel=0x8fa1ad,maple=0xd44734,cedar=0x9d5c38,indigo=0x30588c,frost=0xd9ebf4
 // 按所在街区决定每栋室内建筑的墙色、屋顶、窗棚与局部细节，让玩家在街巷内一眼识别所在方位
 const districtOf=(x,z)=>{
  if(Math.abs(z)>m.halfZ*.44)return z<0?'north':'south'
  if(Math.abs(x)>m.halfX*.26)return x<0?'west':'east'
  return 'center'
 }
 const dust2WallHex={west:0xdba07d,east:0xe7f1f2,north:0x9c988e,south:0xe8c98e,center:0xf2e2c2}
 const mirageWallHex={west:0xdce8d6,east:0xdfb08c,north:0xe3ecf2,south:0xf0c58c,center:0xebd0b8}
 const dust2Theme={
  west:{trim:crimson,roof:brick,shutter:gold,awningA:crimson,awningB:cream,door:wood},
  east:{trim:cobalt,roof:teal,shutter:sky,awningA:cobalt,awningB:frost,door:indigo},
  north:{trim:iron,roof:slate,shutter:ochre,awningA:slate,awningB:sand,door:iron},
  south:{trim:ochre,roof:wood,shutter:emerald,awningA:ochre,awningB:cream,door:cedar},
  center:{trim:brass,roof:rust,shutter:teal,awningA:teal,awningB:ivory,door:wood},
 }
 const mirageTheme={
  west:{trim:jade,roof:emerald,shutter:jade,awningA:emerald,awningB:cream,door:wood},
  east:{trim:maple,roof:cedar,shutter:gold,awningA:maple,awningB:ivory,door:cedar},
  north:{trim:indigo,roof:sky,shutter:cobalt,awningA:sky,awningB:frost,door:indigo},
  south:{trim:crimson,roof:gold,shutter:brass,awningA:crimson,awningB:gold,door:crimson},
  center:{trim:crimson,roof:teal,shutter:gold,awningA:crimson,awningB:ivory,door:crimson},
 }
 let i=0
 for(const [x,z,w,d,h,kind] of m.blocks){
  // 每片街区的建筑拥有独立外立面、屋顶造型与浅浮雕装饰（全部贴墙或置顶，不增通道碰撞）
  const dist=districtOf(x,z)
  const along=w>=d,span=along?w:d
  const theme=garden?mirageTheme[dist]:dust2Theme[dist]
  if(!berth&&span>=6&&h>2.7){
   for(const sign of [-1,1]){
    function strip(u,v,f,width,height,depth,color){
     const front=sign*((along?d:w)*.5+f)
     box(x+(along?u:front),v,z+(along?front:u),along?width:depth,height,along?depth:width,color)
    }
    if(port){
     // 天空工坊港五大功能区室内立面彻底分化：冷链码头 / 装卸闸口 / 修船干坞 / 油库管廊 / 海关木栈
     if(dist==='west'){
      // 西吊机·冷链泊位：蓝白冷藏门框 + 亮青状态灯条 + 黄黑防撞条
      for(const k of [-1,1])strip(k*(span/2-.32),h*.5,.07,.28,h*.94,.16,cobalt)
      strip(0,h-.32,.09,span*.78,.22,.1,frost)
      strip(0,.42,.08,span*.84,.28,.12,gold)
      strip(0,1.65,.11,3.4,1.65,.1,frost)
      strip(0,1.65,.17,2.8,1.25,.05,cobalt)
      strip(0,2.55,.15,2.2,.14,.08,sky)
     }else if(dist==='east'){
      // 东货场·修船干坞：锈红工坊肋梁 + 铜色锅炉管 + 琥珀检修灯
      for(const k of [-1,1])strip(k*(span/2-.32),h*.5,.08,.32,h*.95,.18,rust)
      strip(0,h*.62,.12,span*.82,.22,.18,brass)
      strip(0,h*.38,.12,span*.82,.16,.14,iron)
      strip(0,1.5,.11,3.2,1.5,.1,iron)
      strip(0,1.5,.17,2.5,1.0,.05,rust)
      for(let t=-1;t<=1;t++)strip(t*1.1,h-.4,.14,.32,.22,.16,gold)
     }else if(dist==='north'){
      // 北堆场·油库管廊：银灰压力表箱 + 红阀警示带 + 双排输油管
      for(const k of [-1,1])strip(k*(span/2-.32),h*.5,.07,.26,h*.94,.16,steel)
      strip(0,h*.72,.13,span*.86,.2,.2,crimson)
      strip(0,h*.52,.13,span*.86,.2,.2,steel)
      strip(0,1.4,.12,2.6,1.35,.12,iron)
      strip(-.6,1.4,.19,.45,.45,.08,crimson)
      strip(.55,1.4,.19,.7,.55,.06,ivory)
     }else if(dist==='south'){
      // 南堆场·海关木栈：暖木板幕墙条 + 铜色波纹雨棚 + 暖黄码头灯
      for(const k of [-1,1])strip(k*(span/2-.34),h*.5,.08,.34,h*.96,.18,wood)
      strip(0,2.65,.34,Math.min(span-1.2,6.4),.18,.68,cedar)
      strip(0,1.38,.09,2.8,2.45,.14,wood)
      strip(0,1.55,.16,2.1,1.35,.06,cream)
      strip(0,2.95,.22,.5,.32,.22,gold)
     }else{
      // 中央装卸闸口：高辨识黄黑警示闸框 + 红绿调度信号灯
      for(const k of [-1,1])strip(k*(span/2-.32),h*.5,.08,.32,h*.95,.18,gold)
      strip(0,1.65,.11,3.8,1.6,.1,iron)
      for(let t=-2;t<=2;t++)strip(t*.72,2.58,.12,.48,.22,.1,t%2?iron:gold)
      strip(-.8,1.65,.18,.52,.52,.07,crimson)
      strip(0,1.65,.18,.52,.52,.07,gold)
      strip(.8,1.65,.18,.52,.52,.07,emerald)
     }
    }else if(garden){
     // 晚霞空中庭院五大园林区室内立面分化：青竹西庭 / 赤枫东苑 / 蓝玉北莲池 / 朱金南钟楼 / 悬月飞廊
     for(const k of [-1,1]){
      strip(k*(span/2-.34),h*.48,.07,.28,h*.96,.18,theme.trim)
      strip(k*(span/2-.34),.52,.12,.42,1.04,.24,iron)
     }
     if(dist==='west'){
      // 西庭·青竹茶苑：圆形月洞窗框 + 贴墙翡翠竹屏
      strip(0,1.85,.09,2.4,2.4,.16,wood)
      strip(0,1.85,.17,1.7,1.7,.08,jade)
      strip(0,1.85,.22,1.1,1.1,.05,cream)
      for(let b=-2;b<=2;b++)strip(b*.45,1.4,.14,.1,2.6,.1,emerald)
      if(span>9)for(const k of [-1,1]){
       const u=k*(span/2-1.7)
       for(let b=-1;b<=1;b++)strip(u+b*.38,h*.48,.11,.12,h*.82,.12,emerald)
      }
     }else if(dist==='east'){
      // 东庭·赤枫雅居：雪白障子格栅窗 + 雪松木廊檐 + 朱红挂灯
      strip(0,1.65,.09,3.2,2.45,.15,cedar)
      strip(0,1.65,.16,2.75,2.0,.06,cream)
      for(let g=-1;g<=1;g++)strip(g*.8,1.65,.2,.09,2.0,.05,cedar)
      strip(0,1.65,.2,2.75,.09,.05,cedar)
      strip(0,2.95,.36,Math.min(span-1,5.2),.18,.7,maple)
      if(span>9)for(const k of [-1,1])strip(k*(span/2-1.6),2.55,.28,.45,.62,.45,maple)
     }else if(dist==='north'){
      // 北莲池·青玉水阁：蓝釉挑檐 + 白石栏杆浮雕 + 靛蓝挂幡
      strip(0,1.5,.09,2.9,2.7,.16,indigo)
      strip(0,1.5,.17,2.2,2.2,.08,sky)
      strip(0,.55,.16,span*.78,.42,.18,frost)
      strip(0,2.95,.34,Math.min(span-1,4.8),.22,.62,indigo)
      if(span>9)for(const k of [-1,1])strip(k*(span/2-1.5),2.4,.22,.55,1.65,.08,sky)
     }else if(dist==='south'){
      // 南钟楼·朱金暮亭：朱漆金饰格栅 + 双层金檐 + 暖金壁灯
      strip(0,1.55,.09,2.8,2.75,.16,crimson)
      strip(0,1.55,.17,2.1,2.1,.07,gold)
      strip(0,1.55,.22,1.5,1.5,.05,crimson)
      strip(0,3.0,.36,Math.min(span-1,5.0),.24,.68,gold)
      if(span>9)for(const k of [-1,1])strip(k*(span/2-1.5),2.2,.2,.55,.55,.3,gold)
     }else{
      // 中央悬月飞廊：朱红宫廷柱廊 + 金匾宫灯
      strip(0,1.5,.09,2.8,2.8,.17,crimson)
      strip(0,1.5,.18,2.1,2.2,.08,ivory)
      strip(0,2.95,.34,3.8,.22,.64,crimson)
      strip(0,2.75,.52,.85,.45,.2,gold)
     }
    }else{
     // 盐线沙垒五大街区立面：西赤红集市 / 东蓝白风巷 / 北石垒要塞 / 南商队驿棚 / 中央钟楼驿站
     for(const k of [-1,1]){
      strip(k*(span/2-.34),h*.48,.07,.28,h*.96,.18,theme.trim)
      strip(k*(span/2-.34),.55,.12,.4,1.1,.24,iron)
     }
     if(dist==='west'){
      // 西门长街·A区红拱集市：赤红条纹大遮阳棚 + 集市拱门 + 垂挂红锦旗
      strip(0,1.45,.08,2.8,2.75,.17,brick)
      strip(0,1.38,.17,2.1,2.35,.09,wood)
      for(let t=-3;t<=3;t++){
       const col=t%2?crimson:cream
       strip(t*.54,2.98,.48,.55,.18,1.02,col)
       strip(t*.54,2.8,.94,.54,.26,.09,col)
      }
      if(span>9)for(const k of [-1,1])strip(k*(span/2-1.6),2.15,.2,.62,1.75,.08,crimson)
     }else if(dist==='east'){
      // 东市风道·B区爱琴海蓝白风巷：钴蓝双开百叶窗 + 碧蓝拱门 + 蓝白瓷砖腰线
      strip(0,1.48,.08,2.7,2.75,.16,cobalt)
      strip(0,1.42,.17,1.95,2.3,.09,sky)
      strip(0,2.92,.14,span*.84,.3,.14,cobalt)
      strip(0,3.24,.14,span*.84,.16,.12,frost)
      if(span>9)for(const k of [-1,1]){
       const u=k*(span/2-1.65)
       strip(u,2.0,.08,1.5,1.55,.12,cobalt)
       strip(u,2.0,.16,1.1,1.2,.07,frost)
       strip(u,2.0,.21,.12,1.1,.05,cobalt)
      }
     }else if(dist==='north'){
      // 北崖石垒：铁箍堡垒大门 + 石质箭垛窗 + 壁挂火盆
      strip(0,1.5,.09,3.0,2.85,.2,iron)
      strip(0,1.42,.19,2.2,2.4,.1,slate)
      strip(0,2.88,.18,3.4,.34,.26,iron)
      if(span>9)for(const k of [-1,1]){
       const u=k*(span/2-1.8)
       strip(u,2.3,.09,.65,1.4,.14,iron)
       strip(u,2.3,.16,.38,.9,.08,ochre)
      }
     }else if(dist==='south'){
      // 南门商队驿棚：斜拉赭黄大帆布棚 + 原木横梁 + 驿站金灯
      strip(0,1.45,.08,2.9,2.7,.17,wood)
      strip(0,1.38,.17,2.2,2.3,.09,cedar)
      strip(0,2.96,.48,Math.min(span-1.2,5.6),.2,1.02,ochre)
      strip(0,2.78,.94,Math.min(span-1.2,5.6),.22,.1,emerald)
      if(span>9)for(const k of [-1,1])strip(k*(span/2-1.6),2.2,.24,.42,.56,.42,gold)
     }else{
      // 中央沙钟驿站：黄铜钟盘徽记 + 绿松石拱窗 + 象牙柱饰
      strip(0,1.5,.08,2.8,2.85,.17,iron)
      strip(0,1.42,.18,2.1,2.45,.09,wood)
      strip(0,3.08,.2,1.35,1.35,.14,brass)
      strip(0,3.08,.28,.95,.95,.08,ivory)
      strip(0,3.2,.34,.1,.45,.06,iron)
      if(span>9)for(const k of [-1,1]){
       const u=k*(span/2-1.6)
       strip(u,1.9,.08,1.35,1.55,.12,brass)
       strip(u,1.9,.16,1.05,1.25,.07,teal)
      }
     }
    }
   }
  }
  if(kind==='crate'){
   addCrate(x,0,z,w,h,d)
   const crateTrim=berth?0x262c34:port?(dist==='west'?cobalt:dist==='east'?rust:dist==='north'?crimson:dist==='south'?cedar:gold):theme.trim
   for(const a of [-1,1])for(const b of [-1,1])box(x+a*(w/2-.08),h/2,z+b*(d/2-.08),.21,h,.21,crateTrim)
  }else if(kind==='bag'){
   addSandbag(x,0,z,w,h,d)
  }else if(kind==='post'){
   addPeekPost(x,0,z,w,h,d)
  }else if(kind){
   addContainer(x,0,z,w,h,d,kind)
   const long=w>d
   if(berth){
    // 写实货柜结构：深钢顶/底框梁 + 端门锁杆 + 顶部防滑角件
    box(x,h+.04,z,w+.08,.12,d+.08,0x1e242b)
    box(x,.06,z,w+.08,.12,d+.08,0x1a2026)
    for(const s of [-1,1]){
     const ex=long?x+s*(w/2+.03):x,ez=long?z:z+s*(d/2+.03)
     for(const r of [-.36,.36])box(ex+(long?0:r),h*.5,ez+(long?r:0),.055,h-.28,.055,0x6e7882)
    }
   }else{
    const ribCol=dist==='west'?frost:dist==='east'?rust:dist==='north'?steel:dist==='south'?wood:iron
    for(let k=1;k<Math.max(w,d)-.5;k+=1.8){
     const off=k-Math.max(w,d)*.5
     box(x+(long?off:0),h/2,z+(long?0:off),long?.11:w+.05,h-.38,long?d+.05:.11,ribCol)
    }
    // 天空工坊港不同区域的屋顶专属工业结构（站在地面仰视立刻分辨所在区）
    if(dist==='north'&&span>=8){
     // 北油库区：集装箱顶卧式银蓝储油罐 + 红阀环
     post(x,h+.72,z,Math.min(w,d)*.36,1.25,steel)
     post(x,h+.72,z,Math.min(w,d)*.39,.22,crimson)
    }else if(dist==='west'&&span>=8){
     // 西冷链区：白色制冷风机箱 + 蓝顶盖
     box(x,h+.45,z,Math.min(w,3.2),.9,Math.min(d,2.4),frost)
     box(x,h+.95,z,Math.min(w,3.4),.18,Math.min(d,2.6),cobalt)
    }else if(dist==='east'&&span>=8){
     // 东干坞区：锈红人字锯齿工坊顶 + 铜排气管
     box(x,h+.55,z,w*.72,1.05,d*.72,rust)
     post(x+w*.22,h+1.35,z,.24,1.5,brass)
    }else if(dist==='south'&&span>=8){
     // 南海关区：木栈坡顶小屋檐 + 暖黄航标灯
     box(x,h+.38,z,w+.24,.36,d+.24,cedar)
     post(x,h+.85,z,.32,.55,gold)
    }else if(span>=8){
     // 中央闸口：黄黑检查龙门顶框
     box(x,h+.32,z,w+.18,.32,d+.18,gold)
    }
   }
  }else{
   const wallHex=garden?mirageWallHex[dist]:(port||berth)?undefined:dust2WallHex[dist]
   addWall(x,0,z,w,h,d,true,true,wallHex)
   if(berth){
    box(x,.25,z,w+.12,.5,d+.12,0x20262e)
    box(x,h-.18,z,w+.18,.24,d+.18,0x313a44)
   }else{
    box(x,.27,z,w+.14,.54,d+.14,dist==='east'&&!garden?cobalt:dist==='west'&&garden?jade:iron)
    box(x,h-.24,z,w+.21,.28,d+.21,theme.trim)
   }
   // 屋顶轮廓按所在街区彻底差异化
   if(garden){
    box(x,h+.52,z,w+.42,.48,d+.42,theme.roof)
    if(dist==='east'&&h>=5){
     // 东赤枫茶苑：屋顶探出的秋红枫树冠
     box(x,h+1.45,z,Math.min(w,4.2),1.55,Math.min(d,4.2),maple,Math.PI/4,2)
    }else if(dist==='west'&&h>=5){
     // 西青竹茶苑：翡翠飞檐 + 石灯笼
     box(x,h+1.05,z,w*.68,.38,d*.68,emerald)
     post(x,h+1.65,z,.35,.85,ivory)
    }else if(dist==='north'&&h>=5){
     // 北莲池玉阁：蓝釉重檐宝顶
     box(x,h+1.15,z,w*.62,.45,d*.62,sky)
     box(x,h+1.95,z,Math.min(w,3.4),1.4,Math.min(d,3.4),indigo,Math.PI/4,2)
    }else if(dist==='south'&&h>=5){
     // 南金钟暮亭：金色重檐翘角
     box(x,h+1.1,z,w*.7,.42,d*.7,gold)
     for(const a of [-1,1])for(const b of [-1,1])post(x+a*(w/2-.24),h+1.15,z+b*(d/2-.24),.24,.65,gold)
    }else{
     for(const a of [-1,1])for(const b of [-1,1])post(x+a*(w/2-.24),h+.99,z+b*(d/2-.24),.21,.52,brass)
    }
   }else if(!port&&!berth){
    // 盐线沙垒五大街区屋顶造型分化
    if(dist==='north'&&h>=4.5){
     // 北崖石垒：锯齿石砌城垛
     const steps=Math.max(2,Math.floor(span/3.2))
     for(let s=0;s<steps;s++){
      const u=((s+.5)/steps-.5)*(span-1.4)
      box(x+(along?u:0),h+.68,z+(along?0:u),along?1.15:w+.18,.82,along?d+.18:1.15,slate)
     }
    }else if(dist==='west'&&h>=5){
     // 西红拱集市：赤红阶梯女儿墙 + 陶土小穹顶
     box(x,h+.48,z,w+.24,.44,d+.24,crimson)
     if(span>=10)box(x,h+1.35,z,Math.min(w,3.8),1.45,Math.min(d,3.8),brick,Math.PI/4,2)
    }else if(dist==='east'&&h>=5){
     // 东蓝白风巷：钴蓝屋檐 + 捕风塔风口顶
     box(x,h+.48,z,w+.26,.44,d+.26,cobalt)
     if(span>=10){
      box(x,h+1.45,z,Math.min(w,3.4),1.65,Math.min(d,3.4),frost)
      box(x,h+2.45,z,Math.min(w,3.8),.38,Math.min(d,3.8),teal)
     }
    }else if(dist==='south'&&h>=4.5){
     // 南商队驿棚：木桁架屋顶与斜棚梁
     box(x,h+.44,z,w+.3,.36,d+.3,wood)
     box(x,h+.86,z,w*.76,.48,d*.76,ochre)
    }
   }
   if(!berth&&h>=5.5&&i++%3===0 && (x!==0||z!==0))beacon(x,h+.8,z)
  }
 }
 for(const [x,z,len,axis] of m.vents)addVentTunnel('duct'+x+'_'+z,x,z,len,axis,3.8,1.62)
 if(addVantageTower)for(const v of (m.vantages||[]))addVantageTower(v)
 if(addGlassWindow)for(const [x,y,z,w,h,d] of (m.glassWindows||[]))addGlassWindow(x,y,z,w,h,d,true)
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
  if(!berth){
   const x=garden?a*46:0,z=garden?0:a*(port?31:57)
   const py=port?3.4:garden?7.44:6.28
   addSkyportProp('cargo',x,py,z,.3,1.4)
   addSkyportProp('lantern',x+1.34,py,z,0,1.4)
  }
  if(berth){
   // 暗雨四号泊位跨通道钢结构龙门灯架（高悬 9.8m）
   const cz=a*26
   box(0,9.8,cz,26,.32,.32,0x2a333d)
   for(let k=-9;k<=9;k+=6)box(k,9.5,cz,1.5,.28,.42,0xffc266)
  }else if(port){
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
  // 中央沙钟驿站：四面巨型黄铜钟盘 + 绿松石尖顶
  post(0,10.4,0,3.1,3.3,ivory);post(0,12,0,3.55,.43,iron)
  box(0,14.2,0,4.55,4.4,4.55,rust,Math.PI/4,2);beacon(0,16,0,.72)
  for(const a of [-1,1]){
   box(0,10.45,a*3.05,1.9,1.9,.22,brass,0)
   box(0,10.45,a*3.18,1.5,1.5,.16,ivory,0)
   box(0,10.75,a*3.28,.12,.68,.12,iron,0)
   box(a*3.05,10.45,0,.22,1.9,1.9,brass,0)
   box(a*3.18,10.45,0,.16,1.5,1.5,ivory,0)
   box(a*3.28,10.75,0,.12,.68,.12,iron,0)
  }
 }
 const geometries=[new T.BoxGeometry(),new T.CylinderGeometry(1,1,1,9),new T.ConeGeometry(1,1,4)]
 const mat=new T.MeshStandardMaterial({
  roughness:berth?.46:.85,
  metalness:berth?.36:0,
  envMapIntensity:berth?1.4:1.0
 });extraMaterials.push(mat)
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
