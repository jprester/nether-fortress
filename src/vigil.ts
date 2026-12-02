import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Octree } from 'three/addons/math/Octree.js';
import { Cultist, SIGHT_RANGE, type CultistData, type Senses } from './cultist';
import type { Player } from './player';
import type { Cue } from './audio';

/**
 * The Vigil: the combat test slice under the keep. Everything that happens only there lives here.
 *
 * - **Cultists** (cultist.ts) that see by light and hear through stone, ring a bell when sure, and come.
 * - **The blade** (left click): one quiet cut from behind; facing you, two, and the fight is loud.
 * - **The light rite** (right click): burns a cultist close in front, blinds the rest who see it, makes
 *   the Hollow recoil. It is the loudest thing you can do, and it is slow to come back (30 s).
 * - **The Hollow**: what the cult watches over, in the black recess behind the altar. It cannot be
 *   fought. Noise wakes it (fights, the bell, the rite); it drifts toward the last loud sound, smothering
 *   the lights near it, lingers, and goes back. If it reaches you, you die.
 * - **Death** is waking again in the dark at the hall's entry (in the full game: on the bridge).
 *
 * The same rules run in the dojo (dojo.ts), a debug-only training hall that stages its own cultists: a zone is
 * one streamed area with its own spawn, Hollow and walkable points, and only the one you are near is awake.
 */
export type VigilLevel = {
  cultists?: CultistData[]; nav?: number[][]; hollow?: number[]; vigilSpawn?: number[];
  dojoHollow?: number[]; dojoSpawn?: number[];
  areas?: { id: string; bounds: number[] }[]; torches: number[][]; candles?: number[][];
};
/** Which streamed area the rules run in, where you wake, where the Hollow sleeps, and what to say. */
export type Zone = {
  area: string; spawn?: number[]; hollow?: number[];
  intro: string; wake: string;
  /** A fill light to share with another zone (the scene keeps a fixed number of lights). */
  fill?: THREE.PointLight;
};
export type VigilHooks = {
  cue(name: Cue, at?: THREE.Vector3, rate?: number): void;
  step(at: THREE.Vector3): void;
  presence(at: THREE.Vector3, level: number): void;
  notify(text: string): void;
  /** Shrinks a flame (fires index) toward nothing: 0 smothered, 1 burning. */
  flame(index: number, scale: number): void;
  /** The rite's charge (0 to 1) for the HUD sigil, and whether to show it at all. */
  rite?(charge: number, shown: boolean): void;
  /** The Hollow asleep, breathing in its recess (level 0 silences it). */
  sleeper?(at: THREE.Vector3, level: number): void;
};

const RITE_RECHARGE = 30, BLADE_COOLDOWN = .8, BLADE_REACH = 2.1;
const WOUND_TIME = 25;
/** How much each kind of noise disturbs what sleeps in the recess; it wakes at 1. */
const DISTURB = { quiet: .12, fight: .45, wounded: .35, ring: .45, rite: .65, run: .004 };
const HOLLOW_SPEED = 1.3, HOLLOW_KILL = 1.5, HOLLOW_DARK = 8.5, HOLLOW_LINGER = 7;

const VIGIL: (level: VigilLevel) => Zone = (level) => ({
  area: 'vigil', spawn: level.vigilSpawn, hollow: level.hollow,
  intro: 'Left click: the blade. Right click: the light rite. C: crouch.',
  wake: 'You wake in the dark at the entry. The vigil goes on as if you had never come.',
});

export function createVigil(level: VigilLevel, world: Octree, player: Player, camera: THREE.Camera, hooks: VigilHooks,
  zone: Zone = VIGIL(level)) {
  const entry = level.areas?.find((a) => a.id === zone.area);
  if (!entry || !zone.spawn) return undefined;
  const [x0, x1, z0, z1, y0, y1] = entry.bounds;
  const inside = (p: THREE.Vector3, margin = 0) =>
    p.x > x0 - margin && p.x < x1 + margin && p.z > z0 - margin && p.z < z1 + margin && p.y > y0 - 1 && p.y < y1 + 1;
  const group = new THREE.Group();
  const spawn = zone.spawn;

  // --- Sight lines and routes -------------------------------------------------------------------
  const ray = new THREE.Ray(), direction = new THREE.Vector3();
  function clear(from: THREE.Vector3, to: THREE.Vector3) {
    const distance = from.distanceTo(to);
    if (distance < 1e-3) return true;
    ray.set(from, direction.subVectors(to, from).divideScalar(distance));
    const hit = world.rayIntersect(ray);
    return !hit || hit.distance >= distance - .05;
  }
  const side = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  /** A body-wide walkable line: clear at knee and chest height, and either side of the shoulders. */
  function walkable(from: THREE.Vector3, to: THREE.Vector3) {
    side.set(to.z - from.z, 0, from.x - to.x);
    if (side.lengthSq() < 1e-6) return true;
    side.normalize().multiplyScalar(.3);
    return [.5, 1.3].every((h) => clear(a.copy(from).setY(from.y + h), b.copy(to).setY(to.y + h)))
      && [1, -1].every((s) => clear(a.copy(from).setY(from.y + .9).addScaledVector(side, s), b.copy(to).setY(to.y + .9).addScaledVector(side, s)));
  }
  const nodes = (level.nav ?? []).map((p) => new THREE.Vector3().fromArray(p)).filter((p) => inside(p));
  let edges: number[][] | undefined;
  function graph() {
    // Built on first use, once the collision world exists: every pair of points that can see each other.
    edges ??= nodes.map((n, i) => nodes.map((_, j) => j).filter((j) => j !== i && walkable(n, nodes[j])));
    return edges;
  }
  function nearest(p: THREE.Vector3, reachable: (n: THREE.Vector3) => boolean) {
    return nodes.map((n, i) => ({ i, d: n.distanceToSquared(p) })).sort((u, v) => u.d - v.d).find(({ i }) => reachable(nodes[i]))?.i;
  }
  function path(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    const goal = to.clone().setY(from.y);
    if (walkable(from, goal)) return [goal];
    const start = nearest(from, (n) => walkable(from, n)), end = nearest(goal, (n) => walkable(n, goal));
    if (start === undefined || end === undefined) return [];
    // Dijkstra over a couple of dozen points.
    const links = graph(), cost = nodes.map(() => Infinity), previous: number[] = [], open = new Set([start]);
    cost[start] = 0;
    while (open.size) {
      let current = -1;
      for (const i of open) if (current < 0 || cost[i] < cost[current]) current = i;
      open.delete(current);
      if (current === end) break;
      for (const j of links[current]) {
        const c = cost[current] + nodes[current].distanceTo(nodes[j]);
        if (c < cost[j]) { cost[j] = c; previous[j] = current; open.add(j); }
      }
    }
    if (cost[end] === Infinity) return [];
    const route: THREE.Vector3[] = [goal];
    for (let i: number | undefined = end; i !== undefined; i = previous[i]) route.unshift(nodes[i].clone());
    // Skip ahead to the furthest point already in a straight, clear line.
    while (route.length > 1 && walkable(from, route[1])) route.shift();
    return route;
  }
  const senses: Senses = { clear, path };

  // --- Light: how lit the player is, and what the Hollow smothers --------------------------------
  const flames = [...level.torches.map((p, i) => ({ p, i, strength: 1, radius: 8 })),
    ...(level.candles ?? []).map((p, i) => ({ p, i: level.torches.length + i, strength: .45, radius: 3.6 }))]
    .map((f) => ({ ...f, at: new THREE.Vector3().fromArray(f.p) }))
    .filter((f) => inside(f.at, 1));
  let flash = 0;
  function lightAt(p: THREE.Vector3) {
    let light = flash;
    for (const f of flames) {
      const d = f.at.distanceTo(p);
      if (d < f.radius && clear(f.at, p)) light += f.strength * (1 - d / f.radius) ** 1.4 * lightScale(f.at);
    }
    return Math.min(1, light);
  }

  // A soft warm bounce from the braziers over the whole hall, so the room reads; it is not counted as light to
  // hide from (lightAt), and it dims with the flames when the Hollow passes. Kept in the scene at all times (with
  // no intensity when away) so the shaders never recompile for a change in the number of lights.
  const fill = zone.fill ?? new THREE.PointLight('#a3592c', 0, 26, 1.1);
  const fillAt = new THREE.Vector3((x0 + x1) / 2, spawn[1] + 5.2 - .34, (z0 + z1) / 2 + .5);

  // --- The cult --------------------------------------------------------------------------------
  const cultists = (level.cultists ?? []).filter((d) => inside(new THREE.Vector3().fromArray(d.route[0]))).map((data) => new Cultist(data));
  cultists.forEach((c) => group.add(c.group));
  let model: GLTF | undefined;

  // --- The Hollow ------------------------------------------------------------------------------
  const source = new THREE.Vector3().fromArray(zone.hollow ?? spawn);
  const hollow = {
    state: 'asleep' as 'asleep' | 'coming' | 'lingering' | 'returning',
    position: source.clone(), target: source.clone(), route: [] as THREE.Vector3[], timer: 0, presence: 0,
  };
  let disturbance = 0;
  /** Seconds to the Hollow's next draw of breath: its signature, heard while it moves. */
  let drawTimer = 0;
  const shroud = createShroud();
  group.add(shroud.group);
  /** 1 = untouched; toward 0 within reach of the Hollow. Applied to the torch lights and flames. */
  function lightScale(p: THREE.Vector3) {
    if (hollow.presence <= 0) return 1;
    const d = Math.hypot(p.x - hollow.position.x, p.z - hollow.position.z);
    return 1 - hollow.presence * (1 - THREE.MathUtils.smoothstep(d, 3.2, HOLLOW_DARK));
  }
  function wake(at: THREE.Vector3) {
    // It rises: one deep swell from the recess, and the breathing stops.
    if (hollow.state === 'asleep') { hooks.cue('hollow-rise', source.clone().setY(source.y + 1.5)); drawTimer = 2.5; }
    hollow.state = 'coming'; hollow.target.copy(at).setY(source.y);
    hollow.route = path(hollow.position, hollow.target);
  }

  // --- Noise -----------------------------------------------------------------------------------
  let lastLoud = source.clone();
  function noise(at: THREE.Vector3, radius: number, weight = 0) {
    if (!inside(at, 2)) return;
    cultists.forEach((c) => c.hear(at, radius, senses));
    disturbance += weight;
    if (radius >= 6) {
      lastLoud.copy(at);
      // Awake, it turns toward each new loud sound.
      if (hollow.state === 'coming' || hollow.state === 'lingering') wake(at);
    }
  }

  // --- The player's side: the blade, the rite, wounds, death -----------------------------------
  const blade = createBlade();
  camera.add(blade.group);
  const riteLight = new THREE.PointLight('#e9e4ff', 0, 16, 1.4);
  group.add(riteLight);
  let rite = 1, cooldown = 0, swing = 0, wounded = 0, harm = 0, dying = -1, waking = 0, entered = false, shown = false;
  /** Practice (the dojo): what would kill only flashes the view red. And how disturbed the Hollow starts. */
  let deathless = false, restless = 0, spared = 0, hunting: string[] = [];
  const forward = new THREE.Vector3(), to = new THREE.Vector3(), chest = new THREE.Vector3();
  const down = new THREE.Vector3(), below = new THREE.Vector3(0, -1, 0);

  function strike() {
    if (cooldown > 0 || dying >= 0) return;
    cooldown = BLADE_COOLDOWN; swing = 1e-3;
    hooks.cue('blade', camera.position);
    camera.getWorldDirection(forward).setY(0).normalize();
    let target: Cultist | undefined, best = Infinity;
    for (const c of cultists) {
      if (!c.alive) continue;
      to.set(c.position.x - camera.position.x, 0, c.position.z - camera.position.z);
      const d = to.length();
      if (d > BLADE_REACH || to.normalize().dot(forward) < .55) continue;
      if (!clear(camera.position, chest.copy(c.position).setY(c.position.y + (c.kneeling ? .8 : 1.2)))) continue;
      if (d < best) { best = d; target = c; }
    }
    if (!target) return;
    const result = target.struck(camera.position);
    hooks.cue(result === 'quiet' ? 'struggle' : result === 'fight' ? 'struggle' : 'hit', target.position, result === 'quiet' ? 1.15 : .95);
    noise(target.position, result === 'quiet' ? 2.5 : 11, DISTURB[result]);
  }
  function castRite() {
    if (rite < 1 || dying >= 0) return;
    rite = 0; flash = 1;
    hooks.cue('rite', camera.position);
    camera.getWorldDirection(forward).setY(0).normalize();
    riteLight.position.copy(camera.position).addScaledVector(forward, .6);
    for (const c of cultists) {
      if (!c.alive) continue;
      to.set(c.position.x - camera.position.x, 0, c.position.z - camera.position.z);
      const d = to.length(), seen = clear(camera.position, chest.copy(c.position).setY(c.position.y + 1.3));
      if (!seen || d > SIGHT_RANGE + 2) continue;
      if (d < 6 && to.normalize().dot(forward) > .45) c.burn(); else c.blind(camera.position);
    }
    // Light is the one thing it shrinks from.
    if (hollow.state !== 'asleep' && hollow.position.distanceTo(camera.position) < 10) {
      hollow.state = 'returning'; hollow.route = path(hollow.position, source);
    }
    noise(camera.position, 18, DISTURB.rite);
  }
  function hurt() {
    if (dying >= 0) return;
    hooks.cue('hit', camera.position);
    if (wounded > 0) die(); else { wounded = WOUND_TIME; harm = 1; }
  }
  function die() {
    if (dying >= 0) return;
    if (deathless) {
      harm = 1;
      if (spared <= 0) hooks.notify('That would have killed you. (No death: I)');
      spared = 2.5;
      return;
    }
    dying = 0;
    player.clearInput();
  }
  function reset() {
    cultists.forEach((c) => c.reset());
    const start = new THREE.Vector3().fromArray(spawn);
    cultists.filter((c) => hunting.includes(c.data.id)).forEach((c) => c.alarm(start));
    Object.assign(hollow, { state: 'asleep', timer: 0, presence: 0, route: [] });
    hollow.position.copy(source); hollow.target.copy(source);
    disturbance = restless; drawTimer = 0; rite = 1; cooldown = 0; wounded = 0; harm = 0; flash = 0; swing = 0;
  }

  return {
    group,
    /** The hall's warm bounce light: add it to the scene itself, not to the group. */
    fill,
    /** The player is in the slice: combat input applies and the blade is drawn. */
    inside: () => inside(camera.position),
    /** Dying or waking: the player cannot move. */
    get frozen() { return dying >= 0; },
    get state() {
      return {
        cultists: cultists.map((c) => ({ id: c.data.id, mode: c.mode, suspicion: +c.suspicion.toFixed(2), at: c.position.toArray().map((n) => +n.toFixed(1)) })),
        hollow: hollow.state, hollowAt: hollow.position.toArray().map((n) => +n.toFixed(1)), disturbance: +disturbance.toFixed(2), rite: +rite.toFixed(2), wounded: wounded > 0, light: +lightAt(camera.position).toFixed(2),
      };
    },
    lightScale,
    /** Sight lines and routes, for tests and QA. */
    senses,
    cultists,
    noise,
    reset,
    /** Puts the cultists' bodies on once cultist.glb has loaded. */
    dress(gltf: GLTF) { model = gltf; cultists.forEach((c) => c.dress(gltf)); },
    /** Replaces the cult with a new set and starts over (the dojo's scenarios). */
    stage(list: CultistData[], options: { restless?: number; hunting?: string[] } = {}) {
      cultists.forEach((c) => group.remove(c.group));
      cultists.length = 0;
      for (const data of list) {
        const c = new Cultist(data);
        if (model) c.dress(model);
        cultists.push(c); group.add(c.group);
      }
      restless = options.restless ?? 0; hunting = options.hunting ?? [];
      reset();
      dying = -1; waking = 0;
    },
    /** Practice mode: nothing kills. Returns the new setting. */
    toggleDeathless() { deathless = !deathless; return deathless; },
    /** Practice: the rite is ready again now. */
    refillRite() { rite = 1; },
    /** Where you arrive and wake. */
    spawn,
    /** The player's own footsteps: how far they carry depends on the gait. */
    footstep() {
      if (!inside(camera.position)) return;
      const at = player.body.start;
      noise(at, player.crouching ? 1.2 : player.running ? 9 : 3.5, player.running ? DISTURB.run : 0);
    },
    /** Mouse buttons while playing: 0 the blade, 2 the rite. True when the slice used it. */
    press(button: number) {
      if (!inside(camera.position)) return false;
      if (button === 0) strike(); else if (button === 2) castRite(); else return false;
      return true;
    },
    update(dt: number, time: number, active: boolean, fade: (v: number) => void, harmView: (v: number) => void) {
      const here = inside(camera.position);
      group.visible = inside(camera.position, 20);
      blade.group.visible = here && dying < 0;
      // The sounds, the fill light and the rite's sigil are shared with the other zone: only the zone you are
      // near drives them, and it lets go of them once, as you leave.
      if (!group.visible) {
        if (shown) { shown = false; hooks.presence(source, 0); hooks.sleeper?.(source, 0); hooks.rite?.(rite, false); fill.intensity = 0; }
        return;
      }
      shown = true;
      hooks.rite?.(rite, here && dying < 0 && active);
      fill.position.copy(fillAt);
      fill.intensity = 16 * lightScale(fill.position);
      if (here && !entered && active) {
        entered = true;
        hooks.notify(zone.intro);
      }
      if (!active) return;
      cooldown = Math.max(0, cooldown - dt);
      spared = Math.max(0, spared - dt);
      rite = Math.min(1, rite + dt / RITE_RECHARGE);
      flash = Math.max(0, flash - dt * 1.6);
      riteLight.intensity = flash * flash * 900;
      if (swing > 0) swing = swing + dt * 4 > 1 ? 0 : swing + dt * 4;
      blade.update(time, swing, player.crouch);

      // The cult.
      const quarry = { eye: camera.position, crouched: player.crouch > .5, light: lightAt(camera.position.clone().setY(camera.position.y - .5)) };
      for (const c of cultists) {
        c.cowering = c.alive && hollow.presence > .3 && c.position.distanceTo(hollow.position) < 4.5;
        for (const event of c.update(dt, time, quarry, senses)) {
          if (event.kind === 'step') hooks.step(event.at);
          else if (event.kind === 'strike') hurt();
          else if (event.kind === 'ring') {
            hooks.cue('bell', c.position);
            cultists.forEach((other) => { if (other !== c) other.alarm(event.at); });
            noise(c.position, 16, DISTURB.ring);
          }
        }
        // Feet on the floor: the dais is a step up from the hall.
        down.set(c.position.x, c.position.y + 1, c.position.z);
        ray.set(down, below);
        const floor = world.rayIntersect(ray);
        if (floor && floor.distance < 1.6) c.position.y = floor.position.y;
        // Nobody walks through anybody: push the player out of a standing cultist.
        if (!c.alive || dying >= 0) continue;
        to.set(player.body.end.x - c.position.x, 0, player.body.end.z - c.position.z);
        const d = to.length();
        if (d < .62 && Math.abs(player.body.start.y - c.position.y) < 1.5) {
          to.normalize().multiplyScalar(.62 - d);
          player.body.translate(to);
        }
      }

      // The Hollow.
      if (hollow.state === 'asleep') {
        disturbance = Math.max(0, disturbance - dt * .025);
        if (disturbance >= 1) wake(lastLoud);
      } else {
        const goal = hollow.route[0] ?? (hollow.state === 'returning' ? source : hollow.target);
        const step = goal.clone().sub(hollow.position).setY(0), distance = step.length();
        const speed = hollow.state === 'returning' ? 1 : HOLLOW_SPEED;
        if (hollow.state !== 'lingering' && distance > .1) hollow.position.addScaledVector(step.normalize(), Math.min(distance, speed * dt));
        else if (hollow.route.length) hollow.route.shift();
        else if (hollow.state === 'coming') { hollow.state = 'lingering'; hollow.timer = HOLLOW_LINGER; }
        else if (hollow.state === 'lingering' && (hollow.timer -= dt) <= 0) { hollow.state = 'returning'; hollow.route = path(hollow.position, source); }
        else if (hollow.state === 'returning' && hollow.position.distanceTo(source) < .2) { hollow.state = 'asleep'; disturbance = .25; }
        // It does not see. It finds you only by being where you are.
        const near = Math.hypot(camera.position.x - hollow.position.x, camera.position.z - hollow.position.z);
        if (near < HOLLOW_KILL && here && hollow.presence > .6) die();
      }
      hollow.presence = THREE.MathUtils.clamp(hollow.presence + (hollow.state === 'asleep' ? -dt * .5 : dt * .6), 0, 1);
      shroud.update(time, hollow.position, hollow.presence, hollow.state === 'asleep');
      // Its sound: asleep, slow breathing that grows as the hall's noise builds toward waking it; awake, every
      // few seconds the air of the hall drawn in toward it, as if the dark were breathing the light.
      hooks.sleeper?.(source.clone().setY(source.y + 1), hollow.state === 'asleep' ? .18 + .6 * disturbance : 0);
      if (hollow.state !== 'asleep' && hollow.presence > .5 && (drawTimer -= dt) <= 0) {
        hooks.cue(Math.random() < .5 ? 'hollow-draw-1' : 'hollow-draw-2', hollow.position.clone().setY(source.y + 1.8), .88 + Math.random() * .16);
        drawTimer = 7 + Math.random() * 5;
      }
      hooks.presence(hollow.position.clone().setY(source.y + 1.2), hollow.presence * 1.2);
      for (const f of flames) hooks.flame(f.i, lightScale(f.at));

      // Wounds heal slowly; the red edge of the view fades to a trace while they last.
      wounded = Math.max(0, wounded - dt);
      harm = Math.max(wounded > 0 ? .4 : 0, harm - dt * .8);
      harmView(harm + (wounded > 0 ? Math.sin(time * 2.4) * .05 : 0));

      // Dying: the black closes in, and you wake at the entry, the hall as it was.
      if (dying >= 0) {
        dying += dt;
        fade(Math.min(1, dying / 1.2));
        if (dying > 2.2) {
          dying = -1; waking = 2.5;
          player.reset([spawn[0], spawn[1], spawn[2]]);
          reset();
          hooks.cue('wake', camera.position);
          hooks.notify(zone.wake);
        }
      } else if (waking > 0) { waking = Math.max(0, waking - dt); fade(waking / 2.5); }
    },
  };
}

/**
 * The Hollow seen: a tall, hunched shape of darkness with arms too long, its edges smoking upward, never quite
 * still. It is drawn as a few upright billboards a little apart in depth (so it has body from every side and
 * stone in front of it still hides it), each a black silhouette with a faint violet rim: the light it has taken,
 * bent round its edge. Ash drifts in toward it. Asleep, it is a crouched shape in the recess, barely there.
 */
function createShroud() {
  const group = new THREE.Group();
  const noise = /* glsl */ `
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++){ v += a*vnoise(p); p *= 2.03; a *= .5; } return v; }
    float smin(float a, float b, float k){ float h = clamp(.5 + .5*(b-a)/k, 0., 1.); return mix(b, a, h) - k*h*(1.-h); }
    float capsule(vec2 p, vec2 a, vec2 b, float r){ vec2 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0., 1.); return length(pa - ba*h) - r; }`;
  const W = 2.6, H = 3.4;
  const material = (seed: number) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    // Premultiplied: the rim adds faint light, the body takes it away.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { presence: { value: 0 }, time: { value: 0 }, crouch: { value: 0 }, seed: { value: seed } },
    vertexShader: /* glsl */ `
      varying vec2 vP; uniform float crouch;
      void main(){
        vec3 center = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;
        vec3 toCam = normalize(vec3(cameraPosition.x - center.x, 0., cameraPosition.z - center.z));
        vec3 right = normalize(cross(vec3(0., 1., 0.), toCam));
        vec3 world = center + right * position.x + vec3(0., position.y * (1. - .3*crouch), 0.) + toCam * position.z;
        vP = vec2(position.x, position.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: noise + /* glsl */ `
      varying vec2 vP; uniform float presence, time, crouch, seed;
      void main(){
        vec2 p = vP; float t = time * .55 + seed * 7.;
        // Smoke rising off it: the shape is read through drifting noise.
        vec2 warp = vec2(fbm(p * 1.4 + vec2(seed, -t)), fbm(p * 1.4 + vec2(-t * .7, seed * 3.))) - .5;
        p += warp * vec2(.32, .22) * (.6 + .4 * smoothstep(.0, 3., p.y));
        float sway = sin(time * .4 + seed) * .06 * p.y;
        float lean = sway - .05 * p.y;
        // A column of dark, narrow at the waist, broad and hunched at the shoulders, trailing wide at the floor.
        float w = mix(.62, .3, smoothstep(0., 1.2, p.y)) + .12 * smoothstep(1.5, 2.25, p.y) - .25 * smoothstep(2.3, 2.6, p.y);
        float body = abs(p.x - lean) - w;
        body = max(body, p.y - 2.45);
        vec2 hc = vec2(lean + .04, 2.62); vec2 hq = (p - hc) / vec2(1., 1.45);
        float head = length(hq) - .17;
        float d = smin(body, head, .16);
        // Arms: from the shoulders down past the knees, too long, too thin.
        for (int s = -1; s <= 1; s += 2) {
          float side = float(s);
          vec2 sh = vec2(lean + side * .34, 2.2), el = vec2(lean + side * (.55 + .05*sin(time*.3+side)), 1.3), hand = vec2(lean + side * .5, .45);
          float arm = min(capsule(p, sh, el, .075), capsule(p, el, hand, .055));
          d = smin(d, arm, .1);
        }
        d += (fbm(p * 3.6 + vec2(0., -t * 1.6) + seed) - .5) * .2;
        float body_a = smoothstep(.06, -.1, d) * smoothstep(-.05, .45, p.y);
        float rim = exp(-abs(d) * 18.) * .26 * smoothstep(.1, .8, p.y);
        float a = clamp(body_a * .96, 0., 1.) * presence;
        vec3 glow = vec3(.22, .19, .34) * rim * presence * (1. - body_a * .7);
        gl_FragColor = vec4(glow, a);
      }`,
  });
  const layers = [[0, 1, 0], [.35, .94, 1.7], [-.35, 1.05, 3.1]].map(([offset, scale, seed]) => {
    const m = material(seed);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H, 1, 1).translate(0, H / 2, offset), m);
    mesh.scale.setScalar(scale);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    group.add(mesh);
    return m;
  });
  // Ash drawn in toward it, spiralling.
  const COUNT = 90, seeds = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) seeds.set([Math.random(), Math.random(), Math.random()], i * 3);
  const ashGeometry = new THREE.BufferGeometry();
  ashGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
  ashGeometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
  const ashMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { presence: { value: 0 }, time: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 seed; uniform float time; varying float vFade;
      void main(){
        float life = fract(seed.x + time * (.06 + seed.y * .05));
        float r = mix(2.2, .25, life), angle = seed.z * 6.283 + life * 4. * (seed.y > .5 ? 1. : -1.);
        vec3 p = vec3(cos(angle) * r, mix(.2, 3.2, seed.y) + life * .4, sin(angle) * r);
        vFade = sin(life * 3.1416);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_PointSize = (1. + seed.x * 1.5) * 14. / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float presence; varying float vFade;
      void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(.55, .5, .7) * smoothstep(.5, 0., d) * vFade * presence * .28, 1.); }`,
  });
  const ash = new THREE.Points(ashGeometry, ashMaterial);
  ash.frustumCulled = false;
  group.add(ash);
  group.visible = false;
  return {
    group,
    /** `presence` 0..1 awake; `asleep` shows it faintly, crouched in its recess. */
    update(time: number, at: THREE.Vector3, presence: number, asleep: boolean) {
      const shown = Math.max(presence, asleep ? .42 + Math.sin(time * .35) * .08 : 0);
      group.visible = shown > .01;
      for (const m of layers) {
        m.uniforms.presence.value = shown; m.uniforms.time.value = time;
        m.uniforms.crouch.value = THREE.MathUtils.lerp(m.uniforms.crouch.value, asleep ? 1 : 0, .02);
      }
      ashMaterial.uniforms.presence.value = presence; ashMaterial.uniforms.time.value = time;
      group.position.copy(at);
    },
  };
}

/** The agent's short blade, held low on the right. */
function createBlade() {
  const group = new THREE.Group();
  // Dull, old iron: it should catch a little of the fire, not blaze with it.
  const steel = new THREE.MeshStandardMaterial({ color: '#5d6062', metalness: .7, roughness: .55, depthTest: false });
  const grip = new THREE.MeshStandardMaterial({ color: '#2a1c14', roughness: .8, depthTest: false });
  const shape = new THREE.Shape();
  shape.moveTo(-.018, 0); shape.lineTo(.018, 0); shape.lineTo(.012, .27); shape.lineTo(0, .33); shape.lineTo(-.012, .27); shape.closePath();
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: .006, bevelEnabled: false }).translate(0, 0, -.003), steel);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(.11, .016, .022), grip);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(.014, .016, .11, 8).translate(0, -.06, 0), grip);
  const hand = new THREE.Group();
  hand.add(blade, guard, handle);
  hand.traverse((o) => { if (o instanceof THREE.Mesh) { o.renderOrder = 10; o.frustumCulled = false; } });
  hand.scale.setScalar(.72);
  group.add(hand);
  const rest = new THREE.Euler(-.35, .25, -.45);
  return {
    group,
    update(time: number, swing: number, crouch: number) {
      // A cut from upper right to lower left: fast out, slower back.
      const t = swing > 0 ? Math.sin(Math.min(swing, 1) * Math.PI) : 0;
      hand.position.set(.26 - t * .22, -.27 + crouch * .02 + Math.sin(time * 1.6) * .004 + t * .06, -.44 - t * .08);
      hand.rotation.set(rest.x - t * .9, rest.y + t * .5, rest.z + t * 1.2);
    },
  };
}
