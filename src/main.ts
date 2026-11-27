import { fortressSurfaces } from "./surfaces";
import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Octree } from 'three/addons/math/Octree.js';
import { Player } from './player';
import { AtmosphereAudio } from './audio';
import { clusterCandles, createGate, createShafts, interiorAmount } from './hall';
import { bindSettingsPanel, loadSettings, type Quality } from './settings';
import { MOON_DIRECTION, createEmbers, createEnvironment, createFires, createMist, createPost, createSky } from './atmosphere';

type Level = {
  spawn: number[]; end: number[]; torches: number[][]; units: string;
  candles?: number[][]; shafts?: number[][]; lectern?: number[]; interiors?: number[][];
  keepDoor?: number[]; well?: number[];
};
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
let nearLectern = false;
let gate: ReturnType<typeof createGate> | undefined;
let tomeRead = false;
let tomeReadAt = -1;
let nearKeepDoor = false;
const keepDoorPosition = new THREE.Vector3();
let shafts: ReturnType<typeof createShafts> | undefined;
let colliderRoot: THREE.Object3D | undefined;
let gateCollider: THREE.Object3D | undefined;
let gateBlocking = true;
let indoors = 0;
const lecternPosition = new THREE.Vector3();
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
/** Rebuild collision; once the gate opens its proxy is left out so the player can walk through. */
function rebuildWorld(gateBlocks: boolean) {
  if (!colliderRoot) return;
  gateBlocking = gateBlocks;
  // A lifted proxy is detached while the octree is built, then put back for the next rebuild.
  const lifted = [!gateBlocks && gateCollider].filter(Boolean) as THREE.Object3D[];
  lifted.forEach((o) => o.removeFromParent());
  world.clear();
  world.fromGraphNode(colliderRoot);
  lifted.forEach((o) => colliderRoot!.add(o));
}
/** The tome reads you back: the candles gutter, and the hall seems to notice you. */
function readTome() {
  if (tomeRead) return;
  tomeRead = true;
  tomeReadAt = performance.now() / 1000;
  audio.seal();
  notify('The words crawl across the page, and the candles bow. It knows your name now.');
  $('#footer-note').textContent = 'FIND THE WAY INTO THE KEEP';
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
  tomeRead = false;
  tomeReadAt = -1;
  if (!gateBlocking) rebuildWorld(true);
  completed = false;
  document.body.classList.remove('complete');
  stepDistance = 0;
  status.textContent = 'A short exploration · Headphones recommended';
}
function finish() {
  completed = true;
  active = false;
  audio.seal();
  title.innerHTML = 'The keep<br /><em>does not open.</em>';
  description.innerHTML = 'It is barred from within, and something on the other side shifts its weight.<br />The journey ends here. For now.';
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
canvas.addEventListener('mousedown', (event) => { if (active && dragLook && event.button === 0) { dragging = true; event.preventDefault(); } });
document.addEventListener('mouseup', () => { dragging = false; });
document.addEventListener('mousemove', (event) => { if (active && (!dragLook || dragging)) player.look(event.movementX, event.movementY); });
document.addEventListener('keydown', (event) => {
  if (!active) return;
  if (event.code === 'Escape') { document.exitPointerLock(); pause(); return; }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  player.keys.add(event.code);
  if (event.code === 'Space' && !event.repeat) player.jump();
  if (event.code === 'KeyR') { reset(); notify('Returned to the passage.'); }
  if (event.code === 'KeyE' && nearGate) openGate();
  else if (event.code === 'KeyE' && nearLectern) readTome();
  else if (event.code === 'KeyE' && nearKeepDoor) finish();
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
    });
    rebuildWorld(true);
    gatePosition.fromArray(level.end);
    if (level.lectern) lecternPosition.fromArray(level.lectern);
    if (level.keepDoor) keepDoorPosition.fromArray(level.keepDoor);
    if (level.well) {
      audio.setWell(new THREE.Vector3().fromArray(level.well));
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
    // After the tome is read, the candles gutter for a few seconds, then slowly recover.
    const since = tomeReadAt < 0 ? 99 : time - tomeReadAt;
    const gutter = since < 6 ? .25 + .75 * THREE.MathUtils.smoothstep(since, 1.5, 6) : 1;
    const strength = (torchStrength[index] ?? 1) * ((torchStrength[index] ?? 1) < 1 ? gutter : 1);
    // Candle clusters light from above their flames, so nothing right beside them gets a hot spot.
    light.position.copy(torchPositions[index]).y += strength >= 1 ? .5 : 1.1;
    light.distance = 13 * Math.sqrt(strength);
    const fade = THREE.MathUtils.clamp((edge - Math.sqrt(torchDistance[index])) / 5, 0, 1);
    // Braziers roar; candle clusters only waver, so nearby walls do not pulse.
    const flicker = strength >= 1 ? Math.sin(time * 3.1 + index * 7) * 2.4 + Math.sin(time * 6.7 + index) * 1.1 + Math.sin(time * 1.3 + index * 2) * 1.2 : Math.sin(time * 2.1 + index * 3) * .9 + Math.sin(time * 4.7 + index) * .5;
    light.intensity = (30 + flicker) * fade * strength;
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
  shafts?.update(time);
  updateMist(time);
  fires?.update(time);
  flickering.forEach((m) => { m.emissiveIntensity = m.userData.flicker * (.9 + .06 * Math.sin(time * 3.1) + .04 * Math.sin(time * 7.7)); });
  embers?.update(time, renderer.getPixelRatio());
  assignTorchLights(started ? camera : preview, time);
  if (active && ready) {
    accumulator += dt;
    oldPosition.copy(player.body.end);
    while (accumulator >= fixedDt) { player.update(fixedDt); accumulator -= fixedDt; }
    if (player.body.start.y < -30) { reset(); notify('The chasm returned you to the passage.'); }
    const walked = Math.hypot(player.body.end.x - oldPosition.x, player.body.end.z - oldPosition.z);
    if (player.grounded) {
      stepDistance += walked;
      if (stepDistance > 2) { audio.footstep(); stepDistance = 0; }
    }
    camera.getWorldDirection(facing);
    toGate.copy(gatePosition).sub(camera.position);
    nearGate = !!gate?.sealed && toGate.length() < 4.4 && toGate.normalize().dot(facing) > .6;
    // The tome sits below eye level, so judge reach and facing in the horizontal plane only.
    toGate.copy(lecternPosition).sub(camera.position).setY(0);
    const reach = toGate.length();
    facing.setY(0).normalize();
    nearLectern = !!level.lectern && !gate?.sealed && !tomeRead && reach < 2.6 && (reach < .8 || toGate.normalize().dot(facing) > .5);
    toGate.copy(keepDoorPosition).sub(camera.position).setY(0);
    const doorReach = toGate.length();
    nearKeepDoor = !!level.keepDoor && doorReach < 4.2 && toGate.normalize().dot(facing) > .6;
    prompt.hidden = !nearGate && !nearLectern && !nearKeepDoor;
    const promptText = nearGate ? 'Break the seal' : nearLectern ? 'Read the tome' : 'Try the door';
    if (prompt.dataset.text !== promptText) { prompt.dataset.text = promptText; prompt.innerHTML = `<kbd>E</kbd> ${promptText}`; }
    const z = player.body.end.z;
    $('#location-name').textContent = z > 85 ? 'The forgotten passage' : z > 69 ? 'The outer gatehouse' : z > 6 ? 'The crossing' : z > -14 ? 'The silent forecourt' : z > -24 ? (gate?.sealed ? 'The sealed gate' : 'The open gate')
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
  ready, active, started, completed, nearGate, nearLectern, nearKeepDoor, tomeRead, fps, gateOpen: !gate?.sealed, indoors,
  player: { position: player.body.end.toArray(), grounded: player.grounded },
  draws: renderer.info.render.calls, triangles: renderer.info.render.triangles,
}) });

// Dev-only GPU benchmark: renders frames back-to-back, waiting for the GPU each time.
if (import.meta.env.DEV) Object.assign(window, { __teleport: (x: number, z: number, y = 0) => { player.reset([x, y, z]); }, __bench: (frames = 60, part = 'all') => {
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
