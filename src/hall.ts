import * as THREE from 'three';

const HINGE_X = 3.75;
const HINGE_Z = -23;
const OPEN_ANGLE = 1.62;      // radians each leaf swings inward
const OPEN_SECONDS = 6;

/**
 * The sealed gate: two oak leaves from doors.glb hinged at the jambs, plus the seal itself.
 * `open()` breaks the seal and swings the leaves inward; `close()` snaps everything back (restart).
 */
export function createGate(doors: THREE.Object3D, surface: (mesh: THREE.Mesh) => void) {
  const group = new THREE.Group();
  const pivots = { left: new THREE.Object3D(), right: new THREE.Object3D() };
  pivots.left.position.set(-HINGE_X, 0, HINGE_Z);
  pivots.right.position.set(HINGE_X, 0, HINGE_Z);
  group.add(pivots.left, pivots.right);
  const seal: THREE.Mesh[] = [];
  const meshes: THREE.Mesh[] = [];
  // Only the gate's own parts; other leaves (scriptorium doors, seals) belong to the game state.
  doors.traverse((object) => { if (object instanceof THREE.Mesh && ['left', 'right', 'seal'].includes(object.userData.door_leaf)) meshes.push(object); });
  for (const mesh of meshes) {
    surface(mesh);
    mesh.castShadow = mesh.receiveShadow = true;
    const leaf = mesh.userData.door_leaf as string | undefined;
    // Geometry is in world space with the node at the origin; offset it into hinge space.
    if (leaf === 'left' || leaf === 'right') {
      mesh.position.sub(pivots[leaf].position);
      pivots[leaf].add(mesh);
    } else { seal.push(mesh); group.add(mesh); }
  }
  const flash = new THREE.PointLight('#ffb35a', 0, 16, 1.4);
  flash.position.set(0, 2.3, -22);
  group.add(flash);

  let progress = 0;      // 0 closed .. 1 open
  let elapsed = -1;      // seconds since the seal broke; -1 while sealed
  const ease = (t: number) => t * t * (3 - 2 * t);
  const pose = () => {
    // A heavy first lurch, then a long slow swing.
    const angle = OPEN_ANGLE * (.08 * Math.min(progress * 6, 1) + .92 * ease(progress));
    pivots.left.rotation.y = angle;
    pivots.right.rotation.y = -angle;
  };
  return {
    group,
    get sealed() { return elapsed < 0; },
    /** True once the leaves have swung far enough to walk between them. */
    get passable() { return progress > .35; },
    /** `instant` skips the animation (dev framing). */
    open(instant = false) { if (elapsed < 0) elapsed = instant ? OPEN_SECONDS + 3 : 0; },
    close() {
      elapsed = -1; progress = 0; flash.intensity = 0;
      seal.forEach((m) => { m.visible = true; m.scale.setScalar(1); });
      pose();
    },
    update(dt: number) {
      if (elapsed < 0) return;
      elapsed += dt;
      // The seal flares, then crumbles away before the doors begin to move.
      flash.intensity = elapsed < 2.5 ? Math.sin(Math.min(elapsed / 2.5, 1) * Math.PI) * 60 : 0;
      const shrink = THREE.MathUtils.clamp(1 - (elapsed - .9) / .6, 0, 1);
      seal.forEach((m) => { m.scale.setScalar(.001 + shrink * (1 + Math.sin(elapsed * 40) * .08 * (1 - shrink))); m.visible = shrink > 0; });
      progress = THREE.MathUtils.clamp((elapsed - 1.2) / OPEN_SECONDS, 0, 1);
      pose();
    },
  };
}

/**
 * How far the camera is indoors, 0 .. 1. Each volume is [xMin, xMax, zMin, zMax, fade]: the blend eases
 * in over |fade| metres from the volume's one open end in z (positive: the zMax end, like the hall's gate
 * passage; negative: the zMin end, like the stair's top), and over ~2 m across x (the stair's doorway).
 */
export function interiorAmount(volumes: number[][] | undefined, position: THREE.Vector3) {
  if (!volumes) return 0;
  let amount = 0;
  for (const [xMin, xMax, zMin, zMax, fade] of volumes) {
    const dx = Math.min(position.x - xMin, xMax - position.x);
    const open = fade > 0 ? zMax - position.z : position.z - zMin;
    const closed = fade > 0 ? position.z - zMin : zMax - position.z;
    const depth = THREE.MathUtils.smoothstep(open, -1, Math.abs(fade)) * (closed > -1 ? 1 : 0);
    amount = Math.max(amount, THREE.MathUtils.smoothstep(dx, -1.5, .5) * depth);
  }
  return amount;
}

/** Shafts of violet moonlight falling from the lancet windows, with dust drifting through them. */
export function createShafts(windows: THREE.Vector3[]) {
  const direction = new THREE.Vector3(1, -1.05, -.22).normalize();
  const length = 13;
  const group = new THREE.Group();
  const uniforms = { time: { value: 0 } };
  const shaftMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms,
    vertexShader: `
      attribute float along; attribute float across; varying float vAlong; varying float vAcross; varying vec3 vWorld; varying vec3 vNormal;
      void main(){ vAlong = along; vAcross = across; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float time; varying float vAlong; varying float vAcross; varying vec3 vWorld; varying vec3 vNormal;
      void main(){
        // Brightest at the window, fading with distance; faces seen edge-on stay soft.
        vec3 view = normalize(cameraPosition - vWorld);
        // Clamp before pow: |dot| of unit vectors can round past 1, and pow(negative) is NaN,
        // which bloom smears into black rectangles.
        float soft = pow(clamp(1. - abs(dot(view, normalize(vNormal))), 0., 1.), 1.6) * .6 + .4;
        // Every face fades out toward its long edges, so the volume has no hard outline.
        soft *= smoothstep(0., .35, vAcross) * smoothstep(1., .65, vAcross);
        float fade = pow(clamp(1. - vAlong, 0., 1.), 1.8) * smoothstep(0., .06, vAlong);
        float shimmer = .85 + .15 * sin(time * .7 + vWorld.y * 1.3 + vWorld.z * .8);
        gl_FragColor = vec4(vec3(.42, .34, .78) * fade * soft * shimmer * .11, 1.);
      }`,
  });
  const dustPositions: number[] = [];
  const dustSeeds: number[] = [];
  for (const window of windows) {
    // A volume swept from the window rectangle (1.8 m wide, 7 m tall) along the light direction.
    const near = [[-3.5, -.9], [-3.5, .9], [3.5, .9], [3.5, -.9]].map(([y, z]) => new THREE.Vector3(window.x, window.y + y, window.z + z));
    const far = near.map((p) => p.clone().addScaledVector(direction, length));
    const corners = [...near, ...far];
    const quads = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const positions: number[] = [];
    const along: number[] = [];
    const across: number[] = [];
    for (const quad of quads) {
      // Corners 0,3 of each quad sit on one long edge, 1,2 on the other.
      [quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]].forEach((i, k) => {
        positions.push(...corners[i].toArray());
        along.push(i < 4 ? 0 : 1);
        across.push([0, 1, 1, 0, 1, 0][k]);
      });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
    geometry.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
    geometry.computeVertexNormals();
    const shaft = new THREE.Mesh(geometry, shaftMaterial);
    shaft.renderOrder = 4;
    group.add(shaft);
    for (let i = 0; i < 140; i++) {
      const t = Math.random() * .85;
      const p = near[0].clone().lerp(near[2], Math.random()).addScaledVector(direction, t * length);
      dustPositions.push(...p.toArray());
      dustSeeds.push(Math.random());
    }
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.Float32BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute('seed', new THREE.Float32BufferAttribute(dustSeeds, 1));
  const dust = new THREE.Points(dustGeometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: `
      attribute float seed; uniform float time; varying float vTwinkle;
      void main(){
        // Lazy eddies (each mote its own speed) plus a slow sink that loops back to the top.
        float t = time * (.35 + seed * .3);
        vec3 eddy = vec3(sin(t + seed * 30.) + .5 * sin(t * 2.3 + seed * 7.), .6 * sin(t * .8 + seed * 11.), cos(t * .9 + seed * 17.) + .5 * cos(t * 1.9 + seed * 3.)) * .45;
        float sink = fract(time * (.02 + seed * .02) + seed) * 2.5;
        vec3 p = position + eddy - vec3(0., sink, 0.);
        vTwinkle = .5 + .5 * sin(time * (.6 + seed) + seed * 40.);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_PointSize = min((.6 + seed * .8) * 22. / -mv.z, 4.5);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vTwinkle;
      void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(.75, .68, 1.) * smoothstep(.5, 0., d) * vTwinkle * .6, 1.); }`,
  }));
  dust.frustumCulled = false;
  group.add(dust);
  return { group, update(time: number) { uniforms.time.value = time; } };
}

/** Group nearby candles into single light sources so a cluster costs one pooled light. */
export function clusterCandles(candles: THREE.Vector3[], radius = 1.8) {
  const clusters: { center: THREE.Vector3; count: number }[] = [];
  for (const candle of candles) {
    const hit = clusters.find((c) => c.center.distanceTo(candle) < radius);
    if (hit) { hit.center.multiplyScalar(hit.count).add(candle).divideScalar(++hit.count); }
    else clusters.push({ center: candle.clone(), count: 1 });
  }
  return clusters;
}
