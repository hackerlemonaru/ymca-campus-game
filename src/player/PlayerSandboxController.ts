import * as THREE from 'three';
import { WalkableWorldPhysics } from '../world/WalkableWorldPhysics';
import { CharacterRig } from './CharacterRig';

/**
 * THIRD-PERSON PLAYER.
 *
 * The camera used to BE the player: no body, no legs, a gun glued to the middle of the
 * screen. This version keeps the same walk/step/ramp physics and moves them onto a real
 * character, with an over-the-shoulder camera that follows it.
 *
 * THE THREE MODES, and why each behaves the way it does:
 *
 *   WALK — the character is the authority. Mouse turns the camera; the body turns toward
 *          the camera (or toward the movement direction when strafing) with a damped yaw,
 *          which is what makes a turn read as a body turn rather than as a slide. The boom
 *          is 3.7 m at rest and 2.0 m when aiming, and it pulls in when a wall is behind.
 *
 *   AIM  — over the shoulder at 2.0 m with a 0.5 m lateral offset, so the crosshair sits
 *          beside the head instead of on it. The gun is aimed by the chest mount, not by
 *          the hand, so the muzzle is always exactly on the crosshair.
 *
 *   FLY  — Minecraft spectator. The body is hidden, gravity is off, the camera moves
 *          straight along the look direction, and nothing collides. When fly is switched
 *          off the body REAPPEARS where the camera is and simply falls: no damage, no
 *          teleport to the ground, and it lands on whatever the physics says is below.
 */

const EYE_TO_CHEST = 1.45;

export class PlayerSandboxController {
  public camera: THREE.PerspectiveCamera;
  public physics: WalkableWorldPhysics;
  /** The visible body. Mount points for the weapon live on it. */
  public readonly character = new CharacterRig();

  public isLocked = false;
  public flyMode = false;
  public isMoving = false;
  public isSprinting = false;
  public isAiming = false;

  /** Horizontal speed, read by the animation and by the weapon sway. */
  public speed = 0;
  /** True while the support under the feet is rising — drives the stair gait. */
  public onStairs = false;

  /** Feet position. The only authority for where the body is. */
  public readonly pos = new THREE.Vector3(-184, 0, -24);
  public feetY = 0;

  private yaw = -Math.PI * 0.5;
  private pitch = 0.02;
  private bodyYaw = -Math.PI * 0.5;
  private velY = 0;
  private onGround = true;
  private keys = new Set<string>();
  private bobTimer = 0;
  private camDist = 3.7;
  private scene: THREE.Scene;
  private domElement: HTMLElement;
  private prevFeetY = 0;
  private stairTimer = 0;

  // Fed by the weapon system every frame (see main.ts).
  private aimAmount = 0;
  private reloadProgress = 0;
  private switchProgress = 0;
  public firing = false;

  public onFlyModeChange?: (fly: boolean) => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    scene: THREE.Scene,
    domElement: HTMLElement,
    physics: WalkableWorldPhysics
  ) {
    this.camera = camera;
    this.scene = scene;
    this.domElement = domElement;
    this.physics = physics;

    this.feetY = 0;
    this.pos.set(-184, 0, -24);
    this.prevFeetY = this.feetY;
    scene.add(this.character.root);
    this.character.root.position.copy(this.pos);
    this.character.root.rotation.y = this.bodyYaw;

    this.camera.position.set(-184, this.feetY + EYE_TO_CHEST, -24);
    this.scene.add(this.camera);

    this.bindEvents();
  }

  private bindEvents(): void {
    document.addEventListener('pointerlockchange', () => {
      this.isLocked = document.pointerLockElement === this.domElement;
      if (!this.isLocked) this.keys.clear();
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.isLocked) return;
      const sens = 0.0021;
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -0.95, 0.95);
    });

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'KeyF') this.toggleFlyMode();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  /** Weapon recoil kick, applied to the private look angles so it is not overwritten. */
  public addShotKick(pitchKick: number, yawKick: number): void {
    this.pitch = THREE.MathUtils.clamp(this.pitch + pitchKick, -0.95, 0.95);
    this.yaw += yawKick;
  }

  /** Called from main with the weapon system's live state. */
  public setActionState(aim: number, reloadT: number, switchT: number): void {
    this.aimAmount = aim;
    this.reloadProgress = reloadT;
    this.switchProgress = switchT;
  }

  public requestLock(): void {
    this.domElement.requestPointerLock?.();
  }

  public get cameraYaw(): number {
    return this.yaw;
  }

  /**
   * FLY → WALK HAPPENS HERE, and it has to be a fall, not a snap.
   *
   * The old version dropped the feet straight onto the support height, which is a teleport:
   * the view jumps and the body never appears to move. Now the body is placed under the
   * camera with zero vertical speed and `onGround = false`, so the ordinary gravity branch
   * of update() brings it down. Nothing in this project damages the player, so "no damage"
   * is automatic; the point is that it is a real, visible fall.
   */
  public toggleFlyMode(): void {
    this.flyMode = !this.flyMode;
    if (this.flyMode) {
      // Spectator: body gone, no collision, no gravity.
      this.character.setVisible(false);
      this.velY = 0;
      this.onGround = false;
    } else {
      this.character.setVisible(true);
      this.pos.x = this.camera.position.x;
      this.pos.z = this.camera.position.z;
      this.feetY = Math.max(0.2, this.camera.position.y - 1.1);
      this.pos.y = this.feetY;
      this.velY = 0;
      this.onGround = false;
      this.prevFeetY = this.feetY;
      this.stairTimer = 0;
    }
    this.onFlyModeChange?.(this.flyMode);
  }

  public teleportTo(pos: [number, number, number], lookAt: [number, number, number]): void {
    this.flyMode = false;
    this.character.setVisible(true);
    this.onFlyModeChange?.(false);

    const sup = this.physics.getSupportY(pos[0], pos[2], Math.max(0, pos[1] - 1.2));
    this.feetY = sup;
    this.pos.set(pos[0], sup, pos[2]);
    this.velY = 0;
    this.onGround = true;
    this.prevFeetY = sup;

    const dx = lookAt[0] - pos[0];
    const dz = lookAt[2] - pos[2];
    this.bodyYaw = Math.atan2(-dx, -dz);
    this.yaw = this.bodyYaw;
    this.pitch = Math.atan2(lookAt[1] - (sup + EYE_TO_CHEST), Math.hypot(dx, dz));
    this.character.root.position.copy(this.pos);
    this.character.root.rotation.y = this.bodyYaw;
    this.updateCamera(0, true);
  }

  public update(dt: number): void {
    const clamped = Math.min(dt, 0.05);

    // ---- Spectator fly: free camera, no body, no collision -------------------
    if (this.flyMode) {
      if (this.isLocked) {
        this.isSprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
        const speed = this.isSprinting ? 48 : 22;
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(
          new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'))
        );
        const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        const move = new THREE.Vector3();
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(fwd);
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(fwd);
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);
        if (this.keys.has('Space') || this.keys.has('KeyE')) move.y += 1;
        if (this.keys.has('KeyQ') || this.keys.has('ControlLeft')) move.y -= 1;

        this.isMoving = move.lengthSq() > 0.0005;
        this.speed = this.isMoving ? speed : 0;
        if (this.isMoving) {
          move.normalize().multiplyScalar(speed * clamped);
          this.camera.position.add(move);
          this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 0.6, 320);
        }
      }
      this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
      this.clampToWorld();
      return;
    }

    // ---- Walk / aim --------------------------------------------------------
    let moving = false;
    let sprinting = false;

    if (this.isLocked) {
      sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      /* SPEEDS MATCHED TO GTA V, NOT TO A RACING GAME.
       *
       * The body used to move at 5.6 m/s for a plain W press and 10.2 m/s on Shift. Those are
       * car-ish numbers: 5.6 m/s is a 12-minute mile, and the walk clip cannot keep up with it
       * (see CharacterRig's clip blend), so the feet skated and the hips bobbed out of step —
       * the "zombie walking". GTA V's own bands are, in metres per second:
       *   walk (Ctrl) 1.6 · jog (W) 4.4 · sprint (Shift) 7.4 · aimed 1.5
       * so those are the numbers now, and the whole picture (camera boom, bob, weapon sway)
       * reads at a human tempo. */
      const walking = this.keys.has('ControlLeft') || this.keys.has('ControlRight');
      const base = walking ? 1.6 : sprinting ? 7.4 : 4.4;
      const speed = base * (1 - this.aimAmount * 0.55);

      const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

      const move = new THREE.Vector3();
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(fwd);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(fwd);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);

      if (move.lengthSq() > 0.0005) {
        moving = true;
        move.normalize();

        // Body turns toward travel, but keeps the camera yaw while aiming — a strafing
        // aim should keep the chest square to the target.
        const travelYaw = Math.atan2(-move.x, -move.z);
        const targetYaw = this.aimAmount > 0.5 ? this.yaw : travelYaw;
        this.bodyYaw = this.dampAngle(this.bodyYaw, targetYaw, 11, clamped);

        const step = move.clone().multiplyScalar(speed * clamped);
        this.slideHorizontal(step.x, step.z);
      } else if (this.aimAmount > 0.5) {
        this.bodyYaw = this.dampAngle(this.bodyYaw, this.yaw, 14, clamped);
      }

      this.isMoving = moving;
      this.isSprinting = sprinting;
      this.speed = moving ? speed : 0;
    } else {
      this.isMoving = false;
      this.speed = 0;
    }

    // ---- Gravity and support --------------------------------------------
    const supportY = this.physics.getSupportY(this.pos.x, this.pos.z, this.feetY);

    if (this.keys.has('Space') && this.onGround && this.isLocked) {
      this.velY = 6.2;
      this.onGround = false;
    }

    if (this.onGround && supportY >= this.feetY - 0.42) {
      // Glide up and down steps, ramps and plinths. The lerp is what makes a stair read as
      // a stair instead of a sequence of teleports.
      this.feetY = THREE.MathUtils.lerp(this.feetY, supportY, Math.min(1, clamped * 26));
      this.velY = 0;
    } else {
      this.onGround = false;
      this.velY -= 18.5 * clamped;
      this.feetY += this.velY * clamped;
      if (this.feetY <= supportY) {
        this.feetY = supportY;
        this.velY = 0;
        this.onGround = true;
      }
    }

    // Stair detection from the support profile, not from a zone list: a support that keeps
    // rising while the player moves is a stair, and that is all the gait needs to know.
    const rise = this.feetY - this.prevFeetY;
    this.prevFeetY = this.feetY;
    if (this.onGround && Math.abs(rise) > 0.004) this.stairTimer = 0.25;
    else this.stairTimer = Math.max(0, this.stairTimer - clamped);
    this.onStairs = this.stairTimer > 0 && this.feetY > 0.9;

    // ---- Body ------------------------------------------------------------
    let bobOffset = 0;
    if (moving && this.onGround) {
      // Stride-synced bob: about 2 steps per second at a jog, 2.7 at a sprint, tuned against
      // the same speeds the clips are playing at.
      this.bobTimer += clamped * (sprinting ? 11.5 : 8.2);
      bobOffset = Math.sin(this.bobTimer) * 0.012;
    } else {
      this.bobTimer = 0;
    }

    this.pos.y = this.feetY;
    this.character.root.position.set(this.pos.x, this.pos.y + bobOffset, this.pos.z);
    this.character.root.rotation.y = this.bodyYaw;
    this.character.update(clamped, {
      speed: this.speed,
      sprinting: this.isSprinting,
      grounded: this.onGround,
      onStairs: this.onStairs,
      aiming: this.aimAmount > 0.5,
      reloadT: this.reloadProgress,
      switchT: this.switchProgress,
      aimPitch: this.pitch,
      vy: this.velY,
      firing: this.firing
    });

    this.updateCamera(clamped, false);
    this.clampToWorld();
  }

  /**
   * Over-the-shoulder boom.
   *
   * The camera is placed from the look angles directly (not with lookAt) so that the
   * crosshair stays exactly on the aim vector; only the boom length and the lateral offset
   * depend on the aim. A wall behind the player pulls the boom in rather than letting the
   * camera go inside the building — the twelve checks look coarse but they cost nothing and
   * they are the difference between "clipped into a wall" and "walked up to a wall".
   */
  private updateCamera(dt: number, snap: boolean): void {
    const aim = this.aimAmount;
    const wantDist = THREE.MathUtils.lerp(3.7, 2.0, aim);
    const shoulder = THREE.MathUtils.lerp(0.62, 0.52, aim);
    this.camDist = snap ? wantDist : THREE.MathUtils.lerp(this.camDist, wantDist, 1 - Math.pow(0.002, dt));

    const pivot = new THREE.Vector3(this.pos.x, this.feetY + EYE_TO_CHEST, this.pos.z);
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    let dist = this.camDist;
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      const px = pivot.x - forward.x * dist * t + right.x * shoulder;
      const pz = pivot.z - forward.z * dist * t + right.z * shoulder;
      const py = pivot.y - forward.y * dist * t;
      if (this.physics.isBlockedAt(px, pz, Math.max(py - 0.4, 0.2))) {
        dist = Math.max(0.55, dist * t - 0.25);
        break;
      }
    }

    const camPos = new THREE.Vector3(
      pivot.x - forward.x * dist + right.x * shoulder,
      pivot.y - forward.y * dist,
      pivot.z - forward.z * dist + right.z * shoulder
    );

    // Never let the boom sink through a floor or a stair landing.
    const floor = this.physics.getSupportY(camPos.x, camPos.z, camPos.y);
    if (camPos.y < floor + 0.45) camPos.y = floor + 0.45;

    this.camera.position.copy(camPos);
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
  }

  private clampToWorld(): void {
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -460, 460);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -450, 430);
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -460, 460);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -450, 430);
  }

  private dampAngle(cur: number, target: number, lambda: number, dt: number): number {
    let delta = target - cur;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return cur + delta * (1 - Math.exp(-lambda * dt));
  }

  private slideHorizontal(dx: number, dz: number): void {
    const nx = this.pos.x + dx;
    if (!this.physics.isBlockedAt(nx, this.pos.z, this.feetY)) {
      this.pos.x = nx;
    }
    const nz = this.pos.z + dz;
    if (!this.physics.isBlockedAt(this.pos.x, nz, this.feetY)) {
      this.pos.z = nz;
    }
  }
}
