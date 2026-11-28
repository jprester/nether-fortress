import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { CultistRig, type Clip } from './cultist-rig';

/**
 * A cultist of the Vigil: a hooded figure in a dark robe with a pale mask (its body is in cultist-rig.ts,
 * dressed once the model has loaded; without it, as in the tests, the brain runs alone). The brain is ported from the guard logic of Fold Protocol (mechanics.ts):
 * a sight cone checked against cover at four body points, suspicion that builds with what it sees and
 * fades without it, footsteps and fights heard through stone, and a few plain states. What is new here:
 *
 * - **Darkness hides.** Sight is scaled by how lit the player is, unless they are within arm's reach.
 * - **No voices.** A cultist that is sure of you rings the bell at its belt; that is the alarm.
 * - **They are only human.** One quiet cut from behind ends one; facing you, it takes two and is loud.
 */
export type CultistData = { id: string; stance: 'patrol' | 'pray' | 'pace'; facing: number; route: number[][] };
export type Mode = 'calm' | 'suspicious' | 'investigate' | 'search' | 'ring' | 'alert' | 'attack' | 'stunned' | 'dead';

/** What a cultist can ask of the world: sight lines, and walkable routes (vigil.ts provides both). */
export interface Senses {
  clear(from: THREE.Vector3, to: THREE.Vector3): boolean;
  path(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[];
}
/** What a cultist knows of the player this frame. */
export interface Quarry {
  eye: THREE.Vector3;          // the camera
  crouched: boolean;
  /** How lit the player is: 0 in darkness, 1 in a brazier's pool or the rite's flash. */
  light: number;
}
export type CultistEvent = { kind: 'ring'; at: THREE.Vector3 } | { kind: 'strike' } | { kind: 'step'; at: THREE.Vector3 };

export const SIGHT_RANGE = 12;
const SIGHT_HALF_ANGLE = Math.PI / 3, FOCUS_HALF_ANGLE = Math.PI / 7.5, FOCUS_RANGE = 4;
/** Seconds of a clear, close, lit view before a cultist is sure; less once the hall is on edge. */
const DETECTION_TIME = 1.4, WARY_DETECTION_TIME = .8;
const INVESTIGATE_AT = .35;
/** Within this distance darkness no longer hides you. */
const TOUCH_RANGE = 2.2;
const WALK = .9, INVESTIGATE = 1.25, CHASE = 2.5;
const RING_TIME = 1.1, WINDUP = .7, RECOVERY = 1.3, REACH = 1.4, STRIKE_REACH = 1.9;
const EYE = 1.74, KNEEL_EYE = 1.22;   // the Mannequin's, scaled (cultist-rig.ts HEIGHT)

const scratch = new THREE.Vector3(), across = new THREE.Vector3(), sample = new THREE.Vector3();
const angleTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Cultist {
  readonly position = new THREE.Vector3();
  facing = 0;
  mode: Mode = 'calm';
  suspicion = 0;
  /** After an alarm the hall is on edge: sight confirms faster and calm comes back slower. */
  wary = false;
  /** While the Hollow passes close, a cultist kneels and does nothing at all. */
  cowering = false;
  readonly group = new THREE.Group();
  private readonly home = new THREE.Vector3();
  private waypoint = 0;
  private direction = 1;
  private pause = 0;
  private path: THREE.Vector3[] = [];
  private repath = 0;
  private target: THREE.Vector3 | null = null;
  private timer = 0;
  private cooldown = 0;
  private wounds = 0;
  private rung = false;
  private seen = false;
  private stepPhase = 0;
  private walked = 0;
  private dying = 0;
  private stun = 0;
  private dt = 0;
  private rig?: CultistRig;

  constructor(readonly data: CultistData) {
    this.reset();
  }

  /** Puts the body on (the brain works without one). */
  dress(model: GLTF) {
    this.rig = new CultistRig(model);
    this.group.add(this.rig.root);
    this.pose(0, 0);
  }

  reset() {
    this.position.fromArray(this.data.route[0]);
    this.home.copy(this.position);
    this.facing = this.data.stance === 'pray' ? this.data.facing
      : this.data.route.length > 1 ? angleTo(this.position, scratch.fromArray(this.data.route[1])) : this.data.facing;
    Object.assign(this, { mode: 'calm', suspicion: 0, wary: false, cowering: false, waypoint: 0, direction: 1, pause: 0,
      path: [], repath: 0, target: null, timer: 0, cooldown: 0, wounds: 0, rung: false, seen: false, dying: 0, stun: 0 });
    this.group.visible = true;
    this.pose(0, 0);
  }

  get alive() { return this.mode !== 'dead'; }
  get kneeling() { return this.alive && (this.cowering || (this.data.stance === 'pray' && this.mode === 'calm')); }
  get eye() { return scratch.copy(this.position).setY(this.position.y + (this.kneeling ? KNEEL_EYE : EYE)); }
  get forward() { return new THREE.Vector3(-Math.sin(this.facing), 0, -Math.cos(this.facing)); }
  /** Whether the player is behind it and it has not yet noticed them: the only quiet kill. */
  unaware(from: THREE.Vector3) {
    if (this.mode === 'stunned' || this.kneeling) return true;
    if (this.mode !== 'calm' && this.mode !== 'suspicious') return false;
    const to = new THREE.Vector3(from.x - this.position.x, 0, from.z - this.position.z).normalize();
    return this.suspicion < .6 && to.dot(this.forward) < -.2;
  }

  /** How fast it is confirming the player (0 = it does not see them). Ported sight cone and exposure. */
  sight(quarry: Quarry, senses: Senses) {
    const eye = this.eye.clone(), player = quarry.eye;
    const distance = eye.distanceTo(player);
    if (distance > SIGHT_RANGE) return 0;
    const flat = scratch.set(player.x - eye.x, 0, player.z - eye.z);
    const dot = flat.lengthSq() < 1e-6 ? 1 : flat.normalize().dot(this.forward);
    if (dot <= Math.cos(SIGHT_HALF_ANGLE)) return 0;
    // Head, torso and both shoulders, each checked against cover: a peek round a pillar is partial.
    const head = senses.clear(eye, player);
    const torso = senses.clear(eye, sample.copy(player).setY(player.y - (quarry.crouched ? .3 : .6)));
    if (!head && !torso) return 0;
    across.set(player.z - eye.z, 0, eye.x - player.x).normalize().multiplyScalar(.24);
    const shoulders = [1, -1].filter((side) => senses.clear(eye, sample.copy(player).setY(player.y - .25).addScaledVector(across, side))).length;
    const exposure = (Number(head) + Number(torso) + shoulders) / 4;
    const angle = Math.acos(Math.min(1, dot));
    const focus = angle <= FOCUS_HALF_ANGLE ? 1 : 1 - .5 * (angle - FOCUS_HALF_ANGLE) / (SIGHT_HALF_ANGLE - FOCUS_HALF_ANGLE);
    const range = distance <= FOCUS_RANGE ? 1 : 1 - .5 * (distance - FOCUS_RANGE) / (SIGHT_RANGE - FOCUS_RANGE);
    const lit = distance < TOUCH_RANGE ? 1 : THREE.MathUtils.lerp(.12, 1, quarry.light);
    return exposure * focus * range * lit * (quarry.crouched ? .6 : 1) * (this.kneeling ? .7 : 1);
  }

  /** A sound reached it (footsteps, a fight, the bell). Loud enough and it goes to look. */
  hear(at: THREE.Vector3, radius: number, senses: Senses) {
    if (!this.alive || this.cowering || this.mode === 'stunned' || this.mode === 'ring' || this.mode === 'attack') return false;
    const distance = Math.hypot(at.x - this.position.x, at.z - this.position.z);
    const open = senses.clear(this.eye.clone(), scratch.copy(at).setY(at.y + 1.2));
    if (distance > radius * (open ? 1 : .45) || Math.abs(at.y - this.position.y) > 4) return false;
    if (this.mode === 'alert') { this.target = at.clone(); this.repath = 0; return true; }
    this.investigate(at, senses);
    return true;
  }
  /** Another cultist rang the bell: come at once, to where it last saw the player. */
  alarm(at: THREE.Vector3) {
    if (!this.alive || this.cowering || this.mode === 'stunned') return;
    this.wary = true; this.rung = true;   // one bell is enough for the whole hall
    this.mode = 'alert'; this.suspicion = 1; this.target = at.clone(); this.repath = 0;
  }
  private investigate(at: THREE.Vector3, senses: Senses) {
    this.target = at.clone().setY(this.position.y);
    this.path = senses.path(this.position, this.target);
    this.mode = 'investigate';
    this.suspicion = Math.max(this.suspicion, INVESTIGATE_AT);
  }

  /** The player's blade. Returns how loud the kill or wound was: a quiet cut, or a fight. */
  struck(from: THREE.Vector3): 'quiet' | 'fight' | 'wounded' {
    const quiet = this.unaware(from);
    if (quiet || ++this.wounds >= 2) { this.die(); return quiet ? 'quiet' : 'fight'; }
    // Wounded and facing you: it staggers, and it knows.
    this.mode = 'stunned'; this.stun = .6; this.suspicion = 1; this.target = from.clone().setY(this.position.y);
    return 'wounded';
  }
  /** The light rite: burned if close in front of it, blinded if it only saw the flash. */
  burn() { this.die(); }
  blind(from: THREE.Vector3) {
    if (!this.alive) return;
    this.mode = 'stunned'; this.stun = 3; this.suspicion = 1; this.target = from.clone().setY(this.position.y);
  }
  die() {
    if (!this.alive) return;
    this.mode = 'dead'; this.dying = 0; this.cowering = false;
  }

  update(dt: number, time: number, quarry: Quarry, senses: Senses): CultistEvent[] {
    const events: CultistEvent[] = [];
    this.dt = dt;
    if (!this.alive) { this.dying = Math.min(this.dying + dt, 2); this.pose(time, 0); return events; }
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.cowering) { this.pose(time, 0); return events; }
    if (this.mode === 'stunned') {
      this.stun -= dt;
      if (this.stun <= 0) { this.mode = 'alert'; this.repath = 0; }
      this.pose(time, 0);
      return events;
    }
    const rate = this.sight(quarry, senses);
    const visible = rate > 0;
    const position = this.position;
    let speed = 0;
    if (visible) {
      this.target = quarry.eye.clone().setY(position.y);
      this.suspicion = Math.min(1, this.suspicion + dt * rate / (this.wary ? WARY_DETECTION_TIME : DETECTION_TIME));
    } else if (this.mode !== 'alert' && this.mode !== 'attack' && this.mode !== 'ring') {
      this.suspicion = Math.max(0, this.suspicion - dt * (this.wary ? .12 : .22));
    }
    this.seen = visible;

    if (this.suspicion >= 1 && (this.mode === 'calm' || this.mode === 'suspicious' || this.mode === 'investigate' || this.mode === 'search')) {
      // Sure now. The first to be sure rings the bell; after that they simply come.
      if (!this.rung) { this.mode = 'ring'; this.timer = RING_TIME; this.rung = true; } else this.mode = 'alert';
    }
    switch (this.mode) {
      case 'calm':
        if (visible) { this.mode = 'suspicious'; break; }
        speed = this.walkRoute(dt, senses);
        break;
      case 'suspicious':
        // It stops and stares at what it glimpsed; it walks over only if it saw enough.
        if (this.target) this.turn(angleTo(position, this.target), 2.5 * dt);
        if (!visible && this.suspicion >= INVESTIGATE_AT && this.target) this.investigate(this.target, senses);
        else if (!visible && this.suspicion <= 0) this.goHome(senses);
        break;
      case 'investigate': {
        if (visible && this.target && this.suspicion < INVESTIGATE_AT) { this.mode = 'suspicious'; break; }
        if (visible) this.path = [];
        const goal = this.path[0] ?? this.target;
        if (!goal || this.moveToward(goal, INVESTIGATE, 3, dt)) {
          if (this.path.length) this.path.shift();
          else { this.mode = 'search'; this.timer = this.wary ? 9 : 5; }
        }
        speed = INVESTIGATE;
        break;
      }
      case 'search':
        this.timer -= dt;
        this.facing += Math.sin(this.timer * 1.7) * dt * 1.1;
        if (visible) this.mode = 'suspicious';
        else if (this.timer <= 0) this.goHome(senses);
        break;
      case 'ring':
        // The bell: a second and a bit, ringing. Cut it down before it finishes and nobody comes.
        if (this.target) this.turn(angleTo(position, this.target), 4 * dt);
        this.timer -= dt;
        if (this.timer <= 0) { events.push({ kind: 'ring', at: (this.target ?? position).clone() }); this.mode = 'alert'; }
        break;
      case 'alert': {
        if (!this.target) { this.goHome(senses); break; }
        const flat = Math.hypot(quarry.eye.x - position.x, quarry.eye.z - position.z);
        if (visible && flat < REACH && this.cooldown <= 0) { this.mode = 'attack'; this.timer = WINDUP; break; }
        this.repath -= dt;
        const direct = visible && senses.clear(this.eye.clone(), scratch.copy(this.target).setY(position.y + .5));
        if (direct) this.path = [];
        else if (this.repath <= 0) { this.path = senses.path(position, this.target); this.repath = .6; }
        const goal = this.path[0] ?? this.target;
        if (flat < REACH * .8 && visible) { this.turn(angleTo(position, quarry.eye), 8 * dt); break; }
        if (this.moveToward(goal, CHASE, 8, dt)) {
          if (this.path.length) this.path.shift();
          else if (!visible) { this.mode = 'search'; this.timer = 8; this.suspicion = .8; }
        }
        speed = CHASE;
        break;
      }
      case 'attack': {
        this.turn(angleTo(position, quarry.eye), 6 * dt);
        this.timer -= dt;
        if (this.timer <= 0) {
          const to = new THREE.Vector3(quarry.eye.x - position.x, 0, quarry.eye.z - position.z);
          if (to.length() < STRIKE_REACH && to.normalize().dot(this.forward) > .4) events.push({ kind: 'strike' });
          this.cooldown = RECOVERY; this.mode = 'alert';
        }
        break;
      }
    }
    // Footsteps (robes and bare feet on stone) for the player to hear: every stride while walking.
    if (speed > 0) {
      this.walked += speed * dt;
      if (this.walked > (speed > 2 ? 1.6 : 1.1)) { this.walked = 0; events.push({ kind: 'step', at: position.clone() }); }
    }
    this.pose(time, speed);
    return events;
  }

  private walkRoute(dt: number, senses: Senses) {
    const route = this.data.route;
    if (this.path.length) {
      if (this.moveToward(this.path[0], WALK, 1.6, dt)) this.path.shift();
      return WALK;
    }
    if (this.data.stance === 'pray' || route.length < 2) {
      if (this.position.distanceTo(this.home) > .15) { this.path = senses.path(this.position, this.home); return 0; }
      this.turn(this.data.facing, 1.2 * dt);
      return 0;
    }
    if (this.pause > 0) { this.pause -= dt; return 0; }
    const goal = scratch.fromArray(route[this.waypoint]).clone();
    if (this.moveToward(goal, WALK, 1.6, dt)) {
      if (this.data.stance === 'pace') {
        if (this.waypoint + this.direction < 0 || this.waypoint + this.direction >= route.length) this.direction *= -1;
        this.pause = 4;
      } else this.pause = .8;
      this.waypoint = (this.waypoint + this.direction + route.length) % route.length;
    }
    return WALK;
  }
  private goHome(senses: Senses) {
    this.mode = 'calm'; this.target = null; this.suspicion = 0;
    // Back to the nearest point of its route (or its place at the altar).
    let best = 0, bestDistance = Infinity;
    this.data.route.forEach((p, i) => {
      const d = this.position.distanceTo(scratch.fromArray(p));
      if (d < bestDistance) { best = i; bestDistance = d; }
    });
    this.waypoint = best;
    this.path = senses.path(this.position, scratch.fromArray(this.data.route[best]).clone());
  }
  private turn(angle: number, step: number) {
    this.facing += THREE.MathUtils.clamp(wrap(angle - this.facing), -step, step);
  }
  /** Turns toward a point and walks once roughly facing it. True on arrival. */
  private moveToward(goal: THREE.Vector3, speed: number, turnRate: number, dt: number) {
    const dx = goal.x - this.position.x, dz = goal.z - this.position.z, distance = Math.hypot(dx, dz);
    if (distance < .15) return true;
    const heading = angleTo(this.position, goal);
    this.turn(heading, turnRate * dt);
    if (Math.abs(wrap(heading - this.facing)) > .6) return false;
    const step = Math.min(distance, speed * dt);
    this.position.x += dx / distance * step; this.position.z += dz / distance * step;
    this.stepPhase += step * 3.4;
    return distance - step < .15;
  }

  /** Places the body and tells it what to look like. */
  private pose(time: number, speed: number) {
    this.group.position.copy(this.position);
    this.group.rotation.set(0, this.facing, 0);
    if (!this.rig) return;
    const strikeHeld = this.cooldown > RECOVERY - .5;
    const clip: Clip = this.mode === 'dead' ? 'death' : this.cowering ? 'cower' : this.kneeling ? 'pray'
      : this.mode === 'stunned' ? 'stunned' : this.mode === 'ring' ? 'ring'
      : this.mode === 'attack' || (strikeHeld && this.mode === 'alert' && speed === 0) ? 'strike'
      : speed > 2 ? 'run' : speed > 0 ? 'walk' : this.mode === 'search' ? 'search' : 'idle';
    this.rig.update(this.dt, { clip, speed, time, dying: this.dying,
      knife: this.mode === 'alert' || this.mode === 'attack' });
  }
}
