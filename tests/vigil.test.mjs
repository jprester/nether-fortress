import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { PerspectiveCamera, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Octree } from 'three/addons/math/Octree.js';

// The combat test slice: the cultists' senses, the routes, the blade, the bell and the Hollow,
// run against the real exported collision, without a browser.
async function load(file, replace = {}) {
  let js = ts.transpileModule(await readFile(new URL(`../src/${file}`, import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  for (const [from, to] of Object.entries(replace)) js = js.replaceAll(`from '${from}'`, `from '${to}'`);
  js = js.replace(/from ["'](three[^"']*)["']/g, (_, specifier) => `from '${import.meta.resolve(specifier)}'`);
  const url = `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
  return { module: await import(url), url };
}
const { module: { Player } } = await load('player.ts');
const rigModule = await load('cultist-rig.ts');
const cultistModule = await load('cultist.ts', { './cultist-rig': rigModule.url });
const { Cultist } = cultistModule.module;
const { module: { createVigil } } = await load('vigil.ts', { './cultist': cultistModule.url });
const level = JSON.parse(await readFile(new URL('../public/models/level.json', import.meta.url), 'utf8'));
const bytes = await readFile(new URL('../public/models/collision.glb', import.meta.url));
const colliders = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
const world = new Octree().fromGraphNode(colliders.scene);
const hooks = { cue() {}, step() {}, presence() {}, notify() {}, flame() {} };
const [sx, sy, sz] = level.vigilSpawn;

function setup() {
  const camera = new PerspectiveCamera();
  const player = new Player(camera, world);
  player.reset(level.vigilSpawn);
  const vigil = createVigil(level, world, player, camera, hooks);
  const run = (seconds, each = () => {}) => {
    for (let i = 0; i < seconds * 60; i++) { each(); player.update(1 / 60); vigil.update(1 / 60, i / 60, true, () => {}, () => {}); }
  };
  /** Stand the player at x, z (feet on the hall floor), facing yaw. */
  const place = (x, z, yaw = 0) => { player.reset([x, sy, z]); player.yaw = yaw; player.syncCamera(); };
  const by = (id) => vigil.cultists.find((c) => c.data.id === id);
  return { camera, player, vigil, run, place, by };
}

test('the Vigil is exported with its cult, routes and the Hollow', () => {
  assert.equal(level.cultists.length, 3);
  assert.ok(level.nav.length >= 15);
  assert.ok(level.hollow && level.vigilSpawn);
  assert.ok(level.interactables.some((i) => i.id === 'vigil_tablet'));
  const { player, run } = setup();
  run(1);
  assert.ok(player.grounded, 'did not land in the entry alcove');
  assert.ok(Math.abs(player.body.start.y - .34 - sy) < .05);
});

const within = (id, p) => {
  const [x0, x1, z0, z1, y0, y1] = level.areas.find((a) => a.id === id).bounds;
  return p[0] > x0 && p[0] < x1 && p[2] > z0 && p[2] < z1 && p[1] > y0 - 1 && p[1] < y1 + 1;
};

test('every walkable point in the hall can be reached from the entry', () => {
  const { vigil } = setup();
  const from = new Vector3(sx, sy, sz - 2);
  for (const p of level.nav.filter((n) => within('vigil', n))) {
    const route = vigil.senses.path(from, new Vector3(...p));
    assert.ok(route.length > 0, `no route to ${p}`);
  }
});

test('a cultist sees a lit player in front of it, barely one in the dark, and none behind', () => {
  const { vigil } = setup();
  const c = new Cultist(level.cultists.find((d) => d.id === 'aisle'));
  c.position.set(-4.5, sy, -66); c.facing = 0;          // looking down the aisle (-z)
  const ahead = { eye: new Vector3(-4.5, sy + 1.6, -72), crouched: false, light: 1 };
  const lit = c.sight(ahead, vigil.senses);
  const dark = c.sight({ ...ahead, light: 0 }, vigil.senses);
  const behind = c.sight({ ...ahead, eye: new Vector3(-4.5, sy + 1.6, -63.6) }, vigil.senses);
  assert.ok(lit > .3, `lit player hardly seen: ${lit}`);
  assert.ok(dark < lit * .3, `darkness does not hide: ${dark} vs ${lit}`);
  assert.equal(behind, 0);
  // Across the hall between the pillar rows: seen. Straight behind a pillar: hidden.
  const across = new Cultist(level.cultists.find((d) => d.id === 'aisle'));
  across.position.set(4.5, sy, -69.5); across.facing = Math.PI / 2;   // looking west (-x)
  assert.ok(across.sight({ eye: new Vector3(-1, sy + 1.6, -69.5), crouched: false, light: 1 }, vigil.senses) > 0);
  across.position.set(4.5, sy, -71.5);
  assert.equal(across.sight({ eye: new Vector3(1.5, sy + 1.6, -71.5), crouched: false, light: 1 }, vigil.senses), 0);
});

test('standing lit in front of a cultist: it rings the bell, the hall comes, two blows and you wake at the entry', () => {
  const { run, place, by, vigil, player } = setup();
  // In the brazier's pool, in the aisle cultist's path.
  place(-4.5, -73.6 + 1.2, Math.PI);
  let rung = false, came = 0, woke = false;
  run(14, () => {
    if (by('aisle').mode === 'ring') rung = true;
    came = Math.max(came, vigil.state.cultists.filter((c) => ['alert', 'attack', 'ring'].includes(c.mode)).length);
    if (player.body.start.z > -61) woke = true;   // back in the entry alcove
  });
  assert.ok(rung, 'the bell was never rung');
  assert.ok(came >= 2, 'nobody answered the bell');
  assert.ok(woke, 'the player was never killed and woken at the entry');
});

test('a quiet cut from behind the kneeling cultist kills it without waking anything', () => {
  const { run, place, by, vigil, camera } = setup();
  const altar = by('altar');
  place(0, altar.position.z + 1.3, 0);        // behind it, facing the altar (-z)
  run(.2);
  assert.ok(vigil.press(0));
  assert.equal(altar.mode, 'dead');
  assert.equal(vigil.state.hollow, 'asleep');
  assert.ok(vigil.state.disturbance < .3);
  void camera;
});

test('enough noise wakes the Hollow; it comes toward the noise, and the rite drives it back', () => {
  const { run, place, vigil, player } = setup();
  vigil.cultists.forEach((c) => c.die());     // only the Hollow matters here
  place(-4.5, -66, Math.PI);
  for (let i = 0; i < 3; i++) vigil.noise(player.body.start.clone(), 14, .4);
  run(.5);
  assert.equal(vigil.state.hollow, 'coming');
  const start = vigil.state.hollowAt;
  run(5);
  const [hx, , hz] = vigil.state.hollowAt;
  assert.ok(Math.hypot(hx + 4.5, hz + 66) < Math.hypot(start[0] + 4.5, start[2] + 66) - 3, 'it did not come toward the noise');
  // Face it from five metres and cast: it shrinks back toward the recess.
  place(hx, hz + 5, 0);
  run(.1);
  assert.ok(vigil.press(2));
  run(.1);
  assert.equal(vigil.state.hollow, 'returning');
});

test('the descent leads from the undercroft passage down to the Vigil', () => {
  const camera = new PerspectiveCamera();
  const player = new Player(camera, world);
  // In the undercroft passage, in front of the doorway, facing south down the stair.
  player.reset([-14, 0, -34]); player.yaw = 0; player.syncCamera();
  player.keys.add('KeyW');
  for (let i = 0; i < 60 * 14 && player.body.end.z > -61; i++) player.update(1 / 60);
  assert.ok(player.body.end.z < -60.2, `stopped on the stair at z ${player.body.end.z.toFixed(1)}, y ${player.body.start.y.toFixed(1)}`);
  // At the foot: turn east along the corridor into the entry alcove.
  player.yaw = -Math.PI / 2;
  for (let i = 0; i < 60 * 6 && player.body.end.x < 0; i++) player.update(1 / 60);
  player.clearInput();
  for (let i = 0; i < 60; i++) player.update(1 / 60);
  assert.ok(player.body.end.x > -.5, `stopped in the corridor at x ${player.body.end.x.toFixed(1)}`);
  assert.ok(Math.abs(player.body.start.y - .34 - sy) < .05, `not on the Vigil floor: ${player.body.start.y}`);
});

test('the dojo stages each scenario, and every point in it is reachable', async () => {
  const { scenarios } = (await load('dojo.ts')).module;
  const camera = new PerspectiveCamera();
  const player = new Player(camera, world);
  const dojo = createVigil(level, world, player, camera, hooks,
    { area: 'dojo', spawn: level.dojoSpawn, hollow: level.dojoHollow, intro: '', wake: '' });
  assert.ok(dojo, 'no dojo in level.json');
  assert.equal(dojo.cultists.length, 0, 'the Vigil\'s cult leaked into the dojo');
  player.reset(level.dojoSpawn);
  const from = new Vector3(...level.dojoSpawn).add(new Vector3(0, 0, -2));
  for (const p of level.nav.filter((n) => within('dojo', n))) assert.ok(dojo.senses.path(from, new Vector3(...p)).length > 0, `no route to ${p}`);
  const list = scenarios(level.dojoSpawn[1]);
  for (const scenario of list) {
    dojo.stage(scenario.cultists, scenario);
    assert.equal(dojo.cultists.length, scenario.cultists.length);
    for (let i = 0; i < 60; i++) { player.update(1 / 60); dojo.update(1 / 60, i / 60, true, () => {}, () => {}); }
    assert.ok(dojo.cultists.every((c) => c.alive), `${scenario.name}: someone died on staging`);
  }
  // The duel: it comes for you at once, without a bell.
  const duel = list.find((sc) => sc.hunting);
  player.reset(level.dojoSpawn);
  let struck = false;
  const quiet = { ...hooks, cue(name) { if (name === 'hit') struck = true; } };
  const watched = createVigil(level, world, player, camera, quiet,
    { area: 'dojo', spawn: level.dojoSpawn, hollow: level.dojoHollow, intro: '', wake: '' });
  watched.stage(duel.cultists, duel);
  for (let i = 0; i < 60 * 12 && !struck; i++) { player.update(1 / 60); watched.update(1 / 60, i / 60, true, () => {}, () => {}); }
  assert.ok(struck, `the duelist never struck: ${JSON.stringify(watched.state.cultists)}`);
  assert.equal(watched.cultists[0].data.id, 'duelist');
});
