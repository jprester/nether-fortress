import * as THREE from 'three';
import { STORY, keepText } from './lore';

/** Something the player can use, as exported from the Blender scene into level.json. */
export type Interactable = {
  id: string;
  kind: 'door' | 'note' | 'seal' | 'keep' | 'read';
  at: number[];             // where the player aims (three.js)
  reach?: number;           // horizontal reach in metres
  // Doors: hinged leaves from doors.glb (door_leaf = id), rotated about a vertical axis.
  hinge?: number[];         // [x, z]
  swing?: number;           // radians when fully open (sign picks the direction)
  open?: boolean;           // starts open
  barred?: number[];        // [x, z]: the side the bar is on; only from there can it be lifted
  bar?: string;             // door_leaf id of the bar, hidden once lifted
  collider?: string;        // collision proxy name, lifted while the door stands open
  part?: string;            // seals: door_leaf id of the object taken
};

export type Sound = 'seal' | 'slam' | 'bar' | 'relic' | 'page' | 'door' | 'bones';
export type GameEvents = {
  notify(text: string): void;
  read(title: string, body: string): void;
  sound(name: Sound, position: THREE.Vector3): void;
  /** Colliders changed (a door opened or shut): rebuild the octree. */
  collision(): void;
  footer(text: string): void;
  /** Seals carried and pressed into the keep door. */
  seals(found: number, placed: number): void;
  /** The keep accepted a seal: the chapter ends for now. */
  finish(placed: number): void;
  /** Something was taken or read (scripted beats elsewhere listen for ids). */
  used(id: string): void;
};

type Door = {
  data: Interactable; pivot: THREE.Object3D; angle: number; target: number; speed: number;
  locked: boolean; barred: boolean;
};

const OPEN_SPEED = .9, SLAM_SPEED = 7;

/**
 * Doors, notes, seals and the keep: the state of everything the player can use.
 * Text comes from lore.ts; geometry and placement from the Blender scene.
 */
export class Game {
  readonly group = new THREE.Group();
  seals = 0;
  placed = 0;
  /** When candles last guttered (seconds, same clock as update), or -99. */
  gutterAt = -99;
  focus?: Interactable;
  private time = 0;
  private used = new Set<string>();
  private doors = new Map<string, Door>();
  private parts = new Map<string, THREE.Mesh[]>();
  private pending: { at: number; run: () => void }[] = [];
  private readonly toItem = new THREE.Vector3();
  private readonly facing = new THREE.Vector3();
  private readonly itemPosition = new THREE.Vector3();

  constructor(private items: Interactable[], doors: THREE.Object3D, surface: (mesh: THREE.Mesh) => void, private on: GameEvents) {
    const meshes: THREE.Mesh[] = [];
    doors.traverse((o) => { if (o instanceof THREE.Mesh && o.userData.door_leaf) meshes.push(o); });
    for (const mesh of meshes) {
      surface(mesh);
      mesh.castShadow = false; mesh.receiveShadow = true;
      const leaf = mesh.userData.door_leaf as string;
      if (!this.parts.has(leaf)) this.parts.set(leaf, []);
      this.parts.get(leaf)!.push(mesh);
      mesh.removeFromParent();
      this.group.add(mesh);
    }
    for (const data of items.filter((i) => i.kind === 'door' && i.hinge)) {
      const pivot = new THREE.Object3D();
      pivot.position.set(data.hinge![0], 0, data.hinge![1]);
      // Geometry is in world space with the node at the origin; offset it into hinge space.
      for (const mesh of this.parts.get(data.id) ?? []) { mesh.position.sub(pivot.position); pivot.add(mesh); }
      this.group.add(pivot);
      this.doors.set(data.id, { data, pivot, angle: 0, target: 0, speed: OPEN_SPEED, locked: false, barred: false });
    }
    this.reset();
  }

  /** Restart: doors back to their first state, seals back in their places. */
  reset() {
    this.seals = 0; this.placed = 0; this.gutterAt = -99;
    this.used.clear(); this.pending = []; this.focus = undefined;
    for (const door of this.doors.values()) {
      door.angle = door.target = door.data.open ? door.data.swing ?? 0 : 0;
      door.barred = !!door.data.barred; door.locked = false;
      door.pivot.rotation.y = door.angle;
    }
    for (const meshes of this.parts.values()) meshes.forEach((m) => { m.visible = true; });
    this.on.seals(0, 0);
    this.on.collision();
  }

  /** Collision proxies to leave out of the octree right now (doors standing open). */
  liftedColliders() {
    const names: string[] = [];
    for (const door of this.doors.values()) {
      const swing = Math.abs(door.data.swing ?? 1);
      if (door.data.collider && Math.abs(door.angle) > swing * .4 && door.target !== 0) names.push(door.data.collider);
    }
    return names;
  }

  update(dt: number, time: number, camera: THREE.Camera) {
    this.time = time;
    for (const p of this.pending.filter((p) => p.at <= time)) p.run();
    this.pending = this.pending.filter((p) => p.at > time);
    for (const door of this.doors.values()) {
      if (door.angle === door.target) continue;
      const before = this.liftedColliders().join();
      const step = door.speed * dt * Math.sign(door.target - door.angle);
      door.angle = Math.abs(door.target - door.angle) <= Math.abs(step) ? door.target : door.angle + step;
      door.pivot.rotation.y = door.angle;
      if (this.liftedColliders().join() !== before) this.on.collision();
    }
    this.focus = this.findFocus(camera);
  }

  /** The [E] prompt for what the player is looking at, if anything. */
  prompt(camera: THREE.Camera) {
    const item = this.focus;
    if (!item) return undefined;
    const story = STORY[item.id] ?? {};
    if (item.kind === 'door') {
      const door = this.doors.get(item.id)!;
      if (door.barred && this.onBarSide(item, camera)) return story.prompt ?? 'Lift the bar';
      return door.barred || door.locked ? story.lockedPrompt ?? 'Try the door' : 'Open the door';
    }
    return story.prompt ?? 'Use';
  }

  interact(camera: THREE.Camera) {
    const item = this.focus;
    if (!item) return;
    const story = STORY[item.id] ?? {};
    const at = this.itemPosition.fromArray(item.at);
    switch (item.kind) {
      case 'door': {
        const door = this.doors.get(item.id)!;
        if (door.barred && this.onBarSide(item, camera)) {
          door.barred = false;
          if (item.bar) this.parts.get(item.bar)?.forEach((m) => { m.visible = false; });
          this.on.sound('bar', at);
          if (story.notice) this.on.notify(story.notice);
          this.later(.9, () => this.swing(item.id, true));
        } else if (door.barred || door.locked) {
          this.on.notify(story.lockedText ?? 'It will not open.');
        } else this.swing(item.id, true);
        break;
      }
      case 'note':
        this.on.sound('page', at);
        this.on.read(story.title ?? '', story.body ?? '');
        this.used.add(item.id);
        break;
      case 'read':
        this.used.add(item.id);
        this.gutterAt = this.time;
        this.on.sound('seal', at);
        if (story.notice) this.on.notify(story.notice);
        this.on.footer('FIND THE WAY INTO THE KEEP');
        break;
      case 'seal':
        this.used.add(item.id);
        this.parts.get(item.part ?? item.id)?.forEach((m) => { m.visible = false; });
        this.seals++;
        this.gutterAt = this.time;
        this.on.sound('relic', at);
        if (story.notice) this.on.notify(story.notice);
        this.on.seals(this.seals, this.placed);
        this.on.footer('BRING THE SEAL TO THE KEEP');
        // Something below has noticed: the way you came in shuts.
        if (item.id === 'seal_scriptorium') this.later(2.4, () => this.slam('scriptorium_door', 'Below, a door slams shut.'));
        if (item.id === 'seal_ossuary') this.later(1.2, () => this.on.sound('bones', at));
        this.on.used(item.id);
        break;
      case 'keep': {
        const pressed = this.seals - this.placed;
        this.placed = this.seals;
        this.on.notify(keepText(this.placed, pressed));
        this.on.seals(this.seals, this.placed);
        if (pressed) { this.on.sound('seal', at); this.later(2.6, () => this.on.finish(this.placed)); }
        else this.on.footer(this.placed ? 'FIND THE REMAINING SEALS' : 'FIND THE THREE SEALS');
        break;
      }
    }
  }

  /** Read-only state for QA. */
  get state() {
    return { seals: this.seals, placed: this.placed, used: [...this.used], focus: this.focus?.id,
      doors: Object.fromEntries([...this.doors].map(([id, d]) => [id, { angle: +d.angle.toFixed(2), barred: d.barred, locked: d.locked }])) };
  }

  private findFocus(camera: THREE.Camera) {
    camera.getWorldDirection(this.facing).setY(0).normalize();
    let best: Interactable | undefined, bestReach = Infinity;
    for (const item of this.items) {
      if (!this.usable(item)) continue;
      this.toItem.fromArray(item.at).sub(camera.position);
      if (Math.abs(this.toItem.y) > (item.kind === 'keep' ? 4.5 : 2.2)) continue;
      this.toItem.setY(0);
      const reach = this.toItem.length();
      if (reach > (item.reach ?? 2.4) || reach >= bestReach) continue;
      if (reach > .8 && this.toItem.normalize().dot(this.facing) < .55) continue;
      best = item; bestReach = reach;
    }
    return best;
  }

  private usable(item: Interactable) {
    if (item.kind === 'door') {
      const door = this.doors.get(item.id);
      return !!door && door.target === 0 && door.angle === 0;
    }
    if (item.kind === 'seal' || item.kind === 'read') return !this.used.has(item.id);
    return true;
  }

  private onBarSide(item: Interactable, camera: THREE.Camera) {
    const [nx, nz] = item.barred ?? [0, 0];
    return (camera.position.x - item.at[0]) * nx + (camera.position.z - item.at[2]) * nz > 0;
  }

  private swing(id: string, open: boolean) {
    const door = this.doors.get(id);
    if (!door) return;
    door.speed = OPEN_SPEED;
    door.target = open ? door.data.swing ?? 0 : 0;
    this.on.sound('door', this.itemPosition.fromArray(door.data.at));
  }

  private slam(id: string, message: string) {
    const door = this.doors.get(id);
    if (!door) return;
    door.speed = SLAM_SPEED; door.target = 0; door.locked = true;
    this.on.collision();
    this.on.sound('slam', this.itemPosition.fromArray(door.data.at));
    this.on.notify(message);
  }

  private later(seconds: number, run: () => void) { this.pending.push({ at: this.time + seconds, run }); }
}
