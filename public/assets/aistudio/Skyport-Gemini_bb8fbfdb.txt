/*
给 Gemini 的接入任务
将此文件完整保存在 Coolintang/html_cs_game 的 src/game/Skyport.mjs。直接引用下列工厂，
保留全部网格、材质、层级和动作，不要根据文字重画。先阅读当前 entities.ts 与 engine.ts。
先给一个远端 Bot 试装。以下三处分别在创建后、逐帧更新和原实体销毁前执行。
import {mountSkyport,createSkyport,disposeSkyport} from './Skyport.mjs'
const skin = mountSkyport(ent,'piper',{keep:[]}) // piper、forge、moss。keep 放要保留的队标、名牌对象
skin.play('Run',elapsedSeconds) // Idle Walk Run Fire Hit Down，动作切换时本地秒数清零
skin.release() // 只在换装或销毁时执行。保留原命中网格、旧反馈逻辑和网络协议
原 hit flash 强度同步给 skin.flash(0到1)，保证旧更新逻辑不覆盖遮罩材质，不重新显示旧外观。
道具示例 const obj=createSkyport('cargo')，场景移除时 disposeSkyport(obj)。
可选 carbine、cargo、aid、lantern、spring、cell。只替换装饰，保留原碰撞与触发器。
根脚底 Y=0，角色正面 -Z，第一人称保持原枪。检查实机朝向、命中、队色、死亡及重生。
若无法直接写项目文件，请假设我已将此文件原样放到指定路径，只给出接入补丁。
*/
// SKYPORT 07 | Original mechanical field crew · Three.js · metres
import * as T from 'three'
export const crew=['piper','forge','moss']
export const items=['carbine','cargo','aid','lantern','spring','cell']
export const motions={Idle:3,Walk:1,Run:.64,Fire:.26,Hit:.38,Down:.85}
const pi=Math.PI, half=pi/2, {cos,sin}=Math
const ink=0x19202f,coal=0x303444,steel=0x586073, leather=0x67372c,hide=0x9a5030,wood=0xc17140, gold=0xf3aa42,light=0xffdd86, ivory=0xffebbc, snow=0xfff9e1, red=0xc63328,fire=0xff5930,sea=0x137578,mint=0x69f6de, deep=0x144553
const V=a=>new T.Vector3(...a)

function joint(p,name,x=0,y=0,z=0){
 const g=new T.Group()
 g.name=name
 g.position.set(x*.01,y*.01,z*.01)
 p.add(g)
 return g
}
// Build one indexed vertex-colour mesh per moving part. Authoring units are cm.
export function createSkyport(id,opts={}){
 if(!crew.includes(id)&&!items.includes(id))throw Error('Unknown Skyport model '+id)
 const root=new T.Group();root.name='Skyport_'+id
 const base=joint(root,'Forward');base.rotation.y=pi
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.68,metalness:.09})
 material.name='SkyEnamel'
 let P=[],N=[],C=[],I=[],part=base
 function flush(next){
  if(I.length){
   let g=new T.BufferGeometry()
   for(let [key,data] of [['position',P],['normal',N],['color',C]])g.setAttribute(key,new T.Float32BufferAttribute(data,3))
   g.setIndex(I);g.computeBoundingSphere()
   const m=new T.Mesh(g,material);m.name=part.name+'_surface';m.castShadow=!!opts.shadows;m.receiveShadow=true;part.add(m)
  }
  P=[];N=[];C=[];I=[];part=next
 }
 function add(g,c,p,r=[0,0,0]){
  if(Array.isArray(r))g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...r)))
  else g.applyQuaternion(r)
  g.translate(...p)
  const {position:a,normal:b}=g.attributes, k=P.length/3, col=new T.Color(c)
  for(let i=0;i<a.count;i++){
   P.push(.01*a.getX(i),.01*a.getY(i),.01*a.getZ(i))
   N.push(b.getX(i),b.getY(i),b.getZ(i));C.push(col.r,col.g,col.b)
  }
  if(g.index)for(let j of g.index.array)I.push(k+j)
  else for(let j=0;j<a.count;j++)I.push(k+j)
  g.dispose()
 }
 // Profile from bottom to top [height, width radius, depth radius, z offset, x offset]
 function loft(c,p,rows,n=12,power=1,r){
  const q=x=>Math.sign(x)*Math.abs(x)**power, a=[],idx=[]
  for(let [h,w,d=w,z=0,x=0] of rows)for(let i=0;i<n;i++){
   let t=(i+.5)*2*pi/n;a.push(x+w*q(sin(t)),h,z+d*q(cos(t)))
  }
  let end=a.length/3-n
  for(let i=0;i<n;i++){
   let j=(i+1)%n
   for(let b=0;b<end;b+=n)idx.push(b+i,b+j,b+i+n,b+j,b+j+n,b+i+n)
   if(i>0&&i<n-1)idx.push(0,j,i,end,end+i,end+j)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(a,3));g.setIndex(idx);g.computeVertexNormals();add(g,c,p,r)
 }
 function oval(c,p,x,y=x,z=x,r,n=12){add(new T.SphereGeometry(1,n,Math.max(5,Math.floor(n*.6))).scale(x,y,z),c,p,r)}
 function box(c,p,w,h,d,b=1,r){
  if(!b){add(new T.BoxGeometry(w,h,d),c,p,r);return}
  b=Math.min(b,w*.33,d*.33,h*.33)
  let x=w/2,z=d/2,y=h/2
  loft(c,p,[[-y,x-b,z-b],[-y+b,x,z],[y-b,x,z],[y,x-b,z-b]],12,.24,r)
 }
 function rod(c,a,b,ra,rb=ra,n=10){
  let dir=V(b).sub(V(a)), mid=V(a).lerp(V(b),.5)
  add(new T.CylinderGeometry(rb,ra,dir.length(),n),c,mid.toArray(),new T.Quaternion().setFromUnitVectors(V([0,1,0]),dir.normalize()))
 }
 function disk(c,x,y,z,rad,h,n=16){rod(c,[x,y,z-h*.5],[x,y,z+h*.5],rad,rad,n)}
 function ring(c,p,rad,t,r=[0,0,0],n=20){add(new T.TorusGeometry(rad,t,6,n),c,p,r)}
 function tube(c,points,rad,n=6){
  add(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(V)),points.length*2,rad,n,false),c,[0,0,0])
 }
 function plate(c,p,points,d=1,r){
  let s=new T.Shape(points.map(a=>new T.Vector2(...a)))
  add(new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:false}).translate(0,0,-d/2),c,p,r)
 }
 const both=[-1,1]
 const heavy=id==='forge', scout=id==='moss', pilot=id==='piper'
 const cloth=pilot?0x236585:heavy?0xa12b24:0x166356,mid=pilot?0x348cb2:heavy?0xdc472a:0x238875
 const trim=opts.accent??(scout?0xe6932c:pilot?red:0xffaa30)
 function star(x,y,z,s){
  plate(light,[x,y,z],[[0,s],[s*.24,s*.3],[s*.8,0],[s*.24,-s*.25],[0,-s],[-s*.24,-s*.25],[-s*.8,0],[-s*.24,s*.3]],.65)
 }
 function gauge(x,y,z,r,face=ivory){
  disk(ink,x,y,z,r*1.07,2);disk(gold,x,y,z+1,r,2);disk(face,x,y,z+2,r*.78,1)
  for(let i=-2;i<=2;i++)disk(ink,x+sin(i*.72)*r*.59,y+cos(i*.72)*r*.59,z+2.6,.055*r,.4,6)
  rod(red,[x,y,z+2.8],[x+r*.33,y+r*.39,z+2.8],r*.09,.13)
  disk(leather,x,y,z+3,r*.14,1)
 }
 function pouch(x,y,z,w,h,angle=0){
  box(leather,[x,y,z],w,h,7,1.5,[0,angle,0])
  box(hide,[x+sin(angle)*2,y+2,z+cos(angle)*2],w+.4,h*.55,5,1,[0,angle,0])
  oval(gold,[x+sin(angle)*4.6,y+1,z+cos(angle)*4.6],1.2,1.2,.8,[0,angle,0],8)
 }
 function wing(x,y,z,s){
  for(const a of both)for(let i=0;i<3;i++)
   plate(i===0?light:gold,[x,y-i*s*2.1,z],[[a*2*s,0],[a*(13-i*2)*s,(5-i)*s],[a*(10-i*2)*s,(1.5-i)*s],[a*2*s,-1.9*s]],1)
  disk(leather,x,y,z+.5,s*3.8,1);disk(gold,x,y,z+1,s*3,1);disk(sea,x,y,z+2,s*1.9,1)
 }
 function enginePack(){
  box(leather,[0,28,-20],43,43,17,3)
  box(heavy?cloth:hide,[0,31,-27],40,34,9,3)
  for(let a of both){
   box(gold,[a*15,31,-32],3,33,2,.4)
   let x=a*19,h=heavy?64:47
   loft(coal,[x,0,-26],[[13,5],[16,7],[h-4,7],[h,5]])
   for(let y of [18,h-6])rod(gold,[x,y,-26],[x,y+3,-26],7.6)
   if(heavy){
    rod(leather,[x,h,-26],[x,h+5,-26],6,8)
    rod(ink,[x,h+5,-26],[x,h+5.4,-26],6.5)
    tube(gold,[[x,20,-30],[x,12,-30],[x*.45,7,-24],[0,12,-20]],1.5)
   }
  }
  disk(gold,0,29,-33,10,3);disk(ink,0,29,-35,8,2)
  for(let i=-2;i<=2;i++)box(heavy?fire:mint,[0,29+i*2.6,-36.2],12-Math.abs(i)*2,1.2,1,0)
 }
 function torso(){
  loft(ink,[0,0,0],[[-9,19,13],[0,24,17],[13,23,14],[38,26,16],[54,19,13]],16,.8)
  loft(cloth,[0,0,0],[[4,25,17],[14,24,16],[26,29,20],[42,heavy?36:31,20],[50,26,16],[54,14,12]],16,.72)
  if(heavy){
   loft(mid,[0,32,0],[[-12,27,21],[-6,34,23],[9,36,23],[16,29,19],[19,22,14]],12,.55)
   for(let a of both){
    box(cloth,[a*22,37,22],11,21,5,1.5,[0,a*.25,-a*.18])
    for(let i=0;i<3;i++)box(ink,[a*22,34+i*3.4,25],7,1.6,1,.3,[0,a*.25,-a*.18])
    tube(gold,[[a*26,25,13],[a*24,18,19],[a*16,17,21],[a*12,20,20]],1.7)
   }
   gauge(0,33,25,12)
  }else{
   for(let a of both){
    box(pilot?ivory:hide,[a*17,35,17],6,36,3,1,[.08,a*.3,-a*.19])
    box(gold,[a*17,32,20],7.4,6,2,.5,[0,a*.3,-a*.19])
    box(leather,[a*17,32,21],4.6,3,1,.25,[0,a*.3,-a*.19])
    pouch(a*16,18,16,14,12,a*.4)
   }
   box(leather,[0,28,20],2,37,2,.4)
   for(let i=0;i<4;i++)disk(gold,3,17+i*5,21,1,.8,8)
   if(pilot)wing(0,39,22,1.02)
   if(scout){
    box(leather,[0,30,22],6,56,2,1,[0,0,-.86])
    for(let i=0;i<4;i++)rod(light,[-16+i*4,21+i*3,24],[-11+i*4,15+i*3,24],1.55)
   }
  }
  loft(leather,[0,0,0],[[-2,25,18],[-1,26,19],[7,26,19],[8,25,18]],14,.6)
  box(gold,[0,3,19],14,9,3,1);box(ink,[0,3,21],9,5,2,.5);box(gold,[3,3,22],6,1.5,1,0)
  for(let a of both)pouch(a*23,2,11,10,14,a*.9)
  if(!scout)enginePack()
  if(scout){
   // Travelling mantle with a slit at the centre
   for(let a of both){
    plate(deep,[a*14,16,-20],[[-a*16,34],[a*12,30],[a*23,-33],[a*12,-25],[a*7,-42],[-a*12,-23]],4,[.22,0,0])
    plate(gold,[a*14,16,-22.5],[[a*10,29],[a*12,29],[a*22,-28],[a*19,-23]],1,[.22,0,0])
   }
   box(hide,[0,24,-25],34,24,11,3)
   rod(leather,[-23,40,-26],[23,40,-26],7)
   for(let a of both)rod(gold,[a*13,40,-26],[a*16,40,-26],7.4)
  }
  if(!heavy){
   for(let i=0;i<3;i++)oval(i===1?(pilot?fire:mid):pilot?trim:cloth,[0,51+i*4,0],pilot?26-i*1.5:35-4*i,7,22-i,[0,0,(i-1)*.16],16)
   if(pilot){
    oval(trim,[-22,55,-7],7,7,9)
    plate(trim,[-22,56,-12],[[1,3],[-18,6],[-32,15],[-52,11],[-44,6],[-49,0],[-31,4],[-14,-4],[0,-4]],2,[0,.71,0])
   }else{disk(gold,0,48,23,6,3);disk(deep,0,48,25,5,2);star(0,48,26.5,4)}
  }else ring(gold,[0,54,0],19,3,[half,0,0])
 }
 function pilotHead(){
  const skin=0xffbc82,hair=0x622c23,tuft=0x9e4425
  oval(hair,[0,0,-4],23,23,21,undefined,20)
  loft(skin,[0,0,2],[[-20,5,6,5],[-18,10,10,4],[-13,16,14,3],[-7,19,17,2],[3,20,18,1],[10,19,17],[15,14,13]],20)
  for(let a of both){
   let r=[0,a*.32,0]
   oval(snow,[a*8.2,-4,20],4.5,5.1,1.45,r)
   oval(ink,[a*7.9,-3.5,21],3,4.7,1.2,r)
   oval(0x297572,[a*7.85,-5.1,22.05],2.25,2,.55,r)
   oval(snow,[a*7.8-1,-2,22.45],1,1,.6,r,8)
   tube(hair,[[a*3,-1,21.7],[a*8,1,21.2],[a*12,0,19.4],[a*14,1,18.2]],.96)
   rod(hair,[a*4,3,21],[a*12,5,18.7],1.1,.75)
   oval(0xff8667,[a*12.2,-9,16.96],3.1,1.2,.65,[0,a*.57,0])
   for(let j=0;j<3;j++)oval(hide,[a*(10+j*1.6),-8+(j%2),18.5-j*.9],.46,.44,.45,undefined,6)
   oval(hair,[a*17,1,12],4.7,13,5,[.14,0,-a*.21])
   oval(tuft,[a*17,4,14],3,11,3,[.24,0,-a*.3])
   oval(leather,[a*21,0,0],5,14,13)
   for(let [x,w,c] of [[22,11,ink],[24,9,gold],[26,7,leather],[27,4,light]])rod(c,[a*x,0,0],[a*(x+2),0,0],w)
   tube(hide,[[a*22,-6,3],[a*20,-14,4],[a*17,-19,8]],2.1)
   box(gold,[a*17,-18,8],4,4,4,.7)
  }
  oval(skin,[0,-8,21],1.55,1.45,1.5)
  tube(0x963623,[[-4,-12,19.2],[-1,-12.8,19.4],[2,-12.5,19.4],[4,-11.4,19.5]],.58)
  loft(hide,[0,0,-2],[[2,24,22],[9,25,24],[16,22,21],[22,15,15],[25,6,7]],20)
  for(let i=-1;i<=1;i++)tube(wood,[[i*15,8,17],[i*11,20,12],[i*4,25,0],[i*11,20,-14],[i*15,8,-21]],.9)
  loft(leather,[0,0,-2],[[5,25,24],[6,26,25],[11,26,25],[12,25,24]],20)
  for(let [x,y,k] of [[-13,5,-.41],[-7,6,-.6],[1,7,-.83],[11,5,.66],[15,4,.42]])
   oval(hair,[x,y,19-Math.abs(x)*.22],4.4,8.2,3.8,[.1,0,k])
  for(let a of both){
   const x=a*10.6
   disk(leather,x,12,19,11.1,6)
   disk(gold,x,12,22,10,4)
   disk(ink,x,12,24,8.3,2)
   oval(0x136075,[x,12,25],7.7,7.5,3.5)
   oval(0x37c6cd,[x-1,14,27.4],5,3,1,[0,0,.45])
   oval(snow,[x-3,15.4,28.1],2.6,1.05,.7,[0,0,.55],8)
   oval(light,[x+4,9,27.8],1,1,.4,undefined,8)
  }
  box(gold,[0,12,23],5,4,3,1)
  for(let a of both)rod(gold,[a*23,11,1],[a*24,11,1],3)
  plate(ivory,[-20,14,8],[[0,0],[-17,12],[-11,2],[-14,3],[-7,-3],[-11,-3],[0,-6]],2)
  rod(gold,[-21,10,9],[-33,23,9],.8,.35)
 }
 function forgeHead(){
  loft(cloth,[0,0,0],[[-21,16,16],[-16,21,18],[3,24,22],[16,22,21],[21,17,16],[23,9,10]],16,.62)
  loft(coal,[0,0,0],[[-9,23,22],[-7,25,23],[5,25,23],[9,21,21]],16,.62)
  loft(mid,[0,0,0],[[6,26,25],[10,26,25],[18,22,22],[23,14,14],[24,8,8]],16,.67)
  box(gold,[0,16,21],6,17,4,1,[-.58,0,0])
  for(let a of both){
   rod(gold,[a*22,2,0],[a*27,2,0],10)
   rod(leather,[a*26,2,0],[a*29,2,0],7)
   loft(ivory,[a*27,2,0],[[0,6],[5,6,6,0,a*5],[11,4.6,4,0,a*9],[19,3,3,0,a*10],[26,.45,.5,0,a*9]],10)
   box(mid,[a*18,-10,15],12,16,14,3,[0,a*.5,-a*.17])
   disk(ink,a*15,-13,22,7.2,5)
   disk(gold,a*15,-13,25,6,3)
   disk(coal,a*15,-13,27,4.8,2)
   for(let j=-1;j<=1;j++)box(steel,[a*15,-13+j*2.25,28.3],7,1,1,0)
   tube(leather,[[a*23,-4,3],[a*24,-12,13],[a*16,-14,19]],3)
   disk(gold,a*17,11,21,1.55,2,8)
  }
  box(ink,[0,-13,20],18,15,10,2)
  for(let i=-2;i<=2;i++)box(gold,[i*3,-14,25],1.2,8,2,.35)
  disk(ink,0,2,23,12.2,4);disk(gold,0,2,26,10.6,3);disk(leather,0,2,28,9,2)
  oval(fire,[0,2,29],7.7,7.7,3)
  disk(light,0,2,32,5.7,1);disk(snow,0,2,33,3.7,1)
  for(let i=0;i<8;i++)disk(ivory,9.8*sin(i*pi/4),2+9.8*cos(i*pi/4),28,.65,1,6)
 }
 function mossHead(){
  loft(cloth,[0,0,-5],[[-22,28,23],[-11,28,26],[7,26,26],[20,20,21,-2],[25,11,16,-7],[26,5,10,-13]],16)
  oval(ink,[0,-3,10],23,21,15,undefined,16)
  for(let a of both){
   tube(mid,[[0,21,8],[a*13,15,15],[a*22,6,13],[a*25,-9,11],[a*27,-18,8]],4)
   plate(deep,[0,0,19],[[0,9],[a*29,23],[a*24,-3],[a*18,-15],[0,-21]],3,[0,a*.34,0])
   plate(ivory,[0,0,24],[[0,7],[a*27,20],[a*21,-4],[a*18,-1],[a*17,-11],[a*13,-9],[a*11,-16],[0,-20]],2,[0,a*.32,0])
   oval(ink,[a*10,-2,22.9],8.95,8,3,[0,a*.27,0])
   oval(sea,[a*10,-2,25.4],6.3,6,1.8,[0,a*.27,0])
   oval(mint,[a*9,-2,27],3.4,5,1.45,[0,a*.27,0])
   oval(snow,[a*8.6,-.6,28.1],1.55,2,.5,undefined,8)
   rod(gold,[a*1,3,28],[a*25,15,17],2.4,.7)
   for(let i=0;i<2;i++)rod(hide,[a*(12+i*3),-10+i*2,21-i],[a*(12+i*3),-12+i*2,21-i],.6)
   tube(gold,[[a*22,7,15],[a*24,-7,15],[a*24,-15,18]],1.1)
   oval(trim,[a*24,-17,18],2.7,4,2.6)
  }
  plate(gold,[0,-7,28],[[0,7],[4,2],[0,-8],[-4,2]],4)
  star(0,10,25,5.8)
  for(let i=0;i<2;i++){
   let x=18+i*3
   plate(i?gold:mid,[x,9,0],[[0,0],[2,14],[17,25-i*7],[13,14],[10,11],[13,12],[10,5]],2,[0,.45,0])
   rod(light,[x,9,1],[x+12,29-i*6,-5],.83,.28)
  }
 }
 function carbine(){
  // Origin is the grip, barrel along authoring +Z.
  box(leather,[0,0,0],6,16,7,1,[-.21,0,0])
  box(wood,[0,7,-12],8,12,21,2)
  box(ink,[0,7,-22],8.6,14,3,1)
  box(coal,[0,8,7],10,14,27,1.4)
  box(gold,[0,12,8],10.5,4,27,1)
  box(hide,[0,-1,14],6,14,9,1,[-.28,0,0])
  box(ink,[0,-8,16],7,4,10,1,[-.28,0,0])
  disk(ink,0,9,29,4.7,19)
  for(let i=0;i<5;i++)disk(i===0||i===4?gold:wood,0,9,22+i*3,5.5,2.7,12)
  disk(steel,0,9,43,3.3,14);disk(gold,0,9,44,3.8,2)
  disk(ink,0,9,51,4.6,8);disk(gold,0,9,55,4.4,2);disk(ink,0,9,56,3,1)
  box(gold,[0,16,5],5,4,10,.5)
  disk(deep,0,20,5,4,17)
  for(let z of [-4,14])disk(gold,0,20,z,4.8,3)
  disk(mint,0,20,15.8,3.65,1)
  for(let a of both){
   box(sea,[a*5,7,7],1,7,20,.3)
   for(let i=0;i<3;i++)box(mint,[a*5.6,7,4+i*3],.6,4,1.35,0,[.28,0,0])
  }
 }
 function arm(a){
  let k=heavy?1.2:1
  loft(scout?deep:cloth,[0,0,0],[[-33,7,7],[-24,9*k,10*k],[-20,10*k,10*k],[-16,9*k,10*k],[-6,11*k,12*k],[3,9,9]],12)
  if(heavy){
   loft(mid,[a*2,0,0],[[-16,16,18],[-12,17,19],[2,15,17],[8,10,14],[10,6,10]],12,.6)
   rod(leather,[a*2,-17,0],[a*2,-14,0],17.4,17.2,12)
   disk(cloth,2*a,-5,17,7,3);disk(gold,2*a,-5,19,4,2)
   for(let j=-1;j<=1;j++)box(gold,[a*17,-5,j*6],2,6,3,.5,[0,0,.1*a])
  }else if(pilot){
   loft(ivory,[0,0,0],[[-15,12,13],[-8,13,14],[2,12,12],[7,7,9],[8,4,5]],12)
   rod(gold,[0,-16,0],[0,-13,0],12.4)
   rod(leather,[a*11,-6,0],[a*13,-6,0],6);rod(sea,[a*13,-6,0],[a*14,-6,0],5)
  }else{
   for(let i=0;i<3;i++){
    let t=-i*6
    loft(i===1?cloth:mid,[0,t,0],[[-10,15-i,16],[-7,15-i,16],[2,12,13],[6,6,8]],12,.88)
    rod(i===2?gold:deep,[0,t-10,0],[0,t-8.5,0],15.2-i)
   }
  }
  rod(trim,[0,-24,0],[0,-20,0],11.25*k,11.25*k,16)
  oval(ink,[0,-29,0],8*k,8*k,8*k)
 }
 function fore(a){
  const k=heavy?1.36:1
  loft(heavy?coal:hide,[0,0,0],[[-26,6*k,6*k],[-21,9*k,9*k],[-6,10*k,10*k],[-3,8*k,8*k]],12,.76)
  box(heavy?mid:scout?deep:leather,[a*6*k,-13,0],8*k,18,16*k,2)
  for(let y of [-23,-6])rod(y===-6?leather:gold,[0,y-1.4,0],[0,y+1.4,0],10*k)
  if(a===1){
   rod(gold,[9*k,-14,0],[12*k,-14,0],7)
   rod(ink,[12*k,-14,0],[13*k,-14,0],6)
   rod(mint,[13*k,-14,0],[13.5*k,-14,0],4)
  }
  oval(ink,[0,-30,1],7*k,9*k,7*k)
  for(let j=0;j<4;j++)box(coal,[a*1,(-25.5-j*3.1),5*k],10*k,2.83,6*k,1)
  oval(leather,[-a*5,-27,3],3.6,6,4,[.48,0,0])
 }
 function thigh(a){
  let k=heavy?1.1:1
  loft(scout?0x39454a:coal,[0,0,0],[[-43,8,9],[-33,11*k,11*k],[-28,10*k,11*k],[-25,12*k,13*k],[-9,13*k,14*k],[2,11,11]],12,.77)
  rod(leather,[0,-23,0],[0,-19,0],13.5*k,13.5*k,16)
  pouch(a*10,-16,6,12,15,a*1.12)
  oval(ink,[0,-41,0],10,10,10)
 }
 function shin(a){
  const k=heavy?1.12:1
  loft(heavy?coal:leather,[0,0,0],[[-37,10*k,11*k],[-25,9*k,10*k],[-20,11*k,11*k],[-9,12*k,12*k],[-5,9,10]],12,.72)
  box(heavy?cloth:hide,[0,-16,11],16*k,18,8,1.6,[-.12,0,0])
  for(let y of [-10,-24]){
   rod(ink,[0,y-1.6,0],[0,y+1.6,0],13.3*k,13.3*k,16)
   box(gold,[a*10,y,10],5,4,3,.7,[0,a*.65,0])
  }
  box(ink,[0,-1,10],17*k,18,8,3)
  box(pilot?ivory:mid,[0,-1,13],15*k,16,6,2.8)
  box(gold,[0,-3,16],8,2,1,0)
  loft(ink,[0,-44.5,4],[[0,11*k,17],[1,12*k,18],[5,12*k,18],[6,11*k,17]],12,.52)
  loft(heavy?mid:leather,[0,-44.5,4],[[5,12*k,17.7],[10,12*k,17],[14,11*k,13,-2],[19,10*k,10,-4]],12,.54)
  box(heavy?coal:hide,[0,-34.5,15],22*k,10,15,3)
  box(heavy?gold:wood,[0,-38.5,15],22.4*k,2,15,1)
  for(let i=0;i<2;i++)box(heavy?ink:ivory,[0,-31+i*2,10-i*2],13,1.5,3,.6)
 }
 if(crew.includes(id)){
  const hip=joint(base,'Hips',0,88,0),chest=joint(hip,'Torso'),head=joint(chest,'Head',0,79,0)
  flush(chest);torso();flush(head)
  if(pilot)pilotHead()
  else if(heavy)forgeHead()
  else mossHead()
  for(const a of both){
   let f=a===1?'L':'R'
   let u=joint(chest,'Arm'+f,a*(heavy?37:32),42,0)
   flush(u);arm(a)
   let l=joint(u,'Forearm'+f,0,-29,0)
   flush(l);fore(a)
   let hand=joint(l,'Grip'+f,0,-30,0)
   if(a===-1){
    let gun=joint(hand,'Weapon')
    if(opts.armed!==false){flush(gun);carbine()}
    joint(gun,'Muzzle',0,9,56.5)
   }
   let leg=joint(hip,'Thigh'+f,a*15,0,a*2)
   flush(leg);thigh(a);flush(joint(leg,'Shin'+f,0,-42,0));shin(a)
  }
 }else if(id==='carbine'){carbine();joint(base,'Muzzle',0,9,56.5)}
 else if(id==='cargo'){
  box(leather,[0,40,0],92,78,78,4)
  for(let i=-2;i<=2;i++)box(i%2?wood:0xb26437,[i*17,40,0],16.5,78,80,1)
  for(let a of both){
   box(deep,[a*43,40,0],10,81,85,2)
   for(let y of [6,74]){
    box(sea,[0,y,0],96,10,84,1)
    box(gold,[a*42,y,0],13,12,88,2)
    for(let b of both)disk(leather,a*42,y,b*44,2.2,2)
   }
   for(let b of both){
    box(hide,[0,40,b*41],7,88,3,1,[0,0,a*.88])
    box(gold,[a*30,40,b*41],3,79,4,.6)
   }
  }
  disk(deep,0,40,43,18,4);disk(gold,0,40,45,15,3);disk(sea,0,40,47,12,2);star(0,40,49,10)
 }else if(id==='aid'){
  box(ink,[0,17,0],49,34,23,4)
  for(let a of both){
   box(ivory,[0,18,a*6.5],48,32,14,3)
   box(sea,[a*18,17,0],6,35,29,1)
   box(gold,[a*18,28,14],6,8,2,1)
   disk(deep,0,17,a*14,11,2)
   for(let w of [5,15])box(mint,[0,17,a*15.5],w,20-w,2,.6)
  }
  tube(leather,[[-10,33,0],[-9,40,0],[0,41,0],[9,40,0],[10,33,0]],2)
 }else if(id==='lantern'){
  loft(deep,[0,0,0],[[0,18],[4,18],[9,14],[12,9],[59,5],[64,11],[68,16],[73,16]])
  for(let y of [13,58,71,104])rod(gold,[0,y,0],[0,y+3,0],y>65?16.5:10)
  loft(light,[0,73,0],[[0,10],[6,13],[22,13],[31,10]])
  for(let i=0;i<6;i++)rod(hide,[14*sin(i*pi/3),73,14*cos(i*pi/3)],[14*sin(i*pi/3),104,14*cos(i*pi/3)],1.5)
  loft(sea,[0,107,0],[[0,21],[3,21],[12,8],[17,4]])
  oval(gold,[0,125,0],4)
  ring(leather,[0,134,0],7,1.6)
 }else if(id==='spring'){
  loft(ink,[0,0,0],[[0,79],[4,80],[10,75],[13,72]],24)
  for(let [y,r,c] of [[9,75,gold],[13,66,mint],[14,54,sea],[14,48,gold]])ring(c,[0,y,0],r,2,[half,0,0],24)
  for(let i=0;i<8;i++)box(sea,[66*sin(i*pi/4),12,66*cos(i*pi/4)],14,9,18,2,[0,i*pi/4,0])
  for(let i=-1;i<=1;i++)plate(mint,[0,14,i*18],[[-24,-9],[0,2],[24,-9],[24,0],[0,12],[-24,0]],2,[-half,0,0])
 }else if(id==='cell'){
  loft(sea,[0,0,0],[[0,11],[3,13],[32,13],[36,9]])
  for(let i=0;i<8;i++)box(mint,[13*sin(i*pi/4),19,13*cos(i*pi/4)],4,21,1,.3,[0,i*pi/4,0])
  for(let y of [3,30])rod(gold,[0,y,0],[0,y+4,0],14,14,16)
  rod(ink,[0,35,0],[0,38,0],8);rod(gold,[0,38,0],[0,41,0],5)
 }
 flush(null)
 if(crew.includes(id))animateSkyport(root,'Idle',0)
 return root
}
// Two-link arm IK keeps both grips on the receiver. The weapon follows the upper body.
const cache=new WeakMap()
function bind(root){
 const j={};root.traverse(o=>{if(o.isGroup)j[o.name]=o})
 const state={j,side:V([0,-1,0]),u:V([]),v:V([]),d:V([]),p:V([]),q:new T.Quaternion(),e:new T.Euler(),w:new T.Quaternion(),g:V([])}
 cache.set(root,state);return state
}
export function animateSkyport(root,action='Idle',t=0){
 const {j,side,u,v,d,p,q,e,w,g}=cache.get(root)||bind(root)
 if(!j.Hips)return
 const run=action==='Run',walk=run||action==='Walk',fall=action==='Down'
 const phase=t*2*pi/(motions[action]||3),s=sin(phase),b=walk?cos(phase*2):s
 const hit=action==='Hit'?sin(Math.min(1,t/.38)*pi)**2:0
 const fire=action==='Fire'?sin(Math.min(1,t/.26)*pi)**2:0
 const f=fall?Math.min(1,t/.85):0,k=f*f*(3-2*f)
 const stride=run?-.005+.013*sin(phase*2)-.044*s*s:.011-.007*b+.006*Math.abs(sin(phase*2))-.006*sin(phase*2)
 j.Hips.position.y=.883+(walk?stride:.004*b)-k*.58
 if(fall){
  // Hip support during the roll from heels to pack
  const support=[0,0,.024,.073,.119,.143,.14,.105,.055,0,0,.048,.062]
  let i=Math.min(11,Math.floor(f*12))
  j.Hips.position.y+=support[i]+(f*12-i)*(support[i+1]-support[i])
 }
 j.Hips.rotation.x=-1.57*k
 j.Torso.rotation.set((run?.15:.025)+.018*b-.17*hit-.05*fire,(walk?.13*s:.03*s)+.19*hit,.04*hit)
 j.Head.rotation.set((run?-.12:0)-.022*b-.22*hit,walk?-.11*s:.08*s,.085*hit)
 for(let a of [-1,1]){
  const L=a===1,step=a*s,lift=walk?Math.max(0,a*cos(phase)):0
  const bend=.085+lift*(run?1.06:.58)+.1*k
  j[L?'ThighL':'ThighR'].rotation.set(-bend*.5-(walk?step*(run?.68:.43):a*.035),a*.12,a*.056)
  j[L?'ShinL':'ShinR'].rotation.x=bend
 }
 const ready=fire*.84
 w.setFromEuler(e.set(.22+.05*b-.39*fire,.84-.77*ready,.035,'YXZ'))
 g.set(-.119+.104*ready,.195+.008*b+.187*ready,.275-.065*fire)
 for(let a of [-1,1]){
  const l=a===1,A=j[l?'ArmL':'ArmR'],B=j[l?'ForearmL':'ForearmR']
  p.set(0,l?.045:0,l?.24:0).applyQuaternion(w).add(g).sub(A.position)
  let len=Math.min(.5899,p.length()),along=(.29**2-.3**2+len*len)/(2*len)
  d.copy(p).normalize()
  u.set(.65*a,-1,-.4);u.addScaledVector(d,-d.dot(u)).normalize()
  u.multiplyScalar(Math.sqrt(Math.max(0,.29**2-along**2))).addScaledVector(d,along)
  v.copy(p).sub(u).normalize()
  A.quaternion.setFromUnitVectors(side,u.normalize())
  B.quaternion.setFromUnitVectors(side,v).premultiply(q.copy(A.quaternion).invert())
  if(!l)j.Weapon.quaternion.copy(B.quaternion).invert().multiply(q).multiply(w)
 }
}
export function disposeSkyport(root){
 root.removeFromParent();const mats=new Set()
 root.traverse(o=>{if(o.isMesh){o.geometry.dispose();mats.add(o.material)}})
 mats.forEach(m=>m.dispose());cache.delete(root)
}

// Reversible visual swap. Retain the original hit meshes in the engine's raycast array.
const active=new WeakMap()
export function mountSkyport(ent,id,opts={}){
 if(!crew.includes(id)||!ent?.group?.isGroup||!ent.headMesh?.isMesh||!ent.bodyMesh?.isMesh)throw Error('Expected CombatEntity and crew ID')
 const model=createSkyport(id,opts)
 active.get(ent)?.release()
 const mask=new T.MeshBasicMaterial({visible:false,colorWrite:false,depthWrite:false})
 const hidden=[],hits=[ent.bodyMesh,ent.headMesh].map(o=>[o,o.material,o.castShadow])
 const keep=new Set(opts.keep||[])
 ent.group.traverse(o=>{
  if(!o.isMesh||keep.has(o)||o===ent.bodyMesh||o===ent.headMesh)return
  let p=o
  while(p&&p!==ent.group){
   if(keep.has(p))return
   p=p.parent
  }
  // Do not hide ancestors of the ray targets or explicitly retained labels.
  if(o.getObjectById(ent.headMesh.id)||o.getObjectById(ent.bodyMesh.id))return
  for(const k of keep)if(o.getObjectById(k.id))return
  hidden.push([o,o.visible]);o.visible=false
 })
 for(const [o] of hits){o.material=mask;o.castShadow=false}
 ent.group.add(model)
 const mat=model.getObjectByName('Torso_surface').material
 let released=false
 const instance={model,play:(name,time)=>animateSkyport(model,name,time),
  flash(amount){mat.emissive.setHex(0xffac63).multiplyScalar(T.MathUtils.clamp(amount,0,1))},
  release(){
   if(released)return
   released=true;active.delete(ent)
   for(const [o,visible] of hidden)o.visible=visible
   for(const [o,m,s] of hits){o.material=m;o.castShadow=s}
   mask.dispose();disposeSkyport(model)
  }}
 active.set(ent,instance)
 return instance
}
