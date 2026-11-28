import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/** The moon hangs behind and to the left of the keep, so the fortress reads as a silhouette. */
export const MOON_DIRECTION = new THREE.Vector3(-.66, .52, -1).normalize();

const noiseGLSL = `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){ float n = 0., a = .5; for (int i = 0; i < 5; i++) { n += noise(p)*a; p = p*2.03 + 17.; a *= .5; } return n; }
  float fbm3(vec2 p){ float n = 0., a = .5; for (int i = 0; i < 3; i++) { n += noise(p)*a; p = p*2.03 + 17.; a *= .5; } return n / .875; }
`;

/** Where the distant world hangs: low on the right, half-swallowed by cloud. */
export const PLANET_DIRECTION = new THREE.Vector3(.52, .26, -.85).normalize();
/** Eye of the cloud vortex, high above the keep. */
const VORTEX_DIRECTION = new THREE.Vector3(-.12, .52, -.85).normalize();

/**
 * Alien storm sky: domain-warped cloud masses spiralling into a vortex above the keep,
 * a veiled crescent world on the horizon, a haloed moon, fast low scud and lightning.
 * Quake-style, the cloud layers are projected onto flat planes so they scroll with parallax.
 */
export function createSky() {
  const uniforms = {
    time: { value: 0 }, moonDirection: { value: MOON_DIRECTION }, planetDirection: { value: PLANET_DIRECTION },
    vortexDirection: { value: VORTEX_DIRECTION }, flash: { value: 0 }, flashPosition: { value: new THREE.Vector2() },
  };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: `varying vec3 vDirection; void main(){ vDirection = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`,
    fragmentShader: `
      varying vec3 vDirection;
      uniform float time, flash; uniform vec2 flashPosition;
      uniform vec3 moonDirection, planetDirection, vortexDirection;
      ${noiseGLSL}
      mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
      vec2 dome(vec3 d, float lift){ return d.xz / (max(d.y, 0.) + lift); }
      vec2 frame(vec3 d, vec3 axis, float radius){
        vec3 e = normalize(cross(axis, vec3(0., 1., 0.)));
        return vec2(dot(d, e), dot(d, cross(e, axis))) / radius;
      }
      void main(){
        vec3 d = normalize(vDirection);
        float h = clamp(d.y, 0., 1.);
        float above = smoothstep(-.04, .16, d.y);
        vec3 c = mix(vec3(.12, .055, .17), vec3(.02, .01, .04), pow(h, .5));
        c = mix(vec3(.11, .055, .16), c, smoothstep(-.15, .02, d.y));

        // Stars, only where the clouds tear open.
        vec2 sp = d.xz / (d.y + 1.2) * 260.;
        float star = step(.994, hash(floor(sp))) * smoothstep(.3, .05, length(fract(sp) - .5)) * smoothstep(.2, .5, d.y);

        // The distant world: banded, lit as a thin crescent from the moon's side, with a glowing limb.
        vec2 pq = frame(d, planetDirection, .26);
        float pr = length(pq);
        float facing = step(0., dot(d, planetDirection));
        float planet = smoothstep(1., .985, pr) * facing;
        vec3 pn = normalize(vec3(pq, sqrt(max(1. - pr*pr, 0.))));
        float lit = smoothstep(.0, .5, dot(pn, normalize(vec3(-.8, .3, -.5))));
        if (pr < 1.25) {
          float bands = fbm3(vec2(pq.x*1.5 + pq.y*.5, pq.y*11.) + 4.);
          vec3 world = mix(vec3(.03, .02, .045), mix(vec3(.12, .17, .2), vec3(.3, .26, .36), bands), lit) * (.7 + .6*bands);
          c = mix(c, world, planet * .88);
          float limb = smoothstep(1.12, 1., pr) * smoothstep(.95, 1.02, pr) * facing;
          c += vec3(.18, .26, .38) * limb * (.12 + lit*.9);
        }

        // Moon.
        float md = max(dot(d, moonDirection), 0.);
        c += vec3(.5, .38, .82) * (pow(md, 6.) * .07 + pow(md, 200.) * .12);
        vec2 q = frame(d, moonDirection, .045);
        float disk = smoothstep(1., .985, length(q)) * step(0., dot(d, moonDirection));
        float maria = disk > 0. ? fbm3(q*2.4 + 3.) * .55 + fbm3(q*7.) * .25 : 0.;
        vec3 moonColor = vec3(2.4, 2.35, 2.75) * (1.05 - maria*.65) * (1. - .25*smoothstep(.3, 1., length(q)));
        c = mix(c, moonColor, disk);

        // High cloud masses, warped and twisted into a slow vortex.
        vec2 p = dome(d, .14) * .75;
        vec2 eye = dome(vortexDirection, .14) * .75;
        vec2 rel = p - eye;
        float rd = length(rel);
        p = eye + rot(3.2 * exp(-rd*.55) + time*.025*exp(-rd*.8)) * rel;
        p += vec2(time*.006, time*.002);
        vec2 w1 = vec2(fbm3(p), fbm3(p + vec2(5.2, 1.3) - time*.01));
        vec2 w2 = vec2(fbm3(p + 2.4*w1 + vec2(1.7, 9.2) + time*.015), fbm3(p + 2.4*w1 + vec2(8.3, 2.8)));
        float n = fbm(p*1.3 + 2.*w2);
        n += (fbm3(p*7. + w2*3.) - .5) * .22;   // billowy, torn detail
        float mass = smoothstep(.22, .6, n) * above;
        // Mostly bruised, near-black masses; the folds catch violet light, a few veins turn sickly teal.
        vec3 cloud = mix(vec3(.022, .01, .04), vec3(.22, .1, .3), smoothstep(.4, .95, w2.x) * smoothstep(.45, .85, n));
        cloud = mix(cloud, vec3(.07, .15, .16), smoothstep(.6, .95, w1.y) * smoothstep(.5, .7, n) * .7);
        cloud += vec3(.5, .38, .85) * pow(md, 8.) * (.15 + n*.6);
        cloud += vec3(.8, .5, 1.1) * smoothstep(.05, .0, abs(n - .45)) * pow(md, 10.) * .5; // silver linings near the moon
        float veil = mass * mix(mix(.95, .6, planet), .08, disk);
        c = mix(c * (1. - mass*.9*(1. - disk)) + star * vec3(.8, .75, 1.) * (1. - mass), cloud, veil);
        c += vec3(.5, .14, .42) * exp(-rd*1.1) * .3 * above;                      // glow in the vortex eye

        // Lightning blooming inside the cloud mass.
        float bolt = exp(-length(dome(d, .14)*.75 - flashPosition) * .7);
        c += vec3(.6, .5, 1.) * flash * bolt * (mass*.9 + .15) * 1.8;

        // Low, fast scud racing below the high deck.
        vec2 p2 = dome(d, .06) * 1.6 + vec2(time*.035, time*.012);
        float n2 = fbm(p2 + fbm3(p2*1.6 - time*.02)*1.6);
        float scud = smoothstep(.5, .82, n2) * smoothstep(.0, .18, d.y);
        c = mix(c, vec3(.03, .014, .045) + vec3(.2, .14, .3)*pow(md, 12.), scud * .85 * (1. - disk*.85));

        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1300, 48, 24), material);
  // Drawn last among opaque objects: the depth test then skips every sky pixel hidden
  // behind the castle and mountains, and this shader is the most expensive per pixel.
  mesh.renderOrder = 100;
  mesh.frustumCulled = false;
  let nextStrike = 6, strike = -10, now = 0;
  return {
    mesh, material,
    /** Bring the next lightning strike forward to within `seconds` (scripted moments). */
    strikeWithin(seconds: number) { nextStrike = Math.min(nextStrike, now + seconds); },
    /** Advances the sky and returns the current lightning brightness (0..1) for scene lighting. */
    update(time: number) {
      uniforms.time.value = time;
      now = time;
      if (time > nextStrike) {
        strike = time;
        nextStrike = time + 5 + Math.random() * 11;
        uniforms.flashPosition.value.set((Math.random() * 2 - 1) * 2.5, -1.5 - Math.random() * 2.5);
      }
      const age = time - strike;
      // Two or three quick flickers, then darkness.
      const flash = age < .7 ? Math.max(0, Math.sin(age * 38) * Math.exp(-age * 5)) + (age > .25 && age < .4 ? .6 : 0) : 0;
      uniforms.flash.value = flash;
      return flash;
    },
  };
}

/** Prefiltered sky lighting, mainly so wet stone reflects the violet sky. */
export function createEnvironment(renderer: THREE.WebGLRenderer, skyMaterial: THREE.ShaderMaterial) {
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMaterial.clone()));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(envScene, .02, .1, 1000).texture;
  pmrem.dispose();
  return texture;
}

/** Layers of drifting violet mist: a dense sea in the abyss and a thin veil just under the bridge. */
export function createMist(scene: THREE.Scene) {
  const materials: THREE.ShaderMaterial[] = [];
  const layers = [
    { y: -5, opacity: .2, scale: 1.4 }, { y: -14, opacity: .34, scale: 1 },
    { y: -26, opacity: .5, scale: .8 }, { y: -42, opacity: .75, scale: .6 },
  ];
  layers.forEach((layer, index) => {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      uniforms: { time: { value: 0 }, opacity: { value: layer.opacity }, scale: { value: layer.scale }, seed: { value: index * 7.3 } },
      vertexShader: `varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `
        varying vec2 vUv; varying vec3 vWorld; uniform float time, opacity, scale, seed;
        ${noiseGLSL}
        void main(){
          vec2 p = vWorld.xz * .018 * scale + seed;
          float n = fbm(p + vec2(time*.012, time*.005));
          n = fbm(p*1.7 + n*2. - vec2(time*.008, 0.));
          float edge = smoothstep(0., .25, vUv.x) * smoothstep(1., .75, vUv.x) * smoothstep(0., .25, vUv.y) * smoothstep(1., .75, vUv.y);
          float wisps = smoothstep(.25, .75, n);
          // Fade near the camera so the player never sees a hard plane edge.
          float near = smoothstep(4., 30., distance(cameraPosition, vWorld));
          gl_FragColor = vec4(vec3(.14, .095, .2) * (.7 + .5*n), wisps * edge * opacity * near);
        }`,
    });
    materials.push(material);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(520, 480), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, layer.y, -20);
    mesh.renderOrder = 2;
    scene.add(mesh);
  });
  return (time: number) => materials.forEach((m) => { m.uniforms.time.value = time; });
}

/** Camera-facing flames, one draw call for every brazier. Bright enough to bloom. */
export function createFires(positions: THREE.Vector3[], sizes: number[] = []) {
  const geometry = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0);
  const seeds = new Float32Array(positions.map((_, i) => Math.random() * 10 + i));
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 1));
  // Per-flame size: braziers are 1, candles much smaller.
  geometry.setAttribute('size', new THREE.InstancedBufferAttribute(new Float32Array(positions.map((_, i) => sizes[i] ?? 1)), 1));
  const uniforms = { time: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: `
      attribute float seed; attribute float size; uniform float time; varying vec2 vUv; varying float vSeed; varying float vSize;
      void main(){
        vUv = uv; vSeed = seed; vSize = size;
        vec4 center = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
        // Braziers roar; candle flames barely waver (a dozen pulsing candles near the camera flicker the whole bloomed frame).
        float wobble = .08*sin(time*5.3 + seed*20.) + .035*sin(time*9.1 + seed);
        float flicker = .95 + wobble * mix(.2, 1., step(.5, size));
        center.xy += position.xy * vec2(.95, 1.6) * flicker * size;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      varying vec2 vUv; varying float vSeed; varying float vSize; uniform float time;
      ${noiseGLSL}
      void main(){
        float t = time*2.6 + vSeed*13.;
        float n = fbm(vec2(vUv.x*3.2, vUv.y*2.4 - t));
        float x = (vUv.x - .5)*2. + (n - .5)*.55*vUv.y;
        float width = (1. - vUv.y)*.62 + .04;
        float body = smoothstep(width, width*.15, abs(x)) * smoothstep(0., .14, vUv.y) * smoothstep(1., .35, vUv.y);
        body *= smoothstep(.15, .65, n + (1. - vUv.y)*.55);
        vec3 fire = mix(vec3(1., .22, .03), vec3(1., .78, .42), body*body) * body * 5.;
        float glow = exp(-length(vec2((vUv.x - .5)*2.2, (vUv.y - .22)*2.4))*3.2) * .35;
        fire += vec3(1., .38, .08) * glow;
        gl_FragColor = vec4(fire * mix(.6, 1., step(.5, vSize)), 1.);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, positions.length);
  const matrix = new THREE.Matrix4();
  positions.forEach((p, i) => mesh.setMatrixAt(i, matrix.makeTranslation(p.x, p.y - .12 * (sizes[i] ?? 1), p.z)));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  const scales = positions.map(() => 1);
  return {
    mesh,
    update(time: number) { uniforms.time.value = time; },
    /** Shrinks one flame toward nothing (0) or back to full (1): a light being smothered. */
    setScale(i: number, scale: number) {
      if (Math.abs(scales[i] - scale) < .01) return;
      scales[i] = scale;
      const p = positions[i], s = Math.max(scale, .0001);
      mesh.setMatrixAt(i, matrix.makeScale(s, s, s).setPosition(p.x, p.y - .12 * (sizes[i] ?? 1), p.z));
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Sparks lifting off the braziers. */
export function createEmbers(positions: THREE.Vector3[], perFire = 14) {
  const count = positions.length * perFire;
  const origins = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[Math.floor(i / perFire)].toArray(origins, i * 3);
    seeds[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(origins, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  const uniforms = { time: { value: 0 }, pixelRatio: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: `
      attribute float seed; uniform float time, pixelRatio; varying float vLife;
      void main(){
        float life = fract(time*(.28 + seed*.3) + seed*7.);
        vLife = life;
        vec3 p = position + vec3(sin(seed*40. + time*1.7)*.35*life + sin(time*.6)*.4*life*life,
                                 .2 + life*(2.8 + seed*2.2), cos(seed*31. + time*1.3)*.35*life);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_PointSize = (1. - life) * (2.2 + seed*2.) * pixelRatio * 22. / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vLife;
      void main(){
        float d = length(gl_PointCoord - .5);
        float a = smoothstep(.5, .0, d) * (1. - vLife) * smoothstep(0., .08, vLife);
        gl_FragColor = vec4(vec3(1., .45, .12) * a * 4., 1.);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, update(time: number, pixelRatio: number) { uniforms.time.value = time; uniforms.pixelRatio.value = pixelRatio; } };
}

/** Bloom on fire, windows and moon; then tone mapping and a cold, grainy grade. */
export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const composer = new EffectComposer(renderer);
  const render = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .7, .5, .9);
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`,
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D tDiffuse; uniform float time;
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float l = dot(c, vec3(.299, .587, .114));
        // Violet shadows, warm highlights: the split tone of the references.
        c = mix(c, c * vec3(.92, .85, 1.12), smoothstep(.5, .0, l) * .6);
        c = mix(c, c * vec3(1.06, 1., .9), smoothstep(.45, 1., l) * .4);
        c = (c - .5) * 1.08 + .5;
        float v = smoothstep(1.05, .35, length((vUv - .5) * vec2(1.25, 1.)));
        c *= mix(.45, 1., v);
        float grain = fract(sin(dot(vUv*vec2(1271., 917.) + time, vec2(12.9898, 78.233)))*43758.5453) - .5;
        c += grain * .028;
        gl_FragColor = vec4(max(c, 0.), 1.);
      }`,
  });
  composer.addPass(render);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(grade);
  return {
    composer, bloom,
    render(view: THREE.Camera, time: number) {
      render.camera = view;
      grade.uniforms.time.value = time % 100;
      composer.render();
    },
    setSize(width: number, height: number) { composer.setSize(width, height); },
    setPixelRatio(ratio: number) { composer.setPixelRatio(ratio); },
  };
}
