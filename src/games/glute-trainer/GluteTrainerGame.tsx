import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFullscreenHelper } from '../../platform/mobile';
import { TrainerCueAudio } from './audio';
import {
  clampCadenceConfig,
  computeStreakDays,
  estimateSessionDurationSec,
  getLast7DaysSummary,
  getLocalDateKey,
  getPresetById,
  loadTrainerPersistence,
  MEDICAL_GUIDELINES,
  recordCompletedTraining,
  saveTrainerPersistence,
  SPEED_PRESETS,
  TRAINING_PRESETS,
  type CadenceConfig,
  type PresetId,
  type TrainerPersistence,
  type TrainingPhase,
} from './protocols';

interface GluteTrainerGameProps {
  onExitToPlatform: () => void;
}

type SubStage = 'slow' | 'fast';

interface SessionSnapshot {
  phase: TrainingPhase;
  subStage: SubStage;
  isPaused: boolean;
  currentSet: number;
  currentRep: number;
  /** Elapsed time inside current phase (in base seconds for squeeze/relax; wall seconds for prepare/rest) */
  phaseElapsed: number;
  /** Total duration of current phase (in base seconds for squeeze/relax; wall seconds for prepare/rest) */
  phaseDuration: number;
  completedReps: number;
  completedHoldSec: number;
  /** Distinguish short prep between slow & fast stages vs full rest between sets */
  restReason: 'between_sets' | 'to_fast_stage';
}

const INITIAL_SNAPSHOT: SessionSnapshot = {
  phase: 'idle',
  subStage: 'slow',
  isPaused: false,
  currentSet: 1,
  currentRep: 1,
  phaseElapsed: 0,
  phaseDuration: 3,
  completedReps: 0,
  completedHoldSec: 0,
  restReason: 'between_sets',
};

function formatDurationCompact(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins === 0) return `${rem} 秒`;
  return rem === 0 ? `${mins} 分钟` : `${mins} 分 ${rem} 秒`;
}

export function GluteTrainerGame({ onExitToPlatform }: GluteTrainerGameProps) {
  const [persisted, setPersisted] = useState<TrainerPersistence>(() => loadTrainerPersistence());
  const [presetId, setPresetId] = useState<PresetId>(() => persisted.lastPresetId);
  const [config, setConfig] = useState<CadenceConfig>(() =>
    persisted.lastPresetId === 'custom'
      ? { ...persisted.customConfig }
      : { ...getPresetById(persisted.lastPresetId).config },
  );
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(() => persisted.speedMultiplier);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => persisted.soundEnabled);
  const [tickEnabled, setTickEnabled] = useState<boolean>(() => persisted.tickEnabled);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() => persisted.voiceEnabled);
  const [vibrateEnabled, setVibrateEnabled] = useState<boolean>(() => persisted.vibrateEnabled);
  const [showGuide, setShowGuide] = useState<boolean>(true);
  const [session, setSession] = useState<SessionSnapshot>(INITIAL_SNAPSHOT);
  const { isFullscreen, iosHintOpen, setIosHintOpen, toggleFullscreen } = useFullscreenHelper();

  const audioRef = useRef<TrainerCueAudio | null>(null);
  const sessionRef = useRef<SessionSnapshot>(session);
  const configRef = useRef<CadenceConfig>(config);
  const speedRef = useRef<number>(speedMultiplier);
  const audioFlagsRef = useRef({ soundEnabled, tickEnabled, voiceEnabled, vibrateEnabled });
  const lastWholeBeatRef = useRef<number>(-1);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);

  sessionRef.current = session;
  configRef.current = config;
  speedRef.current = speedMultiplier;
  audioFlagsRef.current = { soundEnabled, tickEnabled, voiceEnabled, vibrateEnabled };

  const activePreset = useMemo(() => getPresetById(presetId), [presetId]);

  // Initialize and dispose Web Audio / Speech engine cleanly
  useEffect(() => {
    const audio = new TrainerCueAudio();
    audioRef.current = audio;
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Persist settings & logs to localStorage
  useEffect(() => {
    const next: TrainerPersistence = {
      ...persisted,
      lastPresetId: presetId,
      speedMultiplier,
      soundEnabled,
      tickEnabled,
      voiceEnabled,
      vibrateEnabled,
      customConfig: presetId === 'custom' ? config : persisted.customConfig,
    };
    saveTrainerPersistence(next);
  }, [
    persisted,
    presetId,
    speedMultiplier,
    soundEnabled,
    tickEnabled,
    voiceEnabled,
    vibrateEnabled,
    config,
  ]);

  const stopLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    lastFrameTimeRef.current = null;
  }, []);

  const commitCompletedSession = useCallback((reps: number, holdSec: number) => {
    if (reps <= 0) return;
    setPersisted((prev) => ({
      ...prev,
      logs: recordCompletedTraining(prev.logs, reps, holdSec),
    }));
  }, []);

  const enterNextPhase = useCallback(
    (cur: SessionSnapshot): SessionSnapshot => {
      const cfg = configRef.current;
      const flags = audioFlagsRef.current;
      const audio = audioRef.current;
      lastWholeBeatRef.current = 0;

      if (cur.phase === 'prepare') {
        audio?.playSqueezeCue(flags.soundEnabled, flags.voiceEnabled, flags.vibrateEnabled, false);
        return {
          ...cur,
          phase: 'squeeze',
          subStage: 'slow',
          phaseElapsed: 0,
          phaseDuration: cfg.squeezeSec,
        };
      }

      if (cur.phase === 'squeeze') {
        const isFast = cur.subStage === 'fast';
        const actualHoldAdded = cur.phaseDuration / Math.max(0.5, speedRef.current);
        audio?.playRelaxCue(flags.soundEnabled, flags.voiceEnabled, flags.vibrateEnabled, isFast);
        return {
          ...cur,
          phase: 'relax',
          phaseElapsed: 0,
          phaseDuration: isFast ? cfg.fastFlickSec : cfg.relaxSec,
          completedHoldSec: cur.completedHoldSec + actualHoldAdded,
        };
      }

      if (cur.phase === 'relax') {
        const nextCompletedReps = cur.completedReps + 1;
        const isFast = cur.subStage === 'fast';
        const stageTargetReps = isFast ? cfg.fastFlickReps : cfg.repsPerSet;

        // More reps remaining in current sub-stage
        if (cur.currentRep < stageTargetReps) {
          audio?.playSqueezeCue(flags.soundEnabled, flags.voiceEnabled, flags.vibrateEnabled, isFast);
          return {
            ...cur,
            phase: 'squeeze',
            currentRep: cur.currentRep + 1,
            phaseElapsed: 0,
            phaseDuration: isFast ? cfg.fastFlickSec : cfg.squeezeSec,
            completedReps: nextCompletedReps,
          };
        }

        // Slow stage done -> transition to fast flick stage if enabled
        if (!isFast && cfg.includeFastFlicks && cfg.fastFlickReps > 0) {
          audio?.playRestStart(flags.soundEnabled, false, flags.vibrateEnabled);
          if (flags.voiceEnabled) {
            audio?.speak('准备进入快收快放');
          }
          return {
            ...cur,
            phase: 'rest',
            subStage: 'fast',
            currentRep: 1,
            phaseElapsed: 0,
            phaseDuration: 8,
            completedReps: nextCompletedReps,
            restReason: 'to_fast_stage',
          };
        }

        // Current set finished -> check if more sets remain
        if (cur.currentSet < cfg.totalSets) {
          audio?.playRestStart(flags.soundEnabled, flags.voiceEnabled, flags.vibrateEnabled);
          return {
            ...cur,
            phase: 'rest',
            subStage: 'slow',
            currentSet: cur.currentSet + 1,
            currentRep: 1,
            phaseElapsed: 0,
            phaseDuration: cfg.restBetweenSetsSec,
            completedReps: nextCompletedReps,
            restReason: 'between_sets',
          };
        }

        // All sets complete!
        audio?.playSessionComplete(flags.soundEnabled, flags.voiceEnabled, flags.vibrateEnabled);
        commitCompletedSession(nextCompletedReps, cur.completedHoldSec);
        return {
          ...cur,
          phase: 'complete',
          isPaused: false,
          phaseElapsed: 0,
          phaseDuration: 1,
          completedReps: nextCompletedReps,
        };
      }

      if (cur.phase === 'rest') {
        const isFast = cur.restReason === 'to_fast_stage';
        audio?.playSqueezeCue(flags.soundEnabled, flags.voiceEnabled, flags.vibrateEnabled, isFast);
        return {
          ...cur,
          phase: 'squeeze',
          subStage: isFast ? 'fast' : 'slow',
          currentRep: 1,
          phaseElapsed: 0,
          phaseDuration: isFast ? cfg.fastFlickSec : cfg.squeezeSec,
        };
      }

      return cur;
    },
    [commitCompletedSession],
  );

  // Main high-precision animation loop (supports live tempo/speed changes without jitter)
  const isRunning =
    session.phase !== 'idle' && session.phase !== 'complete' && !session.isPaused;

  useEffect(() => {
    if (!isRunning) {
      stopLoop();
      return;
    }

    const tick = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const rawDt = Math.min(0.12, Math.max(0, (now - lastFrameTimeRef.current) / 1000));
      lastFrameTimeRef.current = now;

      const cur = sessionRef.current;
      if (cur.phase === 'idle' || cur.phase === 'complete' || cur.isPaused) {
        stopLoop();
        return;
      }

      // Apply speed multiplier live to squeeze & relax cadence; keep prepare/rest in real seconds
      const timeScale =
        cur.phase === 'squeeze' || cur.phase === 'relax' ? speedRef.current : 1.0;
      const nextElapsed = cur.phaseElapsed + rawDt * timeScale;

      // Metronome beat ticks on each whole base-second boundary
      const wholeBeat = Math.floor(nextElapsed);
      if (wholeBeat > lastWholeBeatRef.current && nextElapsed < cur.phaseDuration - 0.05) {
        lastWholeBeatRef.current = wholeBeat;
        const flags = audioFlagsRef.current;
        if (cur.phase === 'prepare') {
          audioRef.current?.playPrepareTick(flags.soundEnabled);
        } else if (cur.phase === 'squeeze' || cur.phase === 'relax') {
          audioRef.current?.playBeatTick(flags.soundEnabled, flags.tickEnabled, cur.phase === 'squeeze');
        }
      }

      if (nextElapsed >= cur.phaseDuration) {
        const nextSnap = enterNextPhase(cur);
        sessionRef.current = nextSnap;
        setSession(nextSnap);
        if (nextSnap.phase === 'complete') {
          stopLoop();
          return;
        }
      } else {
        const updated: SessionSnapshot = { ...cur, phaseElapsed: nextElapsed };
        sessionRef.current = updated;
        setSession(updated);
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
    return stopLoop;
  }, [isRunning, enterNextPhase, stopLoop]);

  const handleStartOrTogglePause = useCallback(() => {
    audioRef.current?.unlock();
    setSession((cur) => {
      if (cur.phase === 'idle' || cur.phase === 'complete') {
        lastWholeBeatRef.current = 0;
        audioRef.current?.playPrepareTick(audioFlagsRef.current.soundEnabled);
        return {
          phase: 'prepare',
          subStage: 'slow',
          isPaused: false,
          currentSet: 1,
          currentRep: 1,
          phaseElapsed: 0,
          phaseDuration: 3,
          completedReps: 0,
          completedHoldSec: 0,
          restReason: 'between_sets',
        };
      }
      return { ...cur, isPaused: !cur.isPaused };
    });
  }, []);

  const handleReset = useCallback(() => {
    stopLoop();
    lastWholeBeatRef.current = -1;
    setSession(INITIAL_SNAPSHOT);
  }, [stopLoop]);

  const handleSkipRest = useCallback(() => {
    const cur = sessionRef.current;
    if (cur.phase !== 'rest') return;
    audioRef.current?.unlock();
    const nextSnap = enterNextPhase(cur);
    sessionRef.current = nextSnap;
    setSession(nextSnap);
  }, [enterNextPhase]);

  const handleSelectPreset = useCallback(
    (id: PresetId) => {
      stopLoop();
      lastWholeBeatRef.current = -1;
      setPresetId(id);
      if (id === 'custom') {
        setConfig({ ...persisted.customConfig });
      } else {
        setConfig({ ...getPresetById(id).config });
      }
      setSession(INITIAL_SNAPSHOT);
    },
    [persisted.customConfig, stopLoop],
  );

  const updateCadenceField = useCallback(
    <K extends keyof CadenceConfig>(key: K, value: CadenceConfig[K]) => {
      setPresetId('custom');
      setConfig((prev) => {
        const next = clampCadenceConfig({ ...prev, [key]: value });
        setPersisted((p) => ({ ...p, customConfig: next }));
        return next;
      });
    },
    [],
  );

  // Keyboard shortcuts: Space (start/pause), R (reset), S (skip rest), M (mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleStartOrTogglePause();
      } else if (e.key === 'r' || e.key === 'R') {
        handleReset();
      } else if (e.key === 's' || e.key === 'S') {
        handleSkipRest();
      } else if (e.key === 'm' || e.key === 'M') {
        setSoundEnabled((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStartOrTogglePause, handleReset, handleSkipRest]);

  // Derived visual & timing metrics
  const phaseProgress =
    session.phaseDuration > 0
      ? Math.min(1, Math.max(0, session.phaseElapsed / session.phaseDuration))
      : 0;

  const isScaledPhase = session.phase === 'squeeze' || session.phase === 'relax';
  const remainingRealSec = isScaledPhase
    ? Math.max(0, (session.phaseDuration - session.phaseElapsed) / speedMultiplier)
    : Math.max(0, session.phaseDuration - session.phaseElapsed);

  const effectiveSqueezeSec = config.squeezeSec / speedMultiplier;
  const effectiveRelaxSec = config.relaxSec / speedMultiplier;
  const effectiveCycleSec = effectiveSqueezeSec + effectiveRelaxSec;
  const repsPerMin = effectiveCycleSec > 0 ? 60 / effectiveCycleSec : 0;
  const estimatedTotalSec = estimateSessionDurationSec(config, speedMultiplier);

  const totalRepsPerSet = config.repsPerSet + (config.includeFastFlicks ? config.fastFlickReps : 0);
  const totalSessionReps = totalRepsPerSet * config.totalSets;
  const currentStageTarget = session.subStage === 'fast' ? config.fastFlickReps : config.repsPerSet;

  // Daily stats & 7-day history
  const todayKey = getLocalDateKey();
  const todayLog = persisted.logs.find((l) => l.date === todayKey);
  const streakDays = useMemo(() => computeStreakDays(persisted.logs), [persisted.logs]);
  const last7Days = useMemo(() => getLast7DaysSummary(persisted.logs), [persisted.logs]);
  const max7DayReps = Math.max(30, ...last7Days.map((d) => d.reps));

  // Visual theme tokens for current phase (never color-only: always paired with bold Chinese character + phrase)
  const phaseVisual = (() => {
    switch (session.phase) {
      case 'squeeze':
        return {
          char: '夹',
          label: session.subStage === 'fast' ? '快速夹紧' : '夹紧上提',
          cue: session.subStage === 'fast' ? activePreset.fastSqueezeCue : activePreset.squeezeCue,
          accent: '#f07ca8',
          ringTrack: 'rgba(240, 124, 168, 0.16)',
          coreBg: 'rgba(240, 124, 168, 0.16)',
          coreBorder: 'rgba(240, 124, 168, 0.55)',
          // Gently contract inward & lift upward during squeeze
          coreScale: 0.84 - phaseProgress * 0.08,
          coreLiftY: -6 - phaseProgress * 6,
        };
      case 'relax':
        return {
          char: '松',
          label: session.subStage === 'fast' ? '快速放松' : '彻底放松',
          cue: session.subStage === 'fast' ? activePreset.fastRelaxCue : activePreset.relaxCue,
          accent: '#5fd3bc',
          ringTrack: 'rgba(95, 211, 188, 0.15)',
          coreBg: 'rgba(95, 211, 188, 0.13)',
          coreBorder: 'rgba(95, 211, 188, 0.45)',
          // Gently expand & settle back during full relax
          coreScale: 0.88 + phaseProgress * 0.12,
          coreLiftY: 4 - (1 - phaseProgress) * 4,
        };
      case 'prepare':
        return {
          char: '备',
          label: '调整呼吸准备',
          cue: activePreset.postureHint,
          accent: '#ffcf6b',
          ringTrack: 'rgba(255, 207, 107, 0.16)',
          coreBg: 'rgba(255, 207, 107, 0.12)',
          coreBorder: 'rgba(255, 207, 107, 0.45)',
          coreScale: 0.96,
          coreLiftY: 0,
        };
      case 'rest':
        return {
          char: '休',
          label: session.restReason === 'to_fast_stage' ? '即将进入快收阶段' : '组间放松休息',
          cue:
            session.restReason === 'to_fast_stage'
              ? `深呼吸放松，马上开始 ${config.fastFlickReps} 次 1 秒快收快放`
              : `已完成第 ${session.currentSet - 1} 组，自然呼吸等待第 ${session.currentSet} 组`,
          accent: '#ffcf6b',
          ringTrack: 'rgba(255, 207, 107, 0.16)',
          coreBg: 'rgba(255, 207, 107, 0.1)',
          coreBorder: 'rgba(255, 207, 107, 0.4)',
          coreScale: 1.0,
          coreLiftY: 0,
        };
      case 'complete':
        return {
          char: '完',
          label: '本次训练已完成',
          cue: `共完成 ${session.completedReps} 次夹松 · 累计有效夹紧 ${Math.round(session.completedHoldSec)} 秒`,
          accent: '#7ae8bd',
          ringTrack: 'rgba(122, 232, 189, 0.2)',
          coreBg: 'rgba(122, 232, 189, 0.14)',
          coreBorder: 'rgba(122, 232, 189, 0.5)',
          coreScale: 1.0,
          coreLiftY: 0,
        };
      default:
        return {
          char: '夹 · 松',
          label: '准备就绪',
          cue: `${activePreset.postureHint} · 点击下方开始跟随节拍`,
          accent: '#f07ca8',
          ringTrack: 'rgba(242, 235, 216, 0.12)',
          coreBg: 'rgba(240, 124, 168, 0.08)',
          coreBorder: 'rgba(242, 235, 216, 0.2)',
          coreScale: 0.96,
          coreLiftY: 0,
        };
    }
  })();

  // SVG Ring geometry
  const ringSize = 276;
  const strokeWidth = 10;
  const radius = (ringSize - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    session.phase === 'idle'
      ? circumference * 0.25
      : session.phase === 'complete'
        ? 0
        : circumference * (1 - phaseProgress);

  return (
    <div
      className="ios-scroll w-screen overflow-y-auto overflow-x-hidden bg-[#09131c] text-[#f2ebd8]"
      style={{ height: 'var(--app-h, 100dvh)' }}
    >
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#f2ebd8]/10 bg-[#09131c]/95 backdrop-blur-md safe-top">
        <div className="mx-auto flex h-14 sm:h-16 max-w-6xl items-center justify-between gap-2.5 sm:gap-8 px-3 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onExitToPlatform}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-[#f2ebd8]/18 px-3 text-xs font-semibold text-[#dce6ec] hover:border-[#ffcf6b]/60 hover:text-[#ffcf6b] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span aria-hidden="true">←</span>
              <span>返回大厅</span>
            </button>
            <span className="font-serif-display text-sm sm:text-lg font-black tracking-wide text-[#fff7dd] truncate">
              提臀训练 · 科学节拍引导
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-[#9cb1bf] whitespace-nowrap shrink-0">
            <span>{activePreset.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-[#dce6ec]">{speedMultiplier.toFixed(2)}× 速率</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">预计 {formatDurationCompact(estimatedTotalSec)}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex min-h-[44px] items-center rounded-[8px] border border-[#f2ebd8]/18 bg-[#0f1d2a] px-2.5 text-xs font-semibold text-[#dce6ec] hover:border-[#ffcf6b]/55 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isFullscreen ? '退全屏' : '全屏'}
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                soundEnabled
                  ? 'border-[#5fd3bc]/45 bg-[#102930] text-[#9cf5d2]'
                  : 'border-[#f2ebd8]/18 bg-[#0f1d2a] text-[#9cb1bf]'
              }`}
            >
              <span>{soundEnabled ? '提示音：开' : '提示音：静音'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-8 space-y-8 pb-16 safe-bottom">
        {/* Main 2-Column Workspace: Left 7 cols Focal Rhythm Stage | Right 5 cols Controls & Presets */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Dominant Focal Anchor — Giant Squeeze/Relax Dial + Controls */}
          <section
            aria-label="实时夹松节拍引导"
            className="lg:col-span-7 rounded-[14px] border border-[#f2ebd8]/14 bg-[#0f1d2a] p-5 sm:p-7 flex flex-col justify-between"
          >
            {/* Top Session Progress Metadata (Clean unboxed text, zero pills) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f2ebd8]/10 pb-4 text-xs">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#b5c7d3]">
                <span className="font-semibold text-[#fff7dd]">
                  第 <span className="font-mono-num">{session.currentSet}</span> /{' '}
                  <span className="font-mono-num">{config.totalSets}</span> 组
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  第 <span className="font-mono-num">{session.currentRep}</span> /{' '}
                  <span className="font-mono-num">{currentStageTarget}</span> 次
                </span>
                {config.includeFastFlicks && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={session.subStage === 'fast' ? 'text-[#f07ca8] font-semibold' : ''}>
                      {session.subStage === 'fast' ? '快收阶段（1秒）' : '慢收阶段'}
                    </span>
                  </>
                )}
              </div>

              <div className="font-mono-num text-[#9cb1bf]">
                总进度 {session.completedReps} / {totalSessionReps} 次
              </div>
            </div>

            {/* Central Breathing & Squeeze-Lift Rhythm Dial */}
            <div className="my-6 sm:my-8 flex flex-col items-center">
              <div
                className="relative flex items-center justify-center select-none"
                style={{ width: ringSize, height: ringSize }}
              >
                <svg
                  width={ringSize}
                  height={ringSize}
                  viewBox={`0 0 ${ringSize} ${ringSize}`}
                  className="-rotate-90"
                  aria-hidden="true"
                >
                  {/* Subtle precision dial ticks around circumference */}
                  {Array.from({ length: 24 }).map((_, i) => {
                    const angle = (i / 24) * Math.PI * 2;
                    const r1 = radius + 9;
                    const r2 = i % 6 === 0 ? radius + 3 : radius + 6;
                    const cx = ringSize / 2;
                    const cy = ringSize / 2;
                    return (
                      <line
                        key={i}
                        x1={cx + Math.cos(angle) * r1}
                        y1={cy + Math.sin(angle) * r1}
                        x2={cx + Math.cos(angle) * r2}
                        y2={cy + Math.sin(angle) * r2}
                        stroke="rgba(242, 235, 216, 0.22)"
                        strokeWidth={i % 6 === 0 ? 1.8 : 1}
                      />
                    );
                  })}

                  {/* Background track */}
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={radius}
                    fill="none"
                    stroke={phaseVisual.ringTrack}
                    strokeWidth={strokeWidth}
                  />

                  {/* Active progress arc */}
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={radius}
                    fill="none"
                    stroke={phaseVisual.accent}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                  />
                </svg>

                {/* Inner somatic contraction/relaxation core (compositor-only transform) */}
                <div
                  className="absolute flex flex-col items-center justify-center rounded-full border text-center transition-colors duration-200"
                  style={{
                    width: 204,
                    height: 204,
                    backgroundColor: phaseVisual.coreBg,
                    borderColor: phaseVisual.coreBorder,
                    transform: `translate3d(0, ${phaseVisual.coreLiftY.toFixed(1)}px, 0) scale(${phaseVisual.coreScale.toFixed(3)})`,
                  }}
                >
                  <span
                    className={`font-serif-display font-black leading-none tracking-wider ${
                      session.phase === 'idle' ? 'text-4xl' : 'text-7xl'
                    }`}
                    style={{ color: phaseVisual.accent }}
                  >
                    {phaseVisual.char}
                  </span>

                  <span className="mt-2.5 text-sm font-bold tracking-wide text-[#fff7dd]">
                    {session.isPaused ? '已暂停' : phaseVisual.label}
                  </span>

                  <span className="mt-1.5 font-mono-num text-2xl font-bold text-[#dce6ec]">
                    {session.phase === 'idle'
                      ? `${effectiveSqueezeSec.toFixed(1)}s / ${effectiveRelaxSec.toFixed(1)}s`
                      : session.phase === 'complete'
                        ? '100%'
                        : `${remainingRealSec.toFixed(1)}s`}
                  </span>
                </div>
              </div>

              {/* Explicit Action Cue Banner */}
              <div className="mt-4 max-w-md text-center">
                <p className="text-sm sm:text-base font-semibold text-[#fff7dd] leading-snug">
                  {phaseVisual.cue}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#9cb1bf]">
                  <span>
                    实际节拍：夹 <strong className="font-mono-num text-[#f07ca8]">{effectiveSqueezeSec.toFixed(1)}s</strong>{' '}
                    / 松 <strong className="font-mono-num text-[#5fd3bc]">{effectiveRelaxSec.toFixed(1)}s</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">{repsPerMin.toFixed(1)} 次/分钟</span>
                </div>
              </div>

              {/* Phase Cadence Visual Sequence Indicator (Squeeze vs Relax Ratio Bar) */}
              <div className="mt-5 w-full max-w-md">
                <div className="flex items-center justify-between text-[11px] text-[#9cb1bf] mb-1.5">
                  <span className={session.phase === 'squeeze' ? 'font-bold text-[#f07ca8]' : ''}>
                    夹紧阶段 ({effectiveSqueezeSec.toFixed(1)}s)
                  </span>
                  <span className={session.phase === 'relax' ? 'font-bold text-[#5fd3bc]' : ''}>
                    放松阶段 ({effectiveRelaxSec.toFixed(1)}s)
                  </span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#09131c] border border-[#f2ebd8]/12">
                  <div
                    className="h-full transition-opacity duration-150"
                    style={{
                      width: `${(config.squeezeSec / (config.squeezeSec + config.relaxSec)) * 100}%`,
                      backgroundColor: '#f07ca8',
                      opacity: session.phase === 'squeeze' ? 1 : 0.35,
                    }}
                  />
                  <div
                    className="h-full transition-opacity duration-150"
                    style={{
                      width: `${(config.relaxSec / (config.squeezeSec + config.relaxSec)) * 100}%`,
                      backgroundColor: '#5fd3bc',
                      opacity: session.phase === 'relax' ? 1 : 0.35,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Primary Action Buttons (Thumb-friendly >= 48px height) */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleStartOrTogglePause}
                className="inline-flex min-h-[48px] min-w-[164px] items-center justify-center gap-2 rounded-[10px] border-b-[3px] border-[#b84f77] bg-[#f07ca8] px-6 py-2.5 text-sm font-extrabold text-[#160b12] hover:bg-[#f795ba] active:translate-y-[1px] transition-all cursor-pointer whitespace-nowrap"
              >
                <span>
                  {session.phase === 'idle'
                    ? '开始训练'
                    : session.phase === 'complete'
                      ? '再来一轮'
                      : session.isPaused
                        ? '继续训练'
                        : '暂停节拍'}
                </span>
              </button>

              {session.phase === 'rest' && (
                <button
                  type="button"
                  onClick={handleSkipRest}
                  className="inline-flex min-h-[48px] items-center justify-center rounded-[10px] border border-[#ffcf6b]/55 bg-[#232014] px-5 py-2.5 text-sm font-bold text-[#ffcf6b] hover:bg-[#2f2a18] transition-colors cursor-pointer whitespace-nowrap"
                >
                  跳过休息
                </button>
              )}

              <button
                type="button"
                onClick={handleReset}
                disabled={session.phase === 'idle'}
                className="inline-flex min-h-[48px] items-center justify-center rounded-[10px] border border-[#f2ebd8]/18 bg-[#132433] px-5 py-2.5 text-sm font-semibold text-[#dce6ec] hover:border-[#f2ebd8]/40 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                重置
              </button>
            </div>

            {/* Feedback & Audio Options Strip */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#f2ebd8]/10 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTickEnabled((v) => !v)}
                  className={`min-h-[38px] rounded-[7px] border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    tickEnabled && soundEnabled
                      ? 'border-[#5fd3bc]/45 bg-[#0f2930] text-[#9cf5d2]'
                      : 'border-[#f2ebd8]/14 bg-[#0b1620] text-[#8fa4b3]'
                  }`}
                >
                  每秒节拍声：{tickEnabled ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioRef.current?.unlock();
                    setVoiceEnabled((v) => !v);
                  }}
                  className={`min-h-[38px] rounded-[7px] border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    voiceEnabled
                      ? 'border-[#f07ca8]/45 bg-[#261626] text-[#f9b5cf]'
                      : 'border-[#f2ebd8]/14 bg-[#0b1620] text-[#8fa4b3]'
                  }`}
                >
                  中文语音播报：{voiceEnabled ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={() => setVibrateEnabled((v) => !v)}
                  className={`min-h-[38px] rounded-[7px] border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    vibrateEnabled
                      ? 'border-[#ffcf6b]/45 bg-[#241f14] text-[#ffe19c]'
                      : 'border-[#f2ebd8]/14 bg-[#0b1620] text-[#8fa4b3]'
                  }`}
                >
                  震动反馈：{vibrateEnabled ? '开' : '关'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  audioRef.current?.unlock();
                  audioRef.current?.playSqueezeCue(true, voiceEnabled, vibrateEnabled, false);
                }}
                className="min-h-[38px] rounded-[7px] border border-[#f2ebd8]/14 px-3 text-xs font-medium text-[#b5c7d3] hover:border-[#f07ca8]/50 hover:text-[#f07ca8] transition-colors cursor-pointer whitespace-nowrap"
              >
                试听「夹」音
              </button>
            </div>
          </section>

          {/* RIGHT: Evidence-Based Presets + Speed & Cadence Tuner + Daily Check-in */}
          <aside className="lg:col-span-5 space-y-5">
            {/* 1. Clinical Protocol Presets */}
            <section className="rounded-[14px] border border-[#f2ebd8]/14 bg-[#0f1d2a] p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-serif-display text-base font-black text-[#fff7dd]">
                  权威训练方案
                </h2>
                <span className="text-[11px] text-[#9cb1bf]">NHS · Mayo Clinic</span>
              </div>

              <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                {TRAINING_PRESETS.map((preset) => {
                  const active = preset.id === presetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`min-h-[44px] rounded-[8px] border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer text-center whitespace-nowrap ${
                        active
                          ? 'border-[#f07ca8] bg-[#f07ca8]/18 text-[#ffd6e6]'
                          : 'border-[#f2ebd8]/14 bg-[#0b1620] text-[#b5c7d3] hover:border-[#f2ebd8]/32 hover:text-[#fff7dd]'
                      }`}
                    >
                      {preset.shortName}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3.5 border-t border-[#f2ebd8]/10 pt-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9cb1bf]">
                  <span className="font-semibold text-[#ffcf6b]">{activePreset.sourceLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activePreset.levelLabel}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#c6d4de]">
                  {activePreset.summary}
                </p>
              </div>
            </section>

            {/* 2. Speed Multiplier & Cadence Controls */}
            <section className="rounded-[14px] border border-[#f2ebd8]/14 bg-[#0f1d2a] p-5 space-y-5">
              {/* Live Speed / Tempo Multiplier */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="speed-slider" className="text-sm font-bold text-[#fff7dd]">
                    训练速率倍率
                  </label>
                  <span className="font-mono-num text-sm font-bold text-[#f07ca8]">
                    {speedMultiplier.toFixed(2)}×
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#9cb1bf]">
                  支持训练中实时调速：低于 1.0× 更慢更稳，高于 1.0× 节奏更紧凑
                </p>

                <input
                  id="speed-slider"
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={speedMultiplier}
                  onChange={(e) => setSpeedMultiplier(parseFloat(e.target.value))}
                  className="mt-3 w-full accent-[#f07ca8] cursor-pointer"
                />

                <div className="mt-2.5 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {SPEED_PRESETS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeedMultiplier(sp)}
                      className={`min-h-[44px] rounded-[6px] border font-mono-num text-xs font-semibold transition-colors cursor-pointer ${
                        Math.abs(speedMultiplier - sp) < 0.01
                          ? 'border-[#f07ca8] bg-[#f07ca8]/20 text-[#ffd6e6]'
                          : 'border-[#f2ebd8]/12 bg-[#0b1620] text-[#9cb1bf] hover:text-[#fff7dd]'
                      }`}
                    >
                      {sp}×
                    </button>
                  ))}
                </div>
              </div>

              {/* Fine-Grained Cadence Sliders & Steppers */}
              <div className="border-t border-[#f2ebd8]/10 pt-4 space-y-3.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-bold text-[#fff7dd]">节拍时长与组数</span>
                  <span className="font-mono-num text-[11px] text-[#9cb1bf]">
                    预计 {formatDurationCompact(estimatedTotalSec)}
                  </span>
                </div>

                {/* Squeeze Duration */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-[#f07ca8] font-semibold">夹紧保持时长</span>
                    <span className="font-mono-num text-[#fff7dd]">
                      {config.squeezeSec} 秒
                      {speedMultiplier !== 1 && (
                        <span className="text-[#9cb1bf]">（实 {effectiveSqueezeSec.toFixed(1)}s）</span>
                      )}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="夹紧保持时长"
                    min={1}
                    max={15}
                    step={1}
                    value={config.squeezeSec}
                    onChange={(e) => updateCadenceField('squeezeSec', parseInt(e.target.value, 10))}
                    className="w-full accent-[#f07ca8] cursor-pointer"
                  />
                </div>

                {/* Relax Duration */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-[#5fd3bc] font-semibold">彻底放松时长</span>
                    <span className="font-mono-num text-[#fff7dd]">
                      {config.relaxSec} 秒
                      {speedMultiplier !== 1 && (
                        <span className="text-[#9cb1bf]">（实 {effectiveRelaxSec.toFixed(1)}s）</span>
                      )}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="彻底放松时长"
                    min={1}
                    max={15}
                    step={1}
                    value={config.relaxSec}
                    onChange={(e) => updateCadenceField('relaxSec', parseInt(e.target.value, 10))}
                    className="w-full accent-[#5fd3bc] cursor-pointer"
                  />
                </div>

                {/* Numeric Steppers for Reps, Sets, Rest */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {(
                    [
                      {
                        label: '每组次数',
                        value: config.repsPerSet,
                        unit: '次',
                        onDec: () => updateCadenceField('repsPerSet', config.repsPerSet - 1),
                        onInc: () => updateCadenceField('repsPerSet', config.repsPerSet + 1),
                      },
                      {
                        label: '训练组数',
                        value: config.totalSets,
                        unit: '组',
                        onDec: () => updateCadenceField('totalSets', config.totalSets - 1),
                        onInc: () => updateCadenceField('totalSets', config.totalSets + 1),
                      },
                      {
                        label: '组间休息',
                        value: config.restBetweenSetsSec,
                        unit: '秒',
                        onDec: () =>
                          updateCadenceField('restBetweenSetsSec', config.restBetweenSetsSec - 5),
                        onInc: () =>
                          updateCadenceField('restBetweenSetsSec', config.restBetweenSetsSec + 5),
                      },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.label}
                      className="rounded-[9px] border border-[#f2ebd8]/12 bg-[#0b1620] p-2.5 text-center"
                    >
                      <div className="text-[11px] text-[#9cb1bf]">{item.label}</div>
                      <div className="mt-1.5 flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={item.onDec}
                          aria-label={`减少${item.label}`}
                          className="h-10 w-10 rounded-[6px] border border-[#f2ebd8]/16 text-sm font-bold text-[#dce6ec] hover:border-[#ffcf6b]/60 hover:text-[#ffcf6b] cursor-pointer shrink-0"
                        >
                          −
                        </button>
                        <span className="font-mono-num text-xs font-bold text-[#fff7dd]">
                          {item.value}
                          {item.unit}
                        </span>
                        <button
                          type="button"
                          onClick={item.onInc}
                          aria-label={`增加${item.label}`}
                          className="h-10 w-10 rounded-[6px] border border-[#f2ebd8]/16 text-sm font-bold text-[#dce6ec] hover:border-[#ffcf6b]/60 hover:text-[#ffcf6b] cursor-pointer shrink-0"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Toggle for NHS Fast-Flick Follow-up */}
                <button
                  type="button"
                  onClick={() => updateCadenceField('includeFastFlicks', !config.includeFastFlicks)}
                  className={`flex w-full min-h-[44px] items-center justify-between gap-3 rounded-[9px] border px-3.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                    config.includeFastFlicks
                      ? 'border-[#f07ca8]/50 bg-[#241524] text-[#ffd6e6]'
                      : 'border-[#f2ebd8]/12 bg-[#0b1620] text-[#b5c7d3]'
                  }`}
                >
                  <div>
                    <div className="font-semibold">每组衔接快收快放（1秒夹 / 1秒松）</div>
                    <div className="text-[11px] opacity-80">
                      NHS 推荐慢肌耐力 + 快肌反应复合训练（每组 +{config.fastFlickReps} 次）
                    </div>
                  </div>
                  <span className="font-mono-num font-bold shrink-0">
                    {config.includeFastFlicks ? '已开启' : '未开启'}
                  </span>
                </button>
              </div>
            </section>

            {/* 3. Local Check-In & 7-Day Progress */}
            <section className="rounded-[14px] border border-[#f2ebd8]/14 bg-[#0f1d2a] p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="font-serif-display text-base font-black text-[#fff7dd]">
                  本地打卡记录
                </h2>
                <span className="text-[11px] text-[#9cb1bf]">自动保存在当前设备</span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-3 border-b border-[#f2ebd8]/10 pb-4">
                <div>
                  <div className="text-[11px] text-[#9cb1bf]">今日完成</div>
                  <div className="mt-0.5 font-mono-num text-xl font-bold text-[#fff7dd]">
                    {todayLog?.totalReps ?? 0}
                    <span className="ml-0.5 text-xs font-normal text-[#9cb1bf]">次</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#9cb1bf]">今日有效夹紧</div>
                  <div className="mt-0.5 font-mono-num text-xl font-bold text-[#f07ca8]">
                    {todayLog?.totalHoldSec ?? 0}
                    <span className="ml-0.5 text-xs font-normal text-[#9cb1bf]">秒</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#9cb1bf]">连续坚持</div>
                  <div className="mt-0.5 font-mono-num text-xl font-bold text-[#5fd3bc]">
                    {streakDays}
                    <span className="ml-0.5 text-xs font-normal text-[#9cb1bf]">天</span>
                  </div>
                </div>
              </div>

              {/* 7-day minimal bar chart */}
              <div className="mt-4 grid grid-cols-7 gap-2 items-end h-20">
                {last7Days.map((day) => {
                  const pct = day.reps > 0 ? Math.max(16, Math.round((day.reps / max7DayReps) * 100)) : 6;
                  return (
                    <div key={day.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                      <div className="w-full flex-1 flex items-end justify-center">
                        <div
                          className="w-4 sm:w-5 rounded-t-[4px] transition-all"
                          style={{
                            height: `${pct}%`,
                            backgroundColor:
                              day.reps > 0
                                ? day.isToday
                                  ? '#f07ca8'
                                  : '#5fd3bc'
                                : 'rgba(242, 235, 216, 0.12)',
                          }}
                          title={`${day.date}：${day.reps} 次（${day.sessions} 轮）`}
                        />
                      </div>
                      <span
                        className={`text-[10px] ${
                          day.isToday ? 'font-bold text-[#fff7dd]' : 'text-[#9cb1bf]'
                        }`}
                      >
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </aside>
        </div>

        {/* Full-Width Clinical Evidence & Technique Guide */}
        <section className="rounded-[14px] border border-[#f2ebd8]/14 bg-[#0f1d2a] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif-display text-lg font-black text-[#fff7dd]">
                权威医学训练要领与节奏依据
              </h2>
              <p className="mt-0.5 text-xs text-[#9cb1bf]">
                节拍设计参考英国国民医疗服务体系（NHS）、梅奥诊所（Mayo Clinic）及纪念斯隆凯特琳（MSKCC）盆底与核心康复指南
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="min-h-[38px] rounded-[8px] border border-[#f2ebd8]/18 px-3.5 text-xs font-semibold text-[#dce6ec] hover:border-[#ffcf6b]/60 hover:text-[#ffcf6b] transition-colors cursor-pointer whitespace-nowrap"
            >
              {showGuide ? '收起指南' : '展开指南'}
            </button>
          </div>

          {showGuide && (
            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[#f2ebd8]/10 pt-5">
              {MEDICAL_GUIDELINES.map((item) => (
                <div
                  key={item.title}
                  className="rounded-[10px] border border-[#f2ebd8]/10 bg-[#0b1620] p-4"
                >
                  <h3 className="text-sm font-bold text-[#ffcf6b]">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#c6d4de]">{item.body}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {iosHintOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-[12px] border border-[#f07ca8]/45 bg-[#0a1826] p-5 text-sm text-[#e8f0f6]">
            <div className="font-bold text-[#f07ca8]">iOS Safari 全屏提示</div>
            <p className="mt-2 text-xs leading-relaxed text-[#c6d4de]">
              点击浏览器底部的「分享」按钮，选择「添加到主屏幕」，再从桌面打开即可获得沉浸式全屏训练界面。
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setIosHintOpen(false)}
                className="min-h-[44px] rounded-[8px] bg-[#f07ca8] px-4 text-xs font-extrabold text-[#160b12] cursor-pointer"
              >
                知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
