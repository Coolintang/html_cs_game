import { useState } from 'react';
import {
  QUALITY_TIER_LABELS,
  RESOLUTION_MODE_LABELS,
} from '../game/rendering/QualityManager';
import type {
  AntiAliasingMode,
  BenchmarkResult,
  GraphicsSettings,
  QualityTier,
  ResolutionMode,
  ShadowMapQuality,
  TextureQuality,
} from '../game/rendering/types';

interface GraphicsSettingsModalProps {
  settings: GraphicsSettings;
  benchmark: BenchmarkResult | null;
  liveFps: number;
  actualResolutionLabel: string;
  debugPanelOpen: boolean;
  onApplyPreset: (tier: QualityTier) => void;
  onUpdateSettings: (patch: Partial<GraphicsSettings>) => void;
  onReset: () => void;
  onRunBenchmark: () => void;
  onToggleDebugPanel: () => void;
  onClose: () => void;
}

const PRESET_ORDER: QualityTier[] = [
  'auto',
  'potato',
  'low',
  'medium',
  'high',
  'ultra',
  'cinematic',
  'custom',
];

const PRESET_SUBTITLES: Record<QualityTier, string> = {
  auto: '按 GPU 基准自动推荐',
  potato: '极限流畅 · 最低负载',
  low: '720p · 轻量光影',
  medium: '1080p · 标准 PBR',
  high: '1440p · SSAO + 光束',
  ultra: '真 4K · 极清阴影',
  cinematic: '4K 电影级全特效',
  custom: '手动自定义配置',
};

const RESOLUTION_OPTIONS: ResolutionMode[] = ['native', '720p', '1080p', '1440p', '2160p'];
const FPS_CAP_OPTIONS: Array<{ val: GraphicsSettings['fpsCap']; label: string }> = [
  { val: 0, label: '无限制' },
  { val: 30, label: '30' },
  { val: 60, label: '60' },
  { val: 90, label: '90' },
  { val: 120, label: '120' },
  { val: 144, label: '144' },
];
const SHADOW_RES_OPTIONS: Array<{ val: ShadowMapQuality; label: string }> = [
  { val: 0, label: '关闭' },
  { val: 512, label: '512' },
  { val: 1024, label: '1024' },
  { val: 2048, label: '2048' },
  { val: 4096, label: '4096' },
];
const TEXTURE_RES_OPTIONS: Array<{ val: TextureQuality; label: string }> = [
  { val: 512, label: '512' },
  { val: 1024, label: '1024' },
  { val: 2048, label: '2048' },
  { val: 4096, label: '4096' },
];

function SegmentedRow<T extends string | number>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: T;
  options: Array<{ val: T; label: string }>;
  onChange: (val: T) => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2 border-b border-[#ffdfa9]/12 last:border-b-0">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[#eef6ef]">{label}</div>
        {hint && <div className="text-[11px] text-[#8db0ad]">{hint}</div>}
      </div>
      <div className="flex flex-wrap items-center gap-1 rounded-[7px] border border-[#ffdfa9]/22 bg-[#061822] p-0.5 shrink-0">
        {options.map((opt) => {
          const active = opt.val === value;
          return (
            <button
              key={String(opt.val)}
              type="button"
              onClick={() => onChange(opt.val)}
              className={`rounded-[5px] px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#ffcf6b] text-[#142c33]'
                  : 'text-[#c2dbd4] hover:bg-white/8 hover:text-[#fff7dd]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-[#ffdfa9]/12 last:border-b-0">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[#eef6ef]">{label}</div>
        {hint && <div className="text-[11px] text-[#8db0ad]">{hint}</div>}
      </div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
          checked
            ? 'border-[#ffcf6b] bg-[#ffcf6b]/85'
            : 'border-[#ffdfa9]/30 bg-[#061822]'
        }`}
        aria-pressed={checked}
      >
        <span
          className={`block h-4 w-4 rounded-full transition-transform ${
            checked ? 'translate-x-5 bg-[#142c33]' : 'translate-x-1 bg-[#8db0ad]'
          }`}
        />
      </button>
    </div>
  );
}

export function GraphicsSettingsModal({
  settings,
  benchmark,
  liveFps,
  actualResolutionLabel,
  debugPanelOpen,
  onApplyPreset,
  onUpdateSettings,
  onReset,
  onRunBenchmark,
  onToggleDebugPanel,
  onClose,
}: GraphicsSettingsModalProps) {
  const [tab, setTab] = useState<'basic' | 'advanced'>('basic');
  const [runningBench, setRunningBench] = useState(false);

  const handleBenchmarkClick = () => {
    setRunningBench(true);
    window.setTimeout(() => {
      onRunBenchmark();
      setRunningBench(false);
    }, 24);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#03131d]/82 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="图形与画质设置"
    >
      <div className="flex max-h-[90vh] w-full max-w-[780px] flex-col overflow-hidden rounded-[12px] border border-[#ffdfa9]/35 bg-[#09202d] text-[#eef6ef] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ffdfa9]/20 bg-[#061822] px-4 py-3">
          <div>
            <h2 className="text-base font-extrabold tracking-wide text-[#fff7dd]">
              图形与画质设置 · SALTLINE 渲染管线
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-[#9ec4be]">
              <span>实际渲染：{actualResolutionLabel}</span>
              <span>实时帧率：{liveFps} FPS</span>
              {benchmark && (
                <span className="truncate max-w-[280px]" title={benchmark.gpuName}>
                  GPU：{benchmark.gpuName}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleDebugPanel}
              className={`rounded-[6px] border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                debugPanelOpen
                  ? 'border-[#83ebc1] bg-[#0f3f45] text-[#c7fae5]'
                  : 'border-[#ffdfa9]/30 bg-[#0d2a39] text-[#d8e6dc] hover:border-[#ffcf6b]'
              }`}
            >
              F8 性能面板 {debugPanelOpen ? '已开' : '已关'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-[6px] border border-[#ffdfa9]/35 bg-[#123344] px-3 py-1.5 text-xs font-bold text-[#fff7dd] hover:border-[#ffcf6b] cursor-pointer"
            >
              关闭
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center justify-between border-b border-[#ffdfa9]/18 bg-[#071b27] px-4 pt-2">
          <div className="flex gap-1.5">
            {(
              [
                { id: 'basic', label: '基础画质与分辨率' },
                { id: 'advanced', label: '高级光影与后处理' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-t-[7px] border-x border-t px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  tab === t.id
                    ? 'border-[#ffdfa9]/30 bg-[#09202d] text-[#ffcf6b]'
                    : 'border-transparent bg-transparent text-[#8db0ad] hover:text-[#eef6ef]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="pb-1.5 text-[11px] text-[#8db0ad]">所有修改实时生效并自动保存</div>
        </div>

        {/* Scrollable Body */}
        <div className="ios-scroll flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
          {tab === 'basic' ? (
            <>
              {/* 8-Tier Preset Grid */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#ffcf6b]">
                    画质预设等级
                  </span>
                  {benchmark && (
                    <span className="font-mono text-[11px] text-[#83ebc1]">
                      基准评分 {benchmark.score} · 推荐：{QUALITY_TIER_LABELS[benchmark.recommendedTier]}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PRESET_ORDER.map((tier) => {
                    const active = settings.preset === tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => onApplyPreset(tier)}
                        className={`rounded-[8px] border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#ffcf6b] bg-[#ffcf6b]/18 text-[#fff7dd]'
                            : 'border-[#ffdfa9]/22 bg-[#061822]/90 text-[#c9dfd7] hover:border-[#ffdfa9]/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold">{QUALITY_TIER_LABELS[tier]}</span>
                          {active && (
                            <span className="text-[10px] font-bold text-[#ffcf6b]">当前</span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#8db0ad] leading-snug">
                          {PRESET_SUBTITLES[tier]}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Resolution, Scale, FOV, Dynamic Resolution */}
              <div className="rounded-[9px] border border-[#ffdfa9]/20 bg-[#061822]/65 px-3.5 py-1.5">
                <SegmentedRow
                  label="目标渲染分辨率"
                  hint="按当前屏幕比例保持长宽比不变；4K 模式以真实 3840×2160 基准渲染"
                  value={settings.resolutionMode}
                  options={RESOLUTION_OPTIONS.map((r) => ({
                    val: r,
                    label: RESOLUTION_MODE_LABELS[r],
                  }))}
                  onChange={(v) => onUpdateSettings({ resolutionMode: v })}
                />

                <div className="py-2.5 border-b border-[#ffdfa9]/12">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#eef6ef]">渲染比例 (Render Scale)</span>
                    <span className="font-mono font-bold text-[#ffcf6b]">
                      {Math.round(settings.renderScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={150}
                    step={5}
                    value={Math.round(settings.renderScale * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ renderScale: Number(e.target.value) / 100 })
                    }
                    className="mt-1.5 w-full accent-[#ffcf6b] cursor-pointer"
                  />
                </div>

                <div className="py-2.5 border-b border-[#ffdfa9]/12">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#eef6ef]">第一人称视野 (FOV)</span>
                    <span className="font-mono font-bold text-[#ffcf6b]">{settings.fov}°</span>
                  </div>
                  <input
                    type="range"
                    min={65}
                    max={105}
                    step={1}
                    value={settings.fov}
                    onChange={(e) => onUpdateSettings({ fov: Number(e.target.value) })}
                    className="mt-1.5 w-full accent-[#ffcf6b] cursor-pointer"
                  />
                </div>

                <SegmentedRow
                  label="帧率上限 (FPS Cap)"
                  value={settings.fpsCap}
                  options={FPS_CAP_OPTIONS}
                  onChange={(v) => onUpdateSettings({ fpsCap: v })}
                />

                <ToggleRow
                  label="动态分辨率缩放"
                  hint="帧率低于目标值时自动微调缩放并带滞回保护，避免频繁抖动"
                  checked={settings.dynamicResolution}
                  onChange={(v) => onUpdateSettings({ dynamicResolution: v })}
                />

                {settings.dynamicResolution && (
                  <SegmentedRow
                    label="动态分辨率目标帧率"
                    value={settings.targetFps}
                    options={[
                      { val: 30, label: '30 FPS' },
                      { val: 60, label: '60 FPS' },
                      { val: 90, label: '90 FPS' },
                      { val: 120, label: '120 FPS' },
                    ]}
                    onChange={(v) => onUpdateSettings({ targetFps: v })}
                  />
                )}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              {/* Geometry, Textures & Shadows */}
              <div className="rounded-[9px] border border-[#ffdfa9]/20 bg-[#061822]/65 px-3.5 py-1.5">
                <div className="pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#ffcf6b]">
                  材质 · 几何 · 阴影与光照
                </div>
                <SegmentedRow<TextureQuality>
                  label="纹理过滤与清晰度"
                  hint="控制各向异性过滤与 PBR 法线/粗糙度细节精度"
                  value={settings.textureResolution}
                  options={TEXTURE_RES_OPTIONS}
                  onChange={(v) => onUpdateSettings({ textureResolution: v })}
                />
                <SegmentedRow
                  label="模型与环境道具细节"
                  value={settings.modelDetail}
                  options={[
                    { val: 'low', label: '低' },
                    { val: 'medium', label: '中' },
                    { val: 'high', label: '高' },
                  ]}
                  onChange={(v) => onUpdateSettings({ modelDetail: v })}
                />
                <SegmentedRow
                  label="实时阴影贴图分辨率"
                  hint="玩家焦点纹素对齐投影，消除移动时的阴影闪烁"
                  value={settings.shadowResolution}
                  options={SHADOW_RES_OPTIONS}
                  onChange={(v) => onUpdateSettings({ shadowResolution: v })}
                />
                <SegmentedRow
                  label="阴影覆盖距离"
                  value={settings.shadowDistance <= 75 ? 64 : settings.shadowDistance <= 130 ? 120 : 165}
                  options={[
                    { val: 64, label: '近 (64m)' },
                    { val: 120, label: '中 (120m)' },
                    { val: 165, label: '远 (165m)' },
                  ]}
                  onChange={(v) => onUpdateSettings({ shadowDistance: v })}
                />
                <SegmentedRow
                  label="光照与枪口动态光源"
                  value={settings.lightingQuality}
                  options={[
                    { val: 'low', label: '简化' },
                    { val: 'medium', label: '标准' },
                    { val: 'high', label: '完整 HDR' },
                  ]}
                  onChange={(v) => onUpdateSettings({ lightingQuality: v })}
                />
                <SegmentedRow
                  label="环境反射 (PMREM IBL)"
                  value={settings.reflections}
                  options={[
                    { val: 'off', label: '关闭' },
                    { val: 'low', label: '低' },
                    { val: 'medium', label: '中' },
                    { val: 'high', label: '高' },
                  ]}
                  onChange={(v) => onUpdateSettings({ reflections: v })}
                />
              </div>

              {/* Environment, Water, Foliage, Particles */}
              <div className="rounded-[9px] border border-[#ffdfa9]/20 bg-[#061822]/65 px-3.5 py-1.5">
                <div className="pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#ffcf6b]">
                  自然生态 · 海面 · 粒子与武器
                </div>
                <SegmentedRow
                  label="海面与菲涅尔波浪质量"
                  value={settings.waterQuality}
                  options={[
                    { val: 'low', label: '低' },
                    { val: 'medium', label: '中' },
                    { val: 'high', label: '高' },
                  ]}
                  onChange={(v) => onUpdateSettings({ waterQuality: v })}
                />
                <SegmentedRow
                  label="草地与野花植被密度"
                  value={settings.vegetationDensity}
                  options={[
                    { val: 'off', label: '关闭' },
                    { val: 'low', label: '低' },
                    { val: 'medium', label: '中' },
                    { val: 'high', label: '高' },
                  ]}
                  onChange={(v) => onUpdateSettings({ vegetationDensity: v })}
                />
                <SegmentedRow
                  label="战斗命中粒子与弹壳质量"
                  value={settings.particleQuality}
                  options={[
                    { val: 'low', label: '低' },
                    { val: 'medium', label: '中' },
                    { val: 'high', label: '高' },
                  ]}
                  onChange={(v) => onUpdateSettings({ particleQuality: v })}
                />
                <SegmentedRow
                  label="第一人称武器材质精度"
                  value={settings.weaponQuality}
                  options={[
                    { val: 'low', label: '标准' },
                    { val: 'medium', label: '精细' },
                    { val: 'high', label: 'AAA 级' },
                  ]}
                  onChange={(v) => onUpdateSettings({ weaponQuality: v })}
                />
                <ToggleRow
                  label="环境动态动画"
                  hint="风吹草浪、风车与齿轮旋转、飞艇巡航、灯塔光束与海鸥滑翔"
                  checked={settings.environmentAnimation}
                  onChange={(v) => onUpdateSettings({ environmentAnimation: v })}
                />
              </div>

              {/* Post-Processing */}
              <div className="rounded-[9px] border border-[#ffdfa9]/20 bg-[#061822]/65 px-3.5 py-1.5">
                <div className="pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#ffcf6b]">
                  HDR 后处理与抗锯齿
                </div>
                <ToggleRow
                  label="启用 HDR 后处理管线"
                  hint="开启 ACES 电影色调映射、绘本级色彩分离与防过曝泛光"
                  checked={settings.postProcessing}
                  onChange={(v) => onUpdateSettings({ postProcessing: v })}
                />
                <SegmentedRow<AntiAliasingMode>
                  label="抗锯齿 (Anti-Aliasing)"
                  value={settings.antiAliasing}
                  options={[
                    { val: 'off', label: '关闭' },
                    { val: 'fxaa', label: 'FXAA' },
                    { val: 'smaa', label: 'SMAA' },
                  ]}
                  onChange={(v) => onUpdateSettings({ antiAliasing: v })}
                />
                <SegmentedRow
                  label="深度接触环境遮蔽 (SSAO)"
                  hint="零额外几何绘制成本，强化建筑墙角、箱体与地面接触暗部层次"
                  value={settings.ambientOcclusion}
                  options={[
                    { val: 'off', label: '关闭' },
                    { val: 'low', label: '低' },
                    { val: 'medium', label: '中' },
                    { val: 'high', label: '高' },
                  ]}
                  onChange={(v) => onUpdateSettings({ ambientOcclusion: v })}
                />
                <SegmentedRow
                  label="轻度体积阳光光束 (God Rays)"
                  value={settings.volumetricRays}
                  options={[
                    { val: 'off', label: '关闭' },
                    { val: 'low', label: '柔和' },
                    { val: 'medium', label: '中等' },
                    { val: 'high', label: '增强' },
                  ]}
                  onChange={(v) => onUpdateSettings({ volumetricRays: v })}
                />
                <ToggleRow
                  label="高阈值防过曝泛光 (Bloom)"
                  hint="仅对高亮阳光、灯塔与枪口焰起效，保持瞄准清晰"
                  checked={settings.bloom}
                  onChange={(v) => onUpdateSettings({ bloom: v })}
                />
                <div className="py-2.5 border-b border-[#ffdfa9]/12">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#eef6ef]">对比度自适应锐化 (CAS)</span>
                    <span className="font-mono font-bold text-[#ffcf6b]">
                      {Math.round(settings.sharpening * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(settings.sharpening * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ sharpening: Number(e.target.value) / 100 })
                    }
                    className="mt-1.5 w-full accent-[#ffcf6b] cursor-pointer"
                  />
                </div>
                <ToggleRow
                  label="柔和电影暗角 (Vignette)"
                  checked={settings.vignette}
                  onChange={(v) => onUpdateSettings({ vignette: v })}
                />
                <ToggleRow
                  label="轻微胶片颗粒 (Film Grain)"
                  checked={settings.filmGrain}
                  onChange={(v) => onUpdateSettings({ filmGrain: v })}
                />
                <ToggleRow
                  label="动态模糊 (竞技默认关闭)"
                  hint="FPS 战术对抗建议保持关闭以确保快速拉枪清晰度"
                  checked={settings.motionBlur}
                  onChange={(v) => onUpdateSettings({ motionBlur: v })}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ffdfa9]/20 bg-[#061822] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={runningBench}
              onClick={handleBenchmarkClick}
              className="rounded-[7px] border border-[#83ebc1]/55 bg-[#0d3a40] px-3 py-1.5 text-xs font-bold text-[#c7fae5] hover:border-[#83ebc1] disabled:opacity-50 cursor-pointer"
            >
              {runningBench ? '正在检测 GPU 性能...' : '自动性能检测 (Benchmark)'}
            </button>
            <button
              type="button"
              onClick={onReset}
              className="rounded-[7px] border border-[#ffdfa9]/30 bg-[#0d2a39] px-3 py-1.5 text-xs font-semibold text-[#d8e6dc] hover:border-[#ffcf6b] cursor-pointer"
            >
              恢复默认
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[7px] bg-[#ffcf6b] px-5 py-1.5 text-xs font-extrabold text-[#142c33] hover:bg-[#ffe093] cursor-pointer"
          >
            应用并返回
          </button>
        </div>
      </div>
    </div>
  );
}
