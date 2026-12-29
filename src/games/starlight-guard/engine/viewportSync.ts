import type * as THREE from 'three';
import type { QualityTier } from '../../../shared/starlightProtocol';

export interface ViewportMetrics {
  width: number;
  height: number;
  pixelRatio: number;
  drawingWidth: number;
  drawingHeight: number;
  aspect: number;
}

export interface ViewportSizeTarget {
  getBoundingClientRect?: () => { width: number; height: number };
  clientWidth?: number;
  clientHeight?: number;
}

export interface ViewportRendererLike {
  domElement: {
    style: {
      display: string;
      width: string;
      height: string;
    };
  };
  setPixelRatio: (value: number) => void;
  setSize: (width: number, height: number, updateStyle?: boolean) => void;
}

export interface ViewportCameraLike {
  aspect: number;
  updateProjectionMatrix: () => void;
}

export function computeViewportMetrics(
  rawWidth: number,
  rawHeight: number,
  devicePixelRatio: number,
  qualityTier: QualityTier,
  isSoftwareGl: boolean,
): ViewportMetrics | null {
  const width = Math.round(rawWidth);
  const height = Math.round(rawHeight);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }

  let pixelRatio = 1;
  if (!isSoftwareGl && qualityTier !== 'low') {
    const cap = qualityTier === 'medium' ? 1.35 : 2;
    const area = Math.max(1, width * height);
    const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
    pixelRatio = Math.min(safeDpr, cap, Math.sqrt(4150000 / area));
  }
  pixelRatio = Math.max(0.5, Math.round(pixelRatio * 1000) / 1000);

  return {
    width,
    height,
    pixelRatio,
    drawingWidth: Math.max(1, Math.round(width * pixelRatio)),
    drawingHeight: Math.max(1, Math.round(height * pixelRatio)),
    aspect: width / Math.max(1, height),
  };
}

export interface ViewportSyncOptions {
  container: ViewportSizeTarget;
  renderer: ViewportRendererLike;
  camera: ViewportCameraLike;
  getQualityTier: () => QualityTier;
  isSoftwareGl: boolean;
  getDevicePixelRatio?: () => number;
  onSynced?: (metrics: ViewportMetrics) => void;
}

/**
 * Single source of truth synchronizing container CSS bounds -> WebGL drawing buffer
 * (with updateStyle = false so canvas CSS stays 100% x 100%), camera aspect ratio,
 * DPR cap per quality tier, and HUD projection dimensions across rotation/resize.
 */
export class ViewportSyncController {
  private readonly container: ViewportSizeTarget;
  private readonly renderer: ViewportRendererLike;
  private readonly camera: ViewportCameraLike;
  private readonly getQualityTier: () => QualityTier;
  private readonly isSoftwareGl: boolean;
  private readonly getDevicePixelRatio: () => number;
  private readonly onSynced?: (metrics: ViewportMetrics) => void;

  private observer: ResizeObserver | null = null;
  private pendingRaf: number | null = null;
  private disposed = false;

  public width = 1366;
  public height = 768;
  public pixelRatio = 1;
  public syncCount = 0;

  constructor(options: ViewportSyncOptions) {
    this.container = options.container;
    this.renderer = options.renderer;
    this.camera = options.camera;
    this.getQualityTier = options.getQualityTier;
    this.isSoftwareGl = options.isSoftwareGl;
    this.getDevicePixelRatio =
      options.getDevicePixelRatio ??
      (() => (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1));
    this.onSynced = options.onSynced;

    // Keep CSS sizing strictly fluid so Three.js never stamps stale px dimensions onto the canvas
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.bind();
  }

  private readContainerSize(): { width: number; height: number } {
    if (typeof this.container.getBoundingClientRect === 'function') {
      const rect = this.container.getBoundingClientRect();
      if (rect && (rect.width > 0 || rect.height > 0)) {
        return { width: rect.width, height: rect.height };
      }
    }
    return {
      width: this.container.clientWidth ?? 0,
      height: this.container.clientHeight ?? 0,
    };
  }

  public syncNow(force = false): ViewportMetrics | null {
    if (this.disposed) return null;
    const raw = this.readContainerSize();
    const metrics = computeViewportMetrics(
      raw.width,
      raw.height,
      this.getDevicePixelRatio(),
      this.getQualityTier(),
      this.isSoftwareGl,
    );
    if (!metrics) return null;

    const unchanged =
      !force &&
      this.syncCount > 0 &&
      metrics.width === this.width &&
      metrics.height === this.height &&
      Math.abs(metrics.pixelRatio - this.pixelRatio) < 1e-4;
    if (unchanged) {
      return metrics;
    }

    this.width = metrics.width;
    this.height = metrics.height;
    this.pixelRatio = metrics.pixelRatio;
    this.syncCount += 1;

    this.renderer.setPixelRatio(metrics.pixelRatio);
    // CRITICAL: updateStyle = false keeps canvas CSS at width: 100%; height: 100%
    this.renderer.setSize(metrics.width, metrics.height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = metrics.aspect;
    this.camera.updateProjectionMatrix();
    this.onSynced?.(metrics);
    return metrics;
  }

  public scheduleSync = (): void => {
    if (this.disposed) return;
    if (typeof requestAnimationFrame !== 'function') {
      this.syncNow(false);
      return;
    }
    if (this.pendingRaf !== null) return;
    this.pendingRaf = requestAnimationFrame(() => {
      this.pendingRaf = null;
      this.syncNow(false);
    });
  };

  private bind(): void {
    if (typeof ResizeObserver === 'function' && this.container instanceof Element) {
      this.observer = new ResizeObserver(() => {
        this.scheduleSync();
      });
      this.observer.observe(this.container);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.scheduleSync);
      window.addEventListener('orientationchange', this.scheduleSync);
      window.visualViewport?.addEventListener('resize', this.scheduleSync);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.pendingRaf !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.pendingRaf);
      this.pendingRaf = null;
    }
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.scheduleSync);
      window.removeEventListener('orientationchange', this.scheduleSync);
      window.visualViewport?.removeEventListener('resize', this.scheduleSync);
    }
  }
}

export type ThreeViewportCamera = THREE.PerspectiveCamera;
