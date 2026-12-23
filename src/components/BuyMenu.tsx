import {
  CloudIcon,
  CrosshairIcon,
  FlameIcon,
  ShieldIcon,
  ShoppingBagIcon,
  XIcon,
  ZapIcon,
} from './Icons';
import {
  BUY_CATALOG,
  ECONOMY,
  GRENADES,
  type BuyCatalogItem,
  type BuyItemId,
  type HudSnapshot,
} from '../game/types';

interface BuyMenuProps {
  hud: HudSnapshot;
  onBuy: (itemId: BuyItemId) => void;
  onClose: () => void;
}

export function BuyMenu({ hud, onBuy, onClose }: BuyMenuProps) {
  const locked = hud.score <= 0;
  const pistols = BUY_CATALOG.filter((i) => i.category === 'pistols');
  const smgShotgun = BUY_CATALOG.filter((i) => i.category === 'smg_shotgun');
  const rifles = BUY_CATALOG.filter((i) => i.category === 'rifles');
  const gear = BUY_CATALOG.filter((i) => i.category === 'gear');
  const grenades = BUY_CATALOG.filter((i) => i.category === 'grenades');

  const getOwnedLabel = (item: BuyCatalogItem): string | null => {
    if (item.id === 'armor') {
      return hud.armor >= 100 && hud.hasHelmet ? '已满甲' : hud.armor > 0 ? `当前 ${hud.armor}` : null;
    }
    if (item.id === 'smoke' || item.id === 'flash' || item.id === 'molotov') {
      const cnt = hud.grenades[item.id];
      return `${cnt}/${GRENADES[item.id].maxCarry}`;
    }
    if (hud.primaryWeapon === item.id || hud.secondaryWeapon === item.id) {
      return '已装备';
    }
    return null;
  };

  const renderCard = (item: BuyCatalogItem) => {
    const owned = getOwnedLabel(item);
    const canAfford = !locked && hud.score >= item.cost && hud.alive;
    const isMaxed =
      (item.id === 'armor' && hud.armor >= 100 && hud.hasHelmet) ||
      ((item.id === 'smoke' || item.id === 'flash' || item.id === 'molotov') &&
        hud.grenades[item.id] >= GRENADES[item.id].maxCarry);
    const disabled = !canAfford || isMaxed;

    const icon =
      item.id === 'armor' ? (
        <ShieldIcon className="h-4 w-4 text-sky-400 shrink-0" />
      ) : item.id === 'smoke' ? (
        <CloudIcon className="h-4 w-4 text-emerald-400 shrink-0" />
      ) : item.id === 'flash' ? (
        <ZapIcon className="h-4 w-4 text-sky-300 shrink-0" />
      ) : item.id === 'molotov' ? (
        <FlameIcon className="h-4 w-4 text-orange-400 shrink-0" />
      ) : (
        <CrosshairIcon className="h-4 w-4 text-amber-400 shrink-0" />
      );

    return (
      <button
        key={item.id}
        type="button"
        disabled={disabled}
        onClick={() => onBuy(item.id)}
        className={`flex flex-col justify-between border p-3 text-left transition-colors ${
          disabled
            ? 'border-white/8 bg-[#0b0f17]/90 opacity-50 cursor-not-allowed'
            : 'border-white/12 bg-[#141b27] hover:border-amber-500/70 hover:bg-[#1a2333] cursor-pointer'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {item.hotkey && (
              <span className="font-mono-num text-xs font-bold text-amber-400 shrink-0">
                [{item.hotkey}]
              </span>
            )}
            {icon}
            <span className="text-sm font-semibold text-white truncate">{item.name}</span>
          </div>
          <span
            className={`font-mono-num text-sm font-bold shrink-0 ${
              canAfford ? 'text-amber-400' : 'text-red-400'
            }`}
          >
            {item.cost}
          </span>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-400 truncate">{item.subtitle}</span>
          {owned && (
            <span className="font-mono-num text-emerald-400 font-medium shrink-0">{owned}</span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-[920px] max-h-[92vh] overflow-y-auto border border-white/15 border-t-2 border-t-amber-500 bg-[#0d121b]/96 p-5 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-3">
            <ShoppingBagIcon className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                战术军备商店 <span className="text-sm font-normal text-slate-400">· 按数字键 1-9 / 0 快捷购买</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                击杀 +{ECONOMY.KILL_REWARD} 分 · 爆头 +{ECONOMY.HEADSHOT_BONUS} 分 · 被击倒扣除 -{ECONOMY.DEATH_PENALTY} 分并重置初始手枪 USP-S
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-xs text-slate-400">当前可用积分</div>
              <div
                className={`font-mono-num text-2xl font-bold leading-tight ${
                  locked ? 'text-red-400' : 'text-amber-400'
                }`}
              >
                {hud.score} 分
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭商店"
              className="flex h-9 w-9 items-center justify-center border border-white/12 bg-[#151d2b] text-slate-300 hover:border-white/30 hover:text-white transition-colors cursor-pointer"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Zero/Negative Score Lock Banner */}
        {locked && (
          <div className="mt-3.5 border border-red-500/40 bg-red-950/55 px-4 py-2 text-xs text-red-200">
            当前无得分或负得分（{hud.score} 分），商店购买已锁定，当前仅可使用初始消音手枪 USP-S 与 M9 刺刀。击杀敌人获取正积分后即可解锁购买。
          </div>
        )}

        {/* Instant feedback toast */}
        {hud.buyMessage && (
          <div className="mt-3 border border-amber-500/40 bg-amber-950/45 px-4 py-2 text-xs text-amber-200">
            {hud.buyMessage}
          </div>
        )}

        {/* Row 1: Pistols + SMG / Shotgun */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              副武器手枪（初始标配：USP-S）
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {pistols.map(renderCard)}
            </div>
          </div>

          <div className="lg:col-span-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              冲锋枪与霰弹枪（近中距跑打压制）
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-2">
              {smgShotgun.map(renderCard)}
            </div>
          </div>
        </div>

        {/* Row 2: Rifles, LMG & Sniper */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            步枪 / 轻机枪 / 狙击步枪（独立弹道与后坐力模型）
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {rifles.map(renderCard)}
          </div>
        </div>

        {/* Row 3: Gear & Grenades */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-4">
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              防具护甲
            </div>
            <div className="grid grid-cols-1 gap-2">{gear.map(renderCard)}</div>
          </div>

          <div className="lg:col-span-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              战术投掷物（按 4/5/6/7 切雷，按住左键高抛 / 右键低抛预览抛物线）
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {grenades.map(renderCard)}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5">
          <span className="text-xs text-slate-400">
            弹道特性：AK-47 经典 7 字压枪 · Negev 连射 10 发后收束激光 · Nova 8 弹丸近距瞬杀 · AWP 右键 2.5×/5.0× 开镜
          </span>
          <button
            type="button"
            onClick={onClose}
            className="bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            返回战场 (B / Esc)
          </button>
        </div>
      </div>
    </div>
  );
}
