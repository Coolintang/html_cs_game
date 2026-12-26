export type QualityTier =
  | 'potato'
  | 'low'
  | 'medium'
  | 'high'
  | 'ultra'
  | 'cinematic'
  | 'custom'
  | 'auto';

export type ResolutionMode =
  | 'native'
  | '720p'
  | '1080p'
  | '1440p'
  | '2160p';

export type AntiAliasingMode = 'off' | 'fxaa' | 'smaa';
export type Level3 = 'low' | 'medium' | 'high';
export type Level4 = 'off' | 'low' | 'medium' | 'high';
export type TextureQuality = 512 | 1024 | 2048 | 4096;
export type ShadowMapQuality = 0 | 512 | 1024 | 2048 | 4096;

export interface GraphicsSettings {
  preset: QualityTier;
  /** Resolved active tier when preset === 'auto' */
  resolvedTier: Exclude<QualityTier, 'auto' | 'custom'>;
  resolutionMode: ResolutionMode;
  /** Render scale multiplier 0.5 .. 1.5 */
  renderScale: number;
  /** 0 = uncapped */
  fpsCap: 0 | 30 | 60 | 90 | 120 | 144;
  dynamicResolution: boolean;
  targetFps: 30 | 60 | 90 | 120;
  fov: number;

  // Advanced settings
  textureResolution: TextureQuality;
  modelDetail: Level3;
  shadowResolution: ShadowMapQuality;
  shadowDistance: number;
  lightingQuality: Level3;
  antiAliasing: AntiAliasingMode;
  ambientOcclusion: Level4;
  reflections: Level4;
  volumetricRays: Level4;
  waterQuality: Level3;
  vegetationDensity: Level4;
  particleQuality: Level3;
  postProcessing: boolean;
  bloom: boolean;
  sharpening: number; // 0 .. 1
  vignette: boolean;
  filmGrain: boolean;
  motionBlur: boolean; // Default OFF for competitive FPS clarity
  environmentAnimation: boolean;
  weaponQuality: Level3;
}

export interface DebugRenderToggles {
  shadows: boolean;
  postProcessing: boolean;
  vegetation: boolean;
  water: boolean;
  particles: boolean;
  reflections: boolean;
  volumetricRays: boolean;
}

export interface GpuCapabilityInfo {
  webgl2: boolean;
  isSoftwareGl: boolean;
  rendererName: string;
  vendorName: string;
  maxTextureSize: number;
  maxAnisotropy: number;
  maxSamples: number;
  hasGpuTimer: boolean;
  devicePixelRatio: number;
  isMobile: boolean;
}

export interface BenchmarkResult {
  score: number;
  avgFrameMs: number;
  p95FrameMs: number;
  recommendedTier: Exclude<QualityTier, 'auto' | 'custom'>;
  gpuName: string;
  timestamp: number;
}

export interface PerformanceSnapshot {
  fps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  low1PercentFps: number;
  cpuFrameMs: number;
  gpuFrameMs: number | null;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  estimatedVramMb: number;
  actualWidth: number;
  actualHeight: number;
  effectiveScale: number;
  activeParticles: number;
  activeLights: number;
  lodHighCount: number;
  lodMidCount: number;
  lodLowCount: number;
  netPingMs: number;
  netRxHz: number;
  netTxHz: number;
  tierLabel: string;
  preset: QualityTier;
  gpuName: string;
  isSoftwareGl: boolean;
}

export const DEFAULT_DEBUG_TOGGLES: DebugRenderToggles = {
  shadows: true,
  postProcessing: true,
  vegetation: true,
  water: true,
  particles: true,
  reflections: true,
  volumetricRays: true,
};
