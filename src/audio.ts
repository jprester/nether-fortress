import type { Camera, Vector3 } from 'three';
import { Vector3 as V3 } from 'three';

/**
 * Generated soundscape (Stable Audio 3, files in public/audio): wind, spatial torch fire,
 * footsteps, distant moans, thunder and a very quiet dark-ambient bed.
 */
const FILES = ['wind', 'torch', 'music', 'steps', 'seal', 'moan-1', 'moan-2', 'thunder-1', 'thunder-2', 'door', 'hall',
  'slam', 'bar', 'relic', 'page', 'exhale', 'bones', 'bell', 'blade', 'struggle', 'rite', 'hit', 'wake', 'hollow',
  'hollow-draw-1', 'hollow-draw-2', 'hollow-rise', 'hollow-sleep'] as const;
// Levels for one-shots cued by the game: a heavy slam, the bar, the seal's hum, a page.
const CUE_LEVEL: Partial<Record<Sound, number>> = { slam: 1, bar: .85, relic: .9, page: .7, seal: .9, door: .55, exhale: 1, bones: .9,
  bell: .8, blade: .45, struggle: .8, rite: .9, hit: 1, wake: .9,
  // The Hollow is heard more than seen, but never loudly.
  'hollow-draw-1': .5, 'hollow-draw-2': .5, 'hollow-rise': .65 };
type Sound = typeof FILES[number];
export type Cue = 'slam' | 'bar' | 'relic' | 'page' | 'seal' | 'door' | 'exhale' | 'bones' | 'bell' | 'blade' | 'struggle' | 'rite' | 'hit' | 'wake'
  | 'hollow-draw-1' | 'hollow-draw-2' | 'hollow-rise';
const STEP_SLOT = .6, STEP_COUNT = 10;

export class AtmosphereAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private reverb?: ConvolverNode;
  private windGain?: GainNode;
  private hallGain?: GainNode;
  private stepsEcho?: GainNode;
  private interior = 0;
  // Mix buses: music, ambience (wind, fire, thunder, moans, seal) and footsteps.
  private musicBus?: GainNode;
  private ambienceBus?: GainNode;
  private stepsBus?: GainNode;
  private volumes = { master: .9, music: .6, ambience: .8, footsteps: .5 };
  private buffers = new Map<Sound, AudioBuffer>();
  private loading?: Promise<void>;
  private torches: Vector3[] = [];
  private torchesStarted = false;
  private nextMoan = 0;
  private lastStep = -1;
  private readonly forward = new V3();
  enabled = true;

  /** Torch positions get one looping, spatialized fire source each once sound is on. */
  setTorches(positions: Vector3[]) { this.torches = positions; this.startTorches(); }

  /** Browsers only allow audio after a user gesture, so sound (on by default) starts on the first one. */
  async unlock() {
    if (!this.context) this.init();
    await this.context!.resume();
    this.master!.gain.setTargetAtTime(this.enabled ? this.volumes.master : 0, this.context!.currentTime, .6);
  }

  /** Settings volumes, 0..1. The defaults reproduce the original mix. */
  setVolumes(volumes: { master: number; music: number; ambience: number; footsteps: number }) {
    this.volumes = { ...volumes };
    const ctx = this.context;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.master!.gain.setTargetAtTime(this.enabled ? volumes.master : 0, t, .1);
    this.musicBus!.gain.setTargetAtTime(volumes.music / .6, t, .1);
    this.ambienceBus!.gain.setTargetAtTime(volumes.ambience / .8, t, .1);
    this.stepsBus!.gain.setTargetAtTime(volumes.footsteps / .5, t, .1);
  }

  async toggle() {
    this.enabled = !this.enabled;
    await this.unlock();
    if (this.enabled) await this.loading;
    return this.enabled;
  }

  private init() {
    const ctx = this.context = new AudioContext();
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.ambienceBus = ctx.createGain(); this.stepsBus = ctx.createGain();
    for (const bus of [this.musicBus, this.ambienceBus, this.stepsBus]) bus.connect(this.master);
    this.setVolumes(this.volumes);
    // A long dark hall impulse for moans and thunder echoing around the chasm.
    this.reverb = ctx.createConvolver();
    const length = ctx.sampleRate * 4.5;
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3.2);
    }
    this.reverb.buffer = impulse;
    const wet = ctx.createGain(); wet.gain.value = .45;
    this.reverb.connect(wet).connect(this.ambienceBus);
    // Indoors, footsteps also ring through the long reverb.
    this.stepsEcho = ctx.createGain(); this.stepsEcho.gain.value = 0;
    this.stepsBus.connect(this.stepsEcho).connect(this.reverb);
    this.loading = Promise.all(FILES.map(async (name) => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}audio/${name}.mp3`);
        this.buffers.set(name, await ctx.decodeAudioData(await response.arrayBuffer()));
      } catch (error) { console.warn(`Sound ${name} unavailable`, error); }
    })).then(() => this.startBeds());
  }

  private loopSource(name: Sound, gain: number, destination: AudioNode, offset = 0) {
    const ctx = this.context!, buffer = this.buffers.get(name);
    if (!buffer) return undefined;
    const source = ctx.createBufferSource();
    source.buffer = buffer; source.loop = true;
    // Skip MP3 encoder padding at both ends; the files are crossfaded so the seam is silent.
    source.loopStart = .06; source.loopEnd = buffer.duration - .06;
    const level = ctx.createGain(); level.gain.value = gain;
    source.connect(level).connect(destination);
    source.start(0, .06 + offset % (buffer.duration - .2));
    return level;
  }

  private startBeds() {
    const ctx = this.context!;
    this.windGain = this.loopSource('wind', .55, this.ambienceBus!);
    this.hallGain = this.loopSource('hall', 0, this.ambienceBus!);
    const music = this.loopSource('music', 0, this.musicBus!);
    // The music arrives slowly and stays far beneath the wind.
    music?.gain.setTargetAtTime(.22, ctx.currentTime + 2, 8);
    this.nextMoan = ctx.currentTime + 12 + Math.random() * 15;
    this.startTorches();
  }

  private startTorches() {
    const ctx = this.context;
    if (!ctx || this.torchesStarted || !this.buffers.has('torch') || !this.torches.length) return;
    this.torchesStarted = true;
    const duration = this.buffers.get('torch')!.duration;
    this.torches.forEach((p) => {
      const panner = new PannerNode(ctx, {
        panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1.6, rolloffFactor: 1.6, maxDistance: 60,
        positionX: p.x, positionY: p.y, positionZ: p.z,
      });
      panner.connect(this.ambienceBus!);
      this.loopSource('torch', .8, panner, Math.random() * duration);
    });
  }

  /** Follow the camera; `exposure` (0..1) raises the wind out on the open bridge. */
  update(camera: Camera, exposure: number) {
    const ctx = this.context;
    if (!ctx || !this.enabled) return;
    const l = ctx.listener, t = ctx.currentTime;
    camera.getWorldDirection(this.forward);
    if (l.positionX) {
      l.positionX.setTargetAtTime(camera.position.x, t, .03); l.positionY.setTargetAtTime(camera.position.y, t, .03);
      l.positionZ.setTargetAtTime(camera.position.z, t, .03);
      l.forwardX.setTargetAtTime(this.forward.x, t, .03); l.forwardY.setTargetAtTime(this.forward.y, t, .03);
      l.forwardZ.setTargetAtTime(this.forward.z, t, .03);
    } else {
      l.setPosition(camera.position.x, camera.position.y, camera.position.z);
      l.setOrientation(this.forward.x, this.forward.y, this.forward.z, 0, 1, 0);
    }
    // Inside the hall the wind drops to a murmur and the room tone takes over.
    const inside = this.interior;
    this.windGain?.gain.setTargetAtTime((.25 + exposure * .45) * (1 - inside * .82), t, 1.2);
    this.hallGain?.gain.setTargetAtTime(inside * .7, t, 1.2);
    this.stepsEcho?.gain.setTargetAtTime(inside * .55, t, .5);
  }

  /** Occasionally something vast calls out from one of the given places. */
  maybeMoan(sources: Vector3[]) {
    const ctx = this.context;
    if (!ctx || !this.enabled || ctx.currentTime < this.nextMoan || !sources.length) return;
    this.nextMoan = ctx.currentTime + 28 + Math.random() * 40;
    const from = sources[Math.floor(Math.random() * sources.length)];
    this.oneShot(Math.random() < .5 ? 'moan-1' : 'moan-2', .55, .7 + Math.random() * .25, from);
  }

  footstep() {
    const ctx = this.context, buffer = this.buffers.get('steps');
    if (!this.enabled || !ctx || !buffer) return;
    let index = Math.floor(Math.random() * STEP_COUNT);
    if (index === this.lastStep) index = (index + 1) % STEP_COUNT;
    this.lastStep = index;
    const source = ctx.createBufferSource(); source.buffer = buffer;
    source.playbackRate.value = .92 + Math.random() * .16;
    const gain = ctx.createGain(); gain.gain.value = .165 + Math.random() * .045;
    source.connect(gain).connect(this.stepsBus!);
    source.start(0, index * STEP_SLOT, STEP_SLOT - .05);
  }

  /** Someone else's footstep, somewhere in the world (a cultist's bare feet and robe). */
  stepAt(position: Vector3, level = .55) {
    const ctx = this.context, buffer = this.buffers.get('steps');
    if (!this.enabled || !ctx || !buffer || !this.ambienceBus) return;
    const source = ctx.createBufferSource(); source.buffer = buffer;
    source.playbackRate.value = .8 + Math.random() * .1;
    const gain = ctx.createGain(); gain.gain.value = level;
    const panner = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1.5, rolloffFactor: 1.2,
      positionX: position.x, positionY: position.y + .1, positionZ: position.z });
    source.connect(gain).connect(panner).connect(this.ambienceBus);
    source.start(0, Math.floor(Math.random() * STEP_COUNT) * STEP_SLOT, STEP_SLOT - .05);
  }

  /** Thunder follows the flash after a delay that suggests distance. */
  thunder() {
    if (!this.enabled) return;
    const delay = .6 + Math.random() * 2.2;
    this.oneShot(Math.random() < .5 ? 'thunder-1' : 'thunder-2', .75 - delay * .12, .85 + Math.random() * .2, undefined, delay);
  }

  seal() { this.oneShot('seal', .9, 1); }
  /** A one-shot at a place in the world (doors, the seal, a page turning). */
  cue(name: Cue, position?: Vector3, rate = name === 'door' ? 1.15 : 1) {
    this.oneShot(name, CUE_LEVEL[name] ?? .9, rate, position);
  }

  private placed = new Map<Sound, { gain: GainNode; panner: PannerNode }>();
  /** A loop at a place in the world, faded to `level` (0 silences it). */
  private placedLoop(name: Sound, position: Vector3, level: number, refDistance: number, rolloffFactor: number) {
    const ctx = this.context;
    if (!ctx || !this.ambienceBus || !this.buffers.has(name)) return;
    let loop = this.placed.get(name);
    if (!loop) {
      const panner = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance, rolloffFactor });
      const gain = ctx.createGain(); gain.gain.value = 0;
      gain.connect(panner); panner.connect(this.ambienceBus); panner.connect(this.reverb!);
      this.loopSource(name, 1, gain);
      loop = { gain, panner }; this.placed.set(name, loop);
    }
    const t = ctx.currentTime;
    loop.panner.positionX.setTargetAtTime(position.x, t, .1);
    loop.panner.positionY.setTargetAtTime(position.y, t, .1);
    loop.panner.positionZ.setTargetAtTime(position.z, t, .1);
    loop.gain.gain.setTargetAtTime(this.enabled ? level : 0, t, .4);
  }
  /** A looping low presence (the Hollow awake) at a place in the world; level 0 silences it. */
  presence(position: Vector3, level: number) { this.placedLoop('hollow', position, level, 2, .8); }
  /** The Hollow asleep: slow breathing from its recess, heard only close by. */
  sleeper(position: Vector3, level: number) { this.placedLoop('hollow-sleep', position, level, 1.5, 1.5); }

  /** 0 outdoors .. 1 inside the hall. */
  setInterior(amount: number) { this.interior = amount; }

  /** The seal breaks with its boom; the leaves groan open a moment later. */
  openGate(position: Vector3) {
    this.oneShot('seal', .9, .92, position);
    this.oneShot('door', 1, 1, position, 1.1);
  }

  private oneShot(name: Sound, level: number, rate: number, position?: Vector3, delay = 0) {
    const ctx = this.context, buffer = this.buffers.get(name);
    if (!ctx || !buffer || !this.ambienceBus) return;
    const source = ctx.createBufferSource(); source.buffer = buffer; source.playbackRate.value = rate;
    const gain = ctx.createGain(); gain.gain.value = level;
    let out: AudioNode = gain;
    if (position) {
      const panner = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'linear', refDistance: 1, maxDistance: 2000, rolloffFactor: .3,
        positionX: position.x, positionY: position.y, positionZ: position.z });
      gain.connect(panner); out = panner;
    }
    source.connect(gain);
    out.connect(this.ambienceBus!); out.connect(this.reverb!);
    source.start(ctx.currentTime + delay + .01, .05);
  }
}
