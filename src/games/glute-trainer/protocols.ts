export type TrainingPhase = 'idle' | 'prepare' | 'squeeze' | 'relax' | 'rest' | 'complete';

export type PresetId =
  | 'nhs_beginner'
  | 'mayo_standard'
  | 'nhs_endurance'
  | 'nhs_combo'
  | 'glute_bridge'
  | 'custom';

export interface CadenceConfig {
  /** Base squeeze hold duration in seconds (before speed multiplier) */
  squeezeSec: number;
  /** Base full relaxation duration in seconds (before speed multiplier) */
  relaxSec: number;
  /** Repetitions per set */
  repsPerSet: number;
  /** Number of sets */
  totalSets: number;
  /** Rest between sets in seconds */
  restBetweenSetsSec: number;
  /** Optional quick-flick follow-up phase (NHS slow + fast protocol) */
  includeFastFlicks: boolean;
  /** Fast flick reps per set when includeFastFlicks is true */
  fastFlickReps: number;
  /** Fast flick hold/relax duration in seconds */
  fastFlickSec: number;
}

export interface TrainingPreset {
  id: PresetId;
  name: string;
  shortName: string;
  sourceLabel: string;
  levelLabel: string;
  postureHint: string;
  squeezeCue: string;
  relaxCue: string;
  fastSqueezeCue: string;
  fastRelaxCue: string;
  summary: string;
  config: CadenceConfig;
}

export interface DailyTrainingLog {
  /** YYYY-MM-DD local date key */
  date: string;
  sessions: number;
  totalReps: number;
  totalHoldSec: number;
}

export interface TrainerPersistence {
  logs: DailyTrainingLog[];
  lastPresetId: PresetId;
  speedMultiplier: number;
  soundEnabled: boolean;
  tickEnabled: boolean;
  voiceEnabled: boolean;
  vibrateEnabled: boolean;
  customConfig: CadenceConfig;
}

export const TRAINING_PRESETS: TrainingPreset[] = [
  {
    id: 'nhs_beginner',
    name: '入门激活 · 慢收慢放',
    shortName: '入门 3秒',
    sourceLabel: 'NHS / Mayo Clinic 新手标准',
    levelLabel: '初级 · 第 1–2 周',
    postureHint: '建议仰卧屈膝或端坐，重心放松',
    squeezeCue: '均匀呼气 · 轻柔向上提拉收紧，勿憋气',
    relaxCue: '缓慢吸气 · 彻底卸力松开，感受肌肉回落',
    fastSqueezeCue: '快速轻收',
    fastRelaxCue: '立刻完全松开',
    summary:
      '临床新手推荐起步节拍：夹紧 3 秒与完全放松 3 秒 1:1 交替，降低代偿风险，帮助准确找到盆底与深层臀肌发力感。',
    config: {
      squeezeSec: 3,
      relaxSec: 3,
      repsPerSet: 10,
      totalSets: 3,
      restBetweenSetsSec: 30,
      includeFastFlicks: false,
      fastFlickReps: 0,
      fastFlickSec: 1,
    },
  },
  {
    id: 'mayo_standard',
    name: '经典耐力 · 5秒标准',
    shortName: '标准 5秒',
    sourceLabel: 'Mayo Clinic / MSKCC 临床处方',
    levelLabel: '中级 · 每日 3 组',
    postureHint: '仰卧、坐姿或站姿均可，保持肩腹放松',
    squeezeCue: '持续上提夹紧 · 保持自然呼吸，不收腹不夹腿',
    relaxCue: '彻底放松 5 秒 · 充分恢复局部血流灌注',
    fastSqueezeCue: '瞬间提紧',
    fastRelaxCue: '立刻彻底放松',
    summary:
      '国际临床最常用的平衡方案：5 秒持续等长收缩配合 5 秒完全放松，每组 10 次共 3 组，兼顾肌耐力与恢复效率。',
    config: {
      squeezeSec: 5,
      relaxSec: 5,
      repsPerSet: 10,
      totalSets: 3,
      restBetweenSetsSec: 30,
      includeFastFlicks: false,
      fastFlickReps: 0,
      fastFlickSec: 1,
    },
  },
  {
    id: 'nhs_combo',
    name: '快慢复合 · 慢收+快收',
    shortName: '快慢复合',
    sourceLabel: 'NHS 慢快双肌纤维指南',
    levelLabel: '推荐 · 全面训练',
    postureHint: '坐姿或仰卧，慢收稳控、快收干脆利落',
    squeezeCue: '慢收上提 · 稳定维持张力，均匀呼气',
    relaxCue: '完全松开 · 明确感受“彻底放掉”的感觉',
    fastSqueezeCue: '快速用力夹紧 1 秒！',
    fastRelaxCue: '瞬间完全放松 1 秒',
    summary:
      '遵循 NHS 完整临床结构：每组先完成 10 次 5 秒慢收（耐力型慢肌纤维），紧接 10 次 1 秒快收快放（反应型快肌纤维）。',
    config: {
      squeezeSec: 5,
      relaxSec: 5,
      repsPerSet: 10,
      totalSets: 3,
      restBetweenSetsSec: 35,
      includeFastFlicks: true,
      fastFlickReps: 10,
      fastFlickSec: 1,
    },
  },
  {
    id: 'nhs_endurance',
    name: '深度强化 · 10秒长持',
    shortName: '进阶 10秒',
    sourceLabel: 'NHS 进阶耐力目标',
    levelLabel: '高级 · 持续 4 周+',
    postureHint: '站姿或坐姿进阶，避免屏气与下背代偿',
    squeezeCue: '深度上提稳住 10 秒 · 保持腹式慢呼吸',
    relaxCue: '深度放松 10 秒 · 让肌纤维完全舒展',
    fastSqueezeCue: '快收 1 秒',
    fastRelaxCue: '快松 1 秒',
    summary:
      '面向具备 3–4 周训练基础的进阶方案：10 秒稳定维持配合 10 秒等长放松，最大化深层支撑肌群耐力。',
    config: {
      squeezeSec: 10,
      relaxSec: 10,
      repsPerSet: 10,
      totalSets: 3,
      restBetweenSetsSec: 45,
      includeFastFlicks: false,
      fastFlickReps: 0,
      fastFlickSec: 1,
    },
  },
  {
    id: 'glute_bridge',
    name: '臀桥协同 · 提臀塑形',
    shortName: '臀桥提臀',
    sourceLabel: '康复体态协同方案',
    levelLabel: '塑形 · 臀大肌+盆底',
    postureHint: '屈膝平躺，双脚与肩同宽踩稳瑜伽垫',
    squeezeCue: '呼气先收盆底再抬臀 · 顶峰夹紧臀大肌',
    relaxCue: '逐节缓慢放回地面 · 落地后彻底松开',
    fastSqueezeCue: '顶峰脉冲夹紧',
    fastRelaxCue: '微落放松',
    summary:
      '兼顾臀部线条与核心稳定：呼气顶峰抬髋保持 6 秒激活臀大肌与臀中肌，缓慢下放 6 秒彻底放松，避免腰椎反弓。',
    config: {
      squeezeSec: 6,
      relaxSec: 6,
      repsPerSet: 12,
      totalSets: 2,
      restBetweenSetsSec: 45,
      includeFastFlicks: false,
      fastFlickReps: 0,
      fastFlickSec: 1,
    },
  },
  {
    id: 'custom',
    name: '自定义自由节拍',
    shortName: '自定义',
    sourceLabel: '按个人耐受度灵活微调',
    levelLabel: '自由配置',
    postureHint: '建议放松时间不短于夹紧时间',
    squeezeCue: '专注夹紧发力 · 保持均匀呼吸',
    relaxCue: '缓慢彻底松开 · 避免肌肉持续紧绷',
    fastSqueezeCue: '快速夹紧',
    fastRelaxCue: '快速放松',
    summary:
      '自由设定夹紧时长、放松时长、每组次数、组数及快收衔接，可配合全局速率滑块实时调节训练节奏。',
    config: {
      squeezeSec: 4,
      relaxSec: 4,
      repsPerSet: 12,
      totalSets: 3,
      restBetweenSetsSec: 30,
      includeFastFlicks: false,
      fastFlickReps: 8,
      fastFlickSec: 1,
    },
  },
];

export const MEDICAL_GUIDELINES = [
  {
    title: '01. 三不原则（避免错误代偿）',
    body: '练习独立盆底/提肛时，切忌憋气、死命收腹或夹紧大腿内侧。全程保持自然平稳呼吸；若训练后大腿与腰部明显酸胀，说明发力代偿，应降低夹紧时长与速率重新体会。',
  },
  {
    title: '02. “松”与“夹”同等重要',
    body: 'NHS 与 Mayo Clinic 指南均强调：放松时间应不少于夹紧时间（至少 1:1）。每一次都必须体会到明确的“彻底放掉”感，否则肌群持续紧张反而导致盆底高张力疲劳。',
  },
  {
    title: '03. 慢收配快收，每日 3 组',
    body: '慢收（3–10 秒）强化慢肌纤维耐力，快收（1 秒快夹快松）强化快肌纤维反应。临床推荐每日完成 3 组（约 30 次慢收 + 30 次快收），坚持 3–8 周可见体感改善，完整周期建议 12 周。',
  },
  {
    title: '04. 安全注意事项',
    body: '请勿养成排尿中途反复刻意憋尿训练的习惯，以免干扰正常排尿反射。如处于术后恢复期、孕期或训练中出现盆底坠痛，请先暂停并咨询专业康复医师。',
  },
];

export const SPEED_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0] as const;

const STORAGE_KEY = 'saltline_glute_trainer_v1';

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPresetById(id: PresetId): TrainingPreset {
  return TRAINING_PRESETS.find((p) => p.id === id) ?? TRAINING_PRESETS[1];
}

export function clampCadenceConfig(cfg: CadenceConfig): CadenceConfig {
  return {
    squeezeSec: Math.min(15, Math.max(1, Math.round(cfg.squeezeSec))),
    relaxSec: Math.min(15, Math.max(1, Math.round(cfg.relaxSec))),
    repsPerSet: Math.min(25, Math.max(4, Math.round(cfg.repsPerSet))),
    totalSets: Math.min(6, Math.max(1, Math.round(cfg.totalSets))),
    restBetweenSetsSec: Math.min(90, Math.max(10, Math.round(cfg.restBetweenSetsSec))),
    includeFastFlicks: Boolean(cfg.includeFastFlicks),
    fastFlickReps: Math.min(20, Math.max(4, Math.round(cfg.fastFlickReps || 10))),
    fastFlickSec: Math.min(3, Math.max(0.5, Math.round((cfg.fastFlickSec || 1) * 2) / 2)),
  };
}

export function estimateSessionDurationSec(cfg: CadenceConfig, speedMultiplier: number): number {
  const rate = Math.max(0.5, Math.min(2.0, speedMultiplier));
  const slowPerSet = ((cfg.squeezeSec + cfg.relaxSec) / rate) * cfg.repsPerSet;
  const fastPerSet = cfg.includeFastFlicks
    ? ((cfg.fastFlickSec * 2) / rate) * cfg.fastFlickReps + 10
    : 0;
  const workTotal = (slowPerSet + fastPerSet) * cfg.totalSets;
  const restTotal = Math.max(0, cfg.totalSets - 1) * cfg.restBetweenSetsSec;
  return Math.round(3 + workTotal + restTotal);
}

export function defaultPersistence(): TrainerPersistence {
  return {
    logs: [],
    lastPresetId: 'mayo_standard',
    speedMultiplier: 1.0,
    soundEnabled: true,
    tickEnabled: true,
    voiceEnabled: false,
    vibrateEnabled: true,
    customConfig: { ...getPresetById('custom').config },
  };
}

export function loadTrainerPersistence(): TrainerPersistence {
  if (typeof window === 'undefined') return defaultPersistence();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultPersistence();
    const parsed = JSON.parse(raw) as Partial<TrainerPersistence>;
    const base = defaultPersistence();
    const logs = Array.isArray(parsed.logs)
      ? parsed.logs
          .filter(
            (l): l is DailyTrainingLog =>
              Boolean(l) &&
              typeof l.date === 'string' &&
              typeof l.sessions === 'number' &&
              typeof l.totalReps === 'number',
          )
          .slice(-30)
      : [];
    const presetValid = TRAINING_PRESETS.some((p) => p.id === parsed.lastPresetId);
    return {
      logs,
      lastPresetId: presetValid && parsed.lastPresetId ? parsed.lastPresetId : base.lastPresetId,
      speedMultiplier:
        typeof parsed.speedMultiplier === 'number'
          ? Math.min(2.0, Math.max(0.5, Math.round(parsed.speedMultiplier * 20) / 20))
          : base.speedMultiplier,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : base.soundEnabled,
      tickEnabled: typeof parsed.tickEnabled === 'boolean' ? parsed.tickEnabled : base.tickEnabled,
      voiceEnabled: typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : base.voiceEnabled,
      vibrateEnabled:
        typeof parsed.vibrateEnabled === 'boolean' ? parsed.vibrateEnabled : base.vibrateEnabled,
      customConfig: parsed.customConfig
        ? clampCadenceConfig({ ...base.customConfig, ...parsed.customConfig })
        : base.customConfig,
    };
  } catch {
    return defaultPersistence();
  }
}

export function saveTrainerPersistence(data: TrainerPersistence): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, logs: data.logs.slice(-30) }));
  } catch {
    // Ignore quota/storage errors in private browsing modes
  }
}

export function recordCompletedTraining(
  logs: DailyTrainingLog[],
  completedReps: number,
  completedHoldSec: number,
): DailyTrainingLog[] {
  const today = getLocalDateKey();
  const next = logs.map((l) => ({ ...l }));
  const existing = next.find((l) => l.date === today);
  if (existing) {
    existing.sessions += 1;
    existing.totalReps += completedReps;
    existing.totalHoldSec += Math.round(completedHoldSec);
  } else {
    next.push({
      date: today,
      sessions: 1,
      totalReps: completedReps,
      totalHoldSec: Math.round(completedHoldSec),
    });
  }
  return next.slice(-30);
}

export function computeStreakDays(logs: DailyTrainingLog[]): number {
  const activeSet = new Set(logs.filter((l) => l.sessions > 0).map((l) => l.date));
  if (activeSet.size === 0) return 0;

  let streak = 0;
  const cursor = new Date();
  // If user hasn't trained yet today, allow streak to continue from yesterday
  if (!activeSet.has(getLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeSet.has(getLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function getLast7DaysSummary(
  logs: DailyTrainingLog[],
): Array<{ date: string; label: string; reps: number; sessions: number; isToday: boolean }> {
  const logMap = new Map(logs.map((l) => [l.date, l]));
  const todayKey = getLocalDateKey();
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  const result: Array<{ date: string; label: string; reps: number; sessions: number; isToday: boolean }> =
    [];

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    const key = getLocalDateKey(d);
    const found = logMap.get(key);
    result.push({
      date: key,
      label: offset === 0 ? '今' : `周${weekdays[d.getDay()]}`,
      reps: found?.totalReps ?? 0,
      sessions: found?.sessions ?? 0,
      isToday: key === todayKey,
    });
  }
  return result;
}
