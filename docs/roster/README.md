# 星空守卫 · 双形态机库

![新战甲，从左至右为苍穹卫士、疾风游隼、鹰眼天枢、泰坦堡垒与星穹裁决](lineup.webp)

在母舰机库点击机体卡面，拖动旋转，选择战甲或战舰形态。右下角可以切换阵营、缩放和复位。五台新机的静态图均由游戏模型渲染，EX-09 保留原有概念蓝图及 3D 对照。预览使用固定灯光，对局中的环境光、过热、推进和技能会改变外观。

## 机体选择

[五阶段战局、换装费用和六台战甲实战参数](../starlight-design.md) 为后续调整依据。

| 机体 | 战甲 | 战舰 | 定位和操作 |
| --- | --- | --- | --- |
| MK-I 苍穹卫士 | [救援圆盾](../../public/assets/blueprints/aegis-mk1-mecha.webp) | [短翼支援舰](../../public/assets/blueprints/aegis-mk1-ship.webp) | 工程支援。用 E 抢修，等护航队聚拢时按 F 部署中继塔。同时抢修 95 米内耐久比例最低的一艘己方运输艇。立即为 65 米内友方玩家含自己补充最多 55 点护盾，保留已有的超载护盾。 |
| RX-07 疾风游隼 | [双腕光刃](../../public/assets/blueprints/zephyr-rx07-mecha.webp) | [钩翼截击舰](../../public/assets/blueprints/zephyr-rx07-ship.webp) | 近战突击。切进敌方侧翼，开火时可扫中瞄准方向前方 90°、24 米内的一台敌机，近斩伤害提高 45%。按住攻击连续右斩、左斩、上挑和双刃下劈。F 暴走延至 36 米，近斩吸血并解除双热。战舰配备 270 米截击机炮。 |
| VX-42 鹰眼天枢 | [单眼长炮](../../public/assets/blueprints/valkyrie-vx42-mecha.webp) | [雷达长翼舰](../../public/assets/blueprints/valkyrie-vx42-ship.webp) | 侦察狙击。可见敌方运输艇的橙色航线。用 F 标记敌机、干扰运输艇。松开加力，在至少 180 米外命中目标中心，主炮伤害额外提高 24%。脉冲期间远距精准命中可追加标记或减速。 |
| TN-99 泰坦堡垒 | [塔盾与六管炮](../../public/assets/blueprints/titan-tn99-mecha.webp) | [重装护卫舰](../../public/assets/blueprints/titan-tn99-ship.webp) | 正面防御。松开加力并面朝火力来源，正面 120° 范围内的来袭伤害减免 22%。F 穹盾掩护据点与运输艇，贴近运输艇至 40 米内加强保护。绕后或迫使其加力可破除方向减伤。 |
| OMEGA-X 星穹裁决 | [双炮与环冠](../../public/assets/blueprints/solaris-omega-mecha.webp) | [棱镜阵列舰](../../public/assets/blueprints/solaris-omega-ship.webp) | 火力攻坚。主炮打击敌方据点、中继塔和运输艇时增伤 22%。让敌机和运输艇重叠在射线上，再按 F 打出 240 米直线贯穿，也能打击沿线炮台和敌方站点。 |
| EX-09 苍骸猎手 | [战甲实渲](../ex09/mecha.webp) | [战舰实渲](../ex09/ship.webp) | 机动游击。用快速变形转场，以三连发卡宾在中距离追击。F 磁轨追击立即装满弹匣。超频期间压缩三连发组间停顿，第三发伤害提高 60%。 |

近斩、聚焦、方向减伤和攻坚仅适用于玩家的战甲形态。距离按双方中心计算，方向按三维夹角计算，伤害加成在护盾、装甲等结算前生效。技能和战斗数值由联机与本地模拟共用的规则处理。特性参数集中在 [roleTraits.ts](../../src/shared/starlight/roleTraits.ts)，具体结算见 [simCombat.ts](../../src/shared/starlight/simCombat.ts)。

## 模型与验证

![改版前的五台战甲，与页首顺序一致](previous.webp)

上图是改版前的五台战甲。两组使用相同观察角度，按各自翼展调整取景。新模型共用关节和变形动画，在 [fleetArmor.ts](../../src/games/starlight-guard/models/fleetArmor.ts) 中配置装甲比例和配色，在 [fleetSystems.ts](../../src/games/starlight-guard/models/fleetSystems.ts) 中制作武器、机翼与战舰部件。远处的玩家和王牌在稳定形态下使用按机体、阵营和形态缓存的合并网格，变形中恢复关节模型。

以下为 Chromium 软件 WebGL 下单台蓝方本地机体、静止姿态、无场景物件时的 Three.js 渲染计数。近景三角面数增加，合并部件减少了绘制调用。实际帧率还取决于显卡、屏幕分辨率与对局特效。

| 机体 | 原战甲绘制调用 | 新战甲绘制调用 | 原战甲三角面 | 新战甲三角面 | 新战舰绘制调用 |
| --- | ---: | ---: | ---: | ---: | ---: |
| MK-I | 130 | 50 | 7,610 | 17,488 | 15 |
| RX-07 | 133 | 54 | 7,394 | 16,348 | 17 |
| VX-42 | 134 | 63 | 9,414 | 18,300 | 21 |
| TN-99 | 139 | 55 | 8,078 | 22,196 | 17 |
| OMEGA-X | 131 | 56 | 8,594 | 18,956 | 18 |

在仓库根目录验证类型、构建及回归测试。

```sh
npm run lint
npm run build
node --import tsx --test tests/*.test.ts
```

客户端与服务端应部署同一提交。平衡数值为初版，建议在真人对局中重点跟踪近斩命中率、狙击距离分布、护航存活率和运输艇被拦截的时间。
