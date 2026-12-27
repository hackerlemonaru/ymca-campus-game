/**
 * Part 2 — Weapon system.
 *
 * Design notes:
 *  - The view model renders in its OWN scene with its own camera, drawn after the world
 *    with the depth buffer cleared. That is why the gun never clips into a wall when you
 *    stand against one — the standard FPS trick.
 *  - Every weapon is normalised from its own bounding box at load, so the wildly
 *    different GLB authoring scales all land at the right physical size.
 *  - Hits are resolved against the real campus: destructibles first (glass, lights,
 *    walls, vehicles), then the rest of the scene, then a synthetic far point.
 *  - Recoil is a critically-damped spring on the view model PLUS a real camera kick fed
 *    back through PlayerSandboxController, so the whole world moves, not just the gun.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PlayerSandboxController } from '../player/PlayerSandboxController';
import type { DestructionSystem } from './DestructionSystem';
import type { SoundFX } from '../audio/SoundFX';
import { FPSArms } from './FPSArms';
import { WEAPONS, WEAPON_BY_SLOT, DEFAULT_WEAPON_SLOT, type WeaponSpec } from './weaponData';

export interface WeaponSystemOptions {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  player: PlayerSandboxController;
  destruction: DestructionSystem;
  sfx: SoundFX;
  weaponBaseUrl: string;
  /** Root of the merged campus — raycast target for non-destructible geometry. */
  worldRoot?: THREE.Object3D | null;
  /** Called whenever the active weapon / ammo / state changes, for the HUD. */
  onState?: (state: WeaponHudState) => void;
}

export interface WeaponHudState {
  slot: number;
  name: string;
  short: string;
  ammo: number;
  magazine: number;
  reloading: boolean;
  aiming: boolean;
}

const HIP_POS = new THREE.Vector3(0.155, -0.152, -0.33);
const ADS_POS = new THREE.Vector3(0.0, -0.058, -0.24);
const SWAY_AMOUNT = 0.02;

interface LoadedWeapon {
  spec: WeaponSpec;
  root: THREE.Group;
  gripRear: THREE.Vector3;
  gripFore: THREE.Vector3;
  muzzle: THREE.Vector3;
}

export class WeaponSystem {
  public readonly viewScene = new THREE.Scene();
  public readonly viewCamera: THREE.PerspectiveCamera;

  private opts: WeaponSystemOptions;
  private loader = new GLTFLoader();
  private cache = new Map<number, LoadedWeapon>();
  private arms: FPSArms;

  /** Handles sway, bob, recoil and the hip↔ADS blend. */
  private rig = new THREE.Group();
  /** Handles the weapon-local → camera-local axis change. */
  private held = new THREE.Group();

  public current: WeaponSpec = WEAPON_BY_SLOT.get(DEFAULT_WEAPON_SLOT)!;
  private loaded: LoadedWeapon | null = null;

  private ammo: number;
  private reloading = false;
  private reloadT = 0;
  private aiming = false;
  private cooldown = 0;
  private pumpT = 0;
  private boltT = 0;

  // Recoil spring state
  private recoilZ = 0;
  private recoilVZ = 0;
  private recoilPitch = 0;
  private recoilVPitch = 0;
  private recoilYaw = 0;
  private recoilVYaw = 0;

  // Sway / bob
  /** Live-tunable screen nudge for the whole view model. */
  private rigBaseOffset = new THREE.Vector3(0, 0, 0);

  private swayX = 0;
  private swayY = 0;
  private bobPhase = 0;
  private triggerPull = 0;

  // Effects
  private muzzleSprite: THREE.Sprite;
  private muzzleLight: THREE.PointLight;
  private muzzleT = 0;
  private tracers: { mesh: THREE.Mesh; life: number; maxLife: number }[] = [];
  /** Smoke puffs: muzzle discharge, impact dust. One sprite each, faded and grown. */
  private puffs: { sprite: THREE.Sprite; vel: THREE.Vector3; life: number; maxLife: number; grow: number }[] = [];
  private smokeTex: THREE.Texture;
  /** Short, bright flash light at the real muzzle while the gun is in the world. */
  private worldMuzzleLight: THREE.PointLight;
  private shells: { mesh: THREE.Mesh; vel: THREE.Vector3; spin: THREE.Vector3; life: number }[] = [];
  private tracerMat: THREE.MeshBasicMaterial;
  private shellMat = new THREE.MeshStandardMaterial({ color: 0xc8a23c, roughness: 0.34, metalness: 0.85 });
  private hullMat = new THREE.MeshStandardMaterial({ color: 0x9c2b1e, roughness: 0.7, metalness: 0.05 });

  private raycaster = new THREE.Raycaster();
  private disposed = false;

  /* ---------------------------------------------------------------- third person
   *
   * The gun normally lives in the overlay view scene, glued to the camera. With a body in
   * the world it has to be IN the world instead, hanging off the character's chest mount,
   * or it would still be drawn at screen centre while the character walks around holding
   * nothing. `gunHolder` is the piece that does the axis change (+X muzzle -> -Z forward)
   * and the grip alignment, so both paths share one transform.
   */
  public thirdPerson = false;
  private handMount: THREE.Object3D | null = null;
  private gunHolder = new THREE.Group();
  private muzzleNode = new THREE.Object3D();
  private worldFlash: THREE.Sprite;
  /** Seconds left in the current weapon swap. Drives the raise animation. */
  private switchT = 0;
  private static readonly SWITCH_S = 0.42;

  constructor(opts: WeaponSystemOptions) {
    this.opts = opts;
    this.ammo = this.current.magazine;

    // ---- Overlay camera: narrow-ish FOV so the gun doesn't distort at the edges ----
    this.viewCamera = new THREE.PerspectiveCamera(58, 1, 0.01, 8);
    this.viewScene.add(new THREE.HemisphereLight(0xdce9f7, 0x50463c, 1.35));
    const key = new THREE.DirectionalLight(0xfff4e2, 1.9);
    key.position.set(-0.6, 1.2, 0.9);
    this.viewScene.add(key);
    const fill = new THREE.DirectionalLight(0xbfd4ee, 0.55);
    fill.position.set(0.9, -0.2, 0.4);
    this.viewScene.add(fill);

    this.arms = new FPSArms();
    this.held.rotation.y = Math.PI / 2; // weapon +X (muzzle) → camera −Z (forward)
    // The arms live INSIDE `held`, not `rig`, so they inherit the same axis change and
    // pitch offset as the weapon — otherwise the hands float in rig space while the gun
    // rotates underneath them.
    this.rig.add(this.held);
    this.held.add(this.arms.root);
    this.viewScene.add(this.rig);

    // ---- Muzzle flash ----
    const flashTex = this.makeFlashTexture();
    const flashMat = new THREE.SpriteMaterial({
      map: flashTex,
      color: 0xffd9a0,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false
    });
    this.muzzleSprite = new THREE.Sprite(flashMat);
    this.muzzleSprite.scale.setScalar(0.24);
    this.muzzleSprite.visible = false;
    this.viewScene.add(this.muzzleSprite);

    this.muzzleLight = new THREE.PointLight(0xffc880, 0, 9, 2);
    this.viewScene.add(this.muzzleLight);

    this.tracerMat = new THREE.MeshBasicMaterial({
      color: 0xfff0c4,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    this.smokeTex = this.makeSmokeTexture();
    // A warm 3 m light at the barrel for two frames: that is the part of a shot that lights the
    // player's own arms and the wall beside them, and its absence is why the old flash read as
    // a sticker rather than as fire.
    this.worldMuzzleLight = new THREE.PointLight(0xffc07a, 0, 7, 2);
    this.worldMuzzleLight.visible = false;
    this.opts.scene.add(this.worldMuzzleLight);

    // ---- Third-person holder: same axis change as `held`, plus a muzzle marker ----
    this.gunHolder.rotation.order = 'YXZ';
    this.gunHolder.rotation.y = Math.PI * 0.5;
    this.gunHolder.add(this.muzzleNode);

    /* The muzzle flash for the world. The overlay flash is drawn after the depth buffer is
       cleared, so it always appears on top; in third person the flash has to sit at the
       real muzzle in the real world, behind the same geometry as the gun. */
    this.worldFlash = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: flashTex,
        color: 0xffd9a0,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    // A 22 cm sprite at arm's length read as a fireball the size of the character's head.
    this.worldFlash.scale.setScalar(0.1);
    this.worldFlash.visible = false;
    this.opts.scene.add(this.worldFlash);

    this.bindInput();
  }

  // ---------------------------------------------------------------------------
  // Loading
  // ---------------------------------------------------------------------------

  public async loadSlot(slot: number): Promise<void> {
    if (this.cache.has(slot)) return;
    const spec = WEAPON_BY_SLOT.get(slot);
    if (!spec) return;

    /* `weaponBaseUrl` is the weapons folder itself, and every spec names its own sub-folder
     * (`realistic_guns`, `polyhaven/service_pistol`, or `.` for a file that sits in the root).
     * The old code ignored the sub-folder unless it was '.', so a weapon could never be moved
     * into a new pack directory. */
    const dir = spec.modelDir ?? 'realistic_guns';
    const url = dir === '.'
      ? `${this.opts.weaponBaseUrl}/${spec.model}`
      : `${this.opts.weaponBaseUrl}/${dir}/${spec.model}`;

    // Any single model failing must never take the game down — fall through with a
    // warning so the remaining weapons and the world keep working.
    const gltf = await this.loader.loadAsync(url).catch((err) => {
      console.warn(`[weapons] ${spec.model} failed to load from ${url}`, err);
      throw err;
    });
    const model = gltf.scene;

    /* HIDE THE SPARE PARTS BEFORE MEASURING.
     *
     * Poly Haven's pistol ships a loose round and both magazine states beside the gun. They
     * were part of the bounding box the model is scaled by, so the pistol was fitted to its
     * own spare cartridge: it rendered about half its real size, with a slim black object
     * floating beside the fist (the loose bullet). Both irrelevant parts are hidden, and the
     * box is measured from the visible meshes only. */
    const hideEarly = spec.hideNodes ? new RegExp(spec.hideNodes) : null;
    model.traverse((o) => {
      if ((hideEarly && hideEarly.test(o.name)) || /bullet|magazine_empty/i.test(o.name)) o.visible = false;
    });

    // --- Normalise: scale to real length, rear at x=0, centred on the bore-ish axis ---
    model.updateMatrixWorld(true);
    const box = new THREE.Box3();
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      m.updateWorldMatrix(true, false);
      box.union(new THREE.Box3().setFromObject(m));
    });
    const size = box.getSize(new THREE.Vector3());
    const scale = spec.lengthM / Math.max(size.x, 1e-4);
    model.scale.setScalar(scale);
    model.updateMatrixWorld(true);

    box.setFromObject(model);
    const centre = box.getCenter(new THREE.Vector3());
    model.position.x -= box.min.x; // rear of the weapon sits at local x = 0
    model.position.y -= centre.y;
    model.position.z -= centre.z;

    const hide = spec.hideNodes ? new RegExp(spec.hideNodes) : null;
    model.traverse((o) => {
      if (hide && hide.test(o.name)) o.visible = false;
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial) {
          // Keep the gun from reading as plastic under the overlay lights
          std.envMapIntensity = 0.85;
          if (std.roughness > 0.95) std.roughness = 0.82;
        }
      }
    });

    const root = new THREE.Group();
    root.add(model);

    // Grip points. The vertical offset accounting for the pistol grip hanging below
    // the bore is a per-class estimate; it is tunable live (see tune()).
    const dropY = spec.cls === 'pistol' || spec.cls === 'revolver' ? -spec.lengthM * 0.13 : -spec.lengthM * 0.045;
    const gripRear = new THREE.Vector3(spec.lengthM * spec.gripRearT, dropY, 0);
    const gripFore =
      spec.grip === 'pistol' || spec.grip === 'throwable'
        ? gripRear.clone()
        : new THREE.Vector3(spec.lengthM * spec.gripForeT, dropY * 0.7, 0);
    const muzzle = new THREE.Vector3(spec.lengthM * spec.muzzleT, spec.lengthM * 0.055, 0);

    this.cache.set(slot, { spec, root, gripRear, gripFore, muzzle });
  }

  /** A soft grey puff for muzzle smoke and bullet dust. */
  private makeSmokeTexture(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.34)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /** One puff of smoke or dust, in world space. */
  private spawnPuff(
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    opts: { color: number; size: number; life: number; speed: number; grow: number; opacity?: number }
  ): void {
    if (this.puffs.length > 140) {
      const old = this.puffs.shift()!;
      this.opts.scene.remove(old.sprite);
      old.sprite.material.dispose();
    }
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      color: opts.color,
      transparent: true,
      opacity: opts.opacity ?? 0.5,
      depthWrite: false,
      blending: THREE.NormalBlending
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(pos);
    sprite.scale.setScalar(opts.size);
    sprite.userData.noHit = true;
    this.opts.scene.add(sprite);
    const vel = dir
      .clone()
      .multiplyScalar(opts.speed)
      .add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.35 + Math.random() * 0.4, (Math.random() - 0.5) * 0.5));
    this.puffs.push({ sprite, vel, life: 0, maxLife: opts.life, grow: opts.grow });
  }

  private makeFlashTexture(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,240,1)');
    g.addColorStop(0.18, 'rgba(255,226,150,0.95)');
    g.addColorStop(0.45, 'rgba(255,150,50,0.45)');
    g.addColorStop(1, 'rgba(255,90,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    // A few hot spikes so it reads as a flash, not a soft blob
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + Math.random() * 0.4;
      const len = 34 + Math.random() * 30;
      ctx.strokeStyle = 'rgba(255,238,190,0.85)';
      ctx.lineWidth = 2 + Math.random() * 2;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + Math.cos(a) * len, 64 + Math.sin(a) * len);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // ---------------------------------------------------------------------------
  // Selection / state
  // ---------------------------------------------------------------------------

  public async select(slot: number): Promise<void> {
    const spec = WEAPON_BY_SLOT.get(slot);
    if (!spec) return;
    // Early-out only if this weapon is already mounted — otherwise the initial
    // select(1) at boot would be a no-op and nothing would render in hand.
    if (slot === this.current.slot && this.loaded) return;

    try {
      await this.loadSlot(slot);
    } catch (err) {
      console.warn(`[weapons] could not load ${spec.model}:`, err);
      return;
    }
    const next = this.cache.get(slot);
    if (!next) return;

    if (this.loaded) this.loaded.root.parent?.remove(this.loaded.root);
    this.current = spec;
    this.loaded = next;
    this.held.rotation.x = spec.pitchAdjust ?? 0;
    this.mountLoaded();

    this.arms.poseOnWeapon(next.gripRear, next.gripFore, spec);

    this.ammo = spec.magazine;
    this.reloading = false;
    this.reloadT = 0;
    this.cooldown = 0;
    // The swap animation starts on every change — including the boot select, where it is
    // invisible because the fade-in covers it.
    this.switchT = WeaponSystem.SWITCH_S;
    this.emitState();

    // Place the muzzle flash node in view space
    this.muzzleSprite.visible = false;
  }

  /**
   * Put the current model in whichever place it belongs: the character's chest mount in
   * third person, the camera overlay in first person.
   *
   * GRIP ALIGNMENT. A normalised weapon has its ORIGIN at the rear and its grip at
   * (length * gripRearT, dropY, 0). Offsetting the root by minus that vector puts the grip
   * on the mount's origin, so the gun is held by its grip rather than by its butt. The
   * muzzle marker is offset by the same amount so the flash and the tracer leave the barrel
   * and not the stock.
   */
  private mountLoaded(): void {
    const w = this.loaded;
    if (!w) return;
    w.root.parent?.remove(w.root);
    if (this.thirdPerson && this.handMount) {
      this.gunHolder.add(w.root);
      w.root.position.set(-w.gripRear.x, -w.gripRear.y, 0);
      w.root.rotation.set(0, 0, 0);
      this.muzzleNode.position.set(-w.gripRear.x + w.muzzle.x, -w.gripRear.y + w.muzzle.y, w.muzzle.z);
    } else {
      this.held.add(w.root);
      w.root.position.set(0, 0, 0);
      w.root.rotation.set(0, 0, 0);
    }
  }

  /** Hang the gun off an external rig (the character's chest mount). */
  public attachTo(mount: THREE.Object3D): void {
    this.handMount = mount;
    mount.add(this.gunHolder);
    this.mountLoaded();
  }

  /** True = the body carries the gun and the screen overlay is not drawn. */
  public setThirdPerson(on: boolean): void {
    this.thirdPerson = on;
    this.rig.visible = !on;
    this.mountLoaded();
  }

  /** 0 = not aiming, 1 = fully aimed. Read by the character rig. */
  public get aimAmount(): number {
    return this.aiming ? 1 : 0;
  }

  /** Reload progress 0..1, used by the reload animation. */
  public get reloadProgress(): number {
    return this.reloading ? Math.min(1, this.reloadT / this.current.reloadS) : 0;
  }

  /** 1 = fully lowered at the start of a weapon swap, 0 = ready. */
  public get switchProgress(): number {
    return Math.max(0, Math.min(1, this.switchT / WeaponSystem.SWITCH_S));
  }

  private emitState(): void {
    this.opts.onState?.({
      slot: this.current.slot,
      name: this.current.name,
      short: this.current.short,
      ammo: this.ammo,
      magazine: this.current.magazine,
      reloading: this.reloading,
      aiming: this.aiming
    });
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------

  private bindInput(): void {
    const { player } = this.opts;

    document.addEventListener('mousedown', (e) => {
      if (!player.isLocked) return;
      if (e.button === 0) this.firing = true;
      if (e.button === 2) {
        this.aiming = true;
        this.emitState();
      }
    });

    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.firing = false;
      if (e.button === 2) {
        this.aiming = false;
        this.emitState();
      }
    });

    document.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyR') this.reload();
      if (e.code.startsWith('Digit')) {
        const n = Number(e.code.slice(5));
        if (n >= 1 && n <= 9) this.select(n);
      }
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (!player.isLocked) return;
        const dir = e.deltaY > 0 ? 1 : -1;
        let slot = this.current.slot + dir;
        if (slot > WEAPONS.length) slot = 1;
        if (slot < 1) slot = WEAPONS.length;
        this.select(slot);
      },
      { passive: true }
    );
  }

  private firing = false;
  /** True while the trigger is held — read by the character for the shoot pose. */
  public get isFiring(): boolean {
    return this.firing;
  }

  // ---------------------------------------------------------------------------
  // Firing
  // ---------------------------------------------------------------------------

  private reload(): void {
    if (this.reloading || this.ammo === this.current.magazine) return;
    if (this.current.cls === 'throwable') return;
    this.reloading = true;
    this.reloadT = 0;
    this.emitState();
  }

  private canFire(): boolean {
    if (this.reloading || this.cooldown > 0) return false;
    if (this.current.cls === 'throwable') return this.ammo > 0;
    return this.ammo > 0;
  }

  private fire(): void {
    const spec = this.current;
    const cam = this.opts.camera;

    /* A GRENADE IS NOT A GUN.
     *
     * `fire()` used to run the hitscan path for every weapon, and a grenade has 0 pellets —
     * which `Math.max(1, pellets)` quietly turned back into one. The result was a grenade
     * that never left the hand, never fused and never blasted: it fired a hitscan bullet
     * with a pistol sound. Throwables now leave the gun path entirely. */
    if (spec.cls === 'throwable') {
      this.throwGrenade();
      return;
    }

    // Where is the muzzle in world space? In first person we trace from the camera: the
    // visual muzzle is an overlay object and lives in a different scene.
    const origin = cam.getWorldPosition(new THREE.Vector3());
    // In third person the tracer starts at the real muzzle on the held gun, while the hit
    // test still follows the crosshair.
    const tracerFrom = this.thirdPerson
      ? this.muzzleNode.getWorldPosition(new THREE.Vector3())
      : origin.clone();

    // Spread cone
    const adsFactor = this.aiming ? spec.adsSpreadMultiplier : 1;
    const spread = THREE.MathUtils.degToRad(spec.spreadDeg) * adsFactor;

    this.raycaster.set(origin, this.buildRayDir(spread));
    this.raycaster.far = 400;

    /* MESH ONLY. THIS IS WHY THE GUNS DID NOT FIRE.
     *
     * The list handed to the raycaster was the world root and the destructible roots, with
     * `recursive = true`, so the raycaster walked every child — including Sprites. A Sprite
     * that is not parented (the world muzzle flash lives in the scene, the overlay flash in
     * the view scene, and billboards get re-parented) throws inside Sprite.raycast:
     * "Cannot read properties of null (reading 'matrixWorld')".
     *
     * That exception is thrown from fire() BEFORE the ammo, the sound, the tracer and the
     * hit test run, so a gun with ammo and a loaded model did nothing at all on every click.
     * Now the list is collected once from real meshes, and Sprites are skipped by name. */
    const targets = this.collectTargets();

    const pellets = Math.max(1, spec.pellets);
    let anyHit = false;

    for (let p = 0; p < pellets; p++) {
      const dir = p === 0 ? this.raycaster.ray.direction.clone() : this.buildRayDir(spread);
      this.raycaster.set(origin, dir);
      const hits = this.raycaster.intersectObjects(targets, true);
      const hit = hits.find((h) => {
        const o = h.object as THREE.Mesh;
        return o.isMesh && o.visible && this.isHittable(o);
      });

      const endPoint = hit ? hit.point.clone() : origin.clone().add(dir.clone().multiplyScalar(140));

      if (hit) {
        anyHit = true;
        this.opts.destruction.applyBulletHit(hit, dir, spec.damage / (pellets > 1 ? 1 : 1));
        /* IMPACT DUST.
         *
         * A bullet hitting render threw five 2 cm chips and a 5 cm decal, both of which are
         * invisible from a third-person camera 4 m back — so a hit and a miss looked exactly
         * the same and the gun read as "firing but not shooting anything". A short-lived dust
         * puff at the point of impact, plus a couple of sparks, is the visible answer. */
        const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : dir.clone().negate();
        this.spawnPuff(hit.point.clone().addScaledVector(n, 0.05), n, {
          color: 0xcac2b4,
          size: 0.28,
          life: 0.55,
          speed: 1.1,
          grow: 2.6,
          opacity: 0.5
        });
        this.spawnPuff(hit.point.clone().addScaledVector(n, 0.04), n, {
          color: 0xffb257,
          size: 0.16,
          life: 0.16,
          speed: 2.0,
          grow: 1.8,
          opacity: 0.85
        });
      }
      this.spawnTracer(tracerFrom, endPoint, dir);
    }

    // --- Feedback ------------------------------------------------------
    this.opts.sfx.playGunshot(spec.sound as never);

    /* MUZZLE SMOKE AND GAS.
     *
     * Powder gas leaves the barrel as a fast, thin cone and cools into a lazy drift of smoke
     * over about half a second. Two puffs at slightly different speeds and sizes give that
     * read; one puff looks like a cartoon cloud. */
    const shotDir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
    const smokeFrom = tracerFrom.clone().addScaledVector(shotDir, 0.04);
    for (let i = 0; i < 3; i++) {
      this.spawnPuff(smokeFrom, shotDir, {
        color: i === 0 ? 0xffd9a0 : 0xb9b3ab,
        size: 0.07 + Math.random() * 0.05,
        life: 0.32 + Math.random() * 0.3,
        speed: 2.6 + Math.random() * 2.2,
        grow: 3.4,
        opacity: i === 0 ? 0.55 : 0.4
      });
    }

    // Muzzle flash in view space
    const m = this.loaded?.muzzle;
    if (m) {
      const flashSize = 0.13 + Math.random() * 0.10 + (spec.cls === 'shotgun' ? 0.08 : 0);
      if (this.thirdPerson) {
        this.gunHolder.updateWorldMatrix(true, false);
        this.worldFlash.position.copy(this.muzzleNode.getWorldPosition(new THREE.Vector3()));
        this.worldFlash.material.rotation = Math.random() * Math.PI;
        this.worldFlash.scale.setScalar(flashSize * 2.2);
        this.worldFlash.visible = true;
        this.worldMuzzleLight.position.copy(this.worldFlash.position);
        this.worldMuzzleLight.intensity = spec.cls === 'shotgun' || spec.cls === 'sniper' ? 26 : 15;
        this.worldMuzzleLight.visible = true;
      } else {
        const wp = m.clone().applyMatrix4(this.held.matrixWorld);
        this.muzzleSprite.position.copy(wp);
        this.muzzleSprite.material.rotation = Math.random() * Math.PI;
        this.muzzleSprite.scale.setScalar(0.16 + Math.random() * 0.13 + (spec.cls === 'shotgun' ? 0.1 : 0));
        this.muzzleSprite.visible = true;
        this.muzzleLight.position.copy(wp);
        this.muzzleLight.intensity = spec.cls === 'shotgun' || spec.cls === 'sniper' ? 9 : 5;
      }
      this.muzzleT = 0.09;
    }

    // Recoil spring, shared by both paths: in third person it kicks the held gun back into
    // the shoulder, in first person it kicks the whole view model.
    this.recoilZ += spec.recoilBack;
    this.recoilVZ += spec.recoilBack * 9;
    this.recoilPitch += spec.recoilUp * 0.55;
    this.recoilVPitch += spec.recoilUp * 5.5;
    this.recoilYaw += (Math.random() - 0.5) * spec.recoilSide * 2;
    this.recoilVYaw += (Math.random() - 0.5) * spec.recoilSide * 9;

    // Camera kick — goes through the controller so it isn't overwritten by the look rig
    this.opts.player.addShotKick(spec.recoilUp * 0.55, (Math.random() - 0.5) * spec.recoilSide * 0.9);

    // Shell
    this.ejectShell(spec);

    // Trigger finger
    this.triggerPull = 1;

    // Ammo + cadence. Throwables have already returned above.
    this.ammo -= 1;
    this.cooldown = 60 / spec.rpm;
    if (spec.fireMode === 'pump') this.pumpT = 0.42;
    if (spec.fireMode === 'bolt') this.boltT = 0.7;

    this.emitState();

    if (this.ammo <= 0) {
      // Auto-reload when the mag runs dry
      setTimeout(() => this.reload(), 180);
    }

    void anyHit;
  }

  /** Every drawable mesh a bullet can hit. Sprites are excluded (see the note in fire()). */
  private worldTargets: THREE.Object3D[] | null = null;

  private collectTargets(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const add = (o: THREE.Object3D): void => {
      const anyO = o as unknown as { isSprite?: boolean; isMesh?: boolean };
      if (anyO.isSprite) return;
      if (anyO.isMesh) {
        out.push(o);
        return;
      }
      for (const c of o.children) add(c);
    };
    // Destructibles change at runtime (spawned props, broken pieces), so they are collected
    // every shot; the static campus is collected once and cached.
    for (const d of this.opts.destruction.getRaycastTargets()) add(d);
    if (!this.worldTargets) {
      const world: THREE.Object3D[] = [];
      if (this.opts.worldRoot) add(this.opts.worldRoot);
      else if (this.opts.scene) add(this.opts.scene);
      this.worldTargets = world;
    }
    out.push(...this.worldTargets);
    return out;
  }

  private isHittable(o: THREE.Mesh): boolean {
    // Skip the sky dome, transparent helper geometry and anything explicitly opted out
    if (o.userData.noHit) return false;
    const geo = o.geometry;
    if (!geo) return false;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    return !!geo.boundingSphere && geo.boundingSphere.radius > 0;
  }

  private buildRayDir(spreadRad: number): THREE.Vector3 {
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.opts.camera.quaternion).normalize();
    if (spreadRad <= 0) return dir;

    // Uniform-ish sample inside the cone
    const r = Math.sqrt(Math.random()) * spreadRad;
    const theta = Math.random() * Math.PI * 2;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.opts.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.opts.camera.quaternion);
    dir.addScaledVector(right, Math.cos(theta) * r);
    dir.addScaledVector(up, Math.sin(theta) * r);
    return dir.normalize();
  }

  // ---------------------------------------------------------------------------
  // Effects
  // ---------------------------------------------------------------------------

  /**
   * The visible round.
   *
   * A 55 ms, 12 mm line is one frame at 18 fps — which is to say, usually not on screen at all.
   * The tracer is now a 22 mm streak that lives 90 ms and starts a couple of metres out from
   * the muzzle, so a shot is something you SEE cross the world and land on the wall.
   */
  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3, dir: THREE.Vector3): void {
    const dist = from.distanceTo(to);
    if (dist < 0.6) return;
    const start = from.clone().addScaledVector(dir, 0.9);
    const len = Math.max(0.4, start.distanceTo(to));
    const geo = new THREE.BoxGeometry(0.022, 0.022, len);
    const mesh = new THREE.Mesh(geo, this.tracerMat.clone());
    mesh.position.copy(start).addScaledVector(dir, len * 0.5);
    mesh.lookAt(to);
    mesh.userData.noHit = true;
    mesh.frustumCulled = false;
    this.opts.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.09, maxLife: 0.09 });
  }

  private ejectShell(spec: WeaponSpec): void {
    if (spec.shell === 'none') return;

    const isHull = spec.shell === 'hull_red';
    const isLarge = spec.shell === 'brass_large';
    const geo = isHull
      ? new THREE.CylinderGeometry(0.0105, 0.0105, 0.058, 8)
      : new THREE.CylinderGeometry(isLarge ? 0.0058 : 0.0045, isLarge ? 0.0058 : 0.0045, isLarge ? 0.03 : 0.019, 8);

    const mesh = new THREE.Mesh(geo, isHull ? this.hullMat : this.shellMat);
    const origin = new THREE.Vector3(0.02, -0.02, -0.34);
    const camQuat = this.opts.camera.quaternion;

    // Eject up and to the right, in world space
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camQuat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camQuat);

    const camPos = this.opts.camera.getWorldPosition(new THREE.Vector3());
    mesh.position.copy(camPos).addScaledVector(right, 0.14).addScaledVector(up, -0.06);
    mesh.position.addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(camQuat), 0.34);
    void origin;

    const vel = new THREE.Vector3()
      .addScaledVector(right, 1.4 + Math.random() * 0.9)
      .addScaledVector(up, 1.5 + Math.random() * 0.9)
      .addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(camQuat), -0.25);

    this.opts.scene.add(mesh);
    this.shells.push({
      mesh,
      vel,
      spin: new THREE.Vector3(Math.random() * 14, Math.random() * 14, Math.random() * 14),
      life: 3.2
    });
  }

  // ---------------------------------------------------------------------------
  // Per-frame
  // ---------------------------------------------------------------------------

  public update(dt: number, moveAmount: number, lookDelta: { x: number; y: number }): void {
    if (this.disposed) return;

    // ---- Cadence ------------------------------------------------------
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.pumpT > 0) this.pumpT -= dt;
    if (this.boltT > 0) this.boltT -= dt;
    this.triggerPull = Math.max(0, this.triggerPull - dt * 9);
    this.arms.right.setTrigger(this.triggerPull);

    // Fire
    if (this.firing && this.canFire()) {
      const auto = this.current.fireMode === 'auto';
      if (auto || this.cooldown <= 0) this.fire();
    }

    // Reload
    if (this.reloading) {
      this.reloadT += dt;
      const t = this.reloadT / this.current.reloadS;
      if (t >= 1) {
        this.reloading = false;
        this.ammo = this.current.magazine;
        this.emitState();
      }
    }

    // ---- Recoil spring ------------------------------------------------
    const k = 92;
    const damp = 13;
    this.recoilVZ += (-this.recoilZ * k - this.recoilVZ * damp) * dt;
    this.recoilZ += this.recoilVZ * dt;
    this.recoilVPitch += (-this.recoilPitch * k - this.recoilVPitch * damp) * dt;
    this.recoilPitch += this.recoilVPitch * dt;
    this.recoilVYaw += (-this.recoilYaw * k - this.recoilVYaw * damp) * dt;
    this.recoilYaw += this.recoilVYaw * dt;

    // ---- Sway ---------------------------------------------------------
    this.swayX = THREE.MathUtils.lerp(this.swayX, THREE.MathUtils.clamp(-lookDelta.x * 0.0016, -SWAY_AMOUNT, SWAY_AMOUNT), dt * 7);
    this.swayY = THREE.MathUtils.lerp(this.swayY, THREE.MathUtils.clamp(-lookDelta.y * 0.0016, -SWAY_AMOUNT, SWAY_AMOUNT), dt * 7);

    // ---- Walk bob -----------------------------------------------------
    this.bobPhase += dt * (6.4 + moveAmount * 4.2);
    const bobAmp = moveAmount * 0.011;
    const bobX = Math.sin(this.bobPhase) * bobAmp;
    const bobY = Math.abs(Math.cos(this.bobPhase)) * bobAmp * 0.8;

    // ---- Weapon swap timer --------------------------------------------
    if (this.switchT > 0) this.switchT = Math.max(0, this.switchT - dt);

    // ---- Hip ↔ ADS blend ---------------------------------------------
    const targetPos = this.aiming ? ADS_POS : HIP_POS;
    const base = targetPos.clone().add(this.rigBaseOffset);
    if (!this.thirdPerson) this.rig.position.lerp(base, 1 - Math.pow(0.0016, dt));

    // Reload dips the weapon out of frame
    let reloadDip = 0;
    let reloadRoll = 0;
    if (this.reloading) {
      const t = Math.min(1, this.reloadT / this.current.reloadS);
      const arc = Math.sin(Math.PI * t);
      reloadDip = arc * 0.13;
      reloadRoll = arc * 0.55;
    }

    // Pump / bolt cycle animation
    const pumpOffset = this.pumpT > 0 ? Math.sin((1 - this.pumpT / 0.42) * Math.PI) * 0.05 : 0;
    const boltOffset = this.boltT > 0 ? Math.sin((1 - this.boltT / 0.7) * Math.PI) * 0.03 : 0;

    if (!this.thirdPerson) {
      this.rig.position.x += this.swayX + bobX;
      this.rig.position.y += this.swayY + bobY - reloadDip - pumpOffset * 0.2 - boltOffset * 0.2;
      this.rig.position.z += this.recoilZ * 0.55 - pumpOffset;
      this.rig.rotation.x = this.recoilPitch + this.swayY * 1.4 + reloadRoll * 0.35;
      this.rig.rotation.y = this.recoilYaw + this.swayX * 1.6;
      this.rig.rotation.z = reloadRoll;
    } else {
      // Same spring, applied to the gun in the hand instead of to the screen.
      this.gunHolder.position.z = this.recoilZ * 0.85;
      this.gunHolder.rotation.x = this.recoilPitch * 0.9 + pumpOffset * 1.4;
      this.gunHolder.rotation.z = this.recoilYaw * 0.9;
    }

    if (!this.thirdPerson) this.arms.update(performance.now() * 0.001, moveAmount);

    // ADS narrows the world FOV slightly for a real sense of zoom
    const targetFov = this.aiming ? 52 : 68;
    if (Math.abs(this.opts.camera.fov - targetFov) > 0.05) {
      this.opts.camera.fov = THREE.MathUtils.lerp(this.opts.camera.fov, targetFov, 1 - Math.pow(0.002, dt));
      this.opts.camera.updateProjectionMatrix();
    }

    // ---- Muzzle flash decay -------------------------------------------
    if (this.muzzleT > 0) {
      this.muzzleT -= dt;
      this.muzzleLight.intensity *= Math.pow(0.0005, dt);
      if (this.muzzleT <= 0) {
        this.muzzleSprite.visible = false;
        this.worldFlash.visible = false;
        this.muzzleLight.intensity = 0;
        this.worldMuzzleLight.visible = false;
        this.worldMuzzleLight.intensity = 0;
      }
    }

    // ---- Tracers -------------------------------------------------------
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      const mat = tr.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, tr.life / tr.maxLife) * 0.95;
      if (tr.life <= 0) {
        this.opts.scene.remove(tr.mesh);
        tr.mesh.geometry.dispose();
        mat.dispose();
        this.tracers.splice(i, 1);
      }
    }

    // ---- Smoke and dust puffs -----------------------------------------
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.life += dt;
      const t = p.life / p.maxLife;
      p.vel.multiplyScalar(Math.max(0, 1 - dt * 3.2));
      p.vel.y += dt * 0.35;              // hot gas rises once it slows
      p.sprite.position.addScaledVector(p.vel, dt);
      p.sprite.scale.setScalar(0.07 + t * p.grow);
      (p.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, (1 - t) * 0.6);
      if (t >= 1) {
        this.opts.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.puffs.splice(i, 1);
      }
    }

    // ---- Shells --------------------------------------------------------
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      s.vel.y -= 9.81 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      if (s.mesh.position.y < 0.02 && s.vel.y < 0) {
        s.mesh.position.y = 0.02;
        s.vel.y *= -0.32;
        s.vel.x *= 0.6;
        s.vel.z *= 0.6;
        s.spin.multiplyScalar(0.5);
      }
      if (s.life <= 0) {
        this.opts.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        this.shells.splice(i, 1);
      }
    }

    // Keep the overlay camera in sync with the world camera's aspect
    this.viewCamera.aspect = this.opts.camera.aspect;
    this.viewCamera.updateProjectionMatrix();
  }

  /** Draw the view model over the world, with the depth buffer cleared first. */
  public renderOverlay(renderer: THREE.WebGLRenderer): void {
    // In third person the gun is in the world, so there is nothing to draw over it.
    if (this.thirdPerson) return;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.viewScene, this.viewCamera);
    renderer.autoClear = true;
  }

  // ---------------------------------------------------------------------------
  // Live tuning — used to nudge grip/arm alignment against a real screenshot
  // ---------------------------------------------------------------------------

  public tune(
    slot: number,
    tweak: {
      gripRearT?: number;
      gripForeT?: number;
      dropYScale?: number;
      armRotZ?: number;
      /** Rotate the MODEL inside the weapon group — fixes a gun that loads facing the wrong way. */
      modelYaw?: number;
      modelPitch?: number;
      modelRoll?: number;
      /** Nudge the whole view model on screen (metres, camera space). */
      screenX?: number;
      screenY?: number;
      screenZ?: number;
    }
  ): void {
    const w = this.cache.get(slot);
    if (!w) return;
    const spec = w.spec;
    if (tweak.gripRearT !== undefined) spec.gripRearT = tweak.gripRearT;
    if (tweak.gripForeT !== undefined) spec.gripForeT = tweak.gripForeT;
    const drop = tweak.dropYScale ?? (spec.cls === 'pistol' || spec.cls === 'revolver' ? -0.13 : -0.045);
    w.gripRear.set(spec.lengthM * spec.gripRearT, spec.lengthM * drop, 0);
    w.gripFore.set(
      spec.lengthM * (spec.grip === 'pistol' ? spec.gripRearT : spec.gripForeT),
      spec.lengthM * drop * 0.7,
      0
    );
    // Model-space orientation fix (the GLBs are assumed +X = forward, +Y = up)
    const model = w.root.children[0];
    if (model) {
      if (tweak.modelYaw !== undefined) model.rotation.y = tweak.modelYaw;
      if (tweak.modelPitch !== undefined) model.rotation.x = tweak.modelPitch;
      if (tweak.modelRoll !== undefined) model.rotation.z = tweak.modelRoll;
    }
    if (tweak.screenX !== undefined) this.rigBaseOffset.x = tweak.screenX;
    if (tweak.screenY !== undefined) this.rigBaseOffset.y = tweak.screenY;
    if (tweak.screenZ !== undefined) this.rigBaseOffset.z = tweak.screenZ;
    if (tweak.armRotZ !== undefined) this.arms.right.root.rotation.z = tweak.armRotZ;
    if (this.current.slot === slot) this.arms.poseOnWeapon(w.gripRear, w.gripFore, spec);
  }

  /**
   * A real thrown grenade.
   *
   * A frag is 0.11 m of steel with a 2 s fuse. It leaves the hand at 15 m/s with a 3.4 m/s
   * upward bias, bounces (DestructionSystem integrates it), and detonates on the fuse —
   * which is what the grenade model and the blast code were always there to do.
   */
  private throwGrenade(): void {
    if (this.ammo <= 0 || this.cooldown > 0) return;

    const cam = this.opts.camera;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
    const hand = new THREE.Vector3();
    if (this.thirdPerson && this.gunHolder.parent) {
      this.gunHolder.getWorldPosition(hand);
    } else {
      hand.copy(cam.getWorldPosition(new THREE.Vector3())).addScaledVector(dir, 0.6);
    }

    const velocity = dir.clone().multiplyScalar(15).add(new THREE.Vector3(0, 3.4, 0));
    // Throw the weapon's own model, at its own real size — see throwGrenade's `scale` opt.
    const proto = this.loaded?.root.children[0] as THREE.Object3D | undefined;
    this.opts.destruction.throwGrenade(hand, velocity, proto, { scale: 1, fuse: 1.9 });

    this.ammo -= 1;
    this.cooldown = 0.95;
    this.triggerPull = 1;
    this.opts.player.addShotKick(-0.02, 0);
    this.emitState();
  }

  public dispose(): void {
    this.disposed = true;
  }
}
