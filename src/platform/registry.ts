import type { MapId } from '../game/types';

export type GameCategory = 'fps' | 'training' | 'action' | 'fitness';
export type GameStatus = 'playable' | 'coming_soon';
export type GameLaunchMode = 'react' | 'iframe';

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
  accentHex: string;
  artTheme: 'saltline' | 'range' | 'tank' | 'starlight' | 'glute';
  highlights: string[];
  featuredMapId?: MapId;
  roadmapNote?: string;
}

/**
 * 盐线游戏平台 · 统一游戏注册中心
 *
 * 后续接入新游戏只需两步：
 * 1) 原生 React / Three.js / Canvas 游戏：在 `src/games/<id>/` 创建入口组件，在 `src/App.tsx` 挂载分支，并在下方注册；
 * 2) 独立 HTML5 / WebGL 单文件游戏：将构建产物放入 `public/assets/...`，设置 `launchMode: 'iframe'` 与 `iframeSrc` 即可接入。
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
    accentHex: '#ffcf6b',
    artTheme: 'saltline',
    featuredMapId: 'berth4',
    highlights: [
      '全 4 张地图升级写实大气光影与程序化微凹凸 PBR 画质',
      '暴雨晨光「暗雨四号泊位」· 东岸敞开海景与动态积水涟漪',
      '开镜按住 Shift 3 秒屏息稳准 · 4 人小队搜打撤 · 木箱穿射',
    ],
  },
  {
    id: 'aim-range',
    title: '盐线靶场 · 极速练枪',
    englishTitle: 'SALTLINE AIM LAB',
    subtitle: '定位速射 · 移动跟枪 · 屏息狙击 · 18M 自由压枪墙',
    description:
      '现已正式开放！完全复用写实 PBR 枪械模型、CS 弹道曲线与开镜 Shift 3 秒屏息物理，内置 4 大专项训练模式与 6 款主战武器，本地持久记录各模式最高分与爆头率。',
    category: 'training',
    categoryLabel: '技巧训练',
    status: 'playable',
    playersLabel: '单人 3D 靶场训练',
    launchMode: 'react',
    accentHex: '#7ae8bd',
    artTheme: 'range',
    highlights: [
      '定位速射 / 移动跟枪 / 屏息狙击 / 自由压枪四大模式',
      '支持 1–6 键秒切 AK-47、M4A1-S、AWP、SSG 08、沙鹰与 USP-S',
      '18M 实弹弹道墙留痕（C 键清靶），退出自动回收 WebGL 显存',
    ],
  },
  {
    id: 'saltline-tank',
    title: '盐线坦克大战',
    englishTitle: 'SALTLINE TANK BATTLE',
    subtitle: '3D 写实装甲对抗 · 独立炮塔瞄准 · 装甲跳弹与地形破坏',
    description:
      '重装甲写实载具对抗规划作品。采用履带悬挂物理、车体与炮塔独立旋转操控、倾斜装甲跳弹与穿深计算，支持单人战役演习与 Rust 多人房间编队交火。',
    category: 'action',
    categoryLabel: '装甲对抗',
    status: 'coming_soon',
    playersLabel: '1–8 人装甲对战',
    launchMode: 'react',
    accentHex: '#e8954f',
    artTheme: 'tank',
    highlights: [
      '车体行驶与炮塔独立瞄准，模拟装填倒计时与穿甲/高爆弹种',
      '写实沙尘烟雾、炮口冲击波与可轰塌混凝土掩体',
      '复用平台写实 PBR 渲染管线与 Rust 轻量房间同步',
    ],
    roadmapNote:
      '规划中：将在 src/games/saltline-tank/ 作为独立 Three.js 载具模块接入，复用 realisticPbr.ts 写实材质与 rust-server 联机协议。',
  },
  {
    id: 'starlight-guard',
    title: '星空守卫',
    englishTitle: 'STARLIGHT GUARDIAN',
    subtitle: '深空轨道防卫 · 能量炮台构筑 · 巨型母舰首领战',
    description:
      '科幻星际空间站守卫规划作品。玩家驾驶星环截击机并部署轨道激光/电磁防御炮台，在动态星云与小行星带中抵御多波次舰队突袭，解锁模组化武器科技树。',
    category: 'action',
    categoryLabel: '星际防卫',
    status: 'coming_soon',
    playersLabel: '单人 / 合作守卫',
    launchMode: 'react',
    accentHex: '#64c2ef',
    artTheme: 'starlight',
    highlights: [
      '实时星云背景着色器与高精度轨道空间站建模',
      '波次防御构筑 + 亲自操控星际战机双线体验',
      '按需加载独立资源包，与 FPS 模块完全零内存耦合',
    ],
    roadmapNote:
      '规划中：将在 src/games/starlight-guard/ 构建独立星际防卫场景，结合 Web Audio 科幻音效合成与本地关卡存档。',
  },
  {
    id: 'glute-trainer',
    title: '提臀训练',
    englishTitle: 'GLUTE & PELVIC RHYTHM TRAINER',
    subtitle: 'NHS / 梅奥权威节拍 · 夹/松文字与音频提示 · 0.5×–2.0× 实时调速',
    description:
      '现已正式开放！依据 NHS、Mayo Clinic 与 MSKCC 临床康复指南设计，提供入门 3 秒、标准 5 秒、快慢复合、进阶 10 秒、臀桥提臀与自定义六大方案；超大「夹 / 松」动态视觉引导，支持实时调速、节拍声、中文语音播报与本地 7 天打卡记录。',
    category: 'fitness',
    categoryLabel: '居家健身',
    status: 'playable',
    playersLabel: '单人每日训练',
    launchMode: 'react',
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
