import type { QualityPreset } from '../types';
import type {
  GraphicsSettings,
  QualityTier,
  ResolutionMode,
} from './types';

const STORAGE_KEY = 'saltline_graphics_settings_v2';

type ConcreteTier = Exclude<QualityTier, 'auto' | 'custom'>;

const TIER_PRESETS: Record<ConcreteTier, Omit<GraphicsSettings, 'preset' | 'resolvedTier'>> = {
  potato: {
    resolutionMode: '720p',
    renderScale: 0.75,
    fpsCap: 0,
    dynamicResolution: true,
    targetFps: 60,
    fov: 78,
    textureResolution: 512,
    modelDetail: 'low',
    shadowResolution: 0,
    shadowDistance: 45,
    lightingQuality: 'low',
    antiAliasing: 'off',
    ambientOcclusion: 'off',
    reflections: 'off',
    volumetricRays: 'off',
    waterQuality: 'low',
    vegetationDensity: 'off',
    particleQuality: 'low',
    postProcessing: false,
    bloom: false,
    sharpening: 0,
    vignette: false,
    filmGrain: false,
    motionBlur: false,
    environmentAnimation: false,
    weaponQuality: 'low',
  },
  low: {
    resolutionMode: '720p',
    renderScale: 1.0,
    fpsCap: 0,
    dynamicResolution: true,
    targetFps: 60,
    fov: 78,
    textureResolution: 512,
    modelDetail: 'low',
    shadowResolution: 512,
    shadowDistance: 64,
    lightingQuality: 'low',
    antiAliasing: 'fxaa',
    ambientOcclusion: 'off',
    reflections: 'low',
    volumetricRays: 'off',
    waterQuality: 'low',
    vegetationDensity: 'low',
    particleQuality: 'low',
    postProcessing: false,
    bloom: false,
    sharpening: 0.15,
    vignette: false,
    filmGrain: false,
    motionBlur: false,
    environmentAnimation: true,
    weaponQuality: 'medium',
  },
  medium: {
    resolutionMode: '1080p',
    renderScale: 1.0,
    fpsCap: 0,
    dynamicResolution: false,
    targetFps: 60,
    fov: 78,
    textureResolution: 1024,
    modelDetail: 'medium',
    shadowResolution: 1024,
    shadowDistance: 92,
    lightingQuality: 'medium',
    antiAliasing: 'fxaa',
    ambientOcclusion: 'low',
    reflections: 'medium',
    volumetricRays: 'low',
    waterQuality: 'medium',
    vegetationDensity: 'medium',
    particleQuality: 'medium',
    postProcessing: true,
    bloom: true,
    sharpening: 0.25,
    vignette: false,
    filmGrain: false,
    motionBlur: false,
    environmentAnimation: true,
    weaponQuality: 'medium',
  },
  high: {
    resolutionMode: '1440p',
    renderScale: 1.0,
    fpsCap: 0,
    dynamicResolution: false,
    targetFps: 60,
    fov: 78,
    textureResolution: 2048,
    modelDetail: 'high',
    shadowResolution: 2048,
    shadowDistance: 120,
    lightingQuality: 'high',
    antiAliasing: 'smaa',
    ambientOcclusion: 'medium',
    reflections: 'high',
    volumetricRays: 'medium',
    waterQuality: 'high',
    vegetationDensity: 'high',
    particleQuality: 'high',
    postProcessing: true,
    bloom: true,
    sharpening: 0.35,
    vignette: true,
    filmGrain: false,
    motionBlur: false,
    environmentAnimation: true,
    weaponQuality: 'high',
  },
  ultra: {
    resolutionMode: '2160p',
    renderScale: 1.0,
    fpsCap: 0,
    dynamicResolution: false,
    targetFps: 60,
    fov: 78,
    textureResolution: 4096,
    modelDetail: 'high',
    shadowResolution: 4096,
    shadowDistance: 150,
    lightingQuality: 'high',
    antiAliasing: 'smaa',
    ambientOcclusion: 'high',
    reflections: 'high',
    volumetricRays: 'high',
    waterQuality: 'high',
    vegetationDensity: 'high',
    particleQuality: 'high',
    postProcessing: true,
    bloom: true,
    sharpening: 0.42,
    vignette: true,
    filmGrain: false,
    motionBlur: false,
    environmentAnimation: true,
    weaponQuality: 'high',
  },
  cinematic: {
    resolutionMode: '2160p',
    renderScale: 1.0,
    fpsCap: 0,
    dynamicResolution: false,
    targetFps: 60,
    fov: 75,
    textureResolution: 4096,
    modelDetail: 'high',
    shadowResolution: 4096,
    shadowDistance: 175,
    lightingQuality: 'high',
    antiAliasing: 'smaa',
    ambientOcclusion: 'high',
    reflections: 'high',
    volumetricRays: 'high',
    waterQuality: 'high',
    vegetationDensity: 'high',
    particleQuality: 'high',
    postProcessing: true,
    bloom: true,
    sharpening: 0.45,
    vignette: true,
    filmGrain: true,
    motionBlur: false,
    environmentAnimation: true,
    weaponQuality: 'high',
  },
};

export const TIER_LABELS: Record<QualityTier, string> = {
  potato: '极限流畅 Potato',
  low: '低画质 Low',
  medium: '中画质 Medium',
  high: '高画质 High',
  ultra: '极高 Ultra 4K',
  cinematic: '电影画质 Cinematic',
  custom: '自定义 Custom',
  auto: '自动推荐 Auto',
};

export const QUALITY_TIER_LABELS = TIER_LABELS;

export const RESOLUTION_MODE_LABELS: Record<ResolutionMode, string> = {
  native: '原生 DPR',
  '720p': '720p HD',
  '1080p': '1080p FHD',
  '1440p': '1440p QHD',
  '2160p': '真 4K 2160p',
};

export function legacyPresetToPatch(legacy: QualityPreset): Partial<GraphicsSettings> {
  if (legacy === '4k') {
    return {
      ...createPresetSettings('ultra', 'ultra'),
      resolutionMode: '2160p',
      renderScale: 1.0,
    };
  }
  if (legacy === '1080p') {
    return {
      ...createPresetSettings('medium', 'medium'),
      resolutionMode: '1080p',
      renderScale: 1.0,
    };
  }
  if (legacy === 'native') {
    return {
      ...createPresetSettings('high', 'high'),
      resolutionMode: 'native',
      renderScale: 1.0,
    };
  }
  return { preset: 'auto' };
}

export function createPresetSettings(
  tier: QualityTier,
  autoResolvedTier: ConcreteTier = 'high',
): GraphicsSettings {
  const concrete: ConcreteTier =
    tier === 'auto' || tier === 'custom' ? autoResolvedTier : tier;
  return {
    preset: tier,
    resolvedTier: concrete,
    ...TIER_PRESETS[concrete],
  };
}

/**
 * Aspect-ratio-preserving resolution resolver.
 * Never stretches 16:10 or 21:9 screens and renders true 3840x2160 when 2160p is chosen
 * (clamped safely to max GPU texture/renderbuffer size).
 */
export function resolveTargetRenderSize(
  containerW: number,
  containerH: number,
  mode: ResolutionMode,
  renderScale: number,
  dynamicScale: number,
  dpr: number,
  isSoftwareGl: boolean,
  maxTexSize = 4096,
): { width: number; height: number; effectiveScale: number } {
  const safeW = Math.max(320, Math.round(containerW || 1280));
  const safeH = Math.max(200, Math.round(containerH || 720));
  const aspect = safeW / safeH;

  let baseW: number;
  let baseH: number;

  if (isSoftwareGl) {
    // Keep software WebGL fast while preserving exact viewport aspect ratio
    const swCap = mode === '2160p' ? 1280 : mode === '1440p' ? 1024 : 960;
    const s = Math.min(1, swCap / safeW);
    baseW = Math.round(safeW * s);
    baseH = Math.round(safeH * s);
  } else if (mode === 'native') {
    const clampedDpr = Math.min(dpr || 1, 2.5);
    baseW = Math.round(safeW * clampedDpr);
    baseH = Math.round(safeH * clampedDpr);
  } else {
    const targetLong =
      mode === '720p'
        ? 1280
        : mode === '1080p'
          ? 1920
          : mode === '1440p'
            ? 2560
            : 3840;
    const targetShort =
      mode === '720p'
        ? 720
        : mode === '1080p'
          ? 1080
          : mode === '1440p'
            ? 1440
            : 2160;
    if (aspect >= 1) {
      // Preserve exact screen aspect ratio while honoring vertical/horizontal resolution standard
      if (aspect >= 16 / 9) {
        baseH = targetShort;
        baseW = Math.round(targetShort * aspect);
      } else {
        baseW = targetLong;
        baseH = Math.round(targetLong / aspect);
      }
    } else {
      // Portrait mobile screen
      baseW = targetShort;
      baseH = Math.round(targetShort / aspect);
    }
  }

  const combinedScale = Math.max(0.5, Math.min(1.5, renderScale * dynamicScale));
  const hardCap = Math.min(maxTexSize, isSoftwareGl ? 1280 : 4096);
  let outW = Math.max(320, Math.round(baseW * combinedScale));
  let outH = Math.max(200, Math.round(baseH * combinedScale));

  if (outW > hardCap || outH > hardCap) {
    const down = Math.min(hardCap / outW, hardCap / outH);
    outW = Math.round(outW * down);
    outH = Math.round(outH * down);
  }

  // Keep even pixel dimensions for crisp MSAA/FXAA/SMAA sampling
  outW = Math.max(320, outW - (outW % 2));
  outH = Math.max(200, outH - (outH % 2));

  return {
    width: outW,
    height: outH,
    effectiveScale: combinedScale,
  };
}

export class QualityManager {
  private settings: GraphicsSettings;
  private recommendedTier: ConcreteTier = 'high';
  private listeners = new Set<(s: GraphicsSettings) => void>();

  constructor(initialRecommended: ConcreteTier = 'high') {
    this.recommendedTier = initialRecommended;
    this.settings = this.loadFromStorage() ?? createPresetSettings('auto', initialRecommended);
  }

  public getSettings(): GraphicsSettings {
    return { ...this.settings };
  }

  public getRecommendedTier(): ConcreteTier {
    return this.recommendedTier;
  }

  public setRecommendedTier(tier: ConcreteTier, applyIfAuto = true): void {
    this.recommendedTier = tier;
    if (applyIfAuto && this.settings.preset === 'auto') {
      this.settings = createPresetSettings('auto', tier);
      this.saveToStorage();
      this.notify();
    }
  }

  public applyPreset(preset: QualityTier): GraphicsSettings {
    if (preset === 'custom') {
      this.settings = { ...this.settings, preset: 'custom' };
    } else if (preset === 'auto') {
      this.settings = createPresetSettings('auto', this.recommendedTier);
    } else {
      this.settings = createPresetSettings(preset, preset);
    }
    this.saveToStorage();
    this.notify();
    return this.getSettings();
  }

  /** Legacy 4-preset bridge so existing Lobby quick buttons stay 100% functional */
  public applyLegacyPreset(legacy: QualityPreset): GraphicsSettings {
    if (legacy === '4k') {
      const next = createPresetSettings('ultra', 'ultra');
      next.resolutionMode = '2160p';
      next.renderScale = 1.0;
      this.settings = next;
    } else if (legacy === '1080p') {
      const next = createPresetSettings('medium', 'medium');
      next.resolutionMode = '1080p';
      next.renderScale = 1.0;
      this.settings = next;
    } else if (legacy === 'native') {
      const next = createPresetSettings('high', 'high');
      next.resolutionMode = 'native';
      next.renderScale = 1.0;
      this.settings = next;
    } else {
      this.settings = createPresetSettings('auto', this.recommendedTier);
    }
    this.saveToStorage();
    this.notify();
    return this.getSettings();
  }

  public toLegacyPreset(): QualityPreset {
    if (this.settings.preset === 'auto') return 'auto';
    if (this.settings.resolutionMode === '2160p' || this.settings.preset === 'ultra' || this.settings.preset === 'cinematic') {
      return '4k';
    }
    if (this.settings.resolutionMode === '1080p' && this.settings.preset === 'medium') {
      return '1080p';
    }
    return 'native';
  }

  public updateSettings(patch: Partial<GraphicsSettings>, markCustom = true): GraphicsSettings {
    const next: GraphicsSettings = {
      ...this.settings,
      ...patch,
    };
    if (markCustom && patch.preset === undefined) {
      next.preset = 'custom';
    }
    this.settings = next;
    this.saveToStorage();
    this.notify();
    return this.getSettings();
  }

  public resetToDefaults(): GraphicsSettings {
    this.settings = createPresetSettings('auto', this.recommendedTier);
    this.saveToStorage();
    this.notify();
    return this.getSettings();
  }

  /** Step down one feature in Auto mode when frame times stay chronically over budget */
  public stepDownAutoSetting(): boolean {
    if (this.settings.preset !== 'auto') return false;
    const s = { ...this.settings };
    if (s.volumetricRays === 'high') s.volumetricRays = 'medium';
    else if (s.volumetricRays === 'medium') s.volumetricRays = 'low';
    else if (s.volumetricRays === 'low') s.volumetricRays = 'off';
    else if (s.reflections === 'high') s.reflections = 'medium';
    else if (s.reflections === 'medium') s.reflections = 'low';
    else if (s.shadowResolution > 1024) s.shadowResolution = 1024;
    else if (s.ambientOcclusion === 'high') s.ambientOcclusion = 'medium';
    else if (s.ambientOcclusion === 'medium') s.ambientOcclusion = 'low';
    else if (s.ambientOcclusion === 'low') s.ambientOcclusion = 'off';
    else if (s.particleQuality === 'high') s.particleQuality = 'medium';
    else if (s.vegetationDensity === 'high') s.vegetationDensity = 'medium';
    else if (s.vegetationDensity === 'medium') s.vegetationDensity = 'low';
    else if (s.shadowResolution > 512) s.shadowResolution = 512;
    else if (s.renderScale > 0.7) s.renderScale = Math.max(0.65, +(s.renderScale - 0.1).toFixed(2));
    else return false;

    this.settings = s;
    this.notify();
    return true;
  }

  public subscribe(fn: (s: GraphicsSettings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    const snap = this.getSettings();
    this.listeners.forEach((fn) => fn(snap));
  }

  private loadFromStorage(): GraphicsSettings | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
      if (!parsed || typeof parsed.preset !== 'string') return null;
      const base = createPresetSettings(
        parsed.preset as QualityTier,
        (parsed.resolvedTier as ConcreteTier) || this.recommendedTier,
      );
      return { ...base, ...parsed };
    } catch {
      return null;
    }
  }

  private saveToStorage() {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore private browsing storage limits
    }
  }
}
