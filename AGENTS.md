# html_cs_game 项目美术协作

仅在任务涉及玩家可见的画面、视觉设计、交互或评审时使用以下约定。保留用户指定的范围与风格，纯服务端、数值和维护任务无需执行美术流程。

1. 先看目标模块的实际画面和代码。读 [美术指导](docs/art-direction/README.md)，从 [项目与专题](docs/art-direction/catalog.md) 只取相关章节。也可以用 `node scripts/art-brief.mjs --list` 查代号，再用 `node scripts/art-brief.mjs starlight-guard map model hud` 生成本次指令。把示例代号换成本次目标。无 Node 时直接读文档。
2. 把目标写成玩家在具体镜头和状态下应该能看清或做到的事。保留项目辨识度。先改构图、体量、信息层级和动作，再调材质、光效与细节。界面从实际数据出发。纯美术任务保留碰撞、射线、数值与服务端语义。
3. 在授权范围内完成修改。以真实渲染或运行界面验证，尽量固定机位与输入，对照一个正常状态和一个最容易失败的状态。检查发现的问题并修正。涉及《星空守卫》控制、相机、同步或渲染改动时，必须遵守 [永久指标：控制防闪烁与流畅度红线](docs/starlight-design.md)（零闪烁、不降低流畅度、不消除画面细节），并通过 `tests/starlight-control-stability.test.ts` 与 `scripts/audit-starlight.mjs --check`。交付改动、证据与未测项，未实际看到的内容不写成观察结果。仅分析任务给出具体诊断，无需改代码。

本文件对项目美术方法做约定，不改变仓库权限、发布或合并流程。
