import { dressWindows, shadeRavine } from './ravine';
import { BufferAttribute, CanvasTexture, Color, DoubleSide, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3 } from 'three';

// Tints are multiplied over near-black albedo; env is how much violet sky the stone reflects.
const GOTHIC: Record<string, { file: string; tint: string; env: number; normal: number }> = {
  masonry: { file: 'wall', tint: '#a49cb2', env: .35, normal: 1.4 },
  paving: { file: 'paving', tint: '#77727f', env: 1.5, normal: .9 },
  trim: { file: 'trim', tint: '#a39db0', env: .4, normal: 1.2 },
  slate: { file: 'roof', tint: '#77778a', env: .6, normal: 1 },
  oak: { file: 'oak', tint: '#74665f', env: .15, normal: 1.3 },
};

export function fortressSurfaces(anisotropy: number) {
  const loader = new TextureLoader();
  const cache = new Map<string, MeshStandardMaterial>();
  return (mesh: Mesh) => {
    const original = mesh.material;
    if (!(original instanceof MeshStandardMaterial)) return;
    const name = original.name;

    if (name.includes('candlelight')) { dressWindows(mesh, original); return; }
    if (name.includes('Rose')) { dressRoseWindow(mesh, original, loader); return; }
    if (name.includes('Moon glass')) { dressLeadedGlass(mesh, original); return; }
    if (name.includes('Tome page')) { dressTomePages(mesh, original, loader); return; }
    if (name.startsWith('Book row')) { dressBookRows(mesh, original, loader, anisotropy); return; }
    const family = name.includes('Basalt') ? 'marble' : name.startsWith('Stone') ? 'masonry' :
      name.includes('worn edges') ? 'trim' : name.includes('slate') ? 'slate' :
      name.includes('Iron') ? 'iron' : name.includes('oak') ? 'oak' : name.includes('Ossuary bones') ? 'bones' : null;
    if (!family) return;
    if (family === 'marble') { dressCliffs(mesh, original, loader, anisotropy); return; }
    // Each triangle gets planar UVs in world meters, including the unwrapped Blender batches.
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const positions = geometry.getAttribute('position');
    const uv = new Float32Array(positions.count * 2);
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), across = new Vector3(), up = new Vector3();
    let groupStart = 0, previous = -1;
    const materials: MeshStandardMaterial[] = [];
    for (const kind of family === 'masonry' ? ['masonry','paving'] : [family]) {
      let material = cache.get(kind);
      if (!material) {
        material = original.clone();
        const base = import.meta.env.BASE_URL + 'textures/';
        const gothic = GOTHIC[kind];
        if (kind === 'bones') {
          // Generated skull wall (public/textures/ossuary.jpg), toned down to old, dusty bone.
          material.map = loader.load(base + 'ossuary.jpg');
          material.color.set('#7d7062');
          material.roughness = .9;
          material.envMapIntensity = .08;
        } else if (gothic) {
          // Generated black-stone set (see README): colour, normal and derived roughness.
          const file = base + 'gothic-' + gothic.file;
          material.map = loader.load(file + '.jpg');
          material.normalMap = loader.load(file + '-normal.jpg');
          material.roughnessMap = loader.load(file + '-rough.jpg');
          material.color.set(gothic.tint);
          material.roughness = 1;
          material.envMapIntensity = gothic.env;
          material.normalScale.setScalar(gothic.normal);
        } else {
          // Iron: the only remaining non-generated set.
          const url = base + kind;
          material.color.setHex(0xffffff);
          material.map = loader.load(url + '.jpg');
          material.normalMap = loader.load(url + '-normal.png');
          material.roughness = .78;
          material.envMapIntensity = .2;
          // Blackened, pitted iron: dark tint and low metalness so torches give a dull sheen, not a mirror.
          if (kind === 'iron') { material.color.set('#4a454c'); material.metalness = .45; }
        }
        material.map.colorSpace = SRGBColorSpace;
        for (const texture of [material.map,material.normalMap,material.roughnessMap]) {
          if (!texture) continue;
          texture.wrapS = texture.wrapT = RepeatWrapping;
          texture.anisotropy = Math.min(anisotropy,8);
        }
        cache.set(kind,material);
      }
      materials.push(material);
    }
    // Reorder triangles by surface to keep a single draw per material.
    const indices: number[][] = materials.map(()=>[]);
    for (let i=0;i<positions.count;i+=3) {
      a.fromBufferAttribute(positions,i); b.fromBufferAttribute(positions,i+1); c.fromBufferAttribute(positions,i+2);
      const n=b.sub(a).cross(c.sub(a)).normalize();
      const top=Math.abs(n.y)>.68;
      indices[top && family==='masonry' ? 1 : 0].push(i,i+1,i+2);
      // Lay the texture along the face itself: "across" runs horizontally on the face, "up" follows its
      // slope. Walls and floors map as before; sloped faces (vaults, roof undersides, buttresses) no
      // longer stretch the stone into streaks.
      across.set(n.z, 0, -n.x);
      if (across.lengthSq() < 1e-6) across.set(1, 0, 0); else across.normalize();
      up.crossVectors(n, across);
      for(let j=i;j<i+3;j++) {
        const p=a.fromBufferAttribute(positions,j);
        // Eight meters of quilted scanned stone. Offset courses by facade depth.
        const wall = family === 'masonry' && !top;
        const scale = family === 'bones' ? 1.6 : wall ? 5 : top && family === 'masonry' ? 3.5 : 3;
        uv[j*2]=(top?p.x:p.dot(across))/scale;
        if (wall) uv[j*2] += (Math.abs(n.x) > Math.abs(n.z) ? p.x : p.z) * 0.021;
        uv[j*2+1]=(top?-p.z:p.dot(up))/scale;
      }
    }
    geometry.clearGroups();
    for (const group of indices) {
      previous++;
      if(group.length) geometry.addGroup(groupStart,group.length,previous);
      groupStart+=group.length;
    }
    geometry.setIndex(indices.flat());
    geometry.setAttribute('uv',new BufferAttribute(uv,2));
    mesh.geometry=geometry; mesh.material=materials;
  };
}

/** Generated stained-glass rose window, lit from within. The disc faces +Z, so UVs are planar in x/y. */
function dressRoseWindow(mesh: Mesh, material: MeshStandardMaterial, loader: TextureLoader) {
  const geometry = mesh.geometry;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const positions = geometry.getAttribute('position');
  const uv = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    uv[i*2] = (positions.getX(i) - min.x) / (max.x - min.x);
    uv[i*2+1] = (positions.getY(i) - min.y) / (max.y - min.y);
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  const glass = loader.load(import.meta.env.BASE_URL + 'textures/rose-window.jpg');
  glass.colorSpace = SRGBColorSpace;
  material.map = glass;
  material.emissiveMap = glass;
  material.color.set('#1a1418');
  material.emissive.set(0xffffff);
  material.emissiveIntensity = 1.5;
  material.roughness = .3;
  material.userData.flicker = 1.5;
}

/** Displaced terrain keeps its shared (indexed) vertices: textures come from triplanar projection. */
function dressCliffs(mesh: Mesh, original: MeshStandardMaterial, loader: TextureLoader, anisotropy: number) {
  const url = import.meta.env.BASE_URL + 'textures/marble';
  const maps = { color: loader.load(url + '-color.jpg'), normal: loader.load(url + '-normal.jpg'), rough: loader.load(url + '-rough.jpg') };
  maps.color.colorSpace = SRGBColorSpace;
  for (const texture of Object.values(maps)) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = Math.min(anisotropy, 8);
  }
  const material = original.clone();
  const range = original.name.includes('range');
  // The enclosing ranges get their own haze and skip shadow casting (they sit outside the shadow map).
  shadeRavine(material, maps, range ? 22 : 9, range ? { color: new Color('#3a2650'), density: .0042 } : undefined);
  material.envMapIntensity = .25;
  mesh.material = material;
  if (range) mesh.userData.noShadow = true;
}

let leadedGlassTexture: CanvasTexture | undefined;
/** Quarry glazing: a diamond lattice of dark lead came holding faintly tinted, see-through panes. */
function leadedGlass() {
  if (leadedGlassTexture) return leadedGlassTexture;
  // Per pixel: diagonal coordinates give each diamond an index (for its tint) and the lead lines.
  const size = 256, cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  const hash = (i: number, j: number) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = (x + y) / cell, b = (x - y + size) / cell;
      const i = Math.floor(a) % 4, j = Math.floor(b) % 4;
      const edge = Math.min(a % 1, 1 - a % 1, b % 1, 1 - b % 1) * cell;   // px to nearest lead line
      const lead = edge < 3.2;
      const tint = hash(i, j), clear = hash(j + 9, i + 3);
      const o = (y * size + x) * 4;
      if (lead) { image.data.set([16, 14, 22, 255], o); continue; }
      // Old glass: pale silver-violet, each pane a little different, slightly darker toward its rim.
      const rim = Math.min(edge / 14, 1);
      image.data.set([168 + tint * 34, 158 + tint * 26, 208 + tint * 30, (.1 + clear * .14 + (1 - rim) * .14) * 255], o);
    }
  }
  ctx.putImageData(image, 0, 0);
  leadedGlassTexture = new CanvasTexture(canvas);
  leadedGlassTexture.colorSpace = SRGBColorSpace;
  leadedGlassTexture.wrapS = leadedGlassTexture.wrapT = RepeatWrapping;
  return leadedGlassTexture;
}

function dressLeadedGlass(mesh: Mesh, material: MeshStandardMaterial) {
  // Windows face +-x: planar UVs from world z (across) and y (up), ~0.45 m diamonds.
  const geometry = mesh.geometry;
  const positions = geometry.getAttribute('position');
  const uv = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    uv[i * 2] = positions.getZ(i) / .9;
    uv[i * 2 + 1] = positions.getY(i) / .9;
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  const glass = leadedGlass();
  material.map = glass;
  material.emissiveMap = glass;
  material.color.set('#ffffff');
  material.emissive.set('#7d70b8');
  material.emissiveIntensity = .42;
  material.transparent = true;
  material.depthWrite = false;
  material.side = DoubleSide;
  material.roughness = .15;
  material.metalness = 0;
  material.envMapIntensity = .8;
  mesh.renderOrder = 3;
  mesh.castShadow = false;
  mesh.userData.noShadow = true;
}

/** Fine horizontal sheet lines for the page edges: one thin line per leaf, cream tones varying slightly. */
function pageEdges() {
  const canvas = document.createElement('canvas');
  canvas.width = 16; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  let seed = 3;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < 256; y += 2) {
    const shade = 150 + random() * 55;
    ctx.fillStyle = `rgb(${shade}, ${shade * .9 | 0}, ${shade * .72 | 0})`;
    ctx.fillRect(0, y, 16, 1);
    ctx.fillStyle = `rgb(${shade * .55 | 0}, ${shade * .48 | 0}, ${shade * .38 | 0})`;
    ctx.fillRect(0, y + 1, 16, 1);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/** The grimoire: the generated two-page spread across both page tops, sheet lines on the edges. */
function dressTomePages(mesh: Mesh, material: MeshStandardMaterial, loader: TextureLoader) {
  const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const positions = geometry.getAttribute('position');
  const uv = new Float32Array(positions.count * 2);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const tops: number[] = [], edges: number[] = [];
  for (let i = 0; i < positions.count; i += 3) {
    a.fromBufferAttribute(positions, i); b.fromBufferAttribute(positions, i + 1); c.fromBufferAttribute(positions, i + 2);
    const n = b.sub(a).cross(c.sub(a)).normalize();
    const top = Math.abs(n.y) > .7;
    (top ? tops : edges).push(i, i + 1, i + 2);
    for (let j = i; j < i + 3; j++) {
      const x = positions.getX(j), y = positions.getY(j), z = positions.getZ(j);
      if (top) {
        // Left to right across the spread; the bottom of the image faces the reader (+z).
        uv[j * 2] = (x - min.x) / (max.x - min.x);
        uv[j * 2 + 1] = (max.z - z) / (max.z - min.z);
      } else {
        // Edges: run along the face horizontally; the 128 sheet lines stack up the block's height.
        uv[j * 2] = (Math.abs(n.x) > Math.abs(n.z) ? z : x) * 4;
        uv[j * 2 + 1] = (y - min.y) / (max.y - min.y);
      }
    }
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex([...tops, ...edges]);
  geometry.clearGroups();
  geometry.addGroup(0, tops.length, 0);
  geometry.addGroup(tops.length, edges.length, 1);
  mesh.geometry = geometry;

  const pages = loader.load(import.meta.env.BASE_URL + 'textures/tome-pages.jpg');
  pages.colorSpace = SRGBColorSpace;
  material.map = pages;
  material.color.set('#8c7a5e');   // dark enough that candlelight two hand-spans away does not blow it out
  material.roughness = .9;
  material.envMapIntensity = .1;
  // The faintest unnatural glow from the pages themselves: noticed, not seen.
  material.emissiveMap = pages;
  material.emissive.set('#5e7a62');
  material.emissiveIntensity = .05;
  const edgeMaterial = material.clone();
  edgeMaterial.map = pageEdges();
  edgeMaterial.emissiveMap = null;
  edgeMaterial.emissiveIntensity = 0;
  edgeMaterial.color.set('#9a8a70');
  mesh.material = [material, edgeMaterial];
}

const bookRows = new Map<string, MeshStandardMaterial>();
// Warm candlelight pushes everything red, so the tints are spread wide: plain, aged black, cool green.
const BOOK_TINT: Record<string, string> = { 'Book row': '#b2a290', 'Book row red': '#625c62', 'Book row green': '#78a08c' };

/**
 * Runs of books on the shelves (public/textures/book-row.jpg: generated spines, two rows to a tile, the
 * lower one up to v = .434). Each face shows one whole row over its height, chosen and offset by a hash
 * of where it stands, so neighbouring runs never line up; the three materials tint the leather.
 */
function dressBookRows(mesh: Mesh, original: MeshStandardMaterial, loader: TextureLoader, anisotropy: number) {
  let material = bookRows.get(original.name);
  if (!material) {
    material = original.clone();
    const map = loader.load(import.meta.env.BASE_URL + 'textures/book-row.jpg');
    map.colorSpace = SRGBColorSpace; map.wrapS = RepeatWrapping; map.anisotropy = Math.min(anisotropy, 8);
    material.map = map;
    material.color.set(BOOK_TINT[original.name] ?? '#a8988a');
    material.roughness = .82; material.metalness = 0; material.envMapIntensity = .1;
    bookRows.set(original.name, material);
  }
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const p = g.getAttribute('position'), uv = new Float32Array(p.count * 2);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), across = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const ys = [a.y, b.y, c.y], bottom = Math.min(...ys), height = Math.max(...ys) - bottom;
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    across.set(n.z, 0, -n.x);
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0); else across.normalize();
    const us = [a.dot(across), b.dot(across), c.dot(across)], left = Math.min(...us);
    // One hash per face: both triangles of a quad share its bounding box.
    const seed = Math.abs(Math.sin(left * 12.9898 + bottom * 78.233 + Math.round(a.x + a.z) * 3.7) * 43758.5) % 1;
    const [v0, v1] = seed < .5 ? [.445, .99] : [.01, .425];
    for (let j = 0; j < 3; j++) {
      const top = Math.abs(n.y) > .5;
      // Tops and bottoms take a thin sliver of the spine colours (page edges in shadow).
      uv[(i + j) * 2] = seed * 7 + (us[j] - left) / .9;
      uv[(i + j) * 2 + 1] = top ? v1 - .02 : v0 + (v1 - v0) * ([a.y, b.y, c.y][j] - bottom) / Math.max(height, 1e-4);
    }
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  mesh.geometry = g; mesh.material = material;
}
