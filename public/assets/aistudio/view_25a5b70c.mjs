import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {crew,items,createSkyport,animateSkyport,disposeSkyport,motions} from './Skyport.mjs'
const el=id=>document.getElementById(id)
const stage=el('stage'),scene=new T.Scene(),camera=new T.PerspectiveCamera(26,1,.01,120)
let renderer
try{renderer=new T.WebGLRenderer({alpha:true,antialias:true})}catch(e){el('warning').innerText='无法初始化 WebGL 2，请开启浏览器硬件加速或更换设备。';throw e}
renderer.setPixelRatio(Math.min(devicePixelRatio,2));stage.appendChild(renderer.domElement)
const controls=new OrbitControls(camera,renderer.domElement)
controls.enableDamping=true;controls.enablePan=false;controls.autoRotateSpeed=1.7;controls.maxPolarAngle=1.88
scene.add(new T.HemisphereLight(0xfff6ec,0xc6c4cd,1.6))
for(let [col,power,x,y,z] of [[0xffecd4,2,-3,6,4],[0xb3efff,2,4,4,-4],[0xffcf92,1.4,-3,3,-4]]){
 const l=new T.DirectionalLight(col,power);l.position.set(x,y,z);scene.add(l)
}
const floor=new T.Group();scene.add(floor)
const canvas=document.createElement('canvas');canvas.width=canvas.height=128
const ctx=canvas.getContext('2d'),gr=ctx.createRadialGradient(64,64,4,64,64,64)
gr.addColorStop(0,'#25373173');gr.addColorStop(.56,'#25373132');gr.addColorStop(1,'#25373100')
ctx.fillStyle=gr;ctx.fillRect(0,0,128,128)
const shadow=new T.Mesh(new T.PlaneGeometry(1.65,1.24),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}))
shadow.rotation.x=-Math.PI/2;floor.add(shadow)
for(let [r,w] of [[.96,.004],[1,.007]]){
 const ring=new T.Mesh(new T.RingGeometry(r,r+w,96),new T.MeshBasicMaterial({color:0x9aa99b,transparent:true,opacity:.64,side:T.DoubleSide}))
 ring.rotation.x=-Math.PI/2;floor.add(ring)
}
const titles=['飞行员 · 鸣笛','重装守卫 · 炉芯','侦察员 · 苔羽','风压卡宾枪','加固货箱','急救箱','引航灯','弹跳台','能量芯']
const notes=['皮革飞行帽 / 双筒风镜 / 信号围巾','双烟囱 / 机械独眼 / 胸前压力表','猫头鹰面具 / 双羽饰 / 旅行斗篷','握把原点 / Muzzle 枪口节点','黄铜包角 / 星形货标','薄荷绿识别标志','六角灯罩 / 挂环','三联方向标 / 双层外圈','八面导光槽']
let model,idx,dist,action,clock=0,last=0,paused=false,focus
const menu=[]
function button(target,txt,fn){let b=document.createElement('button');b.innerHTML=txt;b.onclick=()=>fn(b);el(target).appendChild(b);return b}
function home(){
 const narrow=camera.aspect<.95
 let size=dist*(idx===6?1.54:idx<3?1.46:1.39)
 const gap=size/2/Math.tan(camera.fov*Math.PI/360)*Math.max(1,(idx<3?.63:1.04)/camera.aspect)
 controls.target.copy(focus)
 camera.position.copy(focus).add(new T.Vector3(idx===3?.94:idx===1?.21:idx===0?-.26:.44,idx===7?1.1:.21,idx===3?.39:1).normalize().multiplyScalar(gap))
 controls.minDistance=gap*.18;controls.maxDistance=gap*3;controls.update()
}
function resize(){let w=stage.clientWidth,h=stage.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();if(model)home()}
new ResizeObserver(resize).observe(stage);resize()
function select(id,i){
 idx=i;if(model)disposeSkyport(model)
 model=createSkyport(id);model.rotation.y=Math.PI;scene.add(model)
 let box=new T.Box3().setFromObject(model,true),dim=box.getSize(new T.Vector3())
 focus=box.getCenter(new T.Vector3());if(i<3)focus.set(0,.97,0)
 dist=Math.max(...dim.toArray());floor.scale.setScalar(dist*.53)
 if(i===3){model.position.y=.38;focus.y+=.38}
 floor.position.y=i===3?0:box.min.y-.005
 let tri=0,parts=0
 model.traverse(o=>{if(o.isMesh){parts++;tri+=o.geometry.index.count/3;o.material.wireframe=el('wire').classList.contains('on')}})
 el('name').textContent=titles[i];el('note').textContent=notes[i];el('num').textContent='0'+(i+1)+'   /   '+id.toUpperCase()
 el('info').textContent=tri.toLocaleString('en-US')+' 三角面　·　'+parts+' 网格　·　'+(i===3?'全长 '+dim.z.toFixed(2):'高度 '+dim.y.toFixed(2))+' m'
 menu.forEach((b,n)=>b.classList.toggle('on',n===i))
 el('actions').replaceChildren();action='Idle';clock=0;paused=false
 if(i<3)Object.keys(motions).forEach((a,k)=>{
  const b=button('actions',['待机','行走','奔跑','开火','受击','倒地'][k],btn=>{
   action=a;clock=0;paused=false
   for(let x of el('actions').children)x.classList.toggle('on',x===btn)
  });b.classList.toggle('on',k===0)
 })
 home()
}
;[...crew,...items].forEach((id,i)=>menu.push(button(i<3?'cast':'props','<code>0'+(i+1)+'</code>'+titles[i].split(' · ').pop(),()=>select(id,i))))
el('wire').onclick=()=>{let f=el('wire').classList.toggle('on');model.traverse(o=>{if(o.isMesh)o.material.wireframe=f})}
el('spin').onclick=()=>controls.autoRotate=el('spin').classList.toggle('on')
el('home').onclick=home
window.addEventListener('keydown',e=>{if(e.code==='Space'){e.preventDefault();paused=!paused}})
select('piper',0)
renderer.setAnimationLoop(now=>{
 let dt=Math.min(.06,(now-last)*.001);last=now;if(!paused)clock+=dt
 if(idx<3){
  const duration=motions[action],repeat=action==='Fire'||action==='Hit'
  animateSkyport(model,action,repeat?Math.min(duration,clock%(duration+.66)):action==='Down'?Math.min(duration,clock):clock%duration)
 }
 controls.update();renderer.render(scene,camera)
})
