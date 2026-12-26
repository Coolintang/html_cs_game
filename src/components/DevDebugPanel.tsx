import type { DebugRenderToggles, PerformanceSnapshot } from '../game/rendering/types';

interface DevDebugPanelProps {
  snapshot: PerformanceSnapshot | null;
  toggles: DebugRenderToggles;
  onToggle: (patch: Partial<DebugRenderToggles>) => void;
  onOpenGraphics: () => void;
  onClose: () => void;
}

const TOGGLE_ITEMS: Array<{ key: keyof DebugRenderToggles; label: string }> = [
  { key: 'shadows', label: '阴影' },
  { key: 'postProcessing', label: '后处理' },
  { key: 'vegetation', label: '植被' },
  { key: 'water', label: '海面' },
  { key: 'particles', label: '粒子' },
  { key: 'reflections', label: '反射' },
  { key: 'volumetricRays', label: '体积光' },
];

export function DevDebugPanel({
  snapshot,
  toggles,
  onToggle,
  onOpenGraphics,
  onClose,
}: DevDebugPanelProps) {
  if (!snapshot) return null;

  return (
    <aside
      className="pointer-events-auto fixed right-3 top-14 z-50 w-[296px] rounded-[10px] border border-[#83ebc1]/45 bg-[#05151f]/95 p-3 font-mono text-[11px] text-[#d9f3ea] shadow-2xl select-none"
      aria-label="开发者性能调试面板 (F8)"
    >
      <div className="flex items-center justify-between border-b border-[#83ebc1]/20 pb-1.5">
        <span className="font-bold tracking-wider text-[#83ebc1]">
          SALTLINE PERF · F8
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenGraphics}
            className="rounded border border-[#ffcf6b]/45 bg-[#123344] px-1.5 py-0.5 text-[10px] font-bold text-[#ffcf6b] hover:bg-[#19465c] cursor-pointer"
          >
            画质
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-white/20 px-1.5 py-0.5 text-[10px] text-[#9ebfb8] hover:text-white cursor-pointer"
          >
            ×
          </button>
        </div>
      </div>

      {/* Frame Timing */}
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums">
        <div className="flex justify-between">
          <span className="text-[#88ada8]">FPS</span>
          <span
            className={
              snapshot.fps >= 55
                ? 'font-bold text-[#83ebc1]'
                : snapshot.fps >= 35
                  ? 'font-bold text-[#ffcf6b]'
                  : 'font-bold text-[#ff7659]'
            }
          >
            {snapshot.fps}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">1% Low</span>
          <span>{snapshot.low1PercentFps}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">Avg Frame</span>
          <span>{snapshot.avgFrameMs.toFixed(1)} ms</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">P95 Frame</span>
          <span>{snapshot.p95FrameMs.toFixed(1)} ms</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">CPU Tick</span>
          <span>{snapshot.cpuFrameMs.toFixed(1)} ms</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">GPU Time</span>
          <span>
            {snapshot.gpuFrameMs !== null ? `${snapshot.gpuFrameMs.toFixed(1)} ms` : 'N/A'}
          </span>
        </div>
      </div>

      {/* Geometry & Memory */}
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-[#83ebc1]/15 pt-2 tabular-nums">
        <div className="flex justify-between">
          <span className="text-[#88ada8]">Draw Calls</span>
          <span className="font-semibold text-[#fff7dd]">{snapshot.drawCalls}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">Triangles</span>
          <span>{(snapshot.triangles / 1000).toFixed(1)}k</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">Geo / Tex</span>
          <span>
            {snapshot.geometries} / {snapshot.textures}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">估算显存</span>
          <span>~{snapshot.estimatedVramMb} MB</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">Particles</span>
          <span>{snapshot.activeParticles}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">Lights</span>
          <span>{snapshot.activeLights}</span>
        </div>
      </div>

      {/* Resolution, Tier & Network */}
      <div className="mt-2 space-y-0.5 border-t border-[#83ebc1]/15 pt-2 text-[10px] tabular-nums">
        <div className="flex justify-between">
          <span className="text-[#88ada8]">实际渲染</span>
          <span className="font-semibold text-[#ffcf6b]">
            {snapshot.actualWidth}×{snapshot.actualHeight} ({Math.round(snapshot.effectiveScale * 100)}%)
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">画质档位</span>
          <span>{snapshot.tierLabel}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#88ada8]">网络同步</span>
          <span>
            {snapshot.netPingMs}ms · Rx {snapshot.netRxHz}Hz / Tx {snapshot.netTxHz}Hz
          </span>
        </div>
        <div className="truncate text-[#789b96]" title={snapshot.gpuName}>
          {snapshot.gpuName}
        </div>
      </div>

      {/* Live Isolation Switches */}
      <div className="mt-2 border-t border-[#83ebc1]/15 pt-2">
        <div className="mb-1.5 text-[10px] font-bold text-[#83ebc1]">
          子系统实时隔离开关 (点击测帧率差)
        </div>
        <div className="grid grid-cols-4 gap-1">
          {TOGGLE_ITEMS.map((item) => {
            const on = toggles[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onToggle({ [item.key]: !on })}
                className={`rounded border px-1.5 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                  on
                    ? 'border-[#83ebc1]/55 bg-[#0f3e45] text-[#c7fae5]'
                    : 'border-[#ff7659]/50 bg-[#3a1614] text-[#ffb4a2]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
