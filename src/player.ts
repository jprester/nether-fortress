import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { Octree } from 'three/addons/math/Octree.js';

export class Player {
  readonly body = new Capsule(new Vector3(), new Vector3(), .34);
  readonly velocity = new Vector3();
  readonly keys = new Set<string>();
  grounded = false;
  yaw = 0;
  sensitivity = 1;
  invertY = false;
  pitch = 0;
  /** Debug: fly where you look, through walls, without gravity (Space up, C down, Shift fast). */
  flying = false;
  /** Crouching (C): slow, low and quiet. 0 standing .. 1 fully down, eased so the camera never snaps. */
  crouch = 0;
  private jumpQueued = false;
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly direction = new Vector3();
  private readonly movement = new Vector3();
  private readonly probe = new Capsule();
  private readonly down = new Vector3(0, -.04, 0);
  constructor(readonly camera: PerspectiveCamera, readonly world: Octree) {
    camera.rotation.order = 'YXZ';
  }
  reset(spawn: number[]) {
    this.body.start.set(spawn[0], spawn[1] + .35, spawn[2]);
    this.body.end.set(spawn[0], spawn[1] + 1.4, spawn[2]);
    this.velocity.set(0, 0, 0);
    this.yaw = this.pitch = 0;
    this.crouch = 0;
    this.grounded = false;
    this.clearInput();
    this.syncCamera();
  }
  clearInput() { this.keys.clear(); this.jumpQueued = false; }
  jump() { this.jumpQueued = true; }
  look(dx: number, dy: number) {
    const speed = .0019 * this.sensitivity;
    this.yaw -= dx * speed;
    this.pitch = MathUtils.clamp(this.pitch - dy * speed * (this.invertY ? -1 : 1), -1.48, 1.48);
  }
  update(dt: number) {
    if (this.flying) { this.fly(dt); return; }
    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.direction.set(0, 0, 0);
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.direction.add(this.forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.direction.sub(this.forward);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.direction.sub(this.right);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.direction.add(this.right);
    this.direction.normalize();
    this.crouch = MathUtils.clamp(this.crouch + (this.crouching ? dt : -dt) * 5, 0, 1);
    // A careful horror pace: 3 m/s walking, 5.4 m/s running, 1.5 m/s crouched (debug fly mode stays fast).
    const speed = this.crouching ? 1.5 : this.running ? 5.4 : 3.0;
    const response = 1 - Math.exp(-(this.grounded ? 14 : 3) * dt);
    this.velocity.x = MathUtils.lerp(this.velocity.x, this.direction.x * speed, response);
    this.velocity.z = MathUtils.lerp(this.velocity.z, this.direction.z * speed, response);
    if (this.jumpQueued && this.grounded) this.velocity.y = 6.3;
    this.jumpQueued = false;
    this.velocity.y -= 19 * dt;
    this.movement.copy(this.velocity).multiplyScalar(dt);
    this.body.translate(this.movement);
    this.grounded = false;
    // Iterate at corners so floor and wall contacts both resolve.
    for (let i = 0; i < 4; i++) {
      const hit = this.world.capsuleIntersect(this.body);
      if (!hit) break;
      if (hit.normal.y > .5) this.grounded = true;
      const intoSurface = this.velocity.dot(hit.normal);
      if (intoSurface < 0) this.velocity.addScaledVector(hit.normal, -intoSurface);
      this.body.translate(hit.normal.multiplyScalar(hit.depth + .00001));
    }
    // The octree returns the combined push of every overlapping triangle, so pressed against a
    // wall it points mostly sideways and the floor goes unnoticed (and the removed push can leave a
    // tiny upward velocity). A short downward probe settles whether we are standing on something;
    // a real jump (6.3 m/s up) is never mistaken for it.
    if (!this.grounded && this.velocity.y < 1) {
      this.probe.copy(this.body);
      this.probe.translate(this.down);
      const floor = this.world.capsuleIntersect(this.probe);
      if (floor && floor.normal.y > .5) this.grounded = true;
    }
    this.syncCamera();
  }
  get crouching() { return this.keys.has('KeyC') && !this.flying; }
  get running() { return !this.crouching && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')); }
  private fly(dt: number) {
    const cos = Math.cos(this.pitch);
    this.forward.set(-Math.sin(this.yaw) * cos, Math.sin(this.pitch), -Math.cos(this.yaw) * cos);
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.direction.set(0, 0, 0);
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.direction.add(this.forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.direction.sub(this.forward);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.direction.sub(this.right);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.direction.add(this.right);
    if (this.keys.has('Space')) this.direction.y += 1;
    if (this.keys.has('KeyC')) this.direction.y -= 1;
    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 22 : 7;
    this.movement.copy(this.direction.normalize()).multiplyScalar(speed * dt);
    this.body.translate(this.movement);
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    this.jumpQueued = false;
    this.syncCamera();
  }
  syncCamera() {
    this.camera.position.copy(this.body.end);
    this.camera.position.y += .22 - this.crouch * .6;
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }
}
