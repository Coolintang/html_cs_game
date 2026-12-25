// SKYPORT 08 · 客户端动作。与原有 Skyport.mjs 并存，使用原模型层级，不创建第二套角色。
import * as T from 'three'
import {animateSkyport} from './Skyport.mjs'
const clamp=x=>Math.min(1,Math.max(0,x))
const smooth=x=>{const p=clamp(x);return p*p*(3-2*p)}
const pi=Math.PI
export const rollTime=.64,brakeTime=.255,sprintCycle=.49
// 1..100 冲刺，101..200 前滚，201..300 急停，301..400 后滚，401..500 左滚，501..600 右滚。0 沿用基础动画。沿用原 25Hz 快照。
export class Footwork{
 constructor(){this.bank=0;this.dip=0;this.fov=0;this.pull=0;this.drop=0;this.pitch=0;this.cant=0;this.accel=16;this.reset()}
 reset(){
  this.roll=-1;this.rollDir=0;this.brake=-1;this.cool=0;this.run=0;this.sprint=0
  this.dx=0;this.dz=0;this.request=0;this.lock=0;this.lastSpeed=0;this.net=0
  this.bank=this.dip=this.fov=this.pull=this.drop=this.pitch=this.cant=0
  this.side=1;this.blocked=false;this.accel=16
 }
 tap(){this.request=.115}
 cancelRun(){this.lock=.26;this.sprint=0}
 step(dt,p,dir,keys,active,normalSpeed,busy,low,walking,trigger,reduced=false,sprintCode='KeyX',jumpCode='Space'){
  dt=Math.min(.05,Math.max(0,dt))
  if(!active||!p.alive){this.reset();return normalSpeed}
  const moving=dir.lengthSq()>.1,ground=p.onGround,speed=Math.hypot(p.vel.x,p.vel.z)
  const sinY=Math.sin(p.yaw),cosY=Math.cos(p.yaw)
  const forward=-dir.x*sinY-dir.z*cosY
  const right=dir.x*cosY-dir.z*sinY
  const reverse=moving&&speed>3&&dir.x*p.vel.x+dir.z*p.vel.z<-.38*speed
  this.cool=Math.max(0,this.cool-dt);this.lock=Math.max(0,this.lock-dt)
  if(trigger)this.cancelRun()
  if(this.roll>=0){
   this.roll+=dt
   if(this.roll>=rollTime||low||busy||(!ground&&p.vel.y>2)){this.roll=-1;this.lock=.14}
  }
  if(this.request>0&&this.cool===0&&ground&&!busy&&!low&&!walking&&!keys[jumpCode]){
   if(moving){
    const len=Math.hypot(dir.x,dir.z)||1
    this.dx=dir.x/len;this.dz=dir.z/len
    if(Math.abs(right)>Math.abs(forward)+.05){
     this.rollDir=right>0?3:2
    }else if(forward<-.2){
     this.rollDir=1
    }else{
     this.rollDir=0
    }
   }else{
    this.dx=-sinY;this.dz=-cosY;this.rollDir=0
   }
   this.roll=0;this.cool=1.55;this.brake=-1;this.request=0
  }
  this.request=Math.max(0,this.request-dt);this.blocked=this.roll>=0
  const run=!this.blocked&&!busy&&!low&&!walking&&!this.lock&&ground&&forward>.62&&Boolean(keys[sprintCode])
  if(this.brake>=0&&(this.brake+=dt)>=brakeTime)this.brake=-1
  if(!this.blocked&&ground&&!low&&!busy&&this.brake<0&&this.lastSpeed>5.6&&(!moving||reverse)){
   this.brake=0
   this.side=(p.vel.x*cosY-p.vel.z*sinY)<0?-1:1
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
  const rollBase=this.rollDir===0?101:this.rollDir===1?301:this.rollDir===2?401:501
  this.net=this.blocked?rollBase+Math.round(q*99):this.brake>=0?201+Math.round(u*99):run?1+Math.floor(this.run*100):0
  // 限制第一人称滚转，保留准星方向；按四向翻滚给予差异化侧倾与收枪体感。
  const rollBank=this.rollDir===2?-.23*roll:this.rollDir===3?.23*roll:this.rollDir===1?-.11*roll*Math.sin(1.7*pi*q):.146*roll*Math.sin(1.7*pi*q)
  const rollPitch=this.rollDir===1?.34*roll:-.61*roll
  const rollCant=this.rollDir===2?-.76*roll:this.rollDir===3?.82*roll:.94*roll
  this.bank=flow*(rollBank+.014*weight*beat+.034*brake*this.side)
  this.dip=flow*((this.rollDir===2||this.rollDir===3?.28:.33)*roll+.048*brake+weight*(.018-.018*Math.cos(this.run*4*pi)))
  this.fov=flow*(weight*6+(this.rollDir===1?-2.2:3.6)*roll-1.5*brake)
  this.pull=.056*weight+.115*roll-.046*brake
  this.drop=-weight*(.071+.012*beat)-.137*roll-.019*brake
  this.pitch=-.23*weight+rollPitch+.115*brake
  this.cant=weight*(.48+.065*beat)+rollCant-.14*brake*this.side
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
 const run=action==='Sprint',brake=action==='Brake'
 const rollF=action==='Roll',rollB=action==='RollB',rollL=action==='RollL',rollR=action==='RollR'
 const roll=rollF||rollB||rollL||rollR
 const t=clamp(seconds/(roll?rollTime:brake?brakeTime:sprintCycle))
 const phase=run?(seconds/sprintCycle)%1:t
 animateSkyport(model,run?'Run':'Idle',run?phase*.64:0)
 j.Hips.position.x=0;j.Hips.position.z=0
 j.Hips.rotation.set(0,0,0)
 j.ShinL.rotation.y=0;j.ShinL.rotation.z=0
 j.ShinR.rotation.y=0;j.ShinR.rotation.z=0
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
 }else if(rollF){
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
 }else if(rollB){
  const tuck=smooth(t/.26)*smooth((1-t)/.26)
  const turn=smooth((t-.06)/.88)*2*pi
  j.Hips.rotation.x=-turn
  j.Torso.rotation.x+=.74*tuck
  j.Head.rotation.x+=.42*tuck
  j.ThighL.rotation.x-=1.98*tuck;j.ThighR.rotation.x-=1.84*tuck
  j.ShinL.rotation.x+=2.20*tuck;j.ShinR.rotation.x+=2.10*tuck
  j.Hips.position.z=.26*Math.cos(turn)*tuck
  j.Hips.position.y=.883+(.645+.26*Math.sin(turn)-.883)*tuck
 }else if(rollL||rollR){
  const tuck=smooth(t/.24)*smooth((1-t)/.24)
  const turn=smooth((t-.05)/.90)*2*pi
  const dirSign=rollL?1:-1
  j.Hips.rotation.z=dirSign*turn
  j.Torso.rotation.x+=.56*tuck
  j.Head.rotation.x+=.32*tuck
  j.ThighL.rotation.x-=1.58*tuck;j.ThighR.rotation.x-=1.48*tuck
  j.ShinL.rotation.x+=1.88*tuck;j.ShinR.rotation.x+=1.82*tuck
  j.Hips.position.x=-dirSign*.18*Math.sin(turn)*tuck
  j.Hips.position.y=.883+(.605+.22*Math.sin(turn)-.883)*tuck
 }
 if(roll||run){
  const fold=roll?smooth(t/.24)*smooth((1-t)/.24):weight
  for(const a of [j.ArmL,j.ArmR])a.rotateOnWorldAxis(axis,.32*fold)
 }
 const heights=rollF?(support[model.name.slice(8)]||support.piper):rollB?(support[model.name.slice(8)]||support.piper):support[action]
 if(heights){
  const frame=phase*96,index=Math.min(95,Math.floor(frame))
  const lift=T.MathUtils.lerp(heights[index],heights[index+1],frame-index)*.001
  j.Hips.position.y+=run?Math.max(lift,-.014):rollB?lift*.72:lift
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
 const mode=n>500?'RollR':n>400?'RollL':n>300?'RollB':n>200?'Brake':n>100?'Roll':n>0?'Sprint':''
 const isRoll=mode.startsWith('Roll')
 const span=isRoll?rollTime:mode==='Brake'?brakeTime:sprintCycle
 const sample=((n-1)%100)/99
 if(n!==j.last||!mode){j.t=sample*span;j.last=n;j.age=0}
 else {j.t+=dt;j.age+=dt}
 j.Hips.position.x=0;j.Hips.position.z=0
 j.Hips.rotation.set(0,0,0)
 j.ShinL.rotation.y=0;j.ShinL.rotation.z=0
 j.ShinR.rotation.y=0;j.ShinR.rotation.z=0
 if(mode&&j.age<.18&&(isRoll||base!=='Fire'&&base!=='Hit')){
  pose(model,mode,j.t)
 }else ent.skyportSkin.play(base,time)
 // 地面蹲姿、跳跃姿态与空中跳蹲（收腿团膝）平滑融合，保持头部与躯干射线同步。
 if(ent.alive&&!isRoll){
  const c=clamp(ent.crouchBlend||0)
  const a=clamp(ent.airBlend||0)
  const gC=c*(1-a)
  const jOnly=a*(1-c)
  const jc=a*c
  if(gC>.001){
   j.Hips.position.y-=.32*gC;j.Torso.rotation.x+=.39*gC;j.Head.rotation.x-=.31*gC
   for(const [hip,knee] of [[j.ThighL,j.ShinL],[j.ThighR,j.ShinR]]){
    hip.rotation.x=hip.rotation.x*(1-.68*gC)-.875*gC
    knee.rotation.x=knee.rotation.x*(1-.68*gC)+1.76*gC
   }
  }
  if(jOnly>.001){
   j.Hips.position.y+=.06*jOnly
   j.Torso.rotation.x+=.16*jOnly;j.Head.rotation.x-=.12*jOnly
   j.ThighL.rotation.x=j.ThighL.rotation.x*(1-.8*jOnly)-.74*jOnly
   j.ShinL.rotation.x=j.ShinL.rotation.x*(1-.8*jOnly)+1.02*jOnly
   j.ThighR.rotation.x=j.ThighR.rotation.x*(1-.8*jOnly)-.38*jOnly
   j.ShinR.rotation.x=j.ShinR.rotation.x*(1-.8*jOnly)+.68*jOnly
  }
  if(jc>.001){
   // 经典 CS 空中跳蹲：高抬膝盖紧贴胸前、小腿大幅后折，轮廓紧凑且可跨越高箱。
   j.Hips.position.y+=.19*jc
   j.Torso.rotation.x+=.44*jc;j.Head.rotation.x-=.32*jc
   for(const [hip,knee] of [[j.ThighL,j.ShinL],[j.ThighR,j.ShinR]]){
    hip.rotation.x=hip.rotation.x*(1-.92*jc)-1.74*jc
    knee.rotation.x=knee.rotation.x*(1-.92*jc)+2.28*jc
   }
  }
 }
 if(ent.alive){follow(j.Head,ent.headMesh,j,0);follow(j.Torso,ent.bodyMesh,j,-.06)}
}
