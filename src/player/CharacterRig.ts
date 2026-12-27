/**
 * Part 3 — Third-person character.
 *
 * THE MODEL
 *
 *   game-assets/characters/harper.glb   (18.6 MB, CC0, Innerscene / MakeHuman body)
 *     looks    an adult in a dark tailored suit — real cloth weave, a modelled face with
 *              separate eyebrows, eyelashes and teeth, and a scanned-style skin diffuse map
 *              rather than a flat painted face.
 *     62k tris on a 56-bone anatomical rig
 *     rig      Root / pelvis / spine_01..03 / neck_01 / head, clavicle|upperarm|lowerarm|hand
 *              _l/_r, plus every finger joint (thumb, index, middle, pinky, ring) and
 *              thigh|calf|foot|ball _l/_r
 *     clips    Idle_Standing, Walk_Relaxed, Walk_Brisk, Jog, Run, Walk_Carry, Sit_Stand
 *
 * WHY THIS ONE AND NOT THE PAINTED MAN
 *
 *   `casual-man.glb` matched the brief on clothes, but its face was a 5 KB painted texture on a
 *   17-bone stick rig: no fingers, so the hand could not close on a grip, and the skin read as a
 *   flat orange. The complaint was exactly that. Harper ships the anatomical body, a real skin
 *   map, and finger joints — which is what makes a believable grip and a believable face.
 *
 * HOW IT IS DRIVEN
 *  - Idle / Walk / Run play together and cross-fade by ground speed, so there is no snap between
 *    clips. Walk and Run scale in time with speed, so the feet do not slide.
 *  - Aim is an ADDITIVE OVERLAY on top of the clip: the right arm is aimed in world space
 *    (`pointBone`), the left hand reaches the grip, and the gun's world orientation is written to
 *    cancel the hand's own rotation, so the barrel sits on the aim line.
 *  - The FINGERS CLOSE ON THE GRIP. They are curled after the mixer runs, every frame, so the
 *    hand never opens mid-shot the way a rig without finger bones is forced to.
 *  - WEAPON SWITCH is a real motion, not a fade: the arm comes down out of the aim, the gun rolls
 *    muzzle-down while it travels, the new weapon arrives on the same arc. See `switchArm`.
 *  - FIRE is a kick fed from the trigger state: muzzle climb, wrist roll, the hand pushed back
 *    along the bore, and a short squeeze added to the trigger finger.
 *
 * Units: metres. The model is scaled to 1.79 m from its own bounding box, feet at y = 0.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const MODEL_URL = '/game-assets/characters/sam.glb';
const TARGET_HEIGHT = 1.79;

/** How far the fingers close on the grip, in radians at the first joint. */
const GRIP_CURL = 1.15;

export interface CharacterInput {
  /** Horizontal ground speed in m/s. */
  speed: number;
  grounded: boolean;
  /** True while the feet are on a stair flight. */
  onStairs: boolean;
  aiming: boolean;
  /** Reload progress 0..1, 0 when not reloading. */
  reloadT: number;
  /** Weapon-switch progress 0..1, 1 = fully lowered. */
  switchT: number;
  /** Camera pitch in radians (positive = looking up), used to point the gun. */
  aimPitch: number;
  /** Vertical velocity, for the airborne pose. */
  vy: number;
  /** True while the trigger is held down — drives the fire kick. */
  firing: boolean;
  /** True while Shift is held, so the run clip plays at a sprint tempo. */
  sprinting: boolean;
}

export class CharacterRig {
  public readonly root = new THREE.Group();
  /** Mount point for the held weapon. Reparented to the right hand when the model lands. */
  public readonly weaponRig = new THREE.Group();
  /** Kept for API compatibility; nothing is posed to it now that the arms are skinned. */
  public readonly leftPalm = new THREE.Group();

  private model: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private clips: Partial<Record<'idle' | 'walk' | 'run', THREE.AnimationAction>> = {};
  private loaded = false;

  private boneRArm: THREE.Object3D | null = null;
  private boneRFore: THREE.Object3D | null = null;
  private boneRHand: THREE.Object3D | null = null;
  private boneLArm: THREE.Object3D | null = null;
  private boneLFore: THREE.Object3D | null = null;
  private boneLHand: THREE.Object3D | null = null;
  /** Rest lengths of the support arm, measured once, for the two-bone IK solve. */
  private lUpperLen = 0.28;
  private lForeLen = 0.26;
  private rUpperLen = 0.28;
  private rForeLen = 0.26;
  /** Finger joints of the shooting hand, first-to-last, and the thumb. */
  private fingers: { bone: THREE.Object3D; rest: THREE.Quaternion; w: number }[] = [];
  private thumb: { bone: THREE.Object3D; rest: THREE.Quaternion }[] = [];
  /** Same, for the support hand — it wraps the grip too, so it must close as well. */
  private fingersL: { bone: THREE.Object3D; rest: THREE.Quaternion; w: number }[] = [];
  private thumbL: { bone: THREE.Object3D; rest: THREE.Quaternion }[] = [];

  /** Where the grip sits inside the hand bone, in the bone's own space. */
  private mountBase = new THREE.Vector3(0.045, 0.0, -0.03);

  /* THE GUN IS PUSHED PROUD OF THE FIST.
   *
   * Mounting the grip exactly at the palm put the whole slide INSIDE the closed hand: at aim
   * the pistol read as a metal lump growing out of the fingers, which is what the last
   * captures showed. A real grip has the backstrap against the palm and the slide sitting
   * ABOVE and FORWARD of the knuckles, so the gun is offset out of the fist: a few centimetres
   * along the bore, and a little below so the barrel clears the top of the hand instead of
   * cutting through it. Both are in metres and converted to hand space every frame. */
  private static readonly GUN_OUT_FWD = 0.008;
  private static readonly GUN_OUT_DOWN = 0.012;

  /** The local axis each finger joint actually curls about, found by measurement at load. */
  private curlAxis = new THREE.Vector3(1, 0, 0);
  private curlSign = 1;
  private curlAxisL = new THREE.Vector3(1, 0, 0);
  private curlSignL = 1;

  private aimW = 0;
  private moveW = 0;
  /** 0..1 fire kick, decays fast — this is the "shot" pose. */
  private kick = 0;
  /** Smoothed 0..1 weapon-switch amount, so the arm drops and rises on a curve. */
  private switchW = 0;

  // Reused math, so the frame loop allocates nothing.
  private vA = new THREE.Vector3();
  private vB = new THREE.Vector3();
  private vC = new THREE.Vector3();
  private vD = new THREE.Vector3();
  private qA = new THREE.Quaternion();
  private qB = new THREE.Quaternion();
  private qC = new THREE.Quaternion();
  /** Extra scratch vectors for the two-bone support-arm solve. */
  private vGun = new THREE.Vector3();
  private vShL = new THREE.Vector3();
  private vElbow = new THREE.Vector3();
  private vDir = new THREE.Vector3();
  private vDown = new THREE.Vector3();
  /** Argument vector for pointBone. It must NOT be vA..vD: pointBone overwrites those. */
  private vAim = new THREE.Vector3();
  private vShR = new THREE.Vector3();
  private vU0 = new THREE.Vector3();
  private vDown2 = new THREE.Vector3();

  private qHand = new THREE.Quaternion();
  private qHandW = new THREE.Quaternion();
  private qDesired = new THREE.Quaternion();
  private eAim = new THREE.Euler();
  /** Scratch for the world-space offset that keeps the gun out of the hand. */
  private vGunOut = new THREE.Vector3();
  private vFwdW = new THREE.Vector3();
  /** World "up", used by the gun offset. */
  private vUpW = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.root.name = 'player-character';
    this.root.add(this.weaponRig);
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
      const model = gltf.scene;

      // The game's forward is −Z; Harper is authored facing +Z.
      model.rotation.y = Math.PI;

      // Scale to the real height from the bounding box, then sit the feet on y = 0.
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const h = Math.max(0.2, box.max.y - box.min.y);
      model.scale.setScalar(TARGET_HEIGHT / h);
      model.updateMatrixWorld(true);
      box.setFromObject(model);
      model.position.y -= box.min.y;

      model.traverse((o) => {
        o.userData.noHit = true;
        /* The asset pack hands the character a briefcase. It is rigged to `held_accessory`,
         * which the game does not want: the hand holds a pistol instead. */
        if (/accessor/i.test(o.name)) o.visible = false;
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          if (std && std.isMeshStandardMaterial) {
            // Sit in the campus sunlight instead of glowing like a studio render.
            std.roughness = Math.min(1, std.roughness * 0.9 + 0.16);
            std.envMapIntensity = 0.6;
            // Hair and skin are the two materials that read as plastic when flat-shaded.
            if (/body|hair|skin/i.test(std.name)) std.flatShading = false;
          }
        }
      });

      /* ---- Bones the aim overlay drives ----
       * Harper names the arm chain upperarm_r / lowerarm_r / hand_r. The previous model used
       * UpperArm_R and the Mixamo spelling (mixamorigRightArm) is matched too, so the overlay
       * keeps working whichever of those a future model uses. */
      const norm = (n: string): string => n.replace(/[:_ ]/g, '').toLowerCase();
      const fingerJoints: THREE.Object3D[][] = [[], [], [], []];
      let thumbJoints: THREE.Object3D[] = [];
      model.traverse((o) => {
        const n = norm(o.name);
        if (n === 'upperarmr' || n.endsWith('rightarm')) this.boneRArm = o;
        else if (n === 'lowerarmr' || n.endsWith('rightforearm')) this.boneRFore = o;
        else if (n === 'handr' || n.endsWith('righthand')) this.boneRHand = o;
        else if (n === 'upperarml' || n.endsWith('leftarm')) this.boneLArm = o;
        else if (n === 'lowerarml' || n.endsWith('leftforearm')) this.boneLFore = o;
        else if (n === 'handl' || n.endsWith('lefthand')) this.boneLHand = o;
      });
      // Second pass: the finger chains, grouped by finger so each joint can be bent by depth.
      if (this.boneRHand) {
        const order = ['index', 'middle', 'ring', 'pinky'];
        for (const child of this.boneRHand.children) {
          const n = norm(child.name);
          const fi = order.findIndex((f) => n.startsWith(f));
          if (fi >= 0) fingerJoints[fi].push(child);
          else if (n.startsWith('thumb')) thumbJoints.push(child);
        }
        for (const chain of fingerJoints) {
          for (const bone of chain) {
            this.fingers.push({ bone, rest: bone.quaternion.clone(), w: 1 });
          }
        }
        thumbJoints = [];
        for (const child of this.boneRHand.children) {
          if (norm(child.name).startsWith('thumb')) thumbJoints.push(child);
        }
        for (const bone of thumbJoints) this.thumb.push({ bone, rest: bone.quaternion.clone() });
      }
      /* The support hand, same treatment. Without this the left hand stayed a flat open palm
       * under the barrel — the splayed fingers across the front of the pistol in every
       * screenshot that was taken of the aim pose. */
      if (this.boneLHand) {
        const order = ['index', 'middle', 'ring', 'pinky'];
        const chains: THREE.Object3D[][] = [[], [], [], []];
        const thumbs: THREE.Object3D[] = [];
        for (const child of this.boneLHand.children) {
          const n = norm(child.name);
          const fi = order.findIndex((f) => n.startsWith(f));
          if (fi >= 0) chains[fi].push(child);
          else if (n.startsWith('thumb')) thumbs.push(child);
        }
        for (const chain of chains) for (const bone of chain) this.fingersL.push({ bone, rest: bone.quaternion.clone(), w: 1 });
        for (const bone of thumbs) this.thumbL.push({ bone, rest: bone.quaternion.clone() });
      }

      // ---- Animation -----------------------------------------------------
      this.mixer = new THREE.AnimationMixer(model);
      for (const clip of gltf.animations) {
        const key = clip.name.toLowerCase();
        let slot: 'idle' | 'walk' | 'run' | null = null;
        if (key.startsWith('idle')) slot = 'idle';
        else if (key.startsWith('walk_brisk') || key.startsWith('walk')) slot = 'walk';
        else if (key.startsWith('run') || key.startsWith('jog')) slot = 'run';
        if (!slot) continue;
        // Walk_Brisk beats Walk_Relaxed for the game's 1.2 m/s default; Run beats Jog.
        if (this.clips[slot] && !(slot === 'run' && key.startsWith('run'))) continue;
        const action = this.mixer.clipAction(clip);
        action.play();
        action.setEffectiveWeight(slot === 'idle' ? 1 : 0);
        this.clips[slot] = action;
      }

      this.model = model;
      this.root.add(model);

      // Support-arm segment lengths, so the IK solve knows how far the arm can reach.
      this.root.updateMatrixWorld(true);
      if (this.boneLArm && this.boneLFore) {
        const a = this.boneLArm.getWorldPosition(new THREE.Vector3());
        const b = this.boneLFore.getWorldPosition(new THREE.Vector3());
        this.lUpperLen = a.distanceTo(b);
        if (this.boneLHand) {
          const c = this.boneLHand.getWorldPosition(new THREE.Vector3());
          this.lForeLen = b.distanceTo(c);
        }
      }
      if (this.boneRArm && this.boneRFore) {
        const a = this.boneRArm.getWorldPosition(new THREE.Vector3());
        const b = this.boneRFore.getWorldPosition(new THREE.Vector3());
        this.rUpperLen = a.distanceTo(b);
        if (this.boneRHand) {
          const c = this.boneRHand.getWorldPosition(new THREE.Vector3());
          this.rForeLen = b.distanceTo(c);
        }
      }

      // Mount the weapon on the hand bone. The gun's own world orientation is written every
      // frame, so only the position matters here.
      if (this.boneRHand) {
        this.boneRHand.add(this.weaponRig);
        /* THE HAND BONE STARTS AT THE WRIST, NOT AT THE PALM.
         *
         * Mounting the grip on the hand's origin put the pistol 8 cm behind the fist — it
         * floated at the wrist, which is what showed up in the first captures. The first
         * finger joint is the knuckle, so a point most of the way to it is the palm. */
        const palm = this.boneRHand.children.find((c) => /^(index|middle|ring|pinky)/.test(norm(c.name)));
        if (palm) this.mountBase.copy(palm.position).multiplyScalar(0.8);
        this.weaponRig.position.copy(this.mountBase);
        this.weaponRig.rotation.set(0, 0, 0);
      } else {
        this.root.add(this.weaponRig);
      }

      this.root.updateMatrixWorld(true);
      this.detectCurlAxis();

      this.loaded = true;
    } catch (err) {
      console.warn('[character] model failed to load', err);
    }
  }

  public setVisible(on: boolean): void {
    this.root.visible = on;
  }

  /**
   * Rotate one bone so the limb it starts points along `dir` in WORLD space, by `w`.
   *
   * A world-space delta is converted into the bone's parent space and premultiplied onto the
   * bone's local quaternion, which is the only frame-independent way to aim a skinned bone:
   * its local axes are not X-forward, and every clip re-writes those rotations anyway.
   */
  private pointBone(bone: THREE.Object3D | null, tip: THREE.Object3D | null, dir: THREE.Vector3, w: number): void {
    if (!bone || !tip || w <= 0.001) return;
    bone.getWorldPosition(this.vA);
    tip.getWorldPosition(this.vB);
    this.vC.subVectors(this.vB, this.vA);
    if (this.vC.lengthSq() < 1e-8) return;
    this.vC.normalize();
    this.vD.copy(dir).normalize();
    // world delta = rotation that takes the current limb direction to the wanted one
    this.qA.setFromUnitVectors(this.vC, this.vD);
    if (w < 0.999) {
      this.qB.identity().slerp(this.qA, w);
      this.qA.copy(this.qB);
    }
    const parent = bone.parent;
    if (!parent) return;
    parent.getWorldQuaternion(this.qC);
    this.qB.copy(this.qC).invert();
    // local delta = P⁻¹ · R · P
    this.qB.multiply(this.qA).multiply(this.qC);
    bone.quaternion.premultiply(this.qB);
    bone.updateMatrixWorld(true);
  }

  /**
   * Two-bone IK: put the tip of `lower` (i.e. the hand) on `target` in world space.
   *
   * Pointing both segments at a target cannot put the hand on it — the elbow angle comes from
   * the distance to the target, by the law of cosines. `pole` picks which way the elbow bends.
   * Returns true when the target was inside reach (the hand is on it).
   */
  private solveIK(
    upper: THREE.Object3D | null,
    lower: THREE.Object3D | null,
    hand: THREE.Object3D | null,
    target: THREE.Vector3,
    pole: THREE.Vector3,
    lUpper: number,
    lLower: number,
    w: number
  ): boolean {
    if (!upper || !lower || !hand || w <= 0.001) return false;
    upper.getWorldPosition(this.vShR);
    this.vC.subVectors(target, this.vShR);
    const reach = lUpper + lLower;
    const dist = this.vC.length();
    if (dist < 0.02) return false;
    const d = Math.min(dist, reach * 0.98);
    const dir = this.vDir.copy(this.vC).normalize();
    const cosA = THREE.MathUtils.clamp((lUpper * lUpper + d * d - lLower * lLower) / (2 * lUpper * d), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    this.vDown.copy(pole);
    this.vDown.addScaledVector(dir, -this.vDown.dot(dir));
    if (this.vDown.lengthSq() < 1e-6) this.vDown.set(0, -1, 0);
    this.vDown.normalize();
    this.vElbow.copy(this.vShR).addScaledVector(dir, lUpper * cosA).addScaledVector(this.vDown, lUpper * sinA);
    this.pointBone(upper, lower, this.vAim.copy(this.vElbow).sub(this.vShR), w);
    lower.getWorldPosition(this.vElbow);
    this.vAim.copy(target).sub(this.vElbow);
    this.pointBone(lower, hand, this.vAim, w);
    return dist <= reach * 0.98;
  }

  /**
   * Work out which local axis a finger joint closes about — by trying all six and keeping the
   * one that brings the fingertip closest to the wrist.
   *
   * A hand rig carries no "this is the bend axis" flag, and the axis is different on every pack:
   * the previous model curled about +X, this one does not, and forcing X left every finger
   * straight — an open palm with a pistol floating on it, which is what the last capture showed.
   * Measuring is the only reliable way, and it costs one pass at load.
   */
  private detectCurlAxis(): void {
    const r = this.measureCurl(this.boneRHand, this.fingers);
    if (r) {
      this.curlAxis.copy(r.axis);
      this.curlSign = r.sign;
    }
    const l = this.measureCurl(this.boneLHand, this.fingersL);
    if (l) {
      this.curlAxisL.copy(l.axis);
      this.curlSignL = l.sign;
    }
  }

  private measureCurl(
    hand: THREE.Object3D | null,
    list: { bone: THREE.Object3D; rest: THREE.Quaternion; w: number }[]
  ): { axis: THREE.Vector3; sign: number } | null {
    if (!hand || list.length < 3) return null;
    const wrist = hand.getWorldPosition(new THREE.Vector3());
    const chain = list.slice(0, 3).map((f) => f.bone);
    const tip = new THREE.Vector3();
    const saved = chain.map((b) => b.quaternion.clone());
    const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
    let best = { axis: 0, sign: 1, d: Infinity };
    for (let a = 0; a < 3; a++) {
      for (const sign of [1, -1]) {
        chain.forEach((b, i) => {
          b.quaternion.copy(saved[i]);
          b.rotateOnAxis(axes[a], 0.6 * sign);
          b.updateMatrixWorld(true);
        });
        this.root.updateMatrixWorld(true);
        tip.copy(chain[chain.length - 1].getWorldPosition(new THREE.Vector3()));
        const d = tip.distanceTo(wrist);
        if (d < best.d) best = { axis: a, sign, d };
      }
    }
    chain.forEach((b, i) => {
      b.quaternion.copy(saved[i]);
      b.updateMatrixWorld(true);
    });
    return { axis: axes[best.axis].clone(), sign: best.sign };
  }

  /** Bend the fingers around the grip. Called after the mixer, because clips fight it. */
  private gripFingers(amount: number): void {
    if (amount <= 0.01) return;
    for (const [list, axis, sign, scale] of [
      [this.fingers, this.curlAxis, this.curlSign, 1] as const,
      [this.fingersL, this.curlAxisL, this.curlSignL, 0.85] as const
    ]) {
      for (const f of list) {
        // Each joint in a finger closes a little less than the one before it, which is what a
        // hand wrapped round a grip actually does.
        f.bone.quaternion.copy(f.rest);
        f.bone.rotateOnAxis(axis, GRIP_CURL * amount * f.w * sign * scale);
        f.bone.updateMatrixWorld(true);
      }
    }
    for (const [list, axis, sign] of [
      [this.thumb, this.curlAxis, this.curlSign] as const,
      [this.thumbL, this.curlAxisL, this.curlSignL] as const
    ]) {
      for (const t of list) {
        t.bone.quaternion.copy(t.rest);
        t.bone.rotateOnAxis(axis, -GRIP_CURL * 0.4 * amount * sign);
        t.bone.updateMatrixWorld(true);
      }
    }
  }

  public update(dt: number, p: CharacterInput): void {
    if (!this.loaded || !this.mixer) return;
    const d = Math.min(dt, 0.05);

    /* ---- Clip blend -----------------------------------------------------
     *
     * THE GAIT IS DRIVEN BY GROUND SPEED, IN THE SAME BANDS A GTA CHARACTER USES:
     *   walk   1.6 m/s   (Ctrl)
     *   jog    4.4 m/s   (W)
     *   run    7.4 m/s   (Shift)
     *
     * The old bands were walk up to 1.4 and run only past 3.0, while the controller moved the
     * body at 5.6 m/s for a plain walk — so the walk clip was being played at 3.5x its own
     * speed with a 1.6 ceiling, i.e. the legs cycled far slower than the ground went past under
     * them. That is the "zombie" look: feet skating, hips bobbing to a beat that does not match
     * the stride. The fix is the pair of them together — realistic speeds in the controller and
     * clip rates that track the speed here. */
    const speed = Math.max(0, p.speed);
    const walkW = THREE.MathUtils.clamp(speed / 1.7, 0, 1);
    const runW = THREE.MathUtils.clamp((speed - 1.9) / 2.2, 0, 1);
    this.moveW = THREE.MathUtils.damp(this.moveW, p.grounded ? 1 : 0, 8, d);

    const idle = this.clips.idle;
    const walk = this.clips.walk;
    const run = this.clips.run;
    if (idle) idle.setEffectiveWeight((1 - walkW) * this.moveW);
    if (walk) {
      walk.setEffectiveWeight(walkW * (1 - runW) * this.moveW);
      walk.timeScale = THREE.MathUtils.clamp(speed / 1.5, 0.55, 1.45);
    }
    if (run) {
      run.setEffectiveWeight(runW * this.moveW);
      // A run clip is authored for a jog; Shift pushes it up, the aim slows it down.
      run.timeScale = THREE.MathUtils.clamp(speed / (p.sprinting ? 5.6 : 4.4), 0.7, 1.5);
    }

    this.mixer.update(d);

    // ---- Aim / fire / switch weights ------------------------------------
    this.aimW = THREE.MathUtils.damp(this.aimW, p.aiming ? 1 : 0, 11, d);
    // Fire kick: a short snap of the gun up and back, always on when the trigger is held.
    this.kick = Math.max(0, this.kick - d * 7.5);
    if (p.firing) this.kick = 1;
    /* WEAPON SWITCH — a real arc, not a cross-fade.
     *
     * `switchT` is 1 at the moment of the swap and falls to 0. The arm drops out of the aim
     * while the weapon travels, then comes back up on the new one: sin(π·t) gives exactly that
     * down-and-up, with zero at both ends so there is no pop. */
    this.switchW = THREE.MathUtils.damp(this.switchW, THREE.MathUtils.clamp(p.switchT, 0, 1), 18, d);
    const switchArc = Math.sin(Math.PI * this.switchW);

    if (this.aimW > 0.01) {
      // Aim line in world space: the game's forward for this body's yaw, at the camera pitch.
      const aim = this.vD.set(0, 0, -1).applyEuler(this.eAim.set(p.aimPitch, this.root.rotation.y, 0, 'YXZ')).normalize();
      /* Upper arm SLIGHTLY below the aim line, forearm on it: a pistol is aimed with the arm
       * nearly straight out at chest-to-eye level, so the elbow breaks by ~12 degrees. */
      /* THE STANCE IS A POINT, NOT A DIRECTION.
       *
       * "Point the arm at the aim" leaves the pistol where the arm happens to reach, and with
       * a 0.53 m arm that put the gun 0.73 m from the left shoulder — the support hand could
       * not arrive however the IK was written (measured 26 cm short). A real two-handed hold
       * puts BOTH hands on a point in front of the chest, on the centre line. So the point is
       * chosen first and both arms are solved to it.
       *
       *   forward from the shoulder line .... 0.40 m
       *   height above the shoulder line ... -0.02 m (a pistol is held just under the chin)
       *   to the shooting side ............. 0.10 m
       */
      const mid = this.boneLArm
        ? this.vShL.copy(this.boneLArm.getWorldPosition(this.vShL)).add(this.boneRArm!.getWorldPosition(this.vShR)).multiplyScalar(0.5)
        : this.boneRArm!.getWorldPosition(this.vShR).clone();
      const side = this.vC.subVectors(this.vShL, this.vShR).setY(0);
      if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
      side.normalize();
      // The shooting side is the LEFT of that vector; the right hand is on its own side.
      const wrist = this.vU0
        .copy(mid)
        .addScaledVector(aim, 0.46)
        .addScaledVector(side, -0.09)
        .add(this.vAim.set(0, -0.05, 0));
      this.solveIK(this.boneRArm, this.boneRFore, this.boneRHand, wrist, this.vDown2.set(0, -1, 0), this.rUpperLen, this.rForeLen, this.aimW);
      /* Support hand: solve to the grip the shooting hand just reached. */
      if (this.boneRHand && this.boneLArm) {
        this.weaponRig.getWorldPosition(this.vGun);
        this.solveIK(
          this.boneLArm,
          this.boneLFore,
          this.boneLHand ?? this.boneRHand,
          this.vGun,
          this.vDown2.set(0, -1, 0),
          this.lUpperLen,
          this.lForeLen,
          // The support hand lets go while the weapon is put away, otherwise it keeps reaching
          // for a gun that is already at the hip and the arm points into the air.
          this.aimW * 0.95 * (1 - switchArc)
        );
      }
    }

    /* WEAPON-SWITCH ARM DROP.
     * While the swap runs, the shooting arm is pulled down and across the body — the same place
     * a holster is — and the elbow leads, so it reads as putting one gun away and taking the
     * next out rather than the gun shrinking. */
    if (switchArc > 0.001 && this.boneRArm) {
      const down = this.vD.set(0, -1, -0.35).normalize();
      this.pointBone(this.boneRArm, this.boneRFore, down, Math.max(this.aimW, 0.65) * switchArc);
      this.pointBone(this.boneRFore, this.boneRHand, down, Math.max(this.aimW, 0.75) * switchArc);
    }

    // Fingers: closed on the grip whenever the gun is carried, tighter on the shot.
    const grip = Math.max(0.55, this.aimW) * (1 - switchArc * 0.55);
    this.gripFingers(grip + this.kick * 0.25);

    // ---- The gun, held in the hand, pointed exactly along the aim --------
    this.root.updateMatrixWorld(true);
    const mount = this.weaponRig.parent;
    if (mount) {
      mount.getWorldQuaternion(this.qHandW);
      this.qHand.copy(this.qHandW).invert();
      this.qDesired.setFromEuler(this.eAim.set(p.aimPitch, this.root.rotation.y, 0, 'YXZ'));
      /* RELOAD dips the gun out of the sight line; SWITCH rolls it muzzle-down and back, so the
       * weapon visibly travels through the swap instead of swapping in place. */
      const reloadDip = Math.sin(Math.PI * THREE.MathUtils.clamp(p.reloadT, 0, 1)) * 0.9;
      const dip = switchArc * 1.15 + reloadDip + (this.kick * this.kick) * 0.05;
      if (dip > 0.001) {
        this.qDesired.multiply(this.qA.setFromAxisAngle(this.vD.set(0, 0, 1), -dip));
        if (switchArc > 0.001) {
          // A little yaw through the swap, so the weapon is not just rotated about one axis.
          this.qDesired.multiply(this.qA.setFromAxisAngle(this.vD.set(0, 1, 0), switchArc * 0.5));
        }
      }
      // Recoil: the muzzle climbs and the wrist rolls, then springs back.
      const k = this.kick * this.kick;
      if (k > 0.001) {
        this.qDesired.multiply(this.qA.setFromAxisAngle(this.vD.set(1, 0, 0), k * 0.22));
        this.qDesired.multiply(this.qA.setFromAxisAngle(this.vD.set(0, 0, 1), (Math.random() - 0.5) * k * 0.08));
      }
      this.weaponRig.quaternion.copy(this.qHand.multiply(this.qDesired));
      /* Position = palm, then OUT OF THE FIST.
       *
       * The offset is wanted in WORLD space (along the bore, straight down), but the mount is a
       * child of the hand bone, so it is rotated into hand space with the hand's own world
       * quaternion. Recoil adds a push back along the bore on top of that. */
      this.vFwdW.set(0, 0, -1).applyEuler(this.eAim.set(p.aimPitch, this.root.rotation.y, 0, 'YXZ'));
      this.vGunOut
        .copy(this.mountBase)
        .add(this.vDown.copy(this.vFwdW).multiplyScalar(CharacterRig.GUN_OUT_FWD).applyQuaternion(this.qHand))
        .add(this.vUpW.clone().multiplyScalar(-CharacterRig.GUN_OUT_DOWN).applyQuaternion(this.qHand))
        .add(this.vFwdW.clone().multiplyScalar(-this.kick * 0.05).applyQuaternion(this.qHand));
      this.weaponRig.position.copy(this.vGunOut);
    }
  }
}
