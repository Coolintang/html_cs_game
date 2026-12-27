import type { MapId } from '../game/types';
import type { MobilePresetKind } from './mobile';

export type GameCategory = 'fps' | 'training' | 'action' | 'fitness';
export type GameStatus = 'playable' | 'coming_soon';
export type GameLaunchMode = 'react' | 'iframe';
export type GameMobileSupport = 'unified-pad' | 'touch-native' | 'iframe-pad';

export interface GameModuleDef {
  id: string;
  title: string;
  englishTitle: string;
  subtitle: string;
  description: string;
  category: GameCategory;
  categoryLabel: string;
  status: GameStatus;
  playersLabel: string;
  launchMode: GameLaunchMode;
  iframeSrc?: string;
  /** 手机端触屏适配方式：统一虚拟手柄 / 原生触控界面 / iframe 桥接手柄 */
  mobileSupport: GameMobileSupport;
  /** 可选预设：iframe 游戏声明后将自动挂载平台虚拟手柄并通过 postMessage 转发输入 */
  mobilePreset?: MobilePresetKind;
  accentHex: string;
  artTheme: 'saltline' | 'range' | 'tank' | 'starlight' | 'glute';
  highlights: string[];
  featuredMapId?: MapId;
  roadmapNote?: string;
}

/**
 * 盐线游戏平台 · 统一游戏注册中心
 *
 * 后续接入新游戏（含手机端触屏适配）只需两步：
 * 1) 原生 React / Three.js / Canvas 游戏：
 *    在 `src/games/<id>/` 创建入口组件，引入 `UnifiedMobileControls` 传入声明式 `MobileControlProfile`
 *    即可自动获得多点触控摇杆、划屏瞄准、拖拽自定义键位、横竖屏布局持久化与全局开关同步；
 * 2) 独立 HTML5 / WebGL 单文件游戏：
 *    设置 `launchMode: 'iframe'`、`iframeSrc` 与 `mobilePreset: 'fps' | 'flight' | 'vehicle' | 'arcade'`，
 *    平台自动叠加统一虚拟手柄并通过 `window.addEventListener('message')` 发送 `source: 'saltline-mobile-pad'` 输入事件。
 */
export const PLATFORM_GAMES: GameModuleDef[] = [
  {
    id: 'saltline-cs',
    title: '盐线哨所 4K',
    englishTitle: 'SALTLINE 4K · TACTICAL FPS',
    subtitle: '写实 PBR 全图画质升级 · 4 张独立地标地图 · Rust 轻量联机',
    description:
      '支持团队竞技、个人混战与 16 人 4 人小队搜打撤模式。全地图升级写实大气天穹、程序化微凹凸 PBR 材质与实时环境反射，内置 19 款枪械、开镜 Shift 3 秒屏息、破碎玻璃与木箱穿射。',
    category: 'fps',
    categoryLabel: '战术射击',
    status: 'playable',
    playersLabel: '1–16 人联机 / AI 守卫',
    launchMode: 'react',
    mobileSupport: 'unified-pad',
    mobilePreset: 'fps',
    accentHex: '#ffcf6b',
    artTheme: 'saltline',
    featuredMapId: 'berth4',
    highlights: [
      '全 4 张地图升级写实大气光影与程序化微凹凸 PBR 画质',
      '暴雨晨光「暗雨四号泊位」· 东岸敞开海景与动态积水涟漪',
      '支持自定义手机触屏键位 · 开镜屏息 · 4 人小队搜打撤',
    ],
  },
  {
    id: 'aim-range',
    title: '盐线靶场 · 极速练枪',
    englishTitle: 'SALTLINE AIM LAB',
    subtitle: '定位速射 · 移动跟枪 · 屏息狙击 · 18M 自由压枪墙',
    description:
      '现已正式开放！完全复用写实 PBR 枪械模型、CS 弹道曲线与开镜 Shift 3 秒屏息物理，内置 4 大专项训练模式与 6 款主战武器，支持手机划屏瞄准、开镜屏息与自定义键位布局。',
    category: 'training',
    categoryLabel: '技巧训练',
    status: 'playable',
    playersLabel: '单人 3D 靶场训练',
    launchMode: 'react',
    mobileSupport: 'unified-pad',
    mobilePreset: 'aim',
    accentHex: '#7ae8bd',
    artTheme: 'range',
    highlights: [
      '定位速射 / 移动跟枪 / 屏息狙击 / 自由压枪四大模式',
      '支持 1–6 键或触屏一键切枪 · 划屏跟枪 · 开镜屏息射击',
      '18M 实弹弹道墙留痕（C 键/触屏清靶），退出自动回收 WebGL 显存',
    ],
  },
  {
    id: 'saltline-tank',
    title: '盐线坦克大战',
    englishTitle: 'SALTLINE TANK BATTLE',
    subtitle: '第一/第三视角切换 · 写实99A主战坦克 · 大型三线复合战场',
    description:
      '现已正式开放！驾驶 18+ 部件精雕写实主战坦克（楔形反应装甲、14 负重轮、动态滚动履带与 125mm 滑膛炮），支持虚拟摇杆驾驶、右屏划动转炮塔、炮手光学瞄准镜与自定义触屏布局。',
    category: 'action',
    categoryLabel: '装甲对抗',
    status: 'playable',
    playersLabel: '3D 装甲战役对抗',
    launchMode: 'react',
    mobileSupport: 'unified-pad',
    mobilePreset: 'vehicle',
    accentHex: '#e8954f',
    artTheme: 'tank',
    highlights: [
      '支持第三视角车长跟拍与第一视角炮手光学瞄准镜（2×/4× 变倍与激光测距）',
      '虚拟摇杆驾驶 + 划屏精准转炮塔 · APFSDS 穿甲弹 / HE 高爆弹秒切',
      '参考大型网游三线复合地形：西镇巷战、中路卖头山脊、东谷石桥包抄与跳弹判定',
    ],
  },
  {
    id: 'starlight-guard',
    title: '星空守卫',
    englishTitle: 'STARLIGHT GUARDIAN',
    subtitle: '失重太空推进 · 战甲/战舰双形态变形 · 红蓝3资源点阵营攻防',
    description:
      '现已正式开放！置身未来感深空轨道战场，体验服务器权威深空攻防、资源站开采护航与战甲/战舰双形态变形；现已接入平台统一触屏操控，支持模拟飞行摇杆、拉顶加力、划屏瞄准连射与自定义键位。',
    category: 'action',
    categoryLabel: '星际攻防',
    status: 'playable',
    playersLabel: '红蓝 3D 太空阵营战',
    launchMode: 'react',
    mobileSupport: 'unified-pad',
    mobilePreset: 'flight',
    accentHex: '#64c2ef',
    artTheme: 'starlight',
    highlights: [
      '模拟飞行摇杆 + 划屏瞄准连射 + 独立升降/变形/职能技能/紧急散热触屏按钮',
      'Q/触屏无缝切换战甲/战舰形态 · F/触屏释放五大机甲专属职能技能',
      '红蓝 3 资源站开采护航 + 运输艇拦截 + 四大动态星域事件多人同步',
    ],
  },
  {
    id: 'glute-trainer',
    title: '提臀训练',
    englishTitle: 'GLUTE & PELVIC RHYTHM TRAINER',
    subtitle: 'NHS / 梅奥权威节拍 · 夹/松文字与音频提示 · 0.5×–2.0× 实时调速',
    description:
      '现已正式开放！依据 NHS、Mayo Clinic 与 MSKCC 临床康复指南设计，提供入门 3 秒、标准 5 秒、快慢复合、进阶 10 秒、臀桥提臀与自定义六大方案；全面优化手机竖屏触控热区、安全区与全屏体验。',
    category: 'fitness',
    categoryLabel: '居家健身',
    status: 'playable',
    playersLabel: '单人每日训练',
    launchMode: 'react',
    mobileSupport: 'touch-native',
    mobilePreset: 'none',
    accentHex: '#f07ca8',
    artTheme: 'glute',
    highlights: [
      '醒目「夹 / 松」文字与呼吸圆环引导，搭配 Web Audio 节拍器与语音播报',
      '支持 0.5×–2.0× 实时调速及夹紧/放松时长、每组次数、快收衔接自定义',
      '内置权威医学三不原则与本地 7 天打卡统计，桌面端与手机竖屏全适配',
    ],
  },
];

export function getGameById(id: string | null | undefined): GameModuleDef | undefined {
  if (!id) return undefined;
  return PLATFORM_GAMES.find((g) => g.id === id);
}
