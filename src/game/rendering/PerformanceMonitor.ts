import * as THREE from 'three';
import type { GraphicsSettings, PerformanceSnapshot } from './types';
import { TIER_LABELS } from './QualityManager';

const WINDOW_SIZE = 120;

interface DisjointTimerQueryExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/**
 * Tracks real frame-time percentiles (Avg, P95, 1% Low FPS), CPU duration,
 * optional WebGL2 GPU timer queries, renderer memory counters, network rates,
 * and hysteresis-protected dynamic resolution scaling.
 */
export class PerformanceMonitor {
  private frameTimes = new Float32Array(WINDOW_SIZE);
  private cpuTimes = new Float32Array(WINDOW_SIZE);
  private writeIdx = 0;
  private sampleCount = 0;
  private sortedScratch = new Float32Array(WINDOW_SIZE);

  private cpuStartMs = 0;
  private lastCpuMs = 0;
  private gpuFrameMs: number | null = null;
  private gpuExt: DisjointTimerQueryExt | null = null;
  private activeQuery: WebGLQuery | null = null;
  private pendingQueries: WebGLQuery[] = [];

  private dynamicScale = 1.0;
  private lowFpsAccumSec = 0;
  private highFpsAccumSec = 0;
  private lastScaleChangeMs = 0;
  private lastAutoDowngradeMs = 0;

  private netRxCount = 0;
  private netTxCount = 0;
  private netWindowStart = performance.now();
  private netRxHz = 0;
  private netTxHz = 0;

  private gpuName = 'WebGL2 GPU';
  private isSoftwareGl = false;

  public initGpuTimer(renderer: THREE.WebGLRenderer, gpuName: string, isSoftwareGl: boolean) {
    this.gpuName = gpuName;
    this.isSoftwareGl = isSoftwareGl;
    try {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as DisjointTimerQueryExt | null;
      this.gpuExt = ext;
    } catch {
      this.gpuExt = null;
    }
  }

  public beginFrame(renderer: THREE.WebGLRenderer) {
    this.cpuStartMs = performance.now();
    if (!this.gpuExt || this.isSoftwareGl) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    this.pollGpuQueries(gl);
    if (this.pendingQueries.length < 4) {
      const q = gl.createQuery();
      if (q) {
        gl.beginQuery(this.gpuExt.TIME_ELAPSED_EXT, q);
        this.activeQuery = q;
      }
    }
  }

  public endFrame(renderer: THREE.WebGLRenderer, rawFrameMs: number) {
    this.lastCpuMs = Math.max(0.1, performance.now() - this.cpuStartMs);
    this.frameTimes[this.writeIdx] = Math.min(250, Math.max(1, rawFrameMs));
    this.cpuTimes[this.writeIdx] = this.lastCpuMs;
    this.writeIdx = (this.writeIdx + 1) % WINDOW_SIZE;
    if (this.sampleCount < WINDOW_SIZE) this.sampleCount++;

    if (this.gpuExt && this.activeQuery) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      gl.endQuery(this.gpuExt.TIME_ELAPSED_EXT);
      this.pendingQueries.push(this.activeQuery);
      this.activeQuery = null;
    }
  }

  private pollGpuQueries(gl: WebGL2RenderingContext) {
    if (!this.gpuExt || this.pendingQueries.length === 0) return;
    const disjoint = gl.getParameter(this.gpuExt.GPU_DISJOINT_EXT);
    while (this.pendingQueries.length > 0) {
      const q = this.pendingQueries[0];
      const available = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE);
      if (!available) break;
      this.pendingQueries.shift();
      if (!disjoint) {
        const ns = Number(gl.getQueryParameter(q, gl.QUERY_RESULT) || 0);
        if (ns > 0) {
          const ms = ns / 1_000_000;
          this.gpuFrameMs = this.gpuFrameMs === null ? ms : this.gpuFrameMs * 0.8 + ms * 0.2;
        }
      }
      gl.deleteQuery(q);
    }
  }

  public recordNetRx() {
    this.netRxCount++;
    this.flushNetWindow();
  }

  public recordNetTx() {
    this.netTxCount++;
    this.flushNetWindow();
  }

  private flushNetWindow() {
    const now = performance.now();
    const elapsed = (now - this.netWindowStart) / 1000;
    if (elapsed >= 1.0) {
      this.netRxHz = Math.round(this.netRxCount / elapsed);
      this.netTxHz = Math.round(this.netTxCount / elapsed);
      this.netRxCount = 0;
      this.netTxCount = 0;
      this.netWindowStart = now;
    }
  }

  public getDynamicScale(): number {
    return this.dynamicScale;
  }

  public getFps(): number {
    return this.computeFrameStats().fps;
  }

  public resetDynamicScale() {
    this.dynamicScale = 1.0;
    this.lowFpsAccumSec = 0;
    this.highFpsAccumSec = 0;
  }

  /**
   * Smooth hysteresis dynamic-resolution & auto-tier step-down controller.
   * Returns `{ scaleChanged, requestAutoStepDown }`.
   */
  public evaluateAdaptive(
    dt: number,
    settings: GraphicsSettings,
  ): { scaleChanged: boolean; requestAutoStepDown: boolean } {
    if (this.isSoftwareGl || this.sampleCount < 45) {
      return { scaleChanged: false, requestAutoStepDown: false };
    }

    const stats = this.computeFrameStats();
    const targetMs = 1000 / Math.max(30, settings.targetFps);
    const now = performance.now();

    let scaleChanged = false;
    let requestAutoStepDown = false;

    if (stats.avgMs > targetMs * 1.24) {
      this.lowFpsAccumSec += dt;
      this.highFpsAccumSec = 0;
    } else if (stats.avgMs < targetMs * 0.84) {
      this.highFpsAccumSec += dt;
      this.lowFpsAccumSec = 0;
    } else {
      this.lowFpsAccumSec = Math.max(0, this.lowFpsAccumSec - dt * 0.5);
      this.highFpsAccumSec = Math.max(0, this.highFpsAccumSec - dt * 0.5);
    }

    // Hysteresis + 4s cooldown for dynamic resolution
    if (settings.dynamicResolution && now - this.lastScaleChangeMs > 4000) {
      if (this.lowFpsAccumSec >= 2.6 && this.dynamicScale > 0.65) {
        this.dynamicScale = Math.max(0.65, +(this.dynamicScale - 0.08).toFixed(2));
        this.lastScaleChangeMs = now;
        this.lowFpsAccumSec = 0;
        scaleChanged = true;
      } else if (this.highFpsAccumSec >= 5.0 && this.dynamicScale < 1.0) {
        this.dynamicScale = Math.min(1.0, +(this.dynamicScale + 0.05).toFixed(2));
        this.lastScaleChangeMs = now;
        this.highFpsAccumSec = 0;
        scaleChanged = true;
      }
    }

    // Hysteresis + 8s cooldown for Auto-mode progressive quality step-down
    if (
      settings.preset === 'auto' &&
      this.lowFpsAccumSec >= 4.5 &&
      now - this.lastAutoDowngradeMs > 8000
    ) {
      this.lastAutoDowngradeMs = now;
      this.lowFpsAccumSec = 0;
      requestAutoStepDown = true;
    }

    return { scaleChanged, requestAutoStepDown };
  }

  private computeFrameStats() {
    const n = this.sampleCount;
    if (n === 0) {
      return { avgMs: 16.6, p95Ms: 16.6, low1Fps: 60, cpuMs: 4.0, fps: 60 };
    }
    let sum = 0;
    let cpuSum = 0;
    for (let i = 0; i < n; i++) {
      const v = this.frameTimes[i];
      sum += v;
      cpuSum += this.cpuTimes[i];
      this.sortedScratch[i] = v;
    }
    const slice = this.sortedScratch.subarray(0, n);
    slice.sort();
    const avgMs = sum / n;
    const cpuMs = cpuSum / n;
    const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
    const p99Idx = Math.min(n - 1, Math.floor(n * 0.99));
    const p95Ms = slice[p95Idx];
    const p99Ms = slice[p99Idx];
    return {
      avgMs,
      p95Ms,
      low1Fps: Math.max(1, Math.round(1000 / Math.max(1, p99Ms))),
      cpuMs,
      fps: Math.max(1, Math.round(1000 / Math.max(1, avgMs))),
    };
  }

  public getSnapshot(
    renderer: THREE.WebGLRenderer,
    settings: GraphicsSettings,
    extra: {
      actualWidth: number;
      actualHeight: number;
      effectiveScale: number;
      activeParticles: number;
      activeLights: number;
      lodCounts?: { high: number; mid: number; low: number };
      pingMs: number;
    },
  ): PerformanceSnapshot {
    this.flushNetWindow();
    const stats = this.computeFrameStats();
    const info = renderer.info;
    // Honest client-side VRAM estimate: framebuffer + textures + shadow map (labeled as estimate in UI)
    const fbMb = (extra.actualWidth * extra.actualHeight * 16) / (1024 * 1024);
    const shadowMb =
      settings.shadowResolution > 0
        ? (settings.shadowResolution * settings.shadowResolution * 4) / (1024 * 1024)
        : 0;
    const texEstMb = info.memory.textures * (settings.textureResolution >= 2048 ? 2.4 : 0.95);
    const geoEstMb = info.memory.geometries * 0.08;

    return {
      fps: stats.fps,
      avgFrameMs: +stats.avgMs.toFixed(1),
      p95FrameMs: +stats.p95Ms.toFixed(1),
      low1PercentFps: stats.low1Fps,
      cpuFrameMs: +stats.cpuMs.toFixed(1),
      gpuFrameMs: this.gpuFrameMs !== null ? +this.gpuFrameMs.toFixed(2) : null,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      estimatedVramMb: Math.round(fbMb + shadowMb + texEstMb + geoEstMb),
      actualWidth: extra.actualWidth,
      actualHeight: extra.actualHeight,
      effectiveScale: +extra.effectiveScale.toFixed(2),
      activeParticles: extra.activeParticles,
      activeLights: extra.activeLights,
      lodHighCount: extra.lodCounts?.high ?? 0,
      lodMidCount: extra.lodCounts?.mid ?? 0,
      lodLowCount: extra.lodCounts?.low ?? 0,
      netPingMs: extra.pingMs,
      netRxHz: this.netRxHz,
      netTxHz: this.netTxHz,
      tierLabel:
        settings.preset === 'auto'
          ? `自动 (${TIER_LABELS[settings.resolvedTier]})`
          : TIER_LABELS[settings.preset],
      preset: settings.preset,
      gpuName: this.gpuName,
      isSoftwareGl: this.isSoftwareGl,
    };
  }

  public dispose(renderer: THREE.WebGLRenderer) {
    if (!this.gpuExt) return;
    try {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (this.activeQuery) gl.deleteQuery(this.activeQuery);
      for (const q of this.pendingQueries) gl.deleteQuery(q);
    } catch {
      // Ignore context-already-lost errors
    }
    this.activeQuery = null;
    this.pendingQueries = [];
  }
}
