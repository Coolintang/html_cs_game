import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import type { DebugRenderToggles, GraphicsSettings } from './types';

/**
 * Saltline Compose Pass:
 * Reads READ-ONLY `tSceneColor` + `tSceneDepth` from the dedicated non-ping-ponged `sceneTarget`
 * (eliminating any possibility of a WebGL2 depth-attachment feedback loop flicker!)
 * and outputs graded linear HDR into EffectComposer's color-only writeBuffer.
 */
const SaltlineComposeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tSceneColor: { value: null as THREE.Texture | null },
    tSceneDepth: { value: null as THREE.DepthTexture | null },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uCameraNear: { value: 0.12 },
    uCameraFar: { value: 520.0 },
    uAoStrength: { value: 0.0 },
    uAoRadiusPx: { value: 6.0 },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.72) },
    uSunVisible: { value: 0.0 },
    uGodRayStrength: { value: 0.0 },
    uSharpen: { value: 0.25 },
    uWarmth: { value: 0.06 },
    uVibrance: { value: 0.14 },
    uVignette: { value: 0.0 },
    uGrain: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    precision highp float;
    uniform sampler2D tSceneColor;
    uniform sampler2D tSceneDepth;
    uniform vec2 uResolution;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uAoStrength;
    uniform float uAoRadiusPx;
    uniform vec2 uSunScreenPos;
    uniform float uSunVisible;
    uniform float uGodRayStrength;
    uniform float uSharpen;
    uniform float uWarmth;
    uniform float uVibrance;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uTime;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float linearizeDepth(float d) {
      float z = d * 2.0 - 1.0;
      return (2.0 * uCameraNear * uCameraFar) / max(0.0001, (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear)));
    }

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec4 base = texture2D(tSceneColor, vUv);
      vec3 col = base.rgb;

      // 1. Zero-feedback-loop Depth-Buffer Contact SSAO
      if (uAoStrength > 0.01) {
        float rawD = texture2D(tSceneDepth, vUv).r;
        if (rawD < 0.9992) {
          float centerZ = linearizeDepth(rawD);
          if (centerZ < 95.0) {
            float rot = hash12(gl_FragCoord.xy) * 6.28318;
            float cr = cos(rot);
            float sr = sin(rot);
            mat2 rotM = mat2(cr, -sr, sr, cr);
            vec2 rad = texel * uAoRadiusPx * clamp(14.0 / max(centerZ, 3.0), 0.45, 2.0);
            float occ = 0.0;
            vec2 dirs[8];
            dirs[0] = vec2(1.0, 0.0);
            dirs[1] = vec2(-1.0, 0.0);
            dirs[2] = vec2(0.0, 1.0);
            dirs[3] = vec2(0.0, -1.0);
            dirs[4] = vec2(0.707, 0.707);
            dirs[5] = vec2(-0.707, 0.707);
            dirs[6] = vec2(0.707, -0.707);
            dirs[7] = vec2(-0.707, -0.707);
            for (int i = 0; i < 8; i++) {
              vec2 suv = clamp(vUv + (rotM * dirs[i]) * rad, vec2(0.002), vec2(0.998));
              float sz = linearizeDepth(texture2D(tSceneDepth, suv).r);
              float dz = centerZ - sz;
              float rangeFade = 1.0 - smoothstep(0.18, 2.0, abs(dz));
              occ += smoothstep(0.06, 0.65, dz) * rangeFade;
            }
            float distFade = 1.0 - smoothstep(40.0, 92.0, centerZ);
            float ao = 1.0 - clamp((occ / 8.0) * uAoStrength * distFade, 0.0, 0.46);
            col *= ao;
          }
        }
      }

      // 2. Contrast-Adaptive Sharpening (CAS-lite)
      if (uSharpen > 0.01) {
        vec3 n = texture2D(tSceneColor, vUv + vec2(0.0, texel.y)).rgb;
        vec3 s = texture2D(tSceneColor, vUv - vec2(0.0, texel.y)).rgb;
        vec3 e = texture2D(tSceneColor, vUv + vec2(texel.x, 0.0)).rgb;
        vec3 w = texture2D(tSceneColor, vUv - vec2(texel.x, 0.0)).rgb;
        vec3 mn = min(col, min(min(n, s), min(e, w)));
        vec3 mx = max(col, max(max(n, s), max(e, w)));
        vec3 blur = (n + s + e + w) * 0.25;
        float contrast = clamp(length(mx - mn) * 1.4, 0.0, 1.0);
        float weight = uSharpen * 0.52 * (1.0 - contrast * 0.45);
        col = max(vec3(0.0), col + (col - blur) * weight);
      }

      // 3. Subtle directional solar volumetric scattering (God Rays) only when facing sun
      if (uGodRayStrength > 0.005 && uSunVisible > 0.01) {
        vec2 delta = (vUv - uSunScreenPos) * 0.065;
        vec2 sampleUv = vUv;
        vec3 rayAccum = vec3(0.0);
        float decay = 1.0;
        for (int i = 0; i < 6; i++) {
          sampleUv -= delta;
          vec3 sc = texture2D(tSceneColor, clamp(sampleUv, vec2(0.002), vec2(0.998))).rgb;
          float lum = dot(sc, vec3(0.2126, 0.7152, 0.0722));
          float bright = smoothstep(0.88, 2.2, lum);
          rayAccum += sc * bright * decay;
          decay *= 0.78;
        }
        float sunDist = length((vUv - uSunScreenPos) * vec2(uResolution.x / max(1.0, uResolution.y), 1.0));
        float radialMask = exp(-sunDist * 1.9);
        col += (rayAccum / 6.0) * vec3(1.06, 0.96, 0.78) * uGodRayStrength * uSunVisible * radialMask * 0.32;
      }

      // 4. Painterly coastal-film split-toning: warm sunlight highlights + crisp sea-teal shadows
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.95, 0.99, 1.04);
      vec3 highlightTint = vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.35, 1.0 - uWarmth * 0.55);
      col *= mix(shadowTint, highlightTint, smoothstep(0.08, 0.88, luma));

      // Gentle perceptual vibrance
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float sat = maxC > 0.001 ? (maxC - minC) / maxC : 0.0;
      vec3 gray = vec3(luma);
      col = mix(gray, col, 1.0 + uVibrance * (1.0 - sat * 0.75));

      // 5. Optional subtle lens vignette
      if (uVignette > 0.001) {
        vec2 centered = vUv - 0.5;
        float distSq = dot(centered, centered);
        float vig = 1.0 - smoothstep(0.18, 0.68, distSq) * uVignette;
        col *= vig;
      }

      // 6. Optional ultra-fine cinematic film grain
      if (uGrain > 0.001) {
        float g = (hash12(gl_FragCoord.xy + fract(uTime) * 137.0) - 0.5) * uGrain;
        col = max(vec3(0.0), col + g);
      }

      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

const _sunWorldPos = new THREE.Vector3();
const _sunNdc = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _sunDirNorm = new THREE.Vector3();

/**
 * Flicker-free HDR WebGL2 Post-Processing Pipeline:
 * 1) Renders world scene into dedicated `sceneTarget` (HalfFloat color + DepthTexture).
 * 2) Runs `EffectComposer` on SEPARATE color-only ping-pong targets (zero depth feedback loop!).
 * 3) SaltlineComposePass -> optional UnrealBloomPass -> single OutputPass -> optional FXAA.
 */
export class PostProcessingPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sceneTarget: THREE.WebGLRenderTarget;
  private sceneDepthTexture: THREE.DepthTexture;
  private composerTarget: THREE.WebGLRenderTarget;
  private composer: EffectComposer;
  private composePass: ShaderPass;
  private bloomPass: UnrealBloomPass;
  private outputPass: OutputPass;
  private fxaaPass: ShaderPass;

  private width = 1280;
  private height = 720;
  private isSoftwareGl: boolean;
  private active = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    isSoftwareGl: boolean,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = Math.max(320, width);
    this.height = Math.max(200, height);
    this.isSoftwareGl = isSoftwareGl;

    // 1. Dedicated read-only scene render target (NEVER part of EffectComposer ping-pong!)
    this.sceneDepthTexture = new THREE.DepthTexture(this.width, this.height);
    this.sceneDepthTexture.type = THREE.UnsignedIntType;
    this.sceneTarget = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: this.sceneDepthTexture,
    });

    // 2. Separate color-only HDR ping-pong target for EffectComposer (NO depthTexture => zero feedback loop!)
    this.composerTarget = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.composer = new EffectComposer(renderer, this.composerTarget);
    this.composer.setPixelRatio(1);
    this.composer.setSize(this.width, this.height);

    this.composePass = new ShaderPass(SaltlineComposeShader);
    this.composePass.uniforms.tSceneColor.value = this.sceneTarget.texture;
    this.composePass.uniforms.tSceneDepth.value = this.sceneDepthTexture;
    this.composePass.uniforms.uCameraNear.value = camera.near;
    this.composePass.uniforms.uCameraFar.value = camera.far;
    this.composePass.uniforms.uResolution.value.set(this.width, this.height);
    this.composePass.clear = true;
    this.composer.addPass(this.composePass);

    // High-threshold selective bloom (strictly preserves tactical readability)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(160, Math.round(this.width * 0.5)), Math.max(100, Math.round(this.height * 0.5))),
      0.22,
      0.34,
      1.12,
    );
    this.bloomPass.enabled = false;
    this.composer.addPass(this.bloomPass);

    // Single authoritative ACESFilmic tone mapping + sRGB encoding pass
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // Stable post-tonemap FXAA (works cleanly on sRGB buffer across all WebGL2 drivers)
    this.fxaaPass = new ShaderPass(FXAAShader);
    this.fxaaPass.uniforms.resolution.value.set(1 / this.width, 1 / this.height);
    this.fxaaPass.enabled = false;
    this.composer.addPass(this.fxaaPass);
  }

  public isActive(): boolean {
    return this.active;
  }

  public setSize(width: number, height: number) {
    const w = Math.max(320, Math.round(width));
    const h = Math.max(200, Math.round(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.sceneTarget.setSize(w, h);
    this.composer.setSize(w, h);
    this.composePass.uniforms.tSceneColor.value = this.sceneTarget.texture;
    this.composePass.uniforms.tSceneDepth.value = this.sceneTarget.depthTexture;
    this.bloomPass.resolution.set(Math.max(160, Math.round(w * 0.5)), Math.max(100, Math.round(h * 0.5)));
    this.composePass.uniforms.uResolution.value.set(w, h);
    this.fxaaPass.uniforms.resolution.value.set(1 / w, 1 / h);
  }

  public configure(settings: GraphicsSettings, toggles: DebugRenderToggles, mapWarmth = 0.06) {
    this.active = !this.isSoftwareGl && settings.postProcessing && toggles.postProcessing;

    const u = this.composePass.uniforms;
    const ao = settings.ambientOcclusion;
    u.uAoStrength.value = !this.active || ao === 'off' ? 0.0 : ao === 'high' ? 0.58 : ao === 'medium' ? 0.42 : 0.25;
    u.uAoRadiusPx.value = ao === 'high' ? 7.5 : ao === 'medium' ? 5.8 : 4.2;
    u.uCameraNear.value = this.camera.near;
    u.uCameraFar.value = this.camera.far;

    this.bloomPass.enabled = this.active && settings.bloom;
    this.bloomPass.strength = settings.preset === 'cinematic' ? 0.26 : 0.19;
    this.bloomPass.radius = 0.34;
    this.bloomPass.threshold = 1.12;

    u.uSharpen.value = settings.sharpening;
    u.uWarmth.value = mapWarmth;
    u.uVibrance.value = settings.preset === 'cinematic' ? 0.18 : 0.13;
    u.uVignette.value = settings.vignette ? (settings.preset === 'cinematic' ? 0.22 : 0.14) : 0.0;
    u.uGrain.value = settings.filmGrain ? 0.018 : 0.0;

    const raysEnabled = toggles.volumetricRays && settings.volumetricRays !== 'off';
    u.uGodRayStrength.value = !raysEnabled
      ? 0.0
      : settings.volumetricRays === 'high'
        ? 0.9
        : settings.volumetricRays === 'medium'
          ? 0.6
          : 0.34;

    this.fxaaPass.enabled = this.active && settings.antiAliasing !== 'off';
  }

  public updateSunProjection(sunDir: THREE.Vector3, elapsedSec: number) {
    if (!this.active) return;
    this.composePass.uniforms.uTime.value = elapsedSec;
    _sunDirNorm.copy(sunDir).normalize();
    this.camera.getWorldDirection(_camDir);
    const facing = _camDir.dot(_sunDirNorm);
    if (facing <= 0.18) {
      this.composePass.uniforms.uSunVisible.value = 0;
      return;
    }
    _sunWorldPos.copy(this.camera.position).addScaledVector(_sunDirNorm, 180);
    _sunNdc.copy(_sunWorldPos).project(this.camera);
    const sx = _sunNdc.x * 0.5 + 0.5;
    const sy = _sunNdc.y * 0.5 + 0.5;
    this.composePass.uniforms.uSunScreenPos.value.set(
      THREE.MathUtils.clamp(sx, -0.25, 1.25),
      THREE.MathUtils.clamp(sy, -0.25, 1.25),
    );
    this.composePass.uniforms.uSunVisible.value = THREE.MathUtils.smoothstep(facing, 0.22, 0.85);
  }

  public render() {
    // Pass 0: Render scene into dedicated sceneTarget (color + depth) with autoClear enabled
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = true;
    this.renderer.setRenderTarget(this.sceneTarget);
    this.renderer.clear(true, true, false);
    this.renderer.render(this.scene, this.camera);

    // Pass 1..N: Run EffectComposer on separate color-only ping-pong buffers (zero feedback loop)
    this.composer.render();

    // Always restore screen render target cleanly
    this.renderer.setRenderTarget(null);
    this.renderer.autoClear = prevAutoClear;
  }

  public dispose() {
    this.sceneDepthTexture.dispose();
    this.sceneTarget.dispose();
    this.composePass.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.fxaaPass.dispose();
    this.composerTarget.dispose();
    this.composer.dispose();
  }
}
