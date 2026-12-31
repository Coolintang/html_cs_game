import React from 'react';
import { getUnitSpec, type TeamId, type UnitChassisId } from '../starlightTypes';
import {
  STARLIGHT_WEAPONS, STARLIGHT_MECHA_MODULES,
  type AiDifficulty,
  type MechaModuleId,
  type QualityTier,
  type StarlightRoomSummary,
} from '../../../shared/starlightProtocol';
import {
  STARLIGHT_COSMETICS,
  xpForLevel,
  type StarlightPlayerProfile,
} from '../../../shared/starlightProgression';

const AI_DIFF_OPTIONS: Array<{ id: AiDifficulty; label: string; desc: string }> = [
  { id: 'normal', label: '普通 Normal', desc: '均衡反应与命中，适合初战上手' },
  { id: 'elite', label: '精英 Elite', desc: '更快战术协同、护航集火与侧翼规避' },
  { id: 'ace', label: '王牌 Ace', desc: '高精度预判与编队联动，无透视无作弊' },
];

export interface SetupLobbyOverlayProps {
  profile: StarlightPlayerProfile;
  profileOpen: boolean;
  onToggleProfile: () => void;
  onEquipCosmetic: (updated: StarlightPlayerProfile) => void;
  callsign: string;
  onCallsignChange: (val: string) => void;
  roomId: string;
  onRoomIdChange: (val: string) => void;
  activeRooms: StarlightRoomSummary[];
  joinError?: string;
  initialUnit: UnitChassisId;
  onUnit: (id: UnitChassisId) => void;
  selectedTeam: TeamId;
  onSelectTeam: (team: TeamId) => void;
  selectedAiDifficulty: AiDifficulty;
  onSelectAiDifficulty: (diff: AiDifficulty) => void;
  selectedModule: MechaModuleId;
  onSelectModule: (mod: MechaModuleId) => void;
  selectedQuality: QualityTier;
  onSelectQuality: (q: QualityTier) => void;
  onDeploy: () => void;
  onExitToPlatform: () => void;
}

export const SetupLobbyOverlay: React.FC<SetupLobbyOverlayProps> = ({
  profile,
  profileOpen,
  onToggleProfile,
  onEquipCosmetic,
  callsign,
  onCallsignChange,
  roomId,
  onRoomIdChange,
  activeRooms,
  joinError, initialUnit, onUnit,
  selectedTeam,
  onSelectTeam,
  selectedAiDifficulty,
  onSelectAiDifficulty,
  selectedModule,
  onSelectModule,
  selectedQuality,
  onSelectQuality,
  onDeploy,
  onExitToPlatform,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#020612]/74 p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-[#061022]/96 border border-slate-700/80 p-5 md:p-6 flex flex-col gap-4 shadow-[0_28px_80px_rgba(2,6,18,0.85)] my-auto">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <div className="text-[11px] font-mono tracking-[0.22em] text-sky-300/90">
              STARLIGHT GUARD · 远航战线 / 5 V 5
            </div>
            <h1 className="mt-0.5 text-2xl font-bold tracking-wider text-white">星空守卫</h1>
            <p className="mt-1 text-xs text-slate-400">
              Lv.{profile.level}{' '}
              {STARLIGHT_COSMETICS.find((c) => c.id === profile.equippedTitle)?.name ?? '轨道新锐'} · 经验{' '}
              {profile.xp}/{xpForLevel(profile.level + 1)} · 生涯 {profile.wins}胜/{profile.matchesPlayed}场 ·
              最高分 {profile.bestMatchScore}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleProfile}
              className={`px-3 py-1.5 border text-xs cursor-pointer whitespace-nowrap ${
                profileOpen
                  ? 'border-sky-400 bg-sky-950/70 text-sky-200'
                  : 'border-slate-700 hover:border-slate-500 bg-slate-900/80 text-slate-300'
              }`}
            >
              {profileOpen ? '返回战备配置' : '生涯档案与涂装'}
            </button>
            <button
              type="button"
              onClick={onExitToPlatform}
              className="px-3 py-1.5 border border-slate-700 hover:border-slate-500 bg-slate-900/80 text-xs text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
            >
              返回平台
            </button>
          </div>
        </div>

        {profileOpen ? (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center font-mono tabular-nums">
              <div className="bg-[#040c1b] border border-slate-800 p-2.5">
                <div className="text-[10px] text-slate-400">胜率</div>
                <div className="text-lg font-bold text-sky-300">
                  {profile.matchesPlayed > 0
                    ? `${Math.round((profile.wins / profile.matchesPlayed) * 100)}%`
                    : '--'}
                </div>
              </div>
              <div className="bg-[#040c1b] border border-slate-800 p-2.5">
                <div className="text-[10px] text-slate-400">累计入库能源</div>
                <div className="text-lg font-bold text-amber-300">
                  {Math.round(profile.totalEnergyDelivered)}
                </div>
              </div>
              <div className="bg-[#040c1b] border border-slate-800 p-2.5">
                <div className="text-[10px] text-slate-400">累计占点 / 战术任务</div>
                <div className="text-lg font-bold text-emerald-300">
                  {profile.totalCaptures} / {profile.totalMissionsCompleted}
                </div>
              </div>
              <div className="bg-[#040c1b] border border-slate-800 p-2.5">
                <div className="text-[10px] text-slate-400">护航 / 拦截运输艇</div>
                <div className="text-lg font-bold text-cyan-300">
                  {profile.totalEscorts} / {profile.totalInterceptions}
                </div>
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">
                等级解锁外观与称号（零数值付费 · 仅视觉个性化）
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                {STARLIGHT_COSMETICS.map((item) => {
                  const unlocked = profile.level >= item.unlockLevel;
                  const equipped =
                    (item.category === 'title' && profile.equippedTitle === item.id) ||
                    (item.category === 'chassis_skin' && profile.equippedSkin === item.id) ||
                    (item.category === 'thruster_fx' && profile.equippedThruster === item.id) ||
                    (item.category === 'weapon_fx' && profile.equippedWeaponFx === item.id);
                  const catLabel: Record<typeof item.category, string> = {
                    chassis_skin: '机体涂装',
                    thruster_fx: '推进尾流',
                    weapon_fx: '光束特效',
                    transform_fx: '变形特效',
                    title: '机师称号',
                  };
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        const updated: StarlightPlayerProfile = { ...profile };
                        if (item.category === 'title') updated.equippedTitle = item.id;
                        else if (item.category === 'chassis_skin') updated.equippedSkin = item.id;
                        else if (item.category === 'thruster_fx') updated.equippedThruster = item.id;
                        else if (item.category === 'weapon_fx') updated.equippedWeaponFx = item.id;
                        onEquipCosmetic(updated);
                      }}
                      className={`p-2.5 border text-left text-xs ${
                        equipped
                          ? 'border-sky-400 bg-sky-950/60 text-white'
                          : unlocked
                            ? 'border-slate-700 bg-[#071225] text-slate-200 hover:border-slate-500 cursor-pointer'
                            : 'border-slate-800 bg-[#040a16] text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{item.name}</span>
                        <span className="font-mono text-[10px]">
                          {equipped ? '已装备' : unlocked ? '点击装备' : `Lv.${item.unlockLevel} 解锁`}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {catLabel[item.category]} · 纯外观展示
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="sg-callsign-input" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  驾驶员代号
                </label>
                <input
                  id="sg-callsign-input"
                  type="text"
                  maxLength={16}
                  value={callsign}
                  onChange={(e) => onCallsignChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onDeploy();
                  }}
                  placeholder="输入你的驾驶员代号..."
                  className="w-full px-3 py-2 bg-[#030a18] border border-slate-700 focus:border-sky-400 focus:outline-none text-sm text-white placeholder:text-slate-500 select-text"
                />
              </div>
              <div>
                <label htmlFor="sg-room-input" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  联机战区房间号（每方最多 5 人 + 6 架 AI 机甲 + 16 名驻防小兵）
                </label>
                <input
                  id="sg-room-input"
                  type="text"
                  maxLength={24}
                  value={roomId}
                  onChange={(e) => onRoomIdChange(e.target.value)}
                  placeholder="starlight-alpha"
                  className="w-full px-3 py-2 bg-[#030a18] border border-slate-700 focus:border-sky-400 focus:outline-none text-sm font-mono text-sky-200 placeholder:text-slate-500 select-text"
                />
              </div>
            </div>

            {activeRooms.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeRooms.map((r) => (
                  <button
                    key={r.roomId}
                    type="button"
                    onClick={() => onRoomIdChange(r.roomId)}
                    className={`px-2.5 py-1 border text-xs font-mono cursor-pointer ${
                      roomId === r.roomId
                        ? 'border-sky-400 bg-sky-950/60 text-sky-200'
                        : 'border-slate-700 bg-[#040c1c] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {r.roomId} · {r.players}人 · 蓝{r.blueEnergy}/红{r.redEnergy}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onSelectTeam('blue')}
                className={`p-3.5 text-left border transition-colors cursor-pointer ${
                  selectedTeam === 'blue'
                    ? 'bg-[#0a213d] border-sky-400 text-white'
                    : 'bg-[#081326] border-slate-700/80 hover:border-slate-500 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-sky-300">蓝方 · 星穹守卫</span>
                  <span className="text-[11px] font-mono text-sky-200/80">
                    {selectedTeam === 'blue' ? '已选择' : '南翼母舰'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  护送己方运输艇入库或拦截猩红航线，率先达成 2400 能源入库获胜。
                </p>
              </button>

              <button
                type="button"
                onClick={() => onSelectTeam('red')}
                className={`p-3.5 text-left border transition-colors cursor-pointer ${
                  selectedTeam === 'red'
                    ? 'bg-[#2a0c19] border-rose-400 text-white'
                    : 'bg-[#081326] border-slate-700/80 hover:border-slate-500 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-rose-300">红方 · 猩红舰队</span>
                  <span className="text-[11px] font-mono text-rose-200/80">
                    {selectedTeam === 'red' ? '已选择' : '北翼母舰'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  抢占浮空工业设施并夺取星域动态事件资源，掌控航道主动权。
                </p>
              </button>
            </div>

            <label className="flex flex-wrap items-center gap-2 border-l-2 border-cyan-400 bg-sky-950/40 px-3 py-2 text-xs text-sky-100">
              出击机甲
              <select value={initialUnit} className="bg-slate-950 text-cyan-200 border border-sky-700 px-2 py-2"
                onChange={e => onUnit(e.target.value as UnitChassisId)}>
                <option value="zephyr-rx07">近战 · RX-07 双刃 / 战甲只近斩</option>
                <option value="exoskeleton-ex09">远程 · EX-09 卡宾 / 中距离截击</option>
                <option value="solaris-omega">远程 · Ω 重炮 / 击破运输线</option>
                <option value="titan-tn99">防御 · TN-99 盾域 / 保护编队</option>
                <option value="aegis-mk1">救援 · MK-I 中继 / 随队修复</option>
                <option value="valkyrie-vx42">侦察 · VX-42 敌航线 / J 虫洞</option>
              </select>
              <span>首台免费 · G 返航 · J 增援</span>
              <span className="w-full text-cyan-200">
                {STARLIGHT_WEAPONS[initialUnit].label}　{STARLIGHT_WEAPONS[initialUnit].maxRange} m · 基础伤害 {STARLIGHT_WEAPONS[initialUnit].damage}
               　· 装甲 {getUnitSpec(initialUnit).maxHp} · 基础盾 {getUnitSpec(initialUnit).maxShield} · 动力 {getUnitSpec(initialUnit).energyCapacity}
              </span>
              <span className="w-full">{getUnitSpec(initialUnit).loadoutLabel}</span>
              <span className="w-full text-amber-200">拾取货箱会公开位置并锁定跃迁。飞回母港或己方安全站，停留 2 秒交付。</span>
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-[#040b18] border border-slate-800 p-3">
                <div className="text-[11px] font-semibold text-slate-300 mb-2">
                  服务器战术 AI 难度（公平算法 · 无作弊）
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {AI_DIFF_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectAiDifficulty(opt.id)}
                      title={opt.desc}
                      className={`px-2 py-1.5 border text-xs cursor-pointer ${
                        selectedAiDifficulty === opt.id
                          ? 'border-sky-400 bg-sky-900/60 text-white font-bold'
                          : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:border-slate-500'
                      }`}
                    >
                      {opt.label.split(' ')[0]}
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 text-[10px] text-slate-400">
                  {AI_DIFF_OPTIONS.find((o) => o.id === selectedAiDifficulty)?.desc}
                </div>
              </div>

              <div className="bg-[#040b18] border border-slate-800 p-3">
                <div className="text-[11px] font-semibold text-slate-300 mb-2">
                  机甲战术模组（有增益有取舍 · 公平竞技）
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.values(STARLIGHT_MECHA_MODULES).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectModule(m.id)}
                      className={`px-2 py-1 border text-[11px] cursor-pointer ${
                        selectedModule === m.id
                          ? 'border-amber-400 bg-amber-950/50 text-amber-200 font-bold'
                          : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:border-slate-500'
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 text-[10px] text-slate-400">
                  <span className="text-emerald-300">+{STARLIGHT_MECHA_MODULES[selectedModule].benefit}</span>
                  {' · '}
                  <span className="text-rose-300">-{STARLIGHT_MECHA_MODULES[selectedModule].tradeoff}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#040b18] border border-slate-800/90 px-4 py-2.5 text-[11px] text-slate-300">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">画质</span>
                {(['low', 'medium', 'high'] as QualityTier[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onSelectQuality(q)}
                    className={`px-2 py-1 border text-xs cursor-pointer ${
                      selectedQuality === q
                        ? 'border-sky-400 bg-sky-900/60 text-sky-100 font-bold'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {q === 'low' ? '低' : q === 'medium' ? '中' : '高'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onDeploy}
                className={`w-full sm:w-auto px-8 py-2 text-sm font-bold text-slate-950 cursor-pointer transition-colors whitespace-nowrap ${
                  selectedTeam === 'blue'
                    ? 'bg-sky-400 hover:bg-sky-300'
                    : 'bg-rose-400 hover:bg-rose-300'
                }`}
              >
                {joinError && <span role="alert" className="block bg-rose-950 p-2 text-rose-100">{joinError}</span>}
                进入战区 · {selectedTeam === 'blue' ? '蓝方出击' : '红方出击'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
