import { fortressSurfaces } from "./surfaces";
import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Octree } from 'three/addons/math/Octree.js';
import { Player } from './player';
import { AtmosphereAudio, type Cue } from './audio';
import { clusterCandles, createGate, createShafts, interiorAmount } from './hall';
import { Game, type Interactable } from './game';
import { createTallOne, type ApparitionData } from './apparition';
import { installDebug } from './debug';
import { createVigil, type VigilLevel } from './vigil';
import { scenarios } from './dojo';
import { bindSettingsPanel, loadSettings, type Quality } from './settings';
import { MOON_DIRECTION, createEmbers, createEnvironment, createFires, createMist, createPost, createSky } from './atmosphere';

type Level = {
  spawn: number[]; end: number[]; torches: number[][]; units: string;
  candles?: number[][]; shafts?: number[][]; lectern?: number[]; interiors?: number[][];
  keepDoor?: number[]; well?: number[];
  interactables?: Interactable[];
  /** Streamed areas: furnishings drawn only while the camera is near their x/z bounds. */
  areas?: { id: string; file: string; bounds: number[] }[];
  apparitions?: ApparitionData[];
  chapelLight?: number[];
} & Omit<VigilLevel, 'torches' | 'areas'>;
// Wide enough that a room is drawn when seen through its open door from across the court.
const AREA_MARGIN = 20;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const canvas = $<HTMLCanvasElement>('#world');
const overlay = $('#overlay');
const enter = $<HTMLButtonElement>('#enter');
const title = $('#title');
const description = $('#description');
const status = $('#load-status');
const hud = $('#hud');
const prompt = $('#prompt');
const notice = $('#notice');
const stats = $('#stats');
const reader = $('#reader');
const sealsHud = $('#seals');
let renderer: THREE.WebGLRenderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch {
  status.textContent = 'WebGL could not start. Try a desktop browser with hardware acceleration enabled.';
  throw new Error('WebGL is unavailable');
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Post-processing renders several passes; count the whole frame for Stats.
renderer.info.autoReset = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#120b1c');
scene.fog = new THREE.FogExp2('#2a1d3b', .0068);
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, .08, 1500);
camera.position.set(18, 10, 67);
camera.lookAt(0, 24, -44);
const world = new Octree();
const player = new Player(camera, world);
// The title uses a separate camera, so starting play does not inherit its angle.
const preview = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .1, 1500);
preview.position.set(14, 8, 66);
preview.lookAt(-2, 24, -48);
// Dev-only framing for screenshots: ?cam=x,y,z,targetX,targetY,targetZ&shot hides the UI.
const params = new URLSearchParams(location.search);
if (import.meta.env.DEV && params.has('cam')) {
  const [x, y, z, tx, ty, tz] = params.get('cam')!.split(',').map(Number);
  preview.position.set(x, y, z); preview.lookAt(tx, ty, tz);
}
if (import.meta.env.DEV && params.has('shot')) document.body.classList.add('shot');

// Moonlight comes from behind the fortress; a faint violet fill keeps the facades legible.
const hemisphere = new THREE.HemisphereLight('#7a68a6', '#120d18', 1.15);
scene.add(hemisphere);
const moonlight = new THREE.DirectionalLight('#b6a6e6', 2.2);
// Lighting cheat: the visible moon sits behind the keep, but its light grazes the facades
// from the upper left so the black stone still shows relief.
moonlight.position.set(MOON_DIRECTION.x * 160, 120, 60);
moonlight.target.position.set(0, 0, 10);
moonlight.castShadow = true;
moonlight.shadow.mapSize.set(2048, 2048);
Object.assign(moonlight.shadow.camera, { left: -90, right: 90, top: 110, bottom: -110, near: 1, far: 340 });
moonlight.shadow.bias = -.0005;
// Generous normal bias: the dense, smooth terrain otherwise shows dotted shadow acne at grazing light.
moonlight.shadow.normalBias = .2;
scene.add(moonlight, moonlight.target);
// Moonlight scattering off the hall's walls, felt only once the player is inside.
const hallBounce = new THREE.PointLight('#7a68d4', 0, 26, 1.2);
// Moonlight spilling down between the inner court's tall walls (positioned from the well marker).
const courtSpill = new THREE.PointLight('#8270d8', 0, 42, 1.1);
scene.add(courtSpill);
// The chapel: a dim moon spill through its broken lancets, and the storm's flash through them.
const chapelMoon = new THREE.PointLight('#7f6fe0', 0, 30, 1);
const chapelFlash = new THREE.PointLight('#cbc0ff', 0, 26, 1.3);
scene.add(chapelMoon, chapelFlash);
// The second seal's own cold light on the chest and skulls around it; it goes out when the seal is taken.
const sealGlow = new THREE.PointLight('#5f7dff', 0, 4.5, 1.6);
scene.add(sealGlow);
let chapelBounds: number[] | undefined;
hallBounce.position.set(-4, 12, -38);
scene.add(hallBounce);
const frontFill = new THREE.DirectionalLight('#7b6cb4', .95);
frontFill.position.set(30, 55, 90);
scene.add(frontFill);

const sky = createSky();
scene.add(sky.mesh);
scene.environment = createEnvironment(renderer, sky.material);
scene.environmentIntensity = .45;
const updateMist = createMist(scene);
// Something vast calls from the abyss now and then; it is never seen.
const abyssVoices = [new THREE.Vector3(-420, 40, -250), new THREE.Vector3(-60, -40, 30), new THREE.Vector3(70, -45, 20)];
const post = createPost(renderer, scene, preview);
if (import.meta.env.DEV && params.has("nobloom")) post.bloom.enabled = false;
let fires: ReturnType<typeof createFires> | undefined;
let lastLightning = 0;
const LIGHT_POOL = 10;
let torchPositions: THREE.Vector3[] = [];
let torchStrength: number[] = [];
const torchOrder: number[] = [];
const torchDistance: number[] = [];
const lightFocus = new THREE.Vector3();
// Materials lit by candles from within, such as the rose window.
const flickering: THREE.MeshStandardMaterial[] = [];
let embers: ReturnType<typeof createEmbers> | undefined;

const audio = new AtmosphereAudio();
const lights: THREE.PointLight[] = [];
let level: Level;
let ready = false;
let started = false;
let completed = false;
let active = false;
let dragLook = false;
let dragging = false;
let highQuality = true;
let showStats = false;
let nearGate = false;
let gate: ReturnType<typeof createGate> | undefined;
let game: Game | undefined;
let tallOne: ReturnType<typeof createTallOne> | undefined;
let vigil: ReturnType<typeof createVigil> | undefined;
/** The debug-only training hall: the Vigil's rules with staged scenarios. */
let dojo: ReturnType<typeof createVigil> | undefined;
/** Every place the combat rules run; only the one you are near is awake. */
let zones: NonNullable<typeof vigil>[] = [];
let beforeDojo: { at: [number, number, number]; yaw: number } | undefined;
let deathless = false;
let dojoScenarios = scenarios(-120);
const fadeView = $('#fade'), harmView = $('#harm');
const riteView = $('#rite');
let riteReady = true;
let readingAt: THREE.Vector3 | undefined;
const areas: { root: THREE.Object3D; bounds: number[] }[] = [];
const colliderByName = new Map<string, THREE.Object3D>();
let shafts: ReturnType<typeof createShafts> | undefined;
let colliderRoot: THREE.Object3D | undefined;
let gateCollider: THREE.Object3D | undefined;
let gateBlocking = true;
let indoors = 0;
let noticeTimeout: ReturnType<typeof setTimeout>;
let stepDistance = 0;
let frames = 0;
let frameElapsed = 0;
let fps = 0;
let last = performance.now();
let accumulator = 0;
const fixedDt = 1 / 120;
const oldPosition = new THREE.Vector3();
const gatePosition = new THREE.Vector3();
const facing = new THREE.Vector3();
const toGate = new THREE.Vector3();

function notify(message: string) {
  notice.textContent = message; notice.hidden = false;
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(() => { notice.hidden = true; }, 4500);
}
function pause() {
  active = false;
  dragging = false;
  accumulator = 0;
  player.clearInput();
  hud.hidden = true;
  overlay.hidden = false;
  document.body.classList.remove('playing');
  if (!completed && started) {
    title.innerHTML = 'The fortress<br /><em>can wait.</em>';
    description.innerHTML = 'Your journey is paused.<br />Return when you are ready.';
    $('#enter-label').textContent = 'Continue the crossing';
  }
}
function begin(drag = false) {
  dragLook = drag;
  active = true; started = true;
  overlay.hidden = true; hud.hidden = false;
  document.body.classList.add('playing');
  $('#footer-note').textContent = 'REACH THE SEALED GATE';
  if (drag) notify('Click and drag to look around. WASD to move. Escape to pause.');
}
/** Rebuild collision; open doors (the gate once it opens) have their proxies left out. */
function rebuildWorld(gateBlocks = gateBlocking) {
  if (!colliderRoot) return;
  gateBlocking = gateBlocks;
  // A lifted proxy is detached while the octree is built, then put back for the next rebuild.
  const lifted = [!gateBlocks && gateCollider, ...(game?.liftedColliders() ?? []).map((n) => colliderByName.get(n))]
    .filter(Boolean) as THREE.Object3D[];
  lifted.forEach((o) => o.removeFromParent());
  world.clear();
  world.fromGraphNode(colliderRoot);
  lifted.forEach((o) => colliderRoot!.add(o));
}
/** Notes open in a reader panel; it closes with E, or when the player walks away. */
function openReader(heading: string, body: string) {
  $('#reader-title').textContent = heading;
  $('#reader-body').innerHTML = body.split('\n\n').map((p) => `<p>${p}</p>`).join('');
  notice.hidden = true;
  reader.hidden = false;
  readingAt = camera.position.clone();
}
function closeReader() { reader.hidden = true; readingAt = undefined; }
function showSeals(found: number, placed: number) {
  sealsHud.hidden = found === 0 && placed === 0;
  sealsHud.querySelectorAll('span').forEach((s, i) => { s.className = i < placed ? 'placed' : i < found ? 'found' : ''; });
}
function openGate() {
  if (!gate?.sealed) return;
  gate.open();
  audio.openGate(gatePosition);
  $('#footer-note').textContent = 'SEE WHAT WAITS WITHIN';
  notify('The seal breaks. Something on the other side has been waiting.');
}
function reset() {
  player.reset(level.spawn);
  gate?.close();
  closeReader();
  gateBlocking = true;
  game?.reset();
  tallOne?.reset();
  zones.forEach((z) => z.reset());
  if (level.interactables?.some((i) => i.id === 'seal_ossuary')) sealGlow.intensity = 5;
  rebuildWorld(true);
  completed = false;
  document.body.classList.remove('complete');
  stepDistance = 0;
  status.textContent = 'A short exploration · Headphones recommended';
}
function finish(placed: number) {
  completed = true;
  active = false;
  closeReader();
  title.innerHTML = placed >= 3 ? 'The keep<br /><em>opens.</em>' : 'The keep<br /><em>remembers.</em>';
  description.innerHTML = placed >= 3 ? 'Three seals, three hollows. Something on the other side has stopped breathing.<br />The journey ends here. For now.'
    : `${['', 'One seal', 'Two seals'][placed]} of three, pressed into the door. The others wait in the dark below.<br />The journey ends here. For now.`;
  $('#enter-label').textContent = 'Walk the path again';
  status.textContent = 'The approach · Exploration complete';
  document.body.classList.add('complete');
  document.exitPointerLock();
  pause();
}
enter.addEventListener('click', () => {
  if (!ready) return;
  settingsPanel.hidden = true; settingsToggle.setAttribute('aria-expanded', 'false');
  if (!started || completed) reset();
  // Pointer lock must be requested directly from the user's click gesture.
  if (!canvas.requestPointerLock) { begin(true); return; }
  try {
    const request = canvas.requestPointerLock();
    request?.catch(() => { if (!active) begin(true); });
  } catch { begin(true); }
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) {
    begin();
  } else if (!dragLook) pause();
});
document.addEventListener('pointerlockerror', () => { if (!active) begin(true); });
canvas.addEventListener('mousedown', (event) => {
  // In the Vigil the mouse fights: left the blade, right the light rite (drag-look keeps the left button).
  if (active && !(dragLook && event.button === 0) && zones.some((z) => z.press(event.button))) { event.preventDefault(); return; }
  if (active && dragLook && event.button === 0) { dragging = true; event.preventDefault(); }
});
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
document.addEventListener('mouseup', () => { dragging = false; });
document.addEventListener('mousemove', (event) => { if (active && (!dragLook || dragging)) player.look(event.movementX, event.movementY); });
document.addEventListener('keydown', (event) => {
  if (!active) return;
  if (event.code === 'Escape') { document.exitPointerLock(); pause(); return; }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  player.keys.add(event.code);
  if (event.code === 'Space' && !event.repeat) player.jump();
  if (event.code === 'KeyR') { reset(); notify('Returned to the passage.'); }
  if (debugKey?.(event.code)) return;
  if (event.code === 'KeyE' && !event.repeat) {
    if (!reader.hidden) closeReader();
    else if (nearGate) openGate();
    else game?.interact(camera);
  }
});
document.addEventListener('keyup', (event) => player.keys.delete(event.code));
window.addEventListener('blur', () => { player.clearInput(); if (active) { document.exitPointerLock(); pause(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && active) { document.exitPointerLock(); pause(); } });
// Sound is on by default and starts with the first click or key press anywhere.
const unlockAudio = () => { audio.unlock().catch(() => notify('Audio could not start in this browser.')); };
document.addEventListener('pointerdown', unlockAudio, { once: true });
document.addEventListener('keydown', unlockAudio, { once: true });
$('#sound').addEventListener('click', async () => {
  try {
    const on = await audio.toggle();
    $('#sound').textContent = on ? 'SOUND ON' : 'SOUND OFF';
    $('#sound').setAttribute('aria-pressed', String(on));
  } catch { notify('Audio could not start in this browser.'); }
});
// --- Debug mode (?debug): jump to places, fly, open the gate, call lightning -------
const debugKey = params.has('debug') ? installDebug({
  teleport(place) {
    const [x, z, y] = place.at;
    player.reset([x, y, z]);
    player.yaw = place.yaw;
    player.syncCamera();
    closeReader();
    // Paused or on the title screen: show the place behind the menu too.
    if (!active) { preview.position.copy(camera.position); preview.quaternion.copy(camera.quaternion); }
    notify(`Moved to ${place.name}.`);
  },
  toggleFly() { player.flying = !player.flying; notify(player.flying ? 'Fly mode: on. Space up, C down, Shift fast.' : 'Fly mode: off.'); return player.flying; },
  openGate() { if (gate?.sealed) { gate.open(true); gate.update(0); rebuildWorld(false); notify('The gate stands open.'); } },
  strike() { sky.strikeWithin(0); },
  status() {
    const p = player.body.start;   // feet, in the same terms as the places list
    const inDojo = !!dojo?.inside();
    const local = document.getElementById('debug-local');
    if (local && local.dataset.dojo !== String(inDojo)) {
      local.dataset.dojo = String(inDojo);
      local.innerHTML = inDojo ? `<strong>DOJO</strong>${dojoScenarios.map((sc, i) => `<div><kbd>${i + 1}</kbd>${sc.name}</div>`).join('')}
        <div><kbd>I</kbd>no death: <span id="debug-deathless">${deathless ? 'ON' : 'off'}</span></div><div><kbd>O</kbd>the rite, ready</div>` : '';
    }
    // In a combat zone: what each cultist is doing, and the Hollow.
    const zone = zones.find((z) => z.inside())?.state;
    const fight = zone ? `\n${zone.cultists.map((c) => `${c.id} ${c.mode} ${c.suspicion}`).join('\n')}\nhollow ${zone.hollow} · disturbed ${zone.disturbance}\nlight ${zone.light} · rite ${zone.rite}` : '';
    return `x ${p.x.toFixed(1)}  y ${(p.y - .34).toFixed(1)}  z ${p.z.toFixed(1)}\n${fps} FPS · ${renderer.info.render.calls} draws\nindoors ${indoors.toFixed(2)} · seals ${game?.seals ?? 0}${player.flying ? ' · flying' : ''}${fight}`;
  },
  local(code) {
    // T: to the dojo, and back to where you were.
    if (code === 'KeyT' && dojo) {
      if (dojo.inside() && beforeDojo) { player.reset(beforeDojo.at); player.yaw = beforeDojo.yaw; beforeDojo = undefined; notify('Back from the dojo.'); }
      else if (!dojo.inside()) {
        beforeDojo = { at: [player.body.start.x, player.body.start.y - .34, player.body.start.z], yaw: player.yaw };
        player.reset(dojo.spawn); player.yaw = 0;
      }
      player.syncCamera();
      return true;
    }
    if (!dojo?.inside()) return false;
    const digit = /^Digit(\d)$/.exec(code);
    const scenario = digit && dojoScenarios[Number(digit[1]) - 1];
    if (scenario) {
      dojo.stage(scenario.cultists, { restless: scenario.restless, hunting: scenario.hunting });
      player.reset(dojo.spawn); player.yaw = 0; player.syncCamera();
      notify(`${scenario.name}. ${scenario.brief}`);
      return true;
    }
    if (code === 'KeyI') {
      deathless = dojo.toggleDeathless();
      const label = document.getElementById('debug-deathless');
      if (label) label.textContent = deathless ? 'ON' : 'off';
      notify(deathless ? 'No death: on. What would kill you only flashes red.' : 'No death: off.');
      return true;
    }
    if (code === 'KeyO') { dojo.refillRite(); notify('The rite is ready.'); return true; }
    return digit !== null;   // the other digits would teleport away; in the dojo they do nothing
  },
}) : undefined;

// --- Settings ---------------------------------------------------------------
const settingsPanel = $('#settings');
const settingsToggle = $('#settings-toggle');
let appliedQuality: Quality | undefined;
function applyQuality(quality: Quality) {
  if (quality === appliedQuality) return;
  const first = appliedQuality === undefined;
  appliedQuality = quality;
  highQuality = quality !== 'low';
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 1.5 : quality === 'medium' ? 1 : .75));
  post.setPixelRatio(renderer.getPixelRatio());
  post.bloom.enabled = highQuality;
  const shadowsChanged = renderer.shadowMap.enabled !== highQuality;
  renderer.shadowMap.enabled = highQuality;
  moonlight.castShadow = highQuality;
  renderer.shadowMap.needsUpdate = true;
  // Toggling shadows changes shader code, so materials must recompile.
  if (!first && shadowsChanged) scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => { material.needsUpdate = true; });
    }
  });
}
const settings = loadSettings();
bindSettingsPanel(settingsPanel, settings, (s) => {
  audio.setVolumes(s);
  player.sensitivity = s.sensitivity;
  player.invertY = s.invertY;
  camera.fov = s.fov; camera.updateProjectionMatrix();
  applyQuality(s.quality);
});
function setSettingsOpen(open: boolean) {
  settingsPanel.hidden = !open;
  settingsToggle.setAttribute('aria-expanded', String(open));
  if (open) {
    if (active) { document.exitPointerLock(); pause(); }
    settingsPanel.querySelector<HTMLElement>('input, select, button')?.focus();
  } else settingsToggle.focus();
}
settingsToggle.addEventListener('click', () => setSettingsOpen(settingsPanel.hidden));
$('#settings-close').addEventListener('click', () => setSettingsOpen(false));
document.addEventListener('keydown', (event) => { if (event.code === 'Escape' && !settingsPanel.hidden) setSettingsOpen(false); });
$('#stats-toggle').addEventListener('click', () => {
  showStats = !showStats; stats.hidden = !showStats;
  $('#stats-toggle').setAttribute('aria-pressed', String(showStats));
});
window.addEventListener('resize', () => {
  camera.aspect = preview.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix(); preview.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  post.setSize(innerWidth, innerHeight);
});

async function load() {
  const loader = new GLTFLoader();
  // The displaced terrain is Draco-compressed; the decoder ships in public/draco.
  const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
  loader.setDRACOLoader(draco);
  try {
    const [visual, terrain, doors, colliders, response] = await Promise.all([
      loader.loadAsync(`${import.meta.env.BASE_URL}models/fortress.glb`),
      loader.loadAsync(`${import.meta.env.BASE_URL}models/terrain.glb`),
      loader.loadAsync(`${import.meta.env.BASE_URL}models/doors.glb`),
      loader.loadAsync(`${import.meta.env.BASE_URL}models/collision.glb`),
      fetch(`${import.meta.env.BASE_URL}models/level.json`),
    ]);
    if (!response.ok) throw new Error('Level metadata could not be loaded.');
    level = await response.json() as Level;
    if (!Array.isArray(level.spawn) || !Array.isArray(level.end)) throw new Error('Invalid level markers.');
    const surface = fortressSurfaces(renderer.capabilities.getMaxAnisotropy());
    visual.scene.add(terrain.scene);
    draco.dispose();
    visual.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) surface(object);
      if (object instanceof THREE.Mesh && !Array.isArray(object.material) && object.material.userData.flicker) flickering.push(object.material);
      if (object instanceof THREE.Mesh) { object.castShadow = !object.userData.noShadow; object.receiveShadow = true; }
    });
    scene.add(visual.scene);
    gate = createGate(doors.scene, surface);
    scene.add(gate.group);
    colliders.scene.updateMatrixWorld(true);
    colliderRoot = colliders.scene;
    colliderRoot.traverse((object) => {
      if (object.name.includes('Sealed')) gateCollider = object;
      // Export copies get a numeric suffix (Blender's .001, its dot dropped by the loader).
      colliderByName.set(object.name.replace(/\d+$/, ''), object);
    });
    // Everything else the player can use: doors, notes, seals, the tome and the keep.
    game = new Game(level.interactables ?? [], doors.scene, surface, {
      notify,
      read: openReader,
      sound: (name, position) => audio.cue(name, position),
      collision: () => rebuildWorld(),
      footer: (text) => { $('#footer-note').textContent = text; },
      seals: showSeals,
      finish,
      used: (id) => { if (id === 'seal_ossuary') { tallOne?.arm(); sealGlow.intensity = 0; } },
    });
    scene.add(game.group);
    const haunt = level.apparitions?.find((a) => a.id === 'tall_one');
    if (haunt) {
      const ray = new THREE.Ray(), toward = new THREE.Vector3();
      tallOne = createTallOne(haunt, (name, at) => audio.cue(name, at), (from, to) => {
        ray.set(from, toward.subVectors(to, from).normalize());
        const hit = world.rayIntersect(ray);
        return !hit || hit.distance > from.distanceTo(to) - .4;
      });
      scene.add(tallOne.group);
      chapelBounds = haunt.bounds;
    }
    // The Vigil, the combat test slice under the keep.
    const combat = {
      cue: (name: Cue, at?: THREE.Vector3, rate?: number) => audio.cue(name, at, rate),
      step: (at: THREE.Vector3) => audio.stepAt(at),
      presence: (at: THREE.Vector3, amount: number) => audio.presence(at, amount),
      sleeper: (at: THREE.Vector3, level: number) => audio.sleeper(at, level),
      notify,
      flame: (index: number, scale: number) => fires?.setScale(index, scale),
      rite: (charge: number, shown: boolean) => {
        riteView.hidden = !shown;
        if (!shown) return;
        riteView.style.setProperty('--charge', charge.toFixed(3));
        const ready = charge >= 1;
        if (riteReady && !ready) { riteView.classList.remove('spent'); void riteView.offsetWidth; riteView.classList.add('spent'); }
        riteView.classList.toggle('ready', ready);
        riteReady = ready;
      },
    };
    // The Vigil, the cult's hall under the keep, reached down the stair from the undercroft.
    vigil = createVigil(level, world, player, camera, combat);
    // The dojo, a training hall far below it (debug mode only); it shares the Vigil's fill light.
    dojo = createVigil(level, world, player, camera, combat, {
      area: 'dojo', spawn: level.dojoSpawn, hollow: level.dojoHollow, fill: vigil?.fill,
      intro: 'The dojo. 1 to 7: scenarios. I: no death. O: the rite, ready. T: back to where you were.',
      wake: 'You wake in the niche. The scenario starts over.',
    });
    zones = [vigil, dojo].filter((z) => !!z);
    if (dojo) dojoScenarios = scenarios(dojo.spawn[1]);
    if (zones.length) {
      zones.forEach((z) => scene.add(z.group));
      scene.add(zones[0].fill, camera);
      loader.loadAsync(`${import.meta.env.BASE_URL}models/cultist.glb`).then((model) => zones.forEach((z) => z.dress(model)))
        .catch((error) => console.error('cultist.glb', error));
    }
    if (level.chapelLight) {
      chapelFlash.position.fromArray(level.chapelLight);
      // The moon spill hangs over the middle of the nave, so the whole floor reads in cold light.
      chapelMoon.position.fromArray(level.chapelLight).add(new THREE.Vector3(-3.5, -4, 0));
    }
    const coldSeal = level.interactables?.find((i) => i.id === 'seal_ossuary');
    if (coldSeal) { sealGlow.position.fromArray(coldSeal.at).x += .35; sealGlow.intensity = 5; }
    rebuildWorld(true);
    gatePosition.fromArray(level.end);
    if (level.well) {
      courtSpill.position.fromArray(level.well).setY(level.well[1] + 26);
      courtSpill.intensity = 140;
    }
    // Dev framing: ?open starts with the gate open.
    if (import.meta.env.DEV && params.has('open')) { gate.open(true); gate.update(0); rebuildWorld(false); }
    player.reset(level.spawn);
    const firePositions = level.torches.map((p) => new THREE.Vector3().fromArray(p));
    const candlePositions = (level.candles ?? []).map((p) => new THREE.Vector3().fromArray(p));
    // Torches are full-strength light sources; candle clusters are dimmer, shorter-range ones.
    const candleClusters = clusterCandles(candlePositions);
    torchPositions = [...firePositions, ...candleClusters.map((c) => c.center)];
    torchStrength = [...firePositions.map(() => 1), ...candleClusters.map((c) => Math.min(.25 + c.count * .08, .7))];
    shafts = createShafts((level.shafts ?? []).map((p) => new THREE.Vector3().fromArray(p)));
    scene.add(shafts.group);
    // A small pool of real lights follows the torches nearest the camera; every flame still glows.
    // Each point light costs every lit pixel, so a fixed pool keeps the shaders cheap.
    for (let i = 0; i < LIGHT_POOL; i++) {
      const light = new THREE.PointLight('#ff8a35', 0, 13, 1.6);
      lights.push(light); scene.add(light);
    }
    // Nothing that casts shadows moves, so the shadow map is drawn once.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    fires = createFires([...firePositions, ...candlePositions], [...firePositions.map(() => 1), ...candlePositions.map(() => .2)]);
    audio.setTorches(firePositions);
    embers = createEmbers(firePositions);
    scene.add(fires.mesh, embers.points);
    ready = true;
    void loadAreas(loader, surface);
    enter.disabled = false;
    $('#enter-label').textContent = 'Enter the fortress';
    status.textContent = 'A short exploration · Headphones recommended';
    $('#footer-note').textContent = 'AN ATMOSPHERIC EXPLORATION';
  } catch (error) {
    console.error(error);
    status.textContent = 'The world could not load. Run npm run scene:generate, then refresh.';
    $('#enter-label').textContent = 'World unavailable';
  }
}

/** Streamed areas load once the world is up; each is drawn only near its bounds. */
async function loadAreas(loader: GLTFLoader, surface: (mesh: THREE.Mesh) => void) {
  for (const entry of level.areas ?? []) {
    try {
      const { scene: root } = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${entry.file}`);
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        surface(object);
        // Interiors sit under roofs: they need no moon shadows, so the static shadow map stays valid.
        object.castShadow = false; object.receiveShadow = true;
      });
      scene.add(root);
      // Compile its shaders now, not on the first frame it comes into view.
      await renderer.compileAsync(root, camera, scene);
      root.visible = false;
      areas.push({ root, bounds: entry.bounds });
    } catch (error) { console.error(`Area ${entry.id} could not load`, error); }
  }
}

function assignTorchLights(view: THREE.Camera, time: number) {
  if (!torchPositions.length) return;
  // Rank by distance to a point ahead of the camera: torches in front are the ones whose
  // pools and wet-stone reflections are actually visible.
  // Indoors the focus moves close, so facing a wall never ranks lights behind it.
  view.getWorldDirection(lightFocus).multiplyScalar(18 - indoors * 14).add(view.position);
  torchPositions.forEach((p, i) => { torchOrder[i] = i; torchDistance[i] = p.distanceToSquared(lightFocus); });
  torchOrder.length = torchPositions.length;
  torchOrder.sort((a, b) => torchDistance[a] - torchDistance[b]);
  // Lights fade out before they are reassigned, so the pool never pops.
  const edge = Math.sqrt(torchDistance[torchOrder[Math.min(LIGHT_POOL, torchOrder.length - 1)]] ?? 1e9);
  lights.forEach((light, slot) => {
    const index = torchOrder[slot];
    if (index === undefined) { light.intensity = 0; return; }
    // After the tome is read or a seal taken, the candles gutter for a few seconds, then slowly recover.
    const since = time - (game?.gutterAt ?? -99);
    const gutter = since < 6 ? .25 + .75 * THREE.MathUtils.smoothstep(since, 1.5, 6) : 1;
    const strength = (torchStrength[index] ?? 1) * ((torchStrength[index] ?? 1) < 1 ? gutter : 1);
    // Candle clusters light from above their flames, so nothing right beside them gets a hot spot.
    // Below the court (the crypt, the undercroft) ceilings are low: keep candle light near the flames.
    const low = strength < 1 && torchPositions[index].y < 6;
    light.position.copy(torchPositions[index]).y += strength >= 1 ? .5 : low ? 0 : 1.1;
    light.distance = 13 * Math.sqrt(strength);
    const fade = THREE.MathUtils.clamp((edge - Math.sqrt(torchDistance[index])) / 5, 0, 1);
    // Braziers roar; candle clusters only waver, so nearby walls do not pulse.
    const flicker = strength >= 1 ? Math.sin(time * 3.1 + index * 7) * 2.4 + Math.sin(time * 6.7 + index) * 1.1 + Math.sin(time * 1.3 + index * 2) * 1.2 : Math.sin(time * 2.1 + index * 3) * .9 + Math.sin(time * 4.7 + index) * .5;
    light.intensity = (30 + flicker) * fade * strength * (low ? .6 : 1) * zones.reduce((scale, z) => scale * z.lightScale(torchPositions[index]), 1);
  });
}

let lastFrame = 0;
function animate(now: number) {
  requestAnimationFrame(animate);
  // Cap at 60 FPS while playing (120 Hz displays would otherwise double the GPU work),
  // and 30 FPS behind the title and pause screens.
  const interval = active ? 1000 / 60 : 1000 / 30;
  if (now - lastFrame < interval - 2) return;
  lastFrame = now;
  const dt = Math.min((now - last) / 1000, .1);
  last = now;
  const time = now / 1000;
  const skyFlash = sky.update(time);
  // Dev-only ?calm turns lightning off, for steady measurements.
  const lightning = import.meta.env.DEV && params.has('calm') ? 0 : skyFlash;
  if (lightning > 0 && lastLightning === 0) audio.thunder();
  lastLightning = lightning;
  // The chapel: storms come often while you stand in it, and once armed, one comes as you face the door.
  if (tallOne && active) {
    if (tallOne.finalInView(camera)) sky.strikeWithin(.3);
    else if (tallOne.watching(camera)) sky.strikeWithin(9);
  }
  tallOne?.update(lightning, started ? camera : preview);
  const near = chapelBounds ? (() => {
    // Fades in as you approach, so the nave is already lit when seen through its open door. Point lights
    // shine through walls, so beyond ~22 m it is off (the court gets at most a faint violet wash), and
    // it stays off below the nave floor: the crypt keeps its own dark.
    const p = (started ? camera : preview).position, [x0, x1, z0, z1] = chapelBounds;
    const d = Math.hypot(p.x - (x0 + x1) / 2, p.z - (z0 + z1) / 2);
    const below = p.y < 6.5 && p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1;
    return below ? 0 : THREE.MathUtils.clamp((22 - d) / 6, 0, 1);
  })() : 0;
  chapelMoon.intensity = 75 * near;
  chapelFlash.intensity = lightning * 240 * near;
  // Indoors the sky light fades: the hall is lit by fire, candles and the moonlit windows.
  const viewNow = started ? camera : preview;
  indoors = THREE.MathUtils.lerp(indoors, interiorAmount(level?.interiors, viewNow.position), Math.min(dt * 3, 1));
  hemisphere.intensity = (1.15 + lightning * 1.6) * (1 - indoors * .55);
  frontFill.intensity = (.95 + lightning * 1.2) * (1 - indoors * .75);
  moonlight.intensity = 2.2 * (1 - indoors * .6);
  scene.environmentIntensity = .45 * (1 - indoors * .7);
  hallBounce.intensity = 55 * indoors * (1 + lightning * .8);
  audio.setInterior(indoors);
  gate?.update(dt);
  if (gate && gateBlocking && gate.passable) rebuildWorld(false);
  const viewing = started ? camera : preview;
  for (const area of areas) {
    const [x0, x1, z0, z1, y0, y1] = area.bounds, p = viewing.position;
    // An optional height range keeps a room under the court from drawing while you stand above it.
    area.root.visible = p.x > x0 - AREA_MARGIN && p.x < x1 + AREA_MARGIN && p.z > z0 - AREA_MARGIN && p.z < z1 + AREA_MARGIN
      && (y0 === undefined || (p.y > y0 - 2 && p.y < y1 + 2));
  }
  zones.forEach((z) => z.update(dt, time, active && ready, (v) => { fadeView.style.opacity = String(v); }, (v) => { harmView.style.opacity = String(v); }));
  shafts?.update(time);
  updateMist(time);
  fires?.update(time);
  flickering.forEach((m) => { m.emissiveIntensity = m.userData.flicker * (.9 + .06 * Math.sin(time * 3.1) + .04 * Math.sin(time * 7.7)); });
  embers?.update(time, renderer.getPixelRatio());
  assignTorchLights(started ? camera : preview, time);
  if (active && ready) {
    accumulator += dt;
    oldPosition.copy(player.body.end);
    while (accumulator >= fixedDt) { if (!zones.some((z) => z.frozen)) player.update(fixedDt); accumulator -= fixedDt; }
    // Fallen into the chasm (the dojo, far under the keep, is solid floor, not a fall).
    if (player.body.start.y < -30 && !player.flying && !dojo?.inside()) { reset(); notify('The chasm returned you to the passage.'); }
    const walked = Math.hypot(player.body.end.x - oldPosition.x, player.body.end.z - oldPosition.z);
    if (player.grounded) {
      stepDistance += walked;
      if (stepDistance > 1.6) { audio.footstep(); zones.forEach((z) => z.footstep()); stepDistance = 0; }   // a shorter, wary stride
    }
    camera.getWorldDirection(facing);
    toGate.copy(gatePosition).sub(camera.position);
    nearGate = !!gate?.sealed && toGate.length() < 4.4 && toGate.normalize().dot(facing) > .6;
    game?.update(dt, time, camera);
    if (readingAt && readingAt.distanceTo(camera.position) > 2.5) closeReader();
    const promptText = nearGate ? 'Break the seal' : reader.hidden ? game?.prompt(camera) : undefined;
    prompt.hidden = !promptText;
    if (promptText && prompt.dataset.text !== promptText) { prompt.dataset.text = promptText; prompt.innerHTML = `<kbd>E</kbd> ${promptText}`; }
    const z = player.body.end.z;
    const { x } = player.body.end, feet = player.body.start.y;
    $('#location-name').textContent = feet < -30 ? 'The dojo' : (x < -12.6 && x > -15.4 && z < -35.6 && feet < 1 && feet > -16) || (feet < -10 && x < -2 && z > -62.5 && z < -59.5) ? 'The descent'
      : feet < -8 ? 'The vigil' : z > 85 ? 'The forgotten passage' : z > 69 ? 'The outer gatehouse' : z > 6 ? 'The crossing' : z > -14 ? 'The silent forecourt' : z > -24 ? (gate?.sealed ? 'The sealed gate' : 'The open gate')
      : player.body.end.x < -16.8 && player.body.start.y > 6 ? 'The scriptorium'
      : player.body.end.x > 18.4 && player.body.end.x < 28 && z < -43.9 && player.body.start.y < 6.5 ? 'The crypt'
      : player.body.end.x > 16.8 && player.body.end.x < 28 && player.body.start.y > 6 ? 'The ossuary chapel'
      : player.body.end.x < -9.4 && z < -32 && feet < 5 ? 'The undercroft'
      : player.body.start.y > 5.5 && z < -44.6 ? 'The inner court' : player.body.end.x > 9.4 ? 'The hidden stair' : 'The hall of arrival';
  }
  const view = started ? camera : preview;
  // Wind is strongest out on the open bridge, muffled inside the passage.
  const z = view.position.z;
  audio.update(view, (z > 86 ? .1 : z > 6 ? 1 : .6) * (1 - indoors));
  audio.maybeMoan(abyssVoices);
  renderer.info.reset();
  sky.mesh.position.copy(view.position);
  post.render(view, time);
  frames++; frameElapsed += dt;
  if (frameElapsed > .6) {
    fps = Math.round(frames / frameElapsed); frames = 0; frameElapsed = 0;
    if (showStats) stats.textContent = `${fps} FPS\n${renderer.info.render.calls} draw calls\n${renderer.info.render.triangles.toLocaleString()} triangles\n${appliedQuality} quality\n${camera.position.toArray().map(n => n.toFixed(1)).join(' / ')}`;
  }
}
void load();
requestAnimationFrame(animate);

// Read-only diagnostics for QA. Gameplay still uses real keyboard and mouse input.
Object.defineProperty(window, '__fortress', { get: () => ({
  ready, active, started, completed, nearGate, fps, gateOpen: !gate?.sealed, indoors, game: game?.state,
  areas: areas.map((a) => a.root.visible), vigil: vigil?.state, dojo: dojo?.state, tallOne: tallOne && { visible: tallOne.group.visible, armed: tallOne.armed, at: tallOne.group.position.toArray().map((n) => +n.toFixed(1)) },
  player: { position: player.body.end.toArray(), grounded: player.grounded },
  draws: renderer.info.render.calls, triangles: renderer.info.render.triangles,
}) });

// Dev-only GPU benchmark: renders frames back-to-back, waiting for the GPU each time.
if (import.meta.env.DEV) Object.assign(window, { __vigil: () => vigil, __dojo: () => dojo, __teleport: (x: number, z: number, y = 0, yaw?: number) => { player.reset([x, y, z]); if (yaw !== undefined) player.yaw = yaw; }, __bench: (frames = 60, part = 'all') => {
  const gl = renderer.getContext();
  const view = started ? camera : preview;
  const saved = { bloom: post.bloom.enabled, shadows: renderer.shadowMap.enabled };
  if (part === 'nobloom') post.bloom.enabled = false;
  if (part === 'noshadow') renderer.shadowMap.enabled = false;
  const hidden: THREE.Object3D[] = [];
  if (part === 'nosky') hidden.push(sky.mesh);
  if (part === 'nomist') scene.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry instanceof THREE.PlaneGeometry && o.rotation.x !== 0) hidden.push(o); });
  if (part === 'nolights') hidden.push(...lights);
  if (part === 'nofx') { if (fires) hidden.push(fires.mesh); if (embers) hidden.push(embers.points); }
  hidden.forEach((o) => { o.visible = false; });
  post.render(view, 1); gl.finish();
  const start = performance.now();
  for (let i = 0; i < frames; i++) { sky.mesh.position.copy(view.position); post.render(view, i / 60); }
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  const ms = (performance.now() - start) / frames;
  post.bloom.enabled = saved.bloom; renderer.shadowMap.enabled = saved.shadows;
  hidden.forEach((o) => { o.visible = true; });
  return Math.round(ms * 100) / 100;
} });
