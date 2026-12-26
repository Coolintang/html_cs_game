import * as THREE from 'three';
import {
  loadSavedBenchmark,
  probeGpuCapabilities,
  runGraphicsBenchmark,
} from './GpuBenchmark';
import { LightingManager, type MapAtmosphereConfig } from './LightingManager';
import { PerformanceMonitor } from './PerformanceMonitor';
import { PostProcessingPipeline } from './PostProcessing';
import { QualityManager, resolveTargetRenderSize } from './QualityManager';
import {
  DEFAULT_DEBUG_TOGGLES,
  type BenchmarkResult,
  type DebugRenderToggles,
  type GpuCapabilityInfo,
  type GraphicsSettings,
  type PerformanceSnapshot,
  type QualityTier,
} from './types';

/**
 * Central client-side WebGL2 rendering coordinator for SALTLINE FIELD.
 * Owns renderer sizing, true aspect-preserving 4K/1440p/1080p scaling,
 * PostProcessingPipeline, LightingManager, PerformanceMonitor, GPU benchmark,
 * dynamic resolution hysteresis, and F8 debug isolation toggles.
 */
export class RenderPipeline {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly viewmodelScene: THREE.Scene;
  public readonly viewmodelCamera: THREE.PerspectiveCamera;
  public readonly caps: GpuCapabilityInfo;
  public readonly qualityManager: QualityManager;
  public readonly lighting: LightingManager;
  public readonly perf: PerformanceMonitor;
  public readonly post: PostProcessingPipeline;

  private container: HTMLElement;
  private debugToggles: DebugRenderToggles = { ...DEFAULT_DEBUG_TOGGLES };
  private benchmarkResult: BenchmarkResult | null = null;
  private actualWidth = 1280;
  private actualHeight = 720;
  private effectiveScale = 1.0;
  private lastMapWarmth = 0.06;
  private onSettingsApplied?: (settings: GraphicsSettings, toggles: DebugRenderToggles) => void;

  constructor(
    container: HTMLElement,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    viewmodelScene: THREE.Scene,
    viewmodelCamera: THREE.PerspectiveCamera,
    onSettingsApplied?: (settings: GraphicsSettings, toggles: DebugRenderToggles) => void,
  ) {
    this.container = container;
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.viewmodelScene = viewmodelScene;
    this.viewmodelCamera = viewmodelCamera;
    this.onSettingsApplied = onSettingsApplied;

    this.caps = probeGpuCapabilities(renderer);

    // Load cached GPU benchmark or run a swift first-launch capability benchmark
    const saved = loadSavedBenchmark();
    if (saved) {
      this.benchmarkResult = saved;
    } else {
      this.benchmarkResult = runGraphicsBenchmark(renderer, this.caps);
    }

    this.qualityManager = new QualityManager(this.benchmarkResult.recommendedTier);
    this.lighting = new LightingManager(renderer, scene, viewmodelScene, this.caps.isSoftwareGl);
    this.perf = new PerformanceMonitor();
    this.perf.initGpuTimer(renderer, this.caps.rendererName, this.caps.isSoftwareGl);

    const vw = container.clientWidth || window.innerWidth || 1280;
    const vh = container.clientHeight || window.innerHeight || 720;
    this.post = new PostProcessingPipeline(
      renderer,
      scene,
      camera,
      vw,
      vh,
      this.caps.isSoftwareGl,
    );

    this.applyCurrentSettings();
  }

  public getSettings(): GraphicsSettings {
    return this.qualityManager.getSettings();
  }

  public getDebugToggles(): DebugRenderToggles {
    return { ...this.debugToggles };
  }

  public getBenchmarkResult(): BenchmarkResult | null {
    return this.benchmarkResult ? { ...this.benchmarkResult } : null;
  }

  public getActualResolution(): { width: number; height: number; effectiveScale: number } {
    return {
      width: this.actualWidth,
      height: this.actualHeight,
      effectiveScale: this.effectiveScale,
    };
  }

  public getResolutionLabel(): string {
    return `${this.actualWidth}×${this.actualHeight}`;
  }

  public runAutoBenchmark(applyRecommended = false): BenchmarkResult {
    this.benchmarkResult = runGraphicsBenchmark(this.renderer, this.caps);
    this.qualityManager.setRecommendedTier(this.benchmarkResult.recommendedTier, applyRecommended);
    if (applyRecommended) {
      this.perf.resetDynamicScale();
      this.applyCurrentSettings();
    }
    return { ...this.benchmarkResult };
  }

  public applyPreset(preset: QualityTier): GraphicsSettings {
    this.perf.resetDynamicScale();
    const s = this.qualityManager.applyPreset(preset);
    this.applyCurrentSettings();
    return s;
  }

  public updateSettings(patch: Partial<GraphicsSettings>, markCustom = true): GraphicsSettings {
    if (patch.dynamicResolution === false) {
      this.perf.resetDynamicScale();
    }
    const s = this.qualityManager.updateSettings(patch, markCustom);
    this.applyCurrentSettings();
    return s;
  }

  public resetSettings(): GraphicsSettings {
    this.perf.resetDynamicScale();
    const s = this.qualityManager.resetToDefaults();
    this.applyCurrentSettings();
    return s;
  }

  public setDebugToggles(patch: Partial<DebugRenderToggles>): DebugRenderToggles {
    this.debugToggles = { ...this.debugToggles, ...patch };
    this.applyCurrentSettings();
    return this.getDebugToggles();
  }

  public applyMapAtmosphere(cfg: MapAtmosphereConfig, mapWarmth = 0.06) {
    this.lastMapWarmth = mapWarmth;
    const s = this.qualityManager.getSettings();
    this.lighting.applyMapAtmosphere(cfg, s, this.debugToggles);
    this.post.configure(s, this.debugToggles, mapWarmth);
  }

  public resize() {
    const s = this.qualityManager.getSettings();
    const vw = this.container.clientWidth || window.innerWidth || 1280;
    const vh = this.container.clientHeight || window.innerHeight || 720;
    const resolved = resolveTargetRenderSize(
      vw,
      vh,
      s.resolutionMode,
      s.renderScale,
      s.dynamicResolution ? this.perf.getDynamicScale() : 1.0,
      window.devicePixelRatio || 1,
      this.caps.isSoftwareGl,
      this.caps.maxTextureSize,
    );

    this.actualWidth = resolved.width;
    this.actualHeight = resolved.height;
    this.effectiveScale = resolved.effectiveScale;

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(resolved.width, resolved.height, false);
    this.post.setSize(resolved.width, resolved.height);

    const aspect = vw / Math.max(1, vh);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.viewmodelCamera.aspect = aspect;
    this.viewmodelCamera.updateProjectionMatrix();
  }

  public applyCurrentSettings() {
    const s = this.qualityManager.getSettings();
    this.resize();
    this.lighting.applyQuality(s, this.debugToggles, this.caps.isSoftwareGl);
    this.post.configure(s, this.debugToggles, this.lastMapWarmth);
    this.onSettingsApplied?.(s, this.getDebugToggles());
  }

  public renderFrame(
    dt: number,
    rawDeltaMs: number,
    elapsedSec: number,
    focusX: number,
    focusZ: number,
    renderViewmodel: boolean,
  ) {
    const s = this.qualityManager.getSettings();
    this.perf.beginFrame(this.renderer);

    this.lighting.updateDynamicLights(dt);
    this.lighting.updateShadowFocus(focusX, focusZ);

    if (this.post.isActive()) {
      this.post.updateSunProjection(this.lighting.getSunDir(), elapsedSec);
      this.post.render();
      if (renderViewmodel) {
        this.renderer.setRenderTarget(null);
        this.renderer.autoClear = false;
        this.renderer.clearDepth();
        this.renderer.render(this.viewmodelScene, this.viewmodelCamera);
      }
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.autoClear = true;
      this.renderer.render(this.scene, this.camera);
      if (renderViewmodel) {
        this.renderer.autoClear = false;
        this.renderer.clearDepth();
        this.renderer.render(this.viewmodelScene, this.viewmodelCamera);
      }
    }

    this.perf.endFrame(this.renderer, rawDeltaMs);

    // Evaluate hysteresis-protected dynamic resolution & auto step-down
    const adaptive = this.perf.evaluateAdaptive(dt, s);
    if (adaptive.requestAutoStepDown) {
      if (this.qualityManager.stepDownAutoSetting()) {
        this.applyCurrentSettings();
      }
    } else if (adaptive.scaleChanged) {
      this.resize();
    }
  }

  public getPerformanceSnapshot(extra: {
    activeParticles: number;
    extraLights?: number;
    lodCounts?: { high: number; mid: number; low: number };
    pingMs: number;
  }): PerformanceSnapshot {
    return this.perf.getSnapshot(this.renderer, this.qualityManager.getSettings(), {
      actualWidth: this.actualWidth,
      actualHeight: this.actualHeight,
      effectiveScale: this.effectiveScale,
      activeParticles: extra.activeParticles,
      activeLights: this.lighting.countActiveLights() + (extra.extraLights ?? 0),
      lodCounts: extra.lodCounts,
      pingMs: extra.pingMs,
    });
  }

  public dispose() {
    this.perf.dispose(this.renderer);
    this.post.dispose();
    this.lighting.dispose();
  }
}
