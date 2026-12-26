import * as THREE from 'three';
import type { BenchmarkResult, GpuCapabilityInfo, QualityTier } from './types';

const BENCHMARK_STORAGE_KEY = 'saltline_gpu_benchmark_v2';

type ConcreteTier = Exclude<QualityTier, 'auto' | 'custom'>;

export function probeGpuCapabilities(renderer?: THREE.WebGLRenderer): GpuCapabilityInfo {
  const isMobile =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  let gl: WebGL2RenderingContext | null = null;
  let ownsContext = false;
  try {
    if (renderer) {
      gl = renderer.getContext() as WebGL2RenderingContext;
    } else if (typeof document !== 'undefined') {
      const probe = document.createElement('canvas');
      gl = probe.getContext('webgl2');
      ownsContext = true;
    }
  } catch {
    gl = null;
  }

  if (!gl) {
    return {
      webgl2: false,
      isSoftwareGl: true,
      rendererName: 'Software / Unavailable',
      vendorName: 'Unknown',
      maxTextureSize: 1024,
      maxAnisotropy: 1,
      maxSamples: 0,
      hasGpuTimer: false,
      devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      isMobile,
    };
  }

  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = String(
    gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || 'WebGL2 Renderer',
  );
  const vendorName = String(
    gl.getParameter(dbg ? dbg.UNMASKED_VENDOR_WEBGL : gl.VENDOR) || 'Unknown',
  );
  const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);
  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);
  const anisoExt =
    gl.getExtension('EXT_texture_filter_anisotropic') ||
    gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  const maxAnisotropy = anisoExt
    ? Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4)
    : 1;
  const maxSamples = Number(gl.getParameter(gl.MAX_SAMPLES) || 0);
  const hasGpuTimer = Boolean(gl.getExtension('EXT_disjoint_timer_query_webgl2'));

  if (ownsContext) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  return {
    webgl2: true,
    isSoftwareGl,
    rendererName,
    vendorName,
    maxTextureSize,
    maxAnisotropy,
    maxSamples,
    hasGpuTimer,
    devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    isMobile,
  };
}

export function loadSavedBenchmark(): BenchmarkResult | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(BENCHMARK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BenchmarkResult;
    if (!parsed || typeof parsed.recommendedTier !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveBenchmarkResult(res: BenchmarkResult): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(BENCHMARK_STORAGE_KEY, JSON.stringify(res));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Runs a fast, real GPU micro-benchmark on the active WebGLRenderer using an
 * offscreen PBR + shadow + instanced workload so tier selection is based on
 * measured frame times rather than GPU string guessing alone.
 */
export function runGraphicsBenchmark(
  renderer: THREE.WebGLRenderer,
  caps: GpuCapabilityInfo,
): BenchmarkResult {
  if (caps.isSoftwareGl) {
    const res: BenchmarkResult = {
      score: 18,
      avgFrameMs: 42.0,
      p95FrameMs: 56.0,
      recommendedTier: 'low',
      gpuName: caps.rendererName,
      timestamp: Date.now(),
    };
    saveBenchmarkResult(res);
    return res;
  }

  const prevTarget = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  const prevShadow = renderer.shadowMap.enabled;

  const rt = new THREE.WebGLRenderTarget(1280, 720, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.UnsignedByteType,
  });

  const bScene = new THREE.Scene();
  const bCam = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 120);
  bCam.position.set(0, 6, 14);
  bCam.lookAt(0, 1.5, 0);

  const hemi = new THREE.HemisphereLight(0x9ed6ff, 0x665842, 0.9);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(12, 18, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  bScene.add(hemi, sun);

  const groundGeo = new THREE.PlaneGeometry(40, 40);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x8b7e66, roughness: 0.82 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  bScene.add(ground);

  // Representative 140-instance PBR + shadow mesh cluster
  const boxGeo = new THREE.BoxGeometry(0.9, 1.8, 0.9);
  const boxMat = new THREE.MeshStandardMaterial({
    color: 0xc29568,
    roughness: 0.45,
    metalness: 0.35,
  });
  const inst = new THREE.InstancedMesh(boxGeo, boxMat, 140);
  inst.castShadow = true;
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 140; i++) {
    const ring = 2.5 + (i % 7) * 1.4;
    const ang = (i / 140) * Math.PI * 6;
    dummy.position.set(Math.cos(ang) * ring, 0.9, Math.sin(ang) * ring);
    dummy.rotation.set(0, ang, 0);
    dummy.scale.set(1, 0.7 + (i % 5) * 0.25, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  bScene.add(inst);

  renderer.autoClear = true;
  renderer.shadowMap.enabled = true;
  renderer.setRenderTarget(rt);

  // Warmup pass (compiles shader + uploads buffers)
  renderer.render(bScene, bCam);
  const gl = renderer.getContext();
  gl.finish();

  const samples: number[] = [];
  const iterations = caps.isMobile ? 8 : 14;
  for (let i = 0; i < iterations; i++) {
    bCam.position.x = Math.sin(i * 0.4) * 10;
    bCam.lookAt(0, 1.5, 0);
    const t0 = performance.now();
    renderer.render(bScene, bCam);
    gl.finish();
    samples.push(Math.max(0.2, performance.now() - t0));
  }

  renderer.setRenderTarget(prevTarget);
  renderer.autoClear = prevAutoClear;
  renderer.shadowMap.enabled = prevShadow;

  // Dispose temporary benchmark GPU assets cleanly
  rt.dispose();
  groundGeo.dispose();
  groundMat.dispose();
  boxGeo.dispose();
  boxMat.dispose();
  inst.dispose();
  if (sun.shadow.map) sun.shadow.map.dispose();

  samples.sort((a, b) => a - b);
  const avgFrameMs = samples.reduce((a, b) => a + b, 0) / samples.length;
  const p95FrameMs = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))];

  // Combine measured timing with hardware limits (mobile gets sensible thermal headroom)
  let recommendedTier: ConcreteTier;
  if (caps.isMobile) {
    if (avgFrameMs <= 5.5 && caps.maxTextureSize >= 4096) recommendedTier = 'high';
    else if (avgFrameMs <= 11.5) recommendedTier = 'medium';
    else if (avgFrameMs <= 20) recommendedTier = 'low';
    else recommendedTier = 'potato';
  } else {
    if (avgFrameMs <= 2.6 && caps.maxTextureSize >= 4096) recommendedTier = 'ultra';
    else if (avgFrameMs <= 6.0 && caps.maxTextureSize >= 2048) recommendedTier = 'high';
    else if (avgFrameMs <= 12.5) recommendedTier = 'medium';
    else if (avgFrameMs <= 22.0) recommendedTier = 'low';
    else recommendedTier = 'potato';
  }

  const score = Math.max(10, Math.min(100, Math.round(100 - avgFrameMs * 3.4)));
  const result: BenchmarkResult = {
    score,
    avgFrameMs: +avgFrameMs.toFixed(2),
    p95FrameMs: +p95FrameMs.toFixed(2),
    recommendedTier,
    gpuName: caps.rendererName,
    timestamp: Date.now(),
  };
  saveBenchmarkResult(result);
  return result;
}
