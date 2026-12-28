import { ExoPreview } from './ExoPreview';
import React, { useEffect, useState } from 'react';
import {
  STARLIGHT_UNITS,
  type StarlightHudSnapshot,
  type UnitChassisId,
  type UnitSpecDef,
} from '../starlightTypes';
import {
  STARLIGHT_MECHA_MODULES,
  type MechaModuleId,
} from '../../../shared/starlightProtocol';

export interface HangarShopModalProps {
  hud: StarlightHudSnapshot;
  shopToast: string | null;
  onClose: () => void;
  onWarpToBase: () => void;
  onSelectModule: (modId: MechaModuleId) => void;
  onBuyOrEquip: (id: UnitChassisId) => void;
}

export const HangarShopModal: React.FC<HangarShopModalProps> = ({
  hud,
  shopToast,
  onClose,
  onWarpToBase,
  onSelectModule,
  onBuyOrEquip,
}) => {
  const [blueprintUnit, setBlueprintUnit] = useState<UnitSpecDef | null>(null);
  const [blueprintTab, setBlueprintTab] = useState<'mecha' | 'ship'>('mecha');
  const [showModel, setShowModel] = useState(false);
  const [loadedImages, setLoadedImages] = useState<Record<string, boolean>>({});

  // Preload & decode all blueprint WebP images as soon as Hangar opens so lightbox is instant with zero white flash.
  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    for (const u of STARLIGHT_UNITS) {
      if (u.blueprint) {
        urls.push(u.blueprint.mechaImg, u.blueprint.shipImg);
      }
    }
    const markReady = (url: string) => {
      if (cancelled) return;
      setLoadedImages((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
    };
    urls.forEach((url) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      if (img.complete && img.naturalWidth > 0) {
        markReady(url);
      } else {
        const done = () => markReady(url);
        img.onload = done;
        img.decode?.().then(done).catch(() => {});
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const markImageLoaded = (url: string) => {
    setLoadedImages((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#020612]/72 p-4">
      <div className="sg-hangar w-full max-w-5xl max-h-[88vh] overflow-y-auto border-t-2 border-sky-300 p-4 md:p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="text-[10px] text-cyan-300 font-mono tracking-[.26em]">FLIGHT DECK / 01</div>
            <h2 className="mt-1 text-xl font-bold text-white tracking-widest">
              母舰机库 · {STARLIGHT_UNITS.length} 类职能战甲
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              击杀太空兵 +50 · 击毁王牌 +180 · 占领/护航/拦截运输艇与回收货箱均获丰厚积分 · E 键抢修设施与运输艇
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-[11px] text-slate-400">当前可用积分</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-300">
                {hud.credits}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              关闭机库 ×
            </button>
          </div>
        </div>

        {!hud.inFriendlyBase && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-950/40 border border-amber-500/50 px-4 py-3 text-xs text-amber-200">
            <span>
              你当前位于轨道空域（距离{hud.playerTeam === 'blue' ? '蓝方' : '红方'}出生点机库 {hud.distToFriendlyBase}m），需返回母舰机库空域才能更换机体或模组。
            </span>
            <button
              type="button"
              onClick={onWarpToBase}
              className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer whitespace-nowrap"
            >
              标记母舰坐标返航
            </button>
          </div>
        )}

        <div className="bg-[#051022] border border-slate-800 p-3">
          <div className="text-xs font-semibold text-slate-200 mb-2">
            机甲战术模组槽（有增益有取舍 · 返回机库可自由切换）
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {Object.values(STARLIGHT_MECHA_MODULES).map((m) => {
              const active = hud.moduleId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={!hud.inFriendlyBase || active}
                  onClick={() => onSelectModule(m.id)}
                  className={`p-2 border text-left text-[11px] ${
                    active
                      ? 'border-amber-400 bg-amber-950/45 text-amber-100'
                      : hud.inFriendlyBase
                        ? 'border-slate-700 bg-[#08162b] text-slate-300 hover:border-sky-400 cursor-pointer'
                        : 'border-slate-800 bg-[#040b18] text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <div className="font-bold">{m.name}</div>
                  <div className="text-[10px] text-emerald-300 mt-0.5">+{m.benefit}</div>
                  <div className="text-[10px] text-rose-300">-{m.tradeoff}</div>
                </button>
              );
            })}
          </div>
        </div>

        {shopToast && (
          <div className="px-4 py-2 bg-sky-950/80 border border-sky-400/70 text-xs text-sky-200">
            {shopToast}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {STARLIGHT_UNITS.map((unit) => {
            const owned = hud.ownedUnits.includes(unit.id);
            const equipped = hud.chassisId === unit.id;
            const canAfford = hud.credits >= unit.cost;
            return (
              <div
                key={unit.id}
                className={`p-4 border flex flex-col justify-between gap-4 ${
                  equipped
                    ? 'bg-[#0b1d38] border-sky-400'
                    : unit.blueprint
                      ? 'bg-[#09182e] border-cyan-500/60'
                      : 'bg-[#091529] border-slate-700/80'
                }`}
              >
                <div>
                  {unit.blueprint ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowModel(false);
                        setBlueprintTab('mecha');
                        setBlueprintUnit(unit);
                      }}
                      className="group relative w-full h-36 mb-3 overflow-hidden border border-cyan-400/40 bg-[#061120] cursor-pointer text-left"
                    >
                      <img
                        src={unit.blueprint.mechaImg}
                        alt={`${unit.code} ${unit.name} 原创机甲设计蓝图`}
                        referrerPolicy="no-referrer"
                        decoding="async"
                        loading="eager"
                        onLoad={() => markImageLoaded(unit.blueprint!.mechaImg)}
                        className={`w-full h-full object-cover object-top transition-all duration-300 group-hover:scale-105 ${
                          loadedImages[unit.blueprint.mechaImg] ? 'opacity-100' : 'opacity-0'
                        }`}
                      />
                      {!loadedImages[unit.blueprint.mechaImg] && (
                        <div className="absolute inset-0 flex items-center justify-center bg-[#061120] text-[11px] font-mono text-cyan-300/75">
                          BLUEPRINT LOADING...
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#040c18]/90 via-transparent to-transparent" />
                      <div className="absolute top-2 left-2 px-2 py-0.5 bg-cyan-500/20 border border-cyan-400/60 text-[10px] font-mono text-cyan-200 tracking-wider">
                        ORIGINAL BLUEPRINT
                      </div>
                      <div className="absolute bottom-2 inset-x-2 flex items-center justify-between text-[11px]">
                        <span className="text-cyan-200 font-semibold">查看双形态蓝图{unit.id === 'exoskeleton-ex09' && ' · 3D 实装'}</span>
                        <span className="text-slate-300 font-mono">放大 ↗</span>
                      </div>
                    </button>
                  ) : (
                    <svg viewBox="-112 -33 224 66" className="w-full h-16 mb-3" aria-hidden="true">
                      <defs>
                        <pattern id={unit.id} width="12" height="12" patternUnits="userSpaceOnUse">
                          <path d="M12 0H0V12" fill="none" stroke="#77b9ee36" strokeWidth=".5" />
                        </pattern>
                      </defs>
                      <rect x="-112" y="-33" width="224" height="66" fill={`url(#${unit.id})`} />
                      {[1, -1].map((side) => (
                        <g
                          key={side}
                          transform={`scale(${side},1)`}
                          fill="#244863"
                          stroke="#9ed4fc"
                          strokeWidth=".85"
                        >
                          <path
                            d={
                              {
                                balanced: 'M5 -4L48 10L48 16L18 12L8 17Z',
                                exo_delta: 'M5 -10L56 10L50 20L24 9L14 19L7 14Z',
                                swept: 'M4 -12L39 21L36 26L12 12L6 15Z',
                                fortress: 'M5 -9L32 -3L33 14L25 20L9 16Z',
                                solaris: 'M4 -6L48 -14L34 1L10 6L43 18L30 21L7 14Z',
                                sniper: 'M6 -3L63 6L62 11L14 8L7 13Z',
                              }[unit.wingStyle]
                            }
                          />
                          <path d="M0 -28L8 -3L8 19L3 23L0 17" fill="#436480" />
                          <path d="M11 -12V19H15V-6Z" fill="#122c44" />
                          <path
                            d="M3 23H8L5 31Z"
                            fill={`#${unit.glowColor.toString(16).padStart(6, '0')}`}
                            stroke="none"
                          />
                        </g>
                      ))}
                    </svg>
                  )}
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-base font-bold text-white">
                      {unit.code} {unit.name}
                    </h3>
                    <span className="text-xs font-mono tabular-nums font-semibold text-amber-300 whitespace-nowrap">
                      {unit.cost === 0 ? (unit.blueprint ? '原创试驾免费' : '初始免费') : `${unit.cost} 积分`}
                    </span>
                  </div>
                  <div className="text-xs text-sky-300 mt-0.5">
                    {unit.role} · 装甲 {unit.maxHp} / 护盾 {unit.maxShield}
                  </div>
                  <div className="mt-2 px-2.5 py-1.5 bg-[#061022] border-l-2 border-cyan-400 text-[11px] text-cyan-200">
                    武装：{unit.loadoutLabel}
                  </div>
                  <div
                    className="mt-1.5 px-2.5 py-1.5 bg-[#061022] border-l-2 text-[11px]"
                    style={{ borderColor: unit.skill.accentCss }}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span style={{ color: unit.skill.accentCss }}>
                        [F] {unit.skill.name} · {unit.skill.tag}
                      </span>
                      <span className="text-slate-400 font-mono whitespace-nowrap">
                        需 {unit.skill.killsRequired} 击杀
                      </span>
                    </div>
                    <p className="text-slate-300 leading-relaxed mt-0.5">{unit.skill.description}</p>
                  </div>

                  <div className="mt-3 space-y-1.5 text-[11px] font-mono tabular-nums">
                    {(
                      [
                        ['移速', unit.ratings.speed, 'bg-cyan-400'],
                        ['攻击力', unit.ratings.attack, 'bg-rose-400'],
                        ['准度', unit.ratings.accuracy, 'bg-sky-400'],
                        ['防御', unit.ratings.defense, 'bg-emerald-400'],
                        ['攻速', unit.ratings.fireRate, 'bg-amber-400'],
                      ] as const
                    ).map(([label, val, barColor]) => (
                      <div key={label} className="flex items-center gap-2">
                        <span className="w-11 text-slate-400 shrink-0">{label}</span>
                        <div className="flex-1 h-1.5 bg-slate-900 overflow-hidden">
                          <div className={`h-full ${barColor}`} style={{ width: `${val}%` }} />
                        </div>
                        <span className="w-7 text-right text-slate-200">{val}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={equipped || !hud.inFriendlyBase || (!owned && !canAfford)}
                  onClick={() => onBuyOrEquip(unit.id)}
                  className={`w-full py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                    equipped
                      ? 'bg-sky-500/20 border border-sky-400/60 text-sky-200 cursor-default'
                      : !hud.inFriendlyBase
                        ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        : owned
                          ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer'
                          : canAfford
                            ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {equipped
                    ? '当前驾驶'
                    : !hud.inFriendlyBase
                      ? '需返回出生点机库'
                      : owned
                        ? '切换驾驶此机体'
                        : canAfford
                          ? `消耗 ${unit.cost} 积分购置并换装`
                          : `积分不足 (差 ${unit.cost - hud.credits})`}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {blueprintUnit?.blueprint && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/88 p-4"
          onClick={() => setBlueprintUnit(null)}
        >
          <div
            className="w-full max-w-5xl max-h-[90vh] overflow-y-auto bg-[#071224] border border-cyan-400/60 p-4 md:p-6 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="text-[10px] font-mono tracking-[0.24em] text-cyan-300">
                  STARLIGHT GUARD // ORIGINAL MECHA BLUEPRINT
                </div>
                <h3 className="text-lg font-bold text-white mt-0.5">
                  {blueprintUnit.code} {blueprintUnit.name} · {showModel ? '双形态实装模型' : '双形态原创设计蓝图'}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 max-sm:[&>button]:px-2">
                {blueprintUnit.id === 'exoskeleton-ex09' && (
                  <button
                    type="button"
                    aria-pressed={showModel}
                    onClick={() => setShowModel(!showModel)}
                    className="px-3 py-1.5 text-xs font-bold border border-cyan-300/60 text-cyan-200 bg-cyan-950 hover:bg-cyan-900 cursor-pointer"
                  >
                    {showModel ? '返回 2D 蓝图' : '查看 3D 实装'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBlueprintTab('mecha')}
                  className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                    blueprintTab === 'mecha'
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-cyan-400'
                  }`}
                >
                  战甲形态
                </button>
                <button
                  type="button"
                  onClick={() => setBlueprintTab('ship')}
                  className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                    blueprintTab === 'ship'
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-cyan-400'
                  }`}
                >
                  战舰形态
                </button>
                <button
                  type="button"
                  onClick={() => setBlueprintUnit(null)}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white cursor-pointer"
                >
                  关闭 ×
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-8 relative min-h-[360px] lg:min-h-[520px] bg-[#040a14] border border-slate-800 flex items-center justify-center overflow-hidden">
                {showModel && blueprintUnit.id === 'exoskeleton-ex09' ? (
                  <ExoPreview unit={blueprintUnit} form={blueprintTab} />
                ) : (
                  <>
                    {!(
                      blueprintTab === 'mecha'
                        ? loadedImages[blueprintUnit.blueprint.mechaImg]
                        : loadedImages[blueprintUnit.blueprint.shipImg]
                    ) && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#040a14] text-xs font-mono text-cyan-300/80">
                        <span>正在加载高清蓝图...</span>
                        <div className="w-36 h-1 bg-slate-800 overflow-hidden">
                          <div className="h-full w-1/2 bg-cyan-400" />
                        </div>
                      </div>
                    )}
                    <img
                      src={blueprintUnit.blueprint.mechaImg}
                      alt={`${blueprintUnit.code} ${blueprintUnit.name} 战甲形态`}
                      referrerPolicy="no-referrer"
                      decoding="async"
                      loading="eager"
                      onLoad={() => markImageLoaded(blueprintUnit.blueprint!.mechaImg)}
                      className={`w-full max-h-[62vh] object-contain transition-opacity duration-200 ${
                        blueprintTab === 'mecha'
                          ? loadedImages[blueprintUnit.blueprint.mechaImg]
                            ? 'opacity-100 relative'
                            : 'opacity-0 relative'
                          : 'hidden'
                      }`}
                    />
                    <img
                      src={blueprintUnit.blueprint.shipImg}
                      alt={`${blueprintUnit.code} ${blueprintUnit.name} 战舰形态`}
                      referrerPolicy="no-referrer"
                      decoding="async"
                      loading="eager"
                      onLoad={() => markImageLoaded(blueprintUnit.blueprint!.shipImg)}
                      className={`w-full max-h-[62vh] object-contain transition-opacity duration-200 ${
                        blueprintTab === 'ship'
                          ? loadedImages[blueprintUnit.blueprint.shipImg]
                            ? 'opacity-100 relative'
                            : 'opacity-0 relative'
                          : 'hidden'
                      }`}
                    />
                  </>
                )}
              </div>
              <div className="lg:col-span-4 flex flex-col gap-3">
                <div className="bg-[#051020] border border-slate-800 p-3">
                  <div className="text-xs font-bold text-cyan-300 mb-1.5">结构设计解析</div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {blueprintUnit.blueprint.summary}
                  </p>
                </div>
                <div className="bg-[#051020] border border-slate-800 p-3">
                  <div className="text-xs font-bold text-cyan-300 mb-2">核心机械特征</div>
                  <div className="flex flex-wrap gap-1.5">
                    {blueprintUnit.blueprint.designTags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-1 bg-cyan-950/70 border border-cyan-500/40 text-[11px] text-cyan-200"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="bg-[#051020] border border-slate-800 p-3 text-xs text-slate-300 space-y-1">
                  <div>
                    <span className="text-slate-400">主武装：</span>
                    <span className="text-white">{blueprintUnit.loadoutLabel}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">专属技能：</span>
                    <span style={{ color: blueprintUnit.skill.accentCss }}>
                      {blueprintUnit.skill.name}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">机身参数：</span>
                    <span className="font-mono text-sky-200">
                      HP {blueprintUnit.maxHp} / SHD {blueprintUnit.maxShield} / SPD {blueprintUnit.boostSpeed}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={hud.chassisId === blueprintUnit.id || !hud.inFriendlyBase}
                  onClick={() => {
                    onBuyOrEquip(blueprintUnit.id);
                    setBlueprintUnit(null);
                  }}
                  className={`w-full py-2.5 text-xs font-bold ${
                    hud.chassisId === blueprintUnit.id
                      ? 'bg-sky-500/20 border border-sky-400/60 text-sky-200 cursor-default'
                      : hud.inFriendlyBase
                        ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {hud.chassisId === blueprintUnit.id
                    ? '当前正在驾驶 EX-09 苍骸猎手'
                    : hud.inFriendlyBase
                      ? '立即切换驾驶 EX-09 苍骸猎手'
                      : '返回母舰机库后即可切换驾驶'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
