import React from 'react';
import { formatClock } from '../FlightHud';
import type { StarlightHudSnapshot } from '../starlightTypes';
import type { MatchRewardSummary } from '../../../shared/starlightProgression';

export interface PostMatchOverlayProps {
  hud: StarlightHudSnapshot;
  lastReward: MatchRewardSummary | null;
  onRematch: () => void;
  onReturnToSetup: () => void;
  onExitToPlatform: () => void;
}

export const PostMatchOverlay: React.FC<PostMatchOverlayProps> = ({
  hud,
  lastReward,
  onRematch,
  onReturnToSetup,
  onExitToPlatform,
}) => {
  const sortedContributions = [...hud.playersContribution].sort((a, b) => {
    const scoreA =
      a.stats.energyDelivered * 1.4 +
      a.stats.captures * 110 +
      a.stats.escortSec * 5 +
      a.stats.repairs * 0.8 +
      a.stats.interceptions * 140 +
      a.stats.cratesRecovered * 90 +
      a.stats.kills * 75;
    const scoreB =
      b.stats.energyDelivered * 1.4 +
      b.stats.captures * 110 +
      b.stats.escortSec * 5 +
      b.stats.repairs * 0.8 +
      b.stats.interceptions * 140 +
      b.stats.cratesRecovered * 90 +
      b.stats.kills * 75;
    return scoreB - scoreA;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/88 p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-[#071124] border border-slate-700 p-6 md:p-7 flex flex-col gap-5">
        <div className="text-center">
          <div
            className={`text-xs font-semibold tracking-widest ${
              hud.phase === 'defeat' ? 'text-rose-400' : 'text-sky-300'
            }`}
          >
            {hud.winReason === 'energy_target'
              ? `资源入库达成 ${hud.targetEnergy} 战略目标`
              : '战局时间结束 · 按阵营入库总能源裁定'}
          </div>
          <h2 className="mt-1.5 text-3xl font-bold text-white">
            {hud.phase === 'victory' ? '星空防线告捷' : hud.phase === 'draw' ? '双方能源持平 · 平局' : '轨道防线失利'}
          </h2>
          <div className="mt-1 text-xs text-slate-400">
            驾驶员：{hud.playerName} · {hud.playerTeam === 'blue' ? '蓝方 · 星穹守卫' : '红方 · 猩红舰队'} ·
            房间 {hud.roomId} · 用时 {formatClock(hud.elapsedSec)}
          </div>
        </div>

        {lastReward && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-950/45 border border-sky-500/50 px-4 py-2.5 text-xs">
            <div>
              <span className="font-bold text-amber-300">+{lastReward.xpEarned} XP</span>
              <span className="text-slate-300 ml-2">
                当前等级 Lv.{lastReward.newLevel} {lastReward.leveledUp ? '（军衔晋升！）' : ''}
              </span>
            </div>
            {lastReward.newlyUnlocked.length > 0 && (
              <span className="text-emerald-300 font-semibold">
                新解锁：{lastReward.newlyUnlocked.join('、')}
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 border-y border-slate-800 py-4 text-center font-mono tabular-nums">
          <div className="bg-[#071930] border border-sky-500/40 py-3 px-4">
            <div className="text-xs text-sky-300">蓝方入库能源</div>
            <div className="mt-1 text-2xl font-bold text-white">
              {hud.blueEnergy} <span className="text-xs text-slate-400">/ {hud.targetEnergy}</span>
            </div>
            <div className="text-[11px] text-sky-200/80 mt-0.5">
              运输艇送达 {hud.blueShuttlesDelivered} 班
            </div>
          </div>
          <div className="bg-[#230916] border border-rose-500/40 py-3 px-4">
            <div className="text-xs text-rose-300">红方入库能源</div>
            <div className="mt-1 text-2xl font-bold text-white">
              {hud.redEnergy} <span className="text-xs text-slate-400">/ {hud.targetEnergy}</span>
            </div>
            <div className="text-[11px] text-rose-200/80 mt-0.5">
              运输艇送达 {hud.redShuttlesDelivered} 班
            </div>
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-300 mb-2">多维战场贡献榜</div>
          <div className="overflow-x-auto border border-slate-800 bg-[#040c1a]">
            <table className="w-full text-left text-xs font-mono tabular-nums">
              <thead className="bg-[#081529] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 px-3">驾驶员</th>
                  <th className="py-2 px-2">阵营</th>
                  <th className="py-2 px-2 text-right">运输能源</th>
                  <th className="py-2 px-2 text-right">占点</th>
                  <th className="py-2 px-2 text-right">护航(s)</th>
                  <th className="py-2 px-2 text-right">维修量</th>
                  <th className="py-2 px-2 text-right">拦截/货箱</th>
                  <th className="py-2 px-3 text-right">击毁</th>
                </tr>
              </thead>
              <tbody>
                {sortedContributions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-3 px-3 text-center text-slate-400">
                      本局积分 {hud.totalScore} · 驻防小兵 {hud.trooperKills} · AI 机甲 {hud.aceKills} · 占点{' '}
                      {hud.captures}
                    </td>
                  </tr>
                ) : (
                  sortedContributions.map((p) => (
                    <tr
                      key={p.id}
                      className={`border-b border-slate-800/60 ${
                        p.id === hud.localPlayerId ? 'bg-sky-950/35 text-white' : 'text-slate-300'
                      }`}
                    >
                      <td className="py-2 px-3 font-sans font-semibold">
                        {p.name}
                        {p.id === hud.localPlayerId ? ' (你)' : ''}
                      </td>
                      <td className={`py-2 px-2 ${p.team === 'blue' ? 'text-sky-300' : 'text-rose-300'}`}>
                        {p.team === 'blue' ? '蓝方' : '红方'}
                      </td>
                      <td className="py-2 px-2 text-right text-amber-300">
                        {Math.round(p.stats.energyDelivered)}
                      </td>
                      <td className="py-2 px-2 text-right">{p.stats.captures}</td>
                      <td className="py-2 px-2 text-right">{Math.round(p.stats.escortSec)}</td>
                      <td className="py-2 px-2 text-right text-emerald-300">
                        {Math.round(p.stats.repairs)}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {p.stats.interceptions}/{p.stats.cratesRecovered}
                      </td>
                      <td className="py-2 px-3 text-right">{p.stats.kills}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 tabular-nums">
          <span>
            个人积分 {hud.totalScore}（历史最高 {hud.bestScore}） · 驻防小兵 {hud.trooperKills} · AI 机甲{' '}
            {hud.aceKills} · 玩家 {hud.totalKills - hud.trooperKills - hud.aceKills} · 阵亡 {hud.deaths}
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onRematch}
              className="px-5 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              再战一局
            </button>
            <button
              type="button"
              onClick={onReturnToSetup}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              切换战区/阵营
            </button>
            <button
              type="button"
              onClick={onExitToPlatform}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
            >
              返回平台
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
