/**
 * Part 4 (pulled forward) — Post-processing "looks real" stack.
 *
 * The campus is a STATIC scene, which is the single biggest advantage this project has
 * over a normal game: anything that can be baked should be baked, and anything that
 * cannot should be done in screen space at half resolution.
 *
 * Pipeline, in order:
 *   RenderPass
 *   Bloom       — half resolution. Only what is genuinely bright (sun off glass,
 *                 lamp filaments) is meant to bloom.
 *   Vignette    — near-free, adds lens realism.
 *   SMAA        — antialiasing last, after tone mapping.
 *   ToneMapping — ACES filmic, matching the look already approved, applied ONCE.
 *
 * AMBIENT OCCLUSION IS GONE, AND IT IS NOT COMING BACK.
 *
 * N8AO used to sit between the render pass and the bloom. It was removed for the same
 * reason the shadow map was: it paints shade that belongs to nothing. Measured on the
 * B12 roof (a single flat box, one material, vertex normals exactly (0, 1, 0), nothing
 * above it) the AO term darkened the near half of the roof by 17 % across a straight
 * diagonal edge and left the far half alone — a black band lying on a sunlit roof that
 * a player reads as a projected shadow. With `aoRadius = 0.01` the same frame is evenly
 * lit to within 1/255, which is the proof that the band was the AO kernel and not the
 * geometry, the albedo, the normal map or a caster. Halving the radius only halves the
 * band; it never removes it.
 *
 * The band is intrinsic to screen-space AO at a grazing angle: the world-space radius
 * covers many more pixels on the near side of a large flat surface than on the far side,
 * so the kernel finds "occluders" that are really the surface's own neighbours. There is
 * no setting that keeps contact shading and drops that, so the pass is gone.
 *
 * What lights the world instead: the sun (through the surface normal), the HDRI
 * environment, and a hemisphere light standing in for bounce off the ground. Contact
 * darkening at a wall/ground junction now comes from the normals alone.
 */

import * as THREE from 'three';
import {
  EffectComposer,
  EffectPass,
  RenderPass,
  BloomEffect,
  VignetteEffect,
  HueSaturationEffect,
  BrightnessContrastEffect,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode,
  BlendFunction,
  KernelSize
} from 'postprocessing';
import type { Effect } from 'postprocessing';

export type QualityTier = 'high' | 'medium' | 'low';

export interface PostFXOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  tier?: QualityTier;
}

export interface PostFXSettings {
  bloomIntensity: number;
  bloomThreshold: number;
  vignette: number;
  exposure: number;
}

export class PostFX {
  public readonly composer: EffectComposer;
  public tier: QualityTier;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private bloom: BloomEffect;
  private vignette: VignetteEffect;
  private hueSat: HueSaturationEffect;
  private contrast: BrightnessContrastEffect;
  private smaa: SMAAEffect;
  private tone: ToneMappingEffect;
  private renderPass: RenderPass;

  private bloomPass: EffectPass;
  private vignettePass: EffectPass;
  private mainPass: EffectPass;

  constructor(opts: PostFXOptions) {
    this.renderer = opts.renderer;
    this.scene = opts.scene;
    this.camera = opts.camera;
    this.tier = opts.tier ?? 'high';

    // Tone mapping now happens once, inside the composer, so the renderer must not
    // apply its own — otherwise the image is tone mapped twice and washes out.
    const prevTone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;

    const size = this.renderer.getSize(new THREE.Vector2());
    this.composer = new EffectComposer(this.renderer, {
      frameBufferType: THREE.HalfFloatType
    });
    this.composer.setSize(size.x, size.y);

    this.renderPass = new RenderPass(this.scene, this.camera);

    // ---- Bloom (half resolution) -------------------------------------------
    this.bloom = new BloomEffect({
      blendFunction: BlendFunction.ADD,
      luminanceThreshold: 0.92,
      luminanceSmoothing: 0.28,
      intensity: this.tier === 'high' ? 0.42 : 0.3,
      mipmapBlur: true,
      kernelSize: KernelSize.MEDIUM,
      resolutionScale: 0.5
    });

    // ---- Vignette ----------------------------------------------------------
    this.vignette = new VignetteEffect({
      blendFunction: BlendFunction.NORMAL,
      offset: 0.32,
      darkness: 0.42,
      eskil: false
    });

    /* ---- Grade --------------------------------------------------------------
     * The world was reading washed out -- everything mid-tone, nothing saturated, which
     * is the characteristic look of an ungraded render next to a photograph. These two
     * effects are the whole grade: a little saturation so the terracotta brick and the ivy
     * read as colour rather than as tinted grey, and a little contrast so the sunlit and
     * shaded faces have something to sit against. */
    this.hueSat = new HueSaturationEffect({ hue: 0.0, saturation: 0.16 });
    this.contrast = new BrightnessContrastEffect({ brightness: 0.0, contrast: 0.12 });

    // ---- Antialiasing -------------------------------------------------------
    this.smaa = new SMAAEffect();

    // ---- Tone mapping (once, filmic, matching the approved look) ------------
    this.tone = new ToneMappingEffect({
      blendFunction: BlendFunction.NORMAL,
      mode: ToneMappingMode.ACES_FILMIC,
      resolution: 256
    });

    void prevTone;

    this.bloomPass = new EffectPass(this.camera, this.bloom);
    this.vignettePass = new EffectPass(this.camera, this.vignette);
    this.mainPass = new EffectPass(this.camera, this.tone, this.smaa, this.hueSat, this.contrast);

    this.composer.addPass(this.renderPass);
    // NOTE: a separate HueSaturation+BrightnessContrast EffectPass inserted here blacked
    // out the whole frame on the Radeon/Vulkan capture path (renderer.info.render.calls
    // dropped to 1 and readPixels returned pure black). The grade is therefore folded into
    // the existing merged main pass instead of adding a pass of its own -- one pass, same
    // result, and no fragile ordering.
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.vignettePass);
    this.composer.addPass(this.mainPass);

    this.applyTier(this.tier);
  }

  /**
   * Effects are REMOVED from the pass rather than zeroed, because a zeroed effect still
   * costs its draw calls for a pixel-identical image.
   *
   * NOTE on 'low': it used to drop the bloom AND the vignette AND the SMAA in one step,
   * which is what the laggy first-person view actually looks like when it is degraded. The
   * governor in AdaptiveQuality is what calls this now, and the pass list is deliberately
   * kept to what still reads as the same game: bloom off, vignette kept (it costs almost
   * nothing and it frames the shot), SMAA off.
   */
  public applyTier(tier: QualityTier): void {
    this.tier = tier;
    if (tier === 'high') {
      this.bloom.intensity = 0.42;
      this.setEffectEnabled(this.bloomPass, this.bloom, true);
      this.setEffectEnabled(this.vignettePass, this.vignette, true);
      this.setEffectEnabled(this.mainPass, this.smaa, true);
    } else if (tier === 'medium') {
      this.bloom.intensity = 0.3;
      this.setEffectEnabled(this.bloomPass, this.bloom, true);
      this.setEffectEnabled(this.vignettePass, this.vignette, true);
      this.setEffectEnabled(this.mainPass, this.smaa, true);
    } else {
      this.setEffectEnabled(this.bloomPass, this.bloom, false);
      this.setEffectEnabled(this.vignettePass, this.vignette, true);
      this.setEffectEnabled(this.mainPass, this.smaa, false); // tone mapping must always run
    }
  }

  /**
   * Add or remove one effect from a pass and recompile it.
   *
   * EffectPass bakes its effect list into a single shader at compile time, so a disabled
   * effect is not free — only a removed one is. Dropping the SMAA out of the merged main
   * pass therefore means rebuilding that pass's effect list. Kept in one place so the
   * ordering constraint (tone mapping before the grade, see the constructor) holds.
   */
  private setEffectEnabled(pass: EffectPass, effect: Effect, on: boolean): void {
    const list = (pass as unknown as { effects: Effect[] }).effects;
    const has = list.includes(effect);
    if (on === has) return;

    const tone = [this.tone];
    const next = pass === this.mainPass
      ? on
        ? [...tone, effect, this.hueSat, this.contrast]
        : [...tone, this.hueSat, this.contrast]
      : on
        ? [effect]
        : [];

    if (next.length === 0) {
      (pass as unknown as { enabled: boolean }).enabled = false;
      return;
    }
    (pass as unknown as { enabled: boolean }).enabled = true;
    (pass as unknown as { setEffects(e: Effect[]): void }).setEffects(next);
  }

  /** SMAA on/off, driven by the frame-rate governor; the highest-cost single effect left. */
  public setSmaa(on: boolean): void {
    this.setEffectEnabled(this.mainPass, this.smaa, on);
  }

  /** Always null: there is no AO pass to retune. The governor skips the block. */
  public aoConfig(): {
    halfRes: boolean;
    aoSamples: number;
    denoiseSamples: number;
    denoiseRadius: number;
  } | null {
    return null;
  }

  /** Enable/disable the colour grade at runtime (grade effects live in the main pass). */
  public setGrade(on: boolean): void {
    this.hueSat.blendMode.opacity.value = on ? 1 : 0;
    this.contrast.blendMode.opacity.value = on ? 1 : 0;
  }

  public get settings(): PostFXSettings {
    return {
      bloomIntensity: this.bloom.intensity,
      bloomThreshold: this.bloom.luminanceMaterial.threshold,
      vignette: this.vignette.darkness,
      exposure: this.renderer.toneMappingExposure
    };
  }

  /** Live tuning, same pattern as the weapon system. */
  public tune(s: Partial<PostFXSettings>): PostFXSettings {
    if (s.bloomIntensity !== undefined) this.bloom.intensity = s.bloomIntensity;
    if (s.bloomThreshold !== undefined) this.bloom.luminanceMaterial.threshold = s.bloomThreshold;
    if (s.vignette !== undefined) this.vignette.darkness = s.vignette;
    if (s.exposure !== undefined) this.renderer.toneMappingExposure = s.exposure;
    return this.settings;
  }

  public setSize(w: number, h: number): void {
    this.composer.setSize(w, h);
  }

  /** Render the world through the composer. Call the weapon overlay AFTER this. */
  public render(dt: number): void {
    this.composer.render(dt);
  }

  public setEnabled(on: boolean): void {
    // Kept for A/B comparison from the console: postFx.enabled = false
    this.composer.passes.forEach((p) => {
      (p as unknown as { enabled: boolean }).enabled = on;
    });
  }

  public dispose(): void {
    this.composer.dispose();
  }
}
