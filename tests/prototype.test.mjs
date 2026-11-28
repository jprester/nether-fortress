import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { PerspectiveCamera } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Octree } from 'three/addons/math/Octree.js';

// Test the actual controller and Blender exports without needing a GPU/browser.
const source = await readFile(new URL('../src/player.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
  .replace(/from ["']([^"']+)["']/g, (_, specifier) => `from '${import.meta.resolve(specifier)}'`);
const { Player } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const level = JSON.parse(await readFile(new URL('../public/models/level.json', import.meta.url), 'utf8'));
async function model(name) {
  const bytes = await readFile(new URL(`../public/models/${name}.glb`, import.meta.url));
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}
const colliders = await model('collision');
const world = new Octree().fromGraphNode(colliders.scene);
function makePlayer(spawn = level.spawn) {
  const p = new Player(new PerspectiveCamera(), world);
  p.reset(spawn);
  for (let i = 0; i < 120; i++) p.update(1/120);
  return p;
}
function simulate(player, seconds) {
  for (let i = 0; i < seconds*120; i++) player.update(1/120);
}

test('visual export contains the complete fortress and bridge', async () => {
  const { scene } = await model('fortress');
  const meshes = [];
  scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  assert.ok(meshes.length >= 10, 'Lost material batches during export');
  let vertexCount = 0;
  for (const mesh of meshes) vertexCount += mesh.geometry.attributes.position.count;
  assert.ok(vertexCount > 10000, `Unexpectedly small scene: ${vertexCount} vertices`);
  assert.ok(level.torches.length >= 10);
  assert.equal(level.units, 'meters');
});

test('spawn settles on the exported tunnel floor', () => {
  const p = makePlayer();
  assert.ok(p.grounded);
  assert.ok(Math.abs(p.body.start.y - .34) < .03);
  assert.equal(p.body.end.z, level.spawn[2]);
});

test('the entire center route reaches the gate without falling or snagging', () => {
  const p = makePlayer();
  p.keys.add('KeyW');
  let lowest = Infinity;
  for (let i = 0; i < 36*120; i++) { p.update(1/120); lowest = Math.min(lowest, p.body.start.y); }
  assert.ok(lowest > .30, `Fell through the route: y=${lowest}`);
  assert.ok(p.body.end.z < -21 && p.body.end.z > -23, `Stopped at z=${p.body.end.z}`);
  assert.ok(p.body.end.z > level.end[2], 'Walked through the sealed door');
});

test('walking into the bridge parapet is blocked', () => {
  const p = makePlayer([0,0,45]);
  p.keys.add('KeyD'); simulate(p, 3);
  assert.ok(p.body.end.x > 3 && p.body.end.x < 3.4, `Wall collision x=${p.body.end.x}`);
  assert.ok(p.grounded);
});

test('jump leaves the floor and lands on it again', () => {
  const p = makePlayer([0,0,45]);
  const initial = p.body.start.y;
  p.jump(); simulate(p,.2);
  assert.ok(p.body.start.y > initial+.5);
  assert.equal(p.grounded,false);
  simulate(p,1);
  assert.ok(p.grounded);
  assert.ok(Math.abs(p.body.start.y-initial)<.02);
});

test('diagonal movement has the same speed as forward movement', () => {
  const a = makePlayer([0,0,-8]); const b = makePlayer([0,0,-8]);
  a.keys.add('KeyW'); b.keys.add('KeyW'); b.keys.add('KeyD');
  const az = a.body.end.z, bz = b.body.end.z;
  simulate(a,1); simulate(b,1);
  const forward = Math.abs(a.body.end.z-az);
  const diagonal = Math.hypot(b.body.end.x,b.body.end.z-bz);
  assert.ok(Math.abs(forward-diagonal)<.02);
});

test('reset clears movement and returns to the spawn marker', () => {
  const p = makePlayer([0,0,45]);
  p.keys.add('KeyW'); simulate(p,1);
  p.reset(level.spawn);
  assert.equal(p.keys.size,0);
  assert.equal(p.velocity.length(),0);
  assert.equal(p.body.end.z,level.spawn[2]);
});

test('terrain ships separately as Draco-compressed, welded rock', async () => {
  const bytes = await readFile(new URL('../public/models/terrain.glb', import.meta.url));
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  assert.ok(json.extensionsUsed?.includes('KHR_draco_mesh_compression'), 'terrain.glb is not Draco-compressed');
  assert.ok(bytes.length < 3e6, `terrain.glb unexpectedly large: ${bytes.length} bytes`);
  const draco = json.meshes[0].primitives[0].extensions.KHR_draco_mesh_compression;
  const vertices = json.accessors[json.meshes[0].primitives[0].attributes.POSITION].count;
  const triangles = json.accessors[json.meshes[0].primitives[0].indices].count / 3;
  assert.ok(draco, 'terrain primitive lacks Draco data');
  // Shared (welded, smooth) vertices: an unwelded soup would have ~3 vertices per triangle.
  assert.ok(vertices < triangles, `terrain vertices are not shared: ${vertices} for ${triangles} triangles`);
});

test('the sealed gate has its own named collider so it can be lifted', () => {
  const names = [];
  colliders.scene.traverse((o) => { if (o.isMesh) names.push(o.name); });
  assert.ok(names.some((n) => n.includes('Sealed')), `No gate collider among: ${names.slice(0, 8).join(', ')}`);
});

test('with the gate open the route continues into the hall and up onto the dais', () => {
  // Same octree the game builds after the seal breaks: everything except the gate proxy.
  const open = colliders.scene.clone();
  const gate = [];
  open.traverse((o) => { if (o.isMesh && o.name.includes('Sealed')) gate.push(o); });
  gate.forEach((o) => o.removeFromParent());
  open.updateMatrixWorld(true);
  const openWorld = new Octree().fromGraphNode(open);
  const p = new Player(new PerspectiveCamera(), openWorld);
  p.reset([0, 0, -18]);
  simulate(p, 1);
  p.keys.add('KeyW');
  let lowest = Infinity;
  for (let i = 0; i < 12 * 120; i++) { p.update(1 / 120); lowest = Math.min(lowest, p.body.start.y); }
  assert.ok(lowest > .3, `Fell through the hall floor: y=${lowest}`);
  // Stopped by the lectern on the dais, having climbed the two steps.
  assert.ok(p.body.end.z < -38.5 && p.body.end.z > -40.6, `Stopped at z=${p.body.end.z}`);
  assert.ok(p.body.start.y > .34 + .3, `Did not climb the dais: y=${p.body.start.y}`);
  assert.ok(level.lectern && Math.abs(level.lectern[2] - p.body.end.z) < 3, 'Lectern marker is not where the route ends');
});

test('the hall walls hold the player in', () => {
  const p = makePlayer([0, 0, -18]);
  // Closed gate: the forecourt side of the door is blocked.
  p.keys.add('KeyW'); simulate(p, 3);
  assert.ok(p.body.end.z > -23, `Walked through the closed gate: z=${p.body.end.z}`);
});

test('standing braziers and candelabra are solid, so the camera never ends up inside them', () => {
  const props = [];
  colliders.scene.traverse((o) => { if (o.isMesh && /Brazier|Candelabrum/.test(o.name)) props.push(o.name); });
  assert.ok(props.length >= 6, `Expected brazier and candelabrum colliders, found ${props.length}`);
  // Walk straight at the forecourt brazier (x=8, z=-15) from the side.
  const p = makePlayer([4, 0, -15]);
  p.keys.add('KeyD'); simulate(p, 3);
  assert.ok(p.body.end.x < 8 - .45 - .3, `Walked into the brazier: x=${p.body.end.x}`);
});

function worldWithout(...patterns) {
  // The octree the game builds once proxies are lifted (the opened gate).
  const scene = colliders.scene.clone();
  const lifted = [];
  scene.traverse((o) => { if (o.isMesh && patterns.some((p) => o.name.includes(p))) lifted.push(o); });
  lifted.forEach((o) => o.removeFromParent());
  scene.updateMatrixWorld(true);
  return new Octree().fromGraphNode(scene);
}

test('through the east doorway, the stair climbs to the inner court', () => {
  const p = new Player(new PerspectiveCamera(), worldWithout('Sealed'));
  p.reset([5, 0, -34]); simulate(p, .5);
  p.yaw = -Math.PI / 2; p.keys.add('KeyW'); simulate(p, 2.2);      // through the doorway onto the landing
  assert.ok(p.body.end.x > 9.8 && p.body.end.x < 12.2, `Not on the stair landing: x=${p.body.end.x}`);
  p.keys.clear(); p.yaw = 0; p.keys.add('KeyW');                     // up the stair toward the keep
  let lowest = Infinity;
  for (let i = 0; i < 6 * 120; i++) { p.update(1 / 120); lowest = Math.min(lowest, p.body.start.y); }
  assert.ok(lowest > .3, `Fell through the stair: y=${lowest}`);
  assert.ok(p.grounded, 'Not standing at the top of the stair');
  assert.ok(Math.abs(p.body.start.y - (7 + .34)) < .1, `Not on the court paving: y=${p.body.start.y}`);
  assert.ok(p.body.end.z < -47, `Did not reach the court: z=${p.body.end.z}`);
});

test('the inner court is walled in, and the keep door bars the way', () => {
  const open = worldWithout('Sealed');
  const p = new Player(new PerspectiveCamera(), open);
  p.reset([5, 7, -49]); simulate(p, .5);
  p.keys.add('KeyW'); simulate(p, 4);
  assert.ok(p.body.end.z > -53.7 && p.body.end.z < -52.5, `Keep door did not stop the player: z=${p.body.end.z}`);
  assert.ok(level.keepDoor && Math.abs(level.keepDoor[2] - p.body.end.z) < 4.2, 'Keep door marker out of reach');
  const q = new Player(new PerspectiveCamera(), open);
  q.reset([0, 7, -48]); simulate(q, .5);
  q.yaw = -Math.PI / 2; q.keys.add('KeyW'); simulate(q, 5);
  // Stopped by a statue or the ward wall, still standing on the court paving.
  assert.ok(q.body.end.x < 15.6 && q.body.start.y > 7.2, `Left the court sideways: x=${q.body.end.x}`);
});

test('the scriptorium ships as a streamed area, with its doors and seal as interactables', async () => {
  const entry = (level.areas ?? []).find((a) => a.id === 'scriptorium');
  assert.ok(entry, 'No scriptorium area in level.json');
  const { scene } = await model(entry.file.replace('.glb', ''));
  let meshes = 0;
  scene.traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes >= 3, `Area file is nearly empty: ${meshes} meshes`);
  const ids = (level.interactables ?? []).map((i) => i.id);
  for (const id of ['west_door', 'scriptorium_door', 'journal', 'seal_scriptorium', 'tome', 'keep']) assert.ok(ids.includes(id), `Missing interactable ${id}`);
  const names = [];
  colliders.scene.traverse((o) => { if (o.isMesh) names.push(o.name); });
  for (const n of ['COL_Door_west', 'COL_Door_scriptorium']) assert.ok(names.some((m) => m.replace(/\d+$/, '') === n), `Missing door collider ${n}`);
});

const seal = () => level.interactables.find((i) => i.id === 'seal_scriptorium').at;

test('from the court, the open door leads into the scriptorium and the gallery stair climbs to the seal', () => {
  const open = worldWithout('Sealed', 'Door_scriptorium');
  const p = new Player(new PerspectiveCamera(), open);
  p.reset([-13.5, 7, -50.9]); simulate(p, .5);
  p.yaw = Math.PI / 2; p.keys.add('KeyW'); simulate(p, 1.6);          // west, through the doorway
  assert.ok(p.body.end.x < -18 && Math.abs(p.body.start.y - 7.34) < .1, `Not inside the scriptorium: x=${p.body.end.x} y=${p.body.start.y}`);
  const q = new Player(new PerspectiveCamera(), open);
  q.reset([-19.0, 7, -52.4]); simulate(q, .5);
  q.yaw = Math.PI / 2; q.keys.add('KeyW'); simulate(q, 3);              // up the stair along the south wall
  assert.ok(q.grounded && Math.abs(q.body.start.y - 10.84) < .1, `Not on the gallery: y=${q.body.start.y}`);
  const r = new Player(new PerspectiveCamera(), open);
  r.reset([-25.9, 10.5, -50.5]); simulate(r, .5);
  r.yaw = Math.PI; r.keys.add('KeyW'); simulate(r, 4);                 // north along the gallery to the reliquary
  assert.ok(Math.abs(r.body.start.y - 10.84) < .1, `Fell off the gallery: y=${r.body.start.y}`);
  assert.ok(r.body.end.z > -44 && Math.abs(seal()[2] - r.body.end.z) < 2.2, `Stopped short of the seal: z=${r.body.end.z}`);
});

test('the stairwell leads down into the undercroft, east to the hall door barred on this side', () => {
  const p = new Player(new PerspectiveCamera(), worldWithout('Sealed', 'Door_scriptorium'));
  p.reset([-20.4, 7, -48.5]); simulate(p, .5);
  p.yaw = Math.PI; p.keys.add('KeyW');                                  // north, down the stair
  let lowest = Infinity;
  for (let i = 0; i < 6 * 120; i++) { p.update(1 / 120); lowest = Math.min(lowest, p.body.start.y); }
  assert.ok(lowest > .3, `Fell through the stair: y=${lowest}`);
  assert.ok(Math.abs(p.body.start.y - .34) < .05 && p.body.end.z > -33.6, `Not in the passage: y=${p.body.start.y} z=${p.body.end.z}`);
  p.keys.clear(); p.yaw = -Math.PI / 2; p.keys.add('KeyW'); simulate(p, 5);   // east toward the hall
  assert.ok(p.body.end.x < -9.4 && p.body.end.x > -11, `The barred door did not stop the player: x=${p.body.end.x}`);
  const q = new Player(new PerspectiveCamera(), worldWithout('Sealed', 'Door_scriptorium', 'Door_west'));
  q.reset([-12, 0, -34]); simulate(q, .5);
  q.yaw = -Math.PI / 2; q.keys.add('KeyW'); simulate(q, 2);
  assert.ok(q.body.end.x > -7.5, `Unbarred door still blocks: x=${q.body.end.x}`);
});

test('once slammed, the scriptorium door shuts the court out', () => {
  const p = new Player(new PerspectiveCamera(), worldWithout('Sealed'));
  p.reset([-13.5, 7, -50.9]); simulate(p, .5);
  p.yaw = Math.PI / 2; p.keys.add('KeyW'); simulate(p, 2);
  assert.ok(p.body.end.x > -16.4, `Walked through the shut door: x=${p.body.end.x}`);
});

test('the ossuary chapel ships as an area, with its door, seal, page and the Tall One', async () => {
  const entry = (level.areas ?? []).find((a) => a.id === 'ossuary');
  assert.ok(entry, 'No ossuary area in level.json');
  const ids = level.interactables.map((i) => i.id);
  for (const id of ['ossuary_door', 'seal_ossuary', 'journal_2']) assert.ok(ids.includes(id), `Missing interactable ${id}`);
  const tall = (level.apparitions ?? []).find((a) => a.id === 'tall_one');
  assert.ok(tall && tall.spots.length >= 6, 'The Tall One has nowhere to stand');
  const [x0, x1, z0, z1] = tall.bounds;
  for (const [x, , z] of [...tall.spots, tall.final]) assert.ok(x >= x0 - .1 && x <= x1 && z >= z0 && z <= z1, `Spot outside the chapel: ${x},${z}`);
  assert.ok(level.whispers?.length >= 1, 'No whisper under the crypt grate');
});

test('the chapel door is shut until opened, then the nave and the crypt stair lie open', () => {
  const shut = new Player(new PerspectiveCamera(), worldWithout('Sealed'));
  shut.reset([13.5, 7, -50.9]); simulate(shut, .5);
  shut.yaw = -Math.PI / 2; shut.keys.add('KeyW'); simulate(shut, 2);
  assert.ok(shut.body.end.x < 16.4, `Walked through the closed chapel door: x=${shut.body.end.x}`);
  const open = worldWithout('Sealed', 'Door_ossuary');
  const p = new Player(new PerspectiveCamera(), open);
  p.reset([13.5, 7, -50.9]); simulate(p, .5);
  p.yaw = -Math.PI / 2; p.keys.add('KeyW'); simulate(p, 1.3);
  assert.ok(p.body.end.x > 17.2 && Math.abs(p.body.start.y - 7.34) < .1, `Not inside the chapel: x=${p.body.end.x} y=${p.body.start.y}`);
  const q = new Player(new PerspectiveCamera(), open);
  q.reset([19.5, 7, -47.6]); simulate(q, .5);
  q.yaw = -Math.PI / 2; q.keys.add('KeyW');                              // down the aisle and the crypt stair
  let lowest = Infinity;
  for (let i = 0; i < 4 * 120; i++) { q.update(1 / 120); lowest = Math.min(lowest, q.body.start.y); }
  assert.ok(lowest > 4.3, `Fell through the crypt stair: y=${lowest}`);
  assert.ok(q.body.end.x > 25.5 && Math.abs(q.body.start.y - 4.34) < .1, `Not at the stair's foot: x=${q.body.end.x} y=${q.body.start.y}`);
  const r = new Player(new PerspectiveCamera(), open);
  r.reset([26.5, 4, -45.2]); simulate(r, .5);
  r.yaw = Math.PI / 2; r.keys.add('KeyW'); simulate(r, 4);                // west along the north wing to the chest
  const seal = level.interactables.find((i) => i.id === 'seal_ossuary').at;
  assert.ok(Math.abs(r.body.start.y - 4.34) < .1 && Math.abs(seal[0] - r.body.end.x) < 2.2 && r.body.end.x > seal[0],
    `Stopped short of the second seal: x=${r.body.end.x} y=${r.body.start.y}`);
});

test('walking into the chapel along either side of the doorway stays on the nave floor', () => {
  const open = worldWithout('Sealed', 'Door_ossuary');
  for (const z of [-50.1, -50.9, -51.7]) {
    const p = new Player(new PerspectiveCamera(), open);
    p.reset([13.5, 7, z]); simulate(p, .5);
    p.yaw = -Math.PI / 2; p.keys.add('KeyW');
    let lowest = Infinity;
    for (let i = 0; i < 3 * 120; i++) { p.update(1 / 120); lowest = Math.min(lowest, p.body.start.y); }
    assert.ok(lowest > 7.2, `Dropped off the nave floor entering at z=${z}: y=${lowest}`);
  }
});
