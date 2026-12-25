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
  const heavySniper = BUY_CATALOG.filter((i) => i.category === 'heavy_sniper');
  const gear = BUY_CATALOG.filter((i) => i.category === 'gear');
  const grenades = BUY_CATALOG.filter((i) => i.category === 'grenades');

  const getOwnedLabel = (item: BuyCatalogItem): string | null => {
    if (item.id === 'armor') {
      return hud.armor >= 100 && hud.hasHelmet ? '已满甲' : hud.armor > 0 ? `当前 ${hud.armor}` : null;
    }
    if (item.id === 'smoke' || item.id === 'flash' || item.id === 'molotov' || item.id === 'frag') {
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
      ((item.id === 'smoke' || item.id === 'flash' || item.id === 'molotov' || item.id === 'frag') &&
        hud.grenades[item.id] >= GRENADES[item.id].maxCarry);
    const disabled = !canAfford || isMaxed;

    const icon =
      item.id === 'armor' ? (
        <ShieldIcon className="h-4 w-4 text-[#78d2f2] shrink-0" />
      ) : item.id === 'smoke' ? (
        <CloudIcon className="h-4 w-4 text-[#83ebc1] shrink-0" />
      ) : item.id === 'flash' ? (
        <ZapIcon className="h-4 w-4 text-[#78d2f2] shrink-0" />
      ) : item.id === 'molotov' ? (
        <FlameIcon className="h-4 w-4 text-[#ff8566] shrink-0" />
      ) : item.id === 'frag' ? (
        <FlameIcon className="h-4 w-4 text-[#ff4f38] shrink-0" />
      ) : (
        <CrosshairIcon className="h-4 w-4 text-[#ffcf6b] shrink-0" />
      );

    return (
      <button
        key={item.id}
        type="button"
        disabled={disabled}
        onClick={() => onBuy(item.id)}
        className={`flex min-h-[56px] flex-col justify-between rounded-[9px] border p-3 text-left transition-colors ${
          disabled
            ? 'border-[#fff6d7]/14 bg-[#09202b]/85 opacity-50 cursor-not-allowed'
            : 'border-[#ffdfa9]/32 bg-[#113140]/92 hover:border-[#ffcf6b] hover:bg-[#174052] active:scale-[0.98] cursor-pointer'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {item.hotkey && (
              <span className="font-mono-num text-xs font-bold text-[#ffcf6b] shrink-0">
                [{item.hotkey}]
              </span>
            )}
            {icon}
            <span className="text-sm font-semibold text-[#fff7dd] truncate">{item.name}</span>
          </div>
          <span
            className={`font-mono-num text-sm font-bold shrink-0 ${
              canAfford ? 'text-[#ffcf6b]' : 'text-[#ff6846]'
            }`}
          >
            {item.cost}
          </span>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-[#b9d4cb] truncate">{item.subtitle}</span>
          {owned && (
            <span className="font-mono-num text-[#83ebc1] font-medium shrink-0">{owned}</span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed top-0 left-0 right-0 z-40 flex items-center justify-center bg-[#061822]/76 p-2.5 sm:p-4 safe-top safe-bottom"
      style={{ height: 'var(--app-h, 100dvh)' }}
    >
      <div
        className="ios-scroll w-full max-w-[940px] overflow-y-auto overscroll-contain rounded-[14px] border border-[#ffdfa9]/50 bg-gradient-to-b from-[#163844] to-[#0d2430] p-3.5 sm:p-5 shadow-2xl"
        style={{ maxHeight: 'calc(var(--app-h, 100dvh) - 1.5rem)' }}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-b border-[#fff6d7]/18 pb-3.5">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <ShoppingBagIcon className="h-5 w-5 text-[#ffcf6b] shrink-0" />
            <div>
              <h2 className="font-serif-display text-lg sm:text-xl font-black tracking-wide text-[#fff7dd]">
                哨站军备工坊{' '}
                {!hud.touchControlsActive && (
                  <span className="font-sans text-xs font-normal text-[#b9d4cb]">
                    · 按数字键 1-9 / 0 快捷购买
                  </span>
                )}
              </h2>
              <p className="mt-0.5 text-[11px] sm:text-xs text-[#c5dcd4]">
                击杀 +{ECONOMY.KILL_REWARD} 分 · 爆头 +{ECONOMY.HEADSHOT_BONUS} 分 · 被击倒扣除 -{ECONOMY.DEATH_PENALTY} 分
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="text-right">
              <div className="text-[11px] sm:text-xs text-[#b9d4cb]">当前可用积分</div>
              <div
                className={`font-mono-num text-xl sm:text-2xl font-bold leading-tight ${
                  locked ? 'text-[#ff6846]' : 'text-[#ffcf6b]'
                }`}
              >
                {hud.score} 分
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭商店"
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-[#ffdfa9]/45 bg-[#112e3d] text-[#fff7dd] hover:border-[#ffcf6b] hover:bg-[#194256] transition-colors cursor-pointer"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Zero/Negative Score Lock Banner */}
        {locked && (
          <div className="mt-3.5 rounded-[8px] border border-[#ff6846]/50 bg-[#4a1c1a]/70 px-4 py-2 text-xs text-[#ffdfd6]">
            当前无得分或负得分（{hud.score} 分），商店购买已锁定，当前仅可使用初始消音手枪 USP-S 与 M9 刺刀。击杀敌人获取正积分后即可解锁购买。
          </div>
        )}

        {/* Instant feedback toast */}
        {hud.buyMessage && (
          <div className="mt-3 rounded-[8px] border border-[#ffcf6b]/45 bg-[#3d3115]/70 px-4 py-2 text-xs text-[#ffe8a3]">
            {hud.buyMessage}
          </div>
        )}

        {/* Row 1: Pistols + SMG / Shotgun */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-9">
          <div className="lg:col-span-4">
            <div className="mb-2 text-xs font-semibold tracking-wide text-[#ffdfa9]">
              副武器手枪（初始标配：USP-S · 共 4 款可购）
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {pistols.map(renderCard)}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="mb-2 text-xs font-semibold tracking-wide text-[#ffdfa9]">
              冲锋枪与霰弹枪（近中距跑打与连喷 · 共 5 款）
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {smgShotgun.map(renderCard)}
            </div>
          </div>
        </div>

        {/* Row 2: Assault Rifles */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-semibold tracking-wide text-[#ffdfa9]">
            突击步枪（独立弹道与光学倍镜 · 共 4 款）
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {rifles.map(renderCard)}
          </div>
        </div>

        {/* Row 3: Snipers & LMG */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-semibold tracking-wide text-[#ffdfa9]">
            狙击步枪与重机枪（轻狙 · 重狙 · 连狙 · 压制机枪 · 共 4 款）
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {heavySniper.map(renderCard)}
          </div>
        </div>

        {/* Row 4: Gear & Grenades */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
          <div>
            <div className="mb-2 text-xs font-semibold tracking-wide text-[#ffdfa9]">
              防具护甲
            </div>
            <div className="grid grid-cols-1 gap-2">{gear.map(renderCard)}</div>
          </div>

          <div className="lg:col-span-4">
            <div className="mb-2 text-xs font-semibold tracking-wide text-[#ffdfa9]">
              战术投掷物（含破片手雷 · 4/5/6/7/8 切雷 · 左键高抛 / 右键低抛预览抛物线）
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {grenades.map(renderCard)}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#fff6d7]/18 pt-3.5">
          <span className="text-xs text-[#b9d4cb]">
            弹道特性：AUG/SSG08/AWP/SCAR-20 均可右键开镜 · XM1014 全自动连喷 · R8 左轮超高破甲 · AK-47 经典 7 字压枪
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-[9px] border-b-[3px] border-[#b87d36] px-5 py-2 text-xs font-extrabold text-[#1b3438] transition-transform active:translate-y-[1px] cursor-pointer whitespace-nowrap"
            style={{
              background: 'linear-gradient(180deg, #ffe093 0%, #ffc255 100%)',
            }}
          >
            {hud.touchControlsActive ? '返回战场' : '返回战场 (B / Esc)'}
          </button>
        </div>
      </div>
    </div>
  );
}
