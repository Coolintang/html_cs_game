import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildBerth4PmremEnv } from '../berth4Atmosphere';
import { buildAtmosphericPmremEnv, type MAP_SKY_PRESETS } from '../realisticPbr';
import type { DebugRenderToggles, GraphicsSettings } from './types';

export interface MapAtmosphereConfig {
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity?: number;
  sunDir?: THREE.Vector3;
  useStormPmrem?: boolean;
  skyPresetKey?: keyof typeof MAP_SKY_PRESETS;
}

const _focusVec = new THREE.Vector3();
const _snappedPos = new THREE.Vector3();

/**
 * Unified lighting, sky-matched PMREM IBL, cascaded/player-tracked directional shadows,
 * dynamic muzzle flash light, and synchronized 3-point viewmodel lighting rig.
 */
export class LightingManager {
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly fillAmbient: THREE.AmbientLight;
  public readonly muzzleWorldLight: THREE.PointLight;

  public readonly vmHemiLight: THREE.HemisphereLight;
  public readonly vmSunLight: THREE.DirectionalLight;
  public readonly vmRimLight: THREE.DirectionalLight;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private viewmodelScene: THREE.Scene;
  private fallbackEnvTex: THREE.Texture | null = null;
  private mapEnvTextures = new Map<string, THREE.Texture>();
  private currentEnvTex: THREE.Texture | null = null;

  private sunDir = new THREE.Vector3(0.58, 0.62, 0.52).normalize();
  private shadowHalfExtent = 78;
  private lastShadowSnapX = Number.NaN;
  private lastShadowSnapZ = Number.NaN;
  private muzzleLightLife = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    viewmodelScene: THREE.Scene,
    private readonly isSoftwareGl: boolean,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.viewmodelScene = viewmodelScene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    this.fallbackEnvTex = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.currentEnvTex = this.fallbackEnvTex;
    this.scene.environment = this.fallbackEnvTex;
    this.viewmodelScene.environment = this.fallbackEnvTex;

    // 1. Sky-to-ground bounce HemisphereLight (warm-cool painterly balance)
    this.hemiLight = new THREE.HemisphereLight(0xaad8f5, 0x7a6852, 0.92);
    this.scene.add(this.hemiLight);

    // 2. Gentle indoor bounce ambient floor so interior corners never crush to pure black
    this.fillAmbient = new THREE.AmbientLight(0xd9e4ec, 0.18);
    this.scene.add(this.fillAmbient);

    // 3. Primary Sun DirectionalLight with tight texel-snapped PCFSoft shadows
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
    this.sunLight.position.set(52, 74, 44);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 8;
    this.sunLight.shadow.camera.far = 230;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.022;
    this.sunLight.shadow.radius = 2.4;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 4. Cool/warm opposite-azimuth architectural rim light for crisp 3D depth & character readability
    this.rimLight = new THREE.DirectionalLight(0x88b4d8, 0.45);
    this.rimLight.position.set(-48, 32, -46);
    this.scene.add(this.rimLight);

    // 5. Dynamic world muzzle flash light (lights nearby walls, ground, and characters briefly on fire)
    this.muzzleWorldLight = new THREE.PointLight(0xffb85c, 0, 12, 2);
    this.muzzleWorldLight.visible = false;
    this.scene.add(this.muzzleWorldLight);

    // 6. Synchronized 3-point ViewModel lighting (key sun + sky/ground fill + crisp brass/steel rim)
    this.vmHemiLight = new THREE.HemisphereLight(0xdcf0ff, 0x8d765c, 1.05);
    this.vmSunLight = new THREE.DirectionalLight(0xfff4d8, 1.95);
    this.vmSunLight.position.set(2.4, 3.8, 2.2);
    this.vmRimLight = new THREE.DirectionalLight(0x7cc4e8, 0.72);
    this.vmRimLight.position.set(-2.6, 1.8, -2.0);
    this.viewmodelScene.add(this.vmHemiLight, this.vmSunLight, this.vmRimLight);

    this.updateShadowFrustum(78);
  }

  public getSunDir(): THREE.Vector3 {
    return this.sunDir;
  }

  public applyMapAtmosphere(cfg: MapAtmosphereConfig, settings: GraphicsSettings, toggles: DebugRenderToggles) {
    this.scene.background = new THREE.Color(cfg.skyColor);
    this.scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);

    this.sunLight.color.setHex(cfg.sunColor);
    this.sunLight.intensity = cfg.sunIntensity;
    this.hemiLight.color.setHex(cfg.hemiSky);
    this.hemiLight.groundColor.setHex(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity ?? 0.92;

    if (cfg.sunDir) {
      this.sunDir.copy(cfg.sunDir).normalize();
    } else {
      this.sunDir.set(0.58, 0.62, 0.52).normalize();
    }

    this.rimLight.color.setHex(cfg.useStormPmrem ? 0x567ba0 : 0x8cb8dc);
    this.rimLight.intensity = cfg.useStormPmrem ? 0.36 : 0.46;
    this.fillAmbient.intensity = cfg.useStormPmrem ? 0.22 : 0.16;

    // Sky-matched PMREM cubemap for physically coherent IBL reflections on copper, steel, glass & wet ground
    if (cfg.useStormPmrem) {
      let tex = this.mapEnvTextures.get('berth4');
      if (!tex) {
        tex = buildBerth4PmremEnv(this.renderer);
        this.mapEnvTextures.set('berth4', tex);
      }
      this.currentEnvTex = tex;
      this.renderer.toneMappingExposure = 1.05;
    } else if (cfg.skyPresetKey) {
      let tex = this.mapEnvTextures.get(cfg.skyPresetKey);
      if (!tex) {
        tex = buildAtmosphericPmremEnv(this.renderer, cfg.skyPresetKey);
        this.mapEnvTextures.set(cfg.skyPresetKey, tex);
      }
      this.currentEnvTex = tex;
      this.renderer.toneMappingExposure = cfg.skyPresetKey === 'mirage' ? 1.04 : 1.02;
    } else {
      this.currentEnvTex = this.fallbackEnvTex;
      this.renderer.toneMappingExposure = 1.0;
    }

    this.applyQuality(settings, toggles, this.isSoftwareGl);

    // Sync viewmodel lighting colors with active map sun & sky
    this.vmSunLight.color.setHex(cfg.sunColor);
    this.vmHemiLight.color.setHex(cfg.hemiSky);
    this.vmHemiLight.groundColor.setHex(cfg.hemiGround);
    this.vmHemiLight.intensity = cfg.useStormPmrem ? 0.92 : 1.08;
    this.vmRimLight.color.setHex(cfg.useStormPmrem ? 0x6ea0cc : 0x90d0f0);

    // Force immediate shadow anchor update
    this.lastShadowSnapX = Number.NaN;
    this.updateShadowFocus(0, 0, true);
  }

  public applyQuality(
    settings: GraphicsSettings,
    toggles: DebugRenderToggles,
    isSoftwareGl: boolean,
  ) {
    const shadowsAllowed = !isSoftwareGl && toggles.shadows && settings.shadowResolution > 0;
    this.renderer.shadowMap.enabled = shadowsAllowed;
    this.sunLight.castShadow = shadowsAllowed;

    const targetMapSize = Math.min(
      settings.shadowResolution || 512,
      this.renderer.capabilities.maxTextureSize,
    );
    if (
      shadowsAllowed &&
      (this.sunLight.shadow.mapSize.x !== targetMapSize ||
        this.sunLight.shadow.mapSize.y !== targetMapSize)
    ) {
      this.sunLight.shadow.mapSize.set(targetMapSize, targetMapSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    // Tight shadow frustum around focus boosts texel density dramatically and eliminates jagged shadows
    const desiredExtent = THREE.MathUtils.clamp(settings.shadowDistance * 0.65, 36, 118);
    this.updateShadowFrustum(desiredExtent);

    this.rimLight.visible = settings.lightingQuality !== 'low';

    // Environment reflection intensity scales cleanly with reflection setting & F8 toggle
    const envEnabled = toggles.reflections && settings.reflections !== 'off';
    this.scene.environment = envEnabled ? this.currentEnvTex : null;
    this.viewmodelScene.environment = this.currentEnvTex ?? this.fallbackEnvTex;
    this.scene.environmentIntensity =
      !envEnabled
        ? 0.0
        : settings.reflections === 'high'
          ? 1.12
          : settings.reflections === 'medium'
            ? 0.85
            : 0.55;
  }

  private updateShadowFrustum(halfExtent: number) {
    this.shadowHalfExtent = halfExtent;
    const cam = this.sunLight.shadow.camera;
    cam.left = -halfExtent;
    cam.right = halfExtent;
    cam.top = halfExtent;
    cam.bottom = -halfExtent;
    cam.near = 6;
    cam.far = Math.max(210, halfExtent * 3.1);
    cam.updateProjectionMatrix();
  }

  /**
   * Snap directional shadow frustum to texel grid around the player position.
   * Eliminates shadow shimmering/crawling during camera movement!
   */
  public updateShadowFocus(x: number, z: number, force = false) {
    if (!this.sunLight.castShadow) return;
    const mapSize = Math.max(512, this.sunLight.shadow.mapSize.x);
    const worldTexel = (this.shadowHalfExtent * 2) / mapSize;
    const snapStep = Math.max(worldTexel * 8, 1.5);
    const sx = Math.round(x / snapStep) * snapStep;
    const sz = Math.round(z / snapStep) * snapStep;
    if (!force && sx === this.lastShadowSnapX && sz === this.lastShadowSnapZ) return;

    this.lastShadowSnapX = sx;
    this.lastShadowSnapZ = sz;
    _focusVec.set(sx, 0, sz);
    _snappedPos.copy(_focusVec).addScaledVector(this.sunDir, Math.max(96, this.shadowHalfExtent * 1.45));
    this.sunLight.target.position.copy(_focusVec);
    this.sunLight.position.copy(_snappedPos);
    this.sunLight.target.updateMatrixWorld();
  }

  public triggerWorldMuzzleFlash(worldPos: THREE.Vector3, silenced = false, enabled = true) {
    if (!enabled) return;
    this.muzzleWorldLight.position.copy(worldPos);
    this.muzzleWorldLight.intensity = silenced ? 3.5 : 16.0;
    this.muzzleWorldLight.visible = true;
    this.muzzleLightLife = silenced ? 0.032 : 0.055;
  }

  public updateDynamicLights(dt: number) {
    if (this.muzzleLightLife > 0) {
      this.muzzleLightLife = Math.max(0, this.muzzleLightLife - dt);
      if (this.muzzleLightLife <= 0) {
        this.muzzleWorldLight.intensity = 0;
        this.muzzleWorldLight.visible = false;
      } else {
        this.muzzleWorldLight.intensity *= Math.exp(-dt * 38);
      }
    }
  }

  public countActiveLights(): number {
    let count = 2; // hemi + sun
    if (this.rimLight.visible) count++;
    if (this.muzzleWorldLight.visible) count++;
    return count;
  }

  public dispose() {
    this.fallbackEnvTex?.dispose();
    this.fallbackEnvTex = null;
    this.mapEnvTextures.forEach((tex) => tex.dispose());
    this.mapEnvTextures.clear();
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
  }
}
