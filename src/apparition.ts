import * as THREE from 'three';

/** An apparition as exported from the Blender scene into level.json. */
export type ApparitionData = { id: string; spots: number[][]; final: number[]; bounds: number[] };

const HEIGHT = 3.6;              // too tall for a doorway, and it stands in them anyway
const FLASH_ON = .3, FLASH_SHOW = .12;
// How far away it stands at each successive flash: never running, only nearer.
const APPROACH = [11, 9.5, 8, 6.5, 5];

/**
 * The Tall One: a too-thin, too-tall silhouette that stands in the chapel only while lightning lights it.
 * Each flash it is somewhere new, a little nearer, always where the player is looking. After its nearest
 * appearance it is gone, with a breath close by. Once armed (the second seal taken), one last flash shows
 * it in the doorway the player came in by. Never seen in steady light, never seen moving.
 */
export function createTallOne(data: ApparitionData, sound: (name: 'exhale', at: THREE.Vector3) => void,
  /** Whether nothing solid stands between two points (so it is never placed where it cannot be seen). */
  clear: (from: THREE.Vector3, to: THREE.Vector3) => boolean = () => true) {
  const group = new THREE.Group();
  group.visible = false;
  // Pure black: it reads only as a hole in the flash. Fog still swallows it at distance.
  const material = new THREE.MeshBasicMaterial({ color: '#030205' });
  const limb = (radius: number, length: number, top = radius) => {
    const geometry = new THREE.CylinderGeometry(top, radius, length, 6, 1);
    geometry.translate(0, -length / 2, 0);    // pivot at the top joint
    return new THREE.Mesh(geometry, material);
  };
  const body = new THREE.Group();
  group.add(body);
  const torso = limb(.13, 1.55, .25); torso.position.y = HEIGHT - .45; body.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.15, 8, 6), material);
  head.scale.set(1, 2.1, 1.15); head.position.y = HEIGHT - .12; body.add(head);
  const parts = { head, arms: [] as THREE.Object3D[], forearms: [] as THREE.Object3D[], legs: [] as THREE.Object3D[] };
  for (const side of [-1, 1]) {
    const leg = limb(.05, 2.15, .08); leg.position.set(side * .09, HEIGHT - 1.95, 0); body.add(leg); parts.legs.push(leg);
    const arm = limb(.035, 1.15, .055); arm.position.set(side * .3, HEIGHT - .5, 0); body.add(arm); parts.arms.push(arm);
    const forearm = limb(.025, 1.25, .035); forearm.position.y = -1.15; arm.add(forearm); parts.forearms.push(forearm);
    for (let f = 0; f < 3; f++) {
      const finger = limb(.008, .42, .014);
      finger.position.set((f - 1) * .025, -1.25, 0); finger.rotation.z = (f - 1) * .12;
      forearm.add(finger);
    }
  }
  const spots = data.spots.map((p) => new THREE.Vector3().fromArray(p));
  const final = new THREE.Vector3().fromArray(data.final);
  const [x0, x1, z0, z1] = data.bounds;
  let stage = 0, placed = false, armed = false, finalShown = false, gone = false, flashing = false;
  const toSpot = new THREE.Vector3(), forward = new THREE.Vector3(), chest = new THREE.Vector3();

  /** A new wrong pose for every appearance: head tilted too far, arms hanging at different lengths. */
  function pose() {
    head.rotation.z = (Math.random() - .5) * 1.1;
    head.rotation.x = (Math.random() - .3) * .5;
    parts.arms.forEach((arm, i) => { arm.rotation.z = (i ? 1 : -1) * (.14 + Math.random() * .22); arm.rotation.x = (Math.random() - .5) * .4; });
    parts.forearms.forEach((f) => { f.rotation.x = -Math.random() * .5; f.rotation.z = (Math.random() - .5) * .3; });
    parts.legs.forEach((leg, i) => { leg.rotation.z = (i ? -1 : 1) * Math.random() * .06; });
    body.rotation.z = (Math.random() - .5) * .12;
  }
  function standAt(p: THREE.Vector3, camera: THREE.Camera) {
    group.position.copy(p);
    group.rotation.y = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
    pose();
    placed = true;
  }
  const inside = (p: THREE.Vector3) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1;

  return {
    group,
    /** Whether the camera stands in the haunted room (not below it). */
    watching: (camera: THREE.Camera) => inside(camera.position) && camera.position.y > final.y + .5,
    /** After the second seal: the next flash shows it in the doorway. */
    arm() { if (!finalShown) armed = true; },
    get armed() { return armed; },
    /** True when the doorway is in view: main forces a strike then. */
    finalInView(camera: THREE.Camera) {
      if (!armed || !inside(camera.position)) return false;
      camera.getWorldDirection(forward).setY(0).normalize();
      toSpot.copy(final).sub(camera.position).setY(0);
      return toSpot.length() > 4 && toSpot.normalize().dot(forward) > .75;
    },
    reset() { stage = 0; placed = false; armed = false; finalShown = false; gone = false; group.visible = false; },
    update(flash: number, camera: THREE.Camera) {
      const strike = flash > FLASH_ON && !flashing;
      if (flash > FLASH_ON) flashing = true; else if (flash === 0) flashing = false;
      if (strike) {
        const here = inside(camera.position) && camera.position.y > final.y + .5;
        placed = false;
        // It is never seen from outside the chapel, nor from the crypt below it.
        if (!here) return void (group.visible = false);
        if (armed && this.finalInView(camera)) {
          standAt(final, camera); armed = false; finalShown = true;
        } else if (finalShown) {
          // Gone from the doorway; a breath in the dark where it stood.
          finalShown = false; sound('exhale', final);
        } else if (stage < APPROACH.length && !gone) {
          camera.getWorldDirection(forward).setY(0).normalize();
          const want = APPROACH[stage];
          let best: THREE.Vector3 | undefined, bestError = Infinity;
          for (const spot of spots) {
            toSpot.copy(spot).sub(camera.position).setY(0);
            const distance = toSpot.length();
            // Always somewhere the player is looking, never right on top of them.
            if (distance < 3.5 || toSpot.normalize().dot(forward) < .45) continue;
            if (!clear(camera.position, chest.copy(spot).setY(spot.y + 2.6))) continue;
            const error = Math.abs(distance - want);
            if (error < bestError) { best = spot; bestError = error; }
          }
          if (best) { standAt(best, camera); stage++; }
        } else if (!gone) {
          gone = true; sound('exhale', camera.position.clone().addScaledVector(forward.set(0, 0, 1).applyQuaternion(camera.quaternion), 1.2));
        }
      }
      group.visible = placed && flash > FLASH_SHOW;
    },
  };
}
