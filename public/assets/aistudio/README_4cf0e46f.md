# 风港小队 · SKYPORT 07

原创 Three.js 角色和道具包，针对 Coolintang/html_cs_game 的田园蒸汽机械主题。项目接口按 cae0810 评审基线设计。双击 Skyport.html 预览，可离线运行，需要 WebGL 2。点击角色名切换，拖动旋转，双指或滚轮缩放。动作按钮可以重新播放倒地。小屏可横滑角色栏。

## 交给 Gemini

如果使用能读写仓库的编程助手，将 Skyport.mjs 和 Skyport.d.mts 一起复制到 src/game/。在项目里发给它下面这段话。

> 请先打开 src/game/Skyport.mjs，使用现有 mountSkyport 接口为一名 Bot 接入 piper 外观，并支持切换 forge 和 moss。原样复用素材，禁止重画或精简几何。先确认当前版本的实体创建、命中网格、队标、闪白和销毁位置。用每个实体自己持有的实例驱动动作，调用 release 回收。保留旧判定、第一人称武器、原网络协议和玩法。测试走跑、开火、受击、死亡、重生及切图，运行项目现有构建和类型检查，给出补丁与测试结果。

如果使用普通聊天界面，上传单独提供的 Skyport-Gemini.txt。它与 Skyport.mjs 字节一致，开头内含接入任务。若聊天助手不能写入仓库，先自行把 .txt 改名为 Skyport.mjs 放入 src/game/，让它只写调用部分。严格 TypeScript 项目同时放入本包的 .d.mts。聊天工具的附件限制取决于具体入口。无需把 GLB 内容贴进对话。

## 资源表

| ID | 外观 | 三角面 | 网格 |
|---|---|---:|---:|
| piper | 鸣笛，飞行风镜、信号围巾、背负式风箱 | 20,440 | 11 |
| forge | 炉芯，牛角、单眼仪表、锅炉背包 | 16,456 | 11 |
| moss | 苔羽，夜行鸮面具、羽饰、旅行斗篷 | 15,516 | 11 |
| carbine | 风压卡宾枪，含 Muzzle | 1,872 | 1 |
| cargo | 星标加固货箱 | 2,940 | 1 |
| aid | 急救箱 | 1,260 | 1 |
| lantern | 引航灯 | 1,156 | 1 |
| spring | 弹跳台 | 2,136 | 1 |
| cell | 能量芯 | 1,036 | 1 |

坐标为米制，Y 向上，角色面朝本地 −Z，原点在双脚间。待机头部中心约 1.67 m，躯干中心约 1.18 m。羽饰、牛角和背包超出判定体，均为装饰。若当前分支的实体朝向相反，只旋转 skin.model.rotation.y = Math.PI。枪械以握把为原点，独立枪沿本地 −Z。角色默认已持同一把枪。其余道具以底部为基准，摆放时可按实际包围盒微调高度。没有绑定灯光、交互、拾取逻辑或碰撞器。

## 接入约定

仅需 three。按功能在下列两条路径中选一条，同一角色只加载一份。

### 1. 推荐使用源码模块

```ts
import { mountSkyport, createSkyport, disposeSkyport } from './Skyport.mjs'

// 在 createCombatEntity 完成后保存到该实体的视觉控制器中
const skin = mountSkyport(ent, 'forge', { accent: 0x52ceff, keep: [] })
// 在已有更新循环里调用，秒数从进入当前动作开始累加
skin.play('Run', elapsedSeconds)
skin.flash(0) // 受击时从 1 衰减到 0
// 在原实体 dispose 之前调用
skin.release()

// 地图装饰只在建图时创建一次
const prop = createSkyport('lantern')
scene.add(prop)
// 卸载地图时
disposeSkyport(prop)
```

- mountSkyport 针对 ent.group、ent.headMesh、ent.bodyMesh。默认隐藏旧的普通 Mesh，保留 Sprite。把需要保留的队标、名牌和其他网格根节点传入 keep。单独检查特殊 Line、Points 和外部附属对象。accent 控制臂带等局部色块，仍需保留原阵营识别。
- 原 bodyMesh、headMesh 的对象身份、userData、父节点和 visible 不变。适配器暂用独立隐藏材质，释放时恢复。不要把装饰网格加入 hitboxes，不要在旧更新逻辑重新显示旧外观或写回旧材质。角色显隐仍由外层 group 决定。
- 请在受击、开火、死亡事件发生时记录本地动作起点。优先级可用 Down、Hit、Fire、Run、Walk、Idle。Idle 3 秒、Walk 1 秒、Run 0.64 秒循环。Fire 0.26 秒、Hit 0.38 秒结束后切回移动或待机。Down 0.85 秒停在末帧，须在原实体被隐藏前才看得到。角色均为原地动作，世界位移来自游戏。不要用枪口节点重算伤害或弹道。
- 需要替换第三人称武器时，可传 armed: false 隐藏内置枪。Weapon 挂点局部 +Z 向前，独立 carbine 根朝 −Z，挂上后需绕 Y 旋转 π，并处理原 Muzzle 节点。左右手按本包握距设计，其他尺寸需另调。没有手指骨骼或通用人形骨架。
- 首次建模时生成几何，每个独立实例拥有自己的资源。不要逐帧创建。多名同款角色可预建并复用实例，调用 release 后不再复用。大量同款静态道具可取单网格做 InstancedMesh。默认不开角色投影，shadows: true 可开启。勿直接 clone 后分别 dispose，共享资源需统一回收。

### 2. GLB 路径

将 GLB 目录复制到 public/ 下。以下代码在 Vite 中使用项目已有的 Three.js。

```ts
import { AnimationMixer } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
const asset = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'GLB/moss.glb')
const actor = asset.scene
scene.add(actor)
const mixer = new AnimationMixer(actor)
mixer.clipAction(asset.animations.find(a => a.name === 'Idle')!).play()
// 每帧使用增量秒数
mixer.update(deltaSeconds)
```

这一路径只示范独立加载。若挂入实体，另行隐藏旧外观并保留判定。每个角色独立 mixer。停止后 stopAllAction、uncacheRoot，再统一释放不再共享的几何和材质。GLB 使用顶点色和刚性节点动画，单文件无外部贴图。可直接导入 Blender。编辑器视口请启用材质预览。预览图来自 Blender 离线渲染，游戏内颜色会随灯光和色调映射变化。

## 验证与再导出

在包目录用 Node.js 22+ 执行。下面的开发工具只用于重导出和校验，部署无需安装。

```bash
npm install --no-save three@0.188.0 gltf-validator@2.0.0-dev.3.10
node check.mjs
# 修改源码后才需要这一步，会覆盖 GLB 和 manifest.json
node export.mjs
node check.mjs
```

manifest.json 记录面数、体积和格式校验结果。检查脚本对照 GLB 与模块的几何、颜色及关键帧节点位置，另用模拟实体检查射线命中与可逆换装。空的 Grip 和 Muzzle 节点是预留挂点。预览页为打包快照。需要更新时运行 `npm install --no-save three@0.188.0 gltf-validator@2.0.0-dev.3.10 esbuild@0.28.2` 和 `node bundle.cjs`。

本包在浏览器客户端渲染。源码路径无逐帧网络请求，远端只需复用原事件和状态。独立模型测试无法覆盖真实地图的遮挡、帧率、网络、并发或服务器带宽。上线前用项目实景测试低端客户端及 2 核 2 GB 实机。未改动或发布用户仓库。

模型与造型为本次原创，可在你的游戏中使用和修改。预览页内含 Three.js 和 OrbitControls，其 MIT 许可见 THREE-LICENSE.txt。
