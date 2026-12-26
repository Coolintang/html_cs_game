import { useEffect } from 'react';
import { MegaphoneIcon, XIcon } from './Icons';

interface AnnouncementModalProps {
  onClose: () => void;
}

interface PatchEntry {
  version: string;
  date: string;
  title: string;
  items: string[];
}

const PATCH_NOTES: PatchEntry[] = [
  {
    version: 'v5.1',
    date: '最新更新',
    title: '全地图写实 PBR 画质重制 · 3D「盐线靶场」正式开放 · 平台新游规划',
    items: [
      '全 4 张地图去除卡通像素感：升级 1024px 写实地表与 512px 建筑贴图，注入世界空间程序化微凹凸法线、粗糙度与接缝环境遮蔽，并全图换装动态大气云层天穹与对应环境反射贴图。',
      '「盐线靶场 · 极速练枪」现已上线可玩！支持定位速射、移动跟枪、屏息狙击、18M 自由压枪墙四大训练模式与 6 款主战枪械，本地记录最佳成绩。',
      '平台游戏库已全面采用原创内容，新增「盐线坦克大战」「星空守卫」「提臀训练」三款后续模块规划。',
    ],
  },
  {
    version: 'v5.0',
    date: '近期更新',
    title: '盐线游戏平台上线 · 新图「暗雨四号泊位」· 开镜 Shift 屏息稳准',
    items: [
      '项目升级为可扩展多游戏平台，支持原生 3D 游戏模块按需加载，返回平台自动释放渲染内存。',
      '盐线哨所新增暴雨晨光港口地图「暗雨四号泊位（BERTH 04）」，包含东岸敞开海景、双巨型岸桥龙门吊、靠泊撤离货轮、四号维修车间、实时水洼涟漪与斜雨。',
      '开镜瞄准时按住 Shift 可触发屏息稳准（单次最长 3 秒），大幅抑制准星呼吸晃动并收敛弹道散布，配备屏息进度条与呼吸音效提示。',
    ],
  },
  {
    version: 'v4.9',
    date: '近期更新',
    title: '红蓝制高点 · 中路架枪点 · 破碎玻璃与木箱穿射',
    items: [
      '三张地图新增对称「蓝方 / 红方狙击高台」，配斜坡通道、半身防弹掩体与双联透明狙击窗，抢占制高点架枪更具战术深度。',
      '中路与主干道加入两级可踩跳木箱架枪点，以及多处透明玻璃观察窗；玻璃可透视敌人，首枪、近战挥刀或手雷冲击即可击碎并全房同步。',
      '所有木质掩体箱现已支持子弹穿射（狙击枪与步枪穿深最高），穿箱命中带木屑飞溅与 [穿箱] 击杀标识。',
    ],
  },
  {
    version: 'v4.8',
    date: '近期更新',
    title: '搜打撤 4 人小队 · 地图区域重塑 · AI 战术翻滚',
    items: [
      '搜打撤模式升级为 4 人一小队团队作战（单房上限 16 人 / 共 4 支小队），同队免疫友伤并在雷达上常驻可见。',
      '全面重构三张地图的室内街区建筑、屋顶造型与地面铺装，每个区域拥有独立色彩与地标辨识度。',
      '为 AI 守卫加入四向战术翻滚，受击或近距交火时将主动翻滚规避并反击。',
      '主界面新增「游戏公告」入口，随时查看版本简明更新日志。',
    ],
  },
  {
    version: 'v4.7',
    date: '近期更新',
    title: '军备库扩充 · 跳蹲动作同步 · 内存大幅瘦身',
    items: [
      '军备商店新增 8 款枪械：Five-SeveN、R8 左轮、MAC-10、XM1014 连喷、FAMAS、AUG、SSG 08 鸟狙、SCAR-20 连狙。',
      '第三人称角色支持跳跃/跳蹲动作表现，切枪与切换投掷物时其他玩家视角实时同步手持模型。',
      '共享几何体与材质复用并清理冗余渲染资源，大幅降低页面运行内存占用。',
    ],
  },
  {
    version: 'v4.6',
    date: '历史更新',
    title: '搜打撤撤离机制与晚霞庭院优化',
    items: [
      '搜打撤击杀转为暂存积分，抵达安全区内随机刷新的撤离点完成入账即可继续作战；单局计时结束后展示 3 秒排行榜并自动开新局。',
      '优化翻滚后角色朝向回正、晚霞空中庭院天桥通行与跳板起跳高度，复活点移至南北桥口。',
      '优化移动端自定义按键布局与 iOS Safari 主界面滑动体验。',
    ],
  },
];

export function AnnouncementModal({ onClose }: AnnouncementModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#061822]/78 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="announcement-modal-title"
    >
      <div
        className="flex max-h-[84dvh] w-full max-w-[540px] flex-col overflow-hidden rounded-[14px] border border-[#ffdfa9]/50 bg-[#0b2736] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#fff6d7]/16 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <MegaphoneIcon className="h-5 w-5 text-[#ffcf6b] shrink-0" />
            <div>
              <h2
                id="announcement-modal-title"
                className="font-serif-display text-lg font-black tracking-wide text-[#fff7dd]"
              >
                哨站更新公告
              </h2>
              <p className="text-xs text-[#b9d4cb]">盐线哨所 4K · 近期版本简明更新记录</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭公告"
            className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#ffdfa9]/30 bg-[#123445] text-[#fff7dd] hover:border-[#ffcf6b] hover:bg-[#19455a] transition-colors cursor-pointer"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="ios-scroll flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {PATCH_NOTES.map((entry, idx) => (
            <section
              key={entry.version}
              className={idx > 0 ? 'border-t border-[#fff6d7]/14 pt-4' : undefined}
            >
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-mono-num text-sm font-bold text-[#ffcf6b]">
                  {entry.version}
                </span>
                <span className="text-[#ffdfa9]/40" aria-hidden="true">·</span>
                <span className="text-xs font-semibold text-[#83ebc1]">{entry.date}</span>
              </div>
              <h3 className="mt-1 text-sm font-bold text-[#fff7dd]">{entry.title}</h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#d8e8e0]">
                {entry.items.map((line, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ffcf6b]" aria-hidden="true" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="flex items-center justify-end border-t border-[#fff6d7]/16 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-[8px] border-b-[2px] border-[#b87d36] bg-[#ffcf6b] px-5 py-1.5 text-xs font-extrabold text-[#173036] hover:bg-[#ffe093] transition-colors cursor-pointer"
          >
            我知道了
          </button>
        </div>
      </div>
    </div>
  );
}
