import { UnitPreview } from './UnitPreview';
import React, { useState } from 'react';
import { STARLIGHT_UNITS, type StarlightHudSnapshot, type UnitChassisId, type UnitSpecDef } from '../starlightTypes';
import { STARLIGHT_WEAPONS, REWARDS, STARLIGHT_MECHA_MODULES, type MechaModuleId } from '../../../shared/starlightProtocol';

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

  function equipButton(unit: UnitSpecDef) {
    const owned = hud.ownedUnits.includes(unit.id);
    const equipped = hud.chassisId === unit.id;
    const canAfford = hud.credits >= unit.cost;
    return (
      <button
        type="button"
        disabled={equipped || !hud.inFriendlyBase || (!owned && !canAfford)}
        onClick={() => {
          onBuyOrEquip(unit.id);
          setBlueprintUnit(null);
        }}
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
          ? `当前驾驶 ${unit.code} ${unit.name}`
          : !hud.inFriendlyBase
            ? '需返回出生点机库'
            : owned
              ? `切换驾驶 ${unit.code}`
              : canAfford
                ? `消耗 ${unit.cost} 积分购置并换装 ${unit.code}`
                : `积分不足 (差 ${unit.cost - hud.credits})`}
      </button>
    );
  }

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
              每局首选免费 · 新购机体本局可反复换装 · 小兵 +{REWARDS.trooper} · AI 机甲 +{REWARDS.scout}/{REWARDS.mech} · 驾驶员 +{REWARDS.pilot} · 护航 +{REWARDS.escort} · 截击 +{REWARDS.intercept}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-[11px] text-slate-400">当前可用积分</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-300">{hud.credits}</div>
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
              你当前位于轨道空域（距离{hud.playerTeam === 'blue' ? '蓝方' : '红方'}出生点机库 {hud.distToFriendlyBase}
              m），需返回母舰机库空域才能更换机体或模组。
            </span>
            <button
              type="button"
              onClick={onWarpToBase}
              className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer whitespace-nowrap"
            >
              G 直接返航（空载）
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
          <div className="px-4 py-2 bg-sky-950/80 border border-sky-400/70 text-xs text-sky-200">{shopToast}</div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {STARLIGHT_UNITS.map((unit) => {
            const gun = STARLIGHT_WEAPONS[unit.id];
            const concept = unit.id === 'exoskeleton-ex09';
            const equipped = hud.chassisId === unit.id;
            return (
              <div
                key={unit.id}
                className={`p-4 border flex flex-col justify-between gap-4 ${
                  equipped ? 'bg-[#0b1d38] border-sky-400' : 'bg-[#09182e] border-cyan-500/60'
                }`}
              >
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowModel(!concept);
                      setBlueprintTab('mecha');
                      setBlueprintUnit(unit);
                    }}
                    className="group relative w-full h-48 mb-3 overflow-hidden border border-cyan-400/40 bg-[#061120] cursor-pointer text-left"
                  >
                    <img
                      src={unit.blueprint.mechaImg}
                      alt={`${unit.code} ${unit.name} 战甲预览`}
                      referrerPolicy="no-referrer"
                      decoding="async"
                      loading="eager"
                      onLoad={() => markImageLoaded(unit.blueprint.mechaImg)}
                      className={`w-full h-full ${concept ? 'object-cover object-top' : 'object-contain bg-[#202c36]'} transition-all duration-300 group-hover:scale-105 ${
                        loadedImages[unit.blueprint.mechaImg] ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                    {!loadedImages[unit.blueprint.mechaImg] && (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#061120] text-[11px] font-mono text-cyan-300/75">
                        LOADING…
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#040c18]/90 via-transparent to-transparent" />
                    <div className="absolute top-2 left-2 px-2 py-0.5 bg-cyan-500/20 border border-cyan-400/60 text-[10px] font-mono text-cyan-200 tracking-wider">
                      {concept ? 'ORIGINAL BLUEPRINT' : unit.code}
                    </div>
                    <div className="absolute bottom-2 inset-x-2 flex items-center justify-between text-[11px]">
                      <span className="text-cyan-200 font-semibold">
                        {concept ? '查看双形态蓝图' : '查看双形态'} · 3D 实装
                      </span>
                      <span className="text-slate-300 font-mono">放大 ↗</span>
                    </div>
                  </button>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-base font-bold text-white">
                      {unit.code} {unit.name}
                    </h3>
                    <span className="text-xs font-mono tabular-nums font-semibold text-amber-300 whitespace-nowrap">
                      {hud.ownedUnits.includes(unit.id) ? '本局已拥有' : unit.cost === 0 ? '免费' : `${unit.cost} 积分`}
                    </span>
                  </div>
                  <div className="text-xs text-sky-300 mt-0.5">
                    {unit.role} · 装甲 {unit.maxHp} / 基础盾 {unit.maxShield} / 动力 {unit.energyCapacity}
                  </div>
                  <div className="mt-2 px-2.5 py-1.5 bg-[#061022] border-l-2 border-cyan-400 text-[11px] text-cyan-200">
                    <b>{gun.label}　{gun.maxRange} m · 基础伤害 {gun.damage} · 间隔 {unit.id === 'zephyr-rx07' ? '0.30–0.52' : gun.fireIntervalSec} s</b>
                    <div>{unit.loadoutLabel}</div>
                    <div>容量 {gun.ammoCapacity} · 装填 {gun.reloadSec} s · 单次热量 {gun.heatPerShot}</div>
                    <p className="text-slate-200 leading-relaxed mt-1">{unit.description}</p>
                  </div>
                  <div
                    className="mt-1.5 px-2.5 py-1.5 bg-[#061022] border-l-2 text-[11px]"
                    style={{ borderColor: unit.skill.accentCss }}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span style={{ color: unit.skill.accentCss }}>
                        [F] {unit.skill.name} · {unit.skill.tag}
                      </span>
                      <span className="text-slate-400 font-mono whitespace-nowrap">充能 100%</span>
                    </div>
                    <p className="text-slate-300 leading-relaxed mt-0.5">{unit.skill.description}</p>
                  </div>

                  <div className="mt-3 space-y-1.5 text-[11px] font-mono tabular-nums">
                    {(
                      [
                        ['加力', unit.boostSpeed, 65, 'm/s', 'bg-cyan-400'],
                        ['单击', gun.damage, 100, '', 'bg-rose-400'],
                        ['射程', gun.maxRange, 650, 'm', 'bg-sky-400'],
                        ['减伤', Math.round(unit.defenseRating * 100), 20, '%', 'bg-emerald-400'],
                        ['动力', unit.energyCapacity, 160, '', 'bg-amber-400'],
                      ] as const
                    ).map(([label, val, scale, suffix, barColor]) => (
                      <div key={label} className="flex items-center gap-2">
                        <span className="w-11 text-slate-400 shrink-0">{label}</span>
                        <div className="flex-1 h-1.5 bg-slate-900 overflow-hidden">
                          <div className={`h-full ${barColor}`} style={{ width: `${Math.min(100, 100 * val / scale)}%` }} />
                        </div>
                        <span className="w-14 text-right text-slate-200">{val}{suffix}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {equipButton(unit)}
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
                  STARLIGHT GUARD // CHASSIS PREVIEW
                </div>
                <h3 className="text-lg font-bold text-white mt-0.5">
                  {blueprintUnit.code} {blueprintUnit.name} ·{' '}
                  {showModel
                    ? '双形态实装模型'
                    : blueprintUnit.id === 'exoskeleton-ex09'
                      ? '双形态原创设计蓝图'
                      : '双形态实渲图'}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 max-sm:[&>button]:px-2">
                <button
                  type="button"
                  aria-pressed={showModel}
                  onClick={() => setShowModel(!showModel)}
                  className="px-3 py-1.5 text-xs font-bold border border-cyan-300/60 text-cyan-200 bg-cyan-950 hover:bg-cyan-900 cursor-pointer"
                >
                  {showModel
                    ? blueprintUnit.id === 'exoskeleton-ex09'
                      ? '返回 2D 蓝图'
                      : '查看实渲图'
                    : '查看 3D 实装'}
                </button>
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
                {showModel ? (
                  <UnitPreview unit={blueprintUnit} form={blueprintTab} />
                ) : (
                  <>
                    {!(blueprintTab === 'mecha'
                      ? loadedImages[blueprintUnit.blueprint.mechaImg]
                      : loadedImages[blueprintUnit.blueprint.shipImg]) && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#040a14] text-xs font-mono text-cyan-300/80">
                        <span>正在加载机体图…</span>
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
                      onLoad={() => markImageLoaded(blueprintUnit.blueprint.mechaImg)}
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
                      onLoad={() => markImageLoaded(blueprintUnit.blueprint.shipImg)}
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
                  <div className="text-xs font-bold text-cyan-300 mb-1.5">{blueprintUnit.role}</div>
                  <p className="text-xs text-slate-100 mb-2 leading-relaxed">{blueprintUnit.description}</p>
                  <p className="text-xs text-slate-300 leading-relaxed">{blueprintUnit.blueprint.summary}</p>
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
                    <span style={{ color: blueprintUnit.skill.accentCss }}>{blueprintUnit.skill.name}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">机身参数：</span>
                    <span className="font-mono text-sky-200">
                      HP {blueprintUnit.maxHp} / SHD {blueprintUnit.maxShield} / SPD {blueprintUnit.boostSpeed}
                    </span>
                  </div>
                </div>
                {equipButton(blueprintUnit)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
