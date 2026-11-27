import { BufferAttribute, CanvasTexture, Color, Mesh, MeshStandardMaterial, SRGBColorSpace, type Texture } from 'three';

/**
 * Rock for the displaced terrain: triplanar texturing (colour, roughness and normal projected
 * along the three world axes and blended by surface angle), so the dense indexed mesh needs no UVs,
 * plus layered 3D noise for mass, strata and fissures.
 */
export function shadeRavine(material: MeshStandardMaterial, maps: { color: Texture; normal: Texture; rough: Texture }, scale = 9,
  haze?: { color: Color; density: number }) {
  material.color.set('#4c4756');
  material.map = null; material.normalMap = null; material.roughnessMap = null;
  material.roughness = .92;
  const uniforms = { cliffColor: { value: maps.color }, cliffNormalMap: { value: maps.normal }, cliffRough: { value: maps.rough }, cliffScale: { value: 1 / scale },
    hazeColor: { value: haze?.color ?? new Color() }, hazeDensity: { value: haze?.density ?? 0 } };
  // Distant ranges use their own gentler haze: scene fog would flatten everything past ~300 m.
  if (haze) material.fog = false;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 cliffPosition;\nvarying vec3 cliffNormal;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      cliffPosition = (modelMatrix * vec4(position, 1.)).xyz;
      cliffNormal = mat3(modelMatrix) * objectNormal;`);
    shader.fragmentShader = `
      varying vec3 cliffPosition;
      varying vec3 cliffNormal;
      uniform sampler2D cliffColor, cliffNormalMap, cliffRough;
      uniform float cliffScale;
      uniform vec3 hazeColor;
      uniform float hazeDensity;
      float cliffHash(vec3 p) {
        p = fract(p * .1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float cliffNoise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        vec4 h = vec4(cliffHash(i), cliffHash(i+vec3(0,1,0)), cliffHash(i+vec3(0,0,1)), cliffHash(i+vec3(0,1,1)));
        i.x += 1.;
        h = mix(h, vec4(cliffHash(i), cliffHash(i+vec3(0,1,0)), cliffHash(i+vec3(0,0,1)), cliffHash(i+vec3(0,1,1))), f.x);
        return mix(mix(h.x,h.y,f.y),mix(h.z,h.w,f.y),f.z);
      }
      // Degenerate (decimated) triangles can carry zero-length normals; never normalize zero.
      vec3 cliffN() { float l = length(cliffNormal); return l > 1e-5 ? cliffNormal / l : vec3(0., 1., 0.); }
      vec3 cliffWeights() { vec3 w = pow(abs(cliffN()), vec3(4.)); return w / max(w.x + w.y + w.z, 1e-5); }
      vec4 cliffSample(sampler2D map, vec3 w) {
        vec3 p = cliffPosition * cliffScale;
        return texture2D(map, p.zy) * w.x + texture2D(map, p.xz) * w.y + texture2D(map, p.xy) * w.z;
      }
    ` + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 cliffW = cliffWeights();
        diffuseColor *= cliffSample(cliffColor, cliffW);`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness * cliffSample(cliffRough, cliffW).g;`)
      .replace('#include <normal_fragment_maps>', `
        // Whiteout-blended triplanar normal map, built in world space then moved to view space.
        vec3 wn = cliffN();
        vec3 p = cliffPosition * cliffScale;
        vec2 nX = (texture2D(cliffNormalMap, p.zy).xy * 2. - 1.) * 1.3;
        vec2 nY = (texture2D(cliffNormalMap, p.xz).xy * 2. - 1.) * 1.3;
        vec2 nZ = (texture2D(cliffNormalMap, p.xy).xy * 2. - 1.) * 1.3;
        vec3 tX = vec3(nX + wn.zy, wn.x), tY = vec3(nY + wn.xz, wn.y), tZ = vec3(nZ + wn.xy, wn.z);
        vec3 blended = tX.zyx * cliffW.x + tY.xzy * cliffW.y + tZ.xyz * cliffW.z;
        vec3 worldNormal = dot(blended, blended) > 1e-10 ? normalize(blended) : wn;
        normal = normalize((viewMatrix * vec4(worldNormal, 0.)).xyz);`)
      .replace('#include <fog_fragment>', haze ? `
        // Each farther layer sinks deeper into the violet haze; the feet vanish into the abyss mist.
        float hazeDistance = distance(cliffPosition, cameraPosition);
        float hazeAmount = 1. - exp(-hazeDistance * hazeDensity);
        hazeAmount = max(hazeAmount, smoothstep(30., -60., cliffPosition.y) * .92);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor, hazeAmount);` : '#include <fog_fragment>')
      .replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 cp = cliffPosition;
      float mass = cliffNoise(cp*.068);
      float strata = cliffNoise(cp*vec3(.16,.85,.19)+mass*2.);
      float fissure = smoothstep(.02,.14,abs(strata-.48));
      float grit = cliffNoise(cp*2.8);
      diffuseColor.rgb *= (.46+.48*mass+.24*strata+.18*grit)*mix(.68,1.,fissure);
      diffuseColor.rgb += vec3(.012,.009,.004)*smoothstep(.52,.78,mass);
    `);
  };
}

type WindowDesign = 'single' | 'pair' | 'triple';
/** Height / width per design; must match WINDOW_RATIO in scripts/blender/generate_scene.py. */
const WINDOW_RATIO: Record<WindowDesign, number> = { single: 3.6, pair: 2.5, triple: 1.9 };
const TILE_W = 256;
// Light per tile: 0 dark, 1 one candle, 2 warm, 3 bright. Roughly a third of windows are dark.
const TILE_LIGHT = [0, 0, 0, 1, 1, 2, 2, 2, 3, 3];
// Glass colours [top, bottom] per light level: deep amber to ember red, never lemon yellow.
const WINDOW_GLASS: [string, string][] = [
  ['#06070b', '#0f111a'], ['#160a06', '#4a2312'], ['#2c1209', '#9a4a1e'], ['#4a1c0a', '#d27434'],
  ['#1f0d07', '#6e3418'],   // 4: low, between one candle and warm
];
/** How strongly each light level's candle hot spot shows (index as WINDOW_GLASS). */
const SPOT = [0, 1, 2, 3, 1.5];

function seeded(seed: number) {
  let t = seed * 9301 + 49297;
  return () => { t = (t * 9301 + 49297) % 233280; return t / 233280; };
}

/** A pointed arch from x=l..r, springing at `spring`, apex at `apex`, down to `bottom`. */
function arch(ctx: CanvasRenderingContext2D, l: number, r: number, spring: number, apex: number, bottom: number) {
  const mid = (l + r) / 2, c = apex + (spring - apex) * .35;
  ctx.moveTo(l, bottom); ctx.lineTo(l, spring);
  ctx.quadraticCurveTo(l, c, mid, apex); ctx.quadraticCurveTo(r, c, r, spring);
  ctx.lineTo(r, bottom); ctx.closePath();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }

/** The glass openings of each design (lights plus tracery), as one path. */
function openings(ctx: CanvasRenderingContext2D, design: WindowDesign, W: number, H: number) {
  const spring = W * .62;
  ctx.beginPath();
  if (design === 'single') {
    arch(ctx, 40, W - 40, spring + 20, 46, H - 26);
  } else if (design === 'pair') {
    const s = spring + 64;
    arch(ctx, 34, W / 2 - 7, s, s - 70, H - 26);
    arch(ctx, W / 2 + 7, W - 34, s, s - 70, H - 26);
    // Trefoil in the head.
    const cy = spring * .62;
    circle(ctx, W / 2, cy - 18, 20); circle(ctx, W / 2 - 21, cy + 10, 20); circle(ctx, W / 2 + 21, cy + 10, 20);
  } else {
    const s = spring + 70, lw = (W - 68 - 2 * 14) / 3;
    for (let i = 0; i < 3; i++) {
      const l = 34 + i * (lw + 14);
      arch(ctx, l, l + lw, s + (i === 1 ? -14 : 0), s - (i === 1 ? 70 : 52), H - 26);
    }
    // Oculus with a quatrefoil.
    const cx = W / 2, cy = spring * .55;
    for (const [dx, dy] of [[0, -17], [0, 17], [-17, 0], [17, 0]]) circle(ctx, cx + dx, cy + dy, 16);
  }
}

/** Gothic window tile. `glow` draws the emissive map: stone black, only lit glass bright. */
function drawWindow(ctx: CanvasRenderingContext2D, design: WindowDesign, light: number, seed: number, glow: boolean) {
  const W = TILE_W, H = Math.round(W * WINDOW_RATIO[design]), random = seeded(seed);
  const spring = W * .62;
  ctx.clearRect(0, 0, W, H);
  // Stone: outer arch (alpha shape), then a darker inner reveal.
  ctx.beginPath(); arch(ctx, 0, W, spring, 0, H); ctx.fillStyle = glow ? '#000' : '#3e3933'; ctx.fill();
  ctx.beginPath(); arch(ctx, 14, W - 14, spring + 8, 20, H - 12); ctx.fillStyle = glow ? '#000' : '#1d1a17'; ctx.fill();
  // Glass.
  ctx.save(); openings(ctx, design, W, H); ctx.clip();
  const [top, bottom] = WINDOW_GLASS[light];
  const glass = ctx.createLinearGradient(0, 0, 0, H);
  glass.addColorStop(0, glow && !light ? '#000' : top); glass.addColorStop(1, glow && !light ? '#000' : bottom);
  ctx.fillStyle = glass; ctx.fillRect(0, 0, W, H);
  if (light) {
    // A candle somewhere low in the room: a soft hot spot.
    const hx = W * (.25 + random() * .5), hy = H * (.62 + random() * .25);
    const level = SPOT[light];
    const spot = ctx.createRadialGradient(hx, hy, 0, hx, hy, W * (.35 + level * .12));
    spot.addColorStop(0, `rgba(255,176,96,${.25 + level * .12})`); spot.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = spot; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    // Sometimes a curtain or a shape inside blocks part of the light.
    if (random() < .45) {
      const cx = random() < .5 ? 0 : W * (.55 + random() * .2);
      ctx.fillStyle = 'rgba(8,4,3,.72)'; ctx.fillRect(cx, H * (.15 + random() * .3), W * (.18 + random() * .25), H);
    }
  }
  // Leaded quarries: each pane a slightly different tint and thickness of glass.
  const q = 24;
  for (let j = 0; j * q / 2 < H + q; j++) {
    for (let i = -1; i * q < W + q; i++) {
      const cx = i * q + (j % 2) * q / 2, cy = j * q / 2;
      ctx.beginPath(); ctx.moveTo(cx, cy - q / 2); ctx.lineTo(cx + q / 2, cy); ctx.lineTo(cx, cy + q / 2); ctx.lineTo(cx - q / 2, cy); ctx.closePath();
      const v = random();
      ctx.fillStyle = v < .5 ? `rgba(0,0,0,${v * .5})` : `rgba(255,170,90,${(v - .5) * (light ? .18 : .04)})`;
      ctx.fill();
      ctx.strokeStyle = '#0b0907'; ctx.lineWidth = 2.2; ctx.stroke();
    }
  }
  ctx.fillStyle = '#100d0a';
  for (const f of design === 'single' ? [.5, .74] : [.58, .8]) ctx.fillRect(0, H * f, W, 5);   // saddle bars
  ctx.restore();
  // Tracery edges: a thin stone outline round every opening.
  ctx.save(); openings(ctx, design, W, H); ctx.strokeStyle = glow ? '#000' : '#4a443c'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
}

const windowAtlases = new Map<string, [CanvasTexture, CanvasTexture]>();
function windowAtlas(design: WindowDesign, lights: number[]) {
  const key = design + lights.join('');
  if (!windowAtlases.has(key)) {
    const make = (glow: boolean) => {
      const W = TILE_W, H = Math.round(W * WINDOW_RATIO[design]);
      const canvas = document.createElement('canvas'); canvas.width = W * lights.length; canvas.height = H;
      const ctx = canvas.getContext('2d')!;
      lights.forEach((light, i) => { ctx.save(); ctx.translate(i * W, 0); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); drawWindow(ctx, design, light, i * 17 + light + 1, glow); ctx.restore(); });
      const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8;
      return texture;
    };
    windowAtlases.set(key, [make(false), make(true)]);
  }
  return windowAtlases.get(key)!;
}

export function dressWindows(mesh: Mesh, material: MeshStandardMaterial) {
  const name = material.name.toLowerCase();
  const design: WindowDesign = name.includes('single') ? 'single' : name.includes('triple') ? 'triple' : 'pair';
  // The belfry is always lit; everything else picks a lighting per window.
  // Named overrides fix the light of hand-placed windows (the gate front).
  const lights = name.includes('lantern') ? [3, 2] : name.includes(' dim') ? [1] : name.includes(' low') ? [4] : TILE_LIGHT;
  const [map, glow] = windowAtlas(design, lights);
  material.map = map; material.emissiveMap = glow;
  material.color.set(0xffffff); material.emissive.set(0xffffff); material.emissiveIntensity = 1.15;
  material.alphaTest = .45; material.roughness = .7; material.envMapIntensity = .3;   // old glass: dull, not a mirror
  const tiles = lights.length;
  const g=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
  const p=g.getAttribute('position'),uv=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i+=3) {
    const xs=[0,1,2].map(j=>p.getX(i+j)), ys=[0,1,2].map(j=>p.getY(i+j));
    // A window quad's two triangles share their bounding box, so both map to the same tile.
    const tri=[0,1,2].map(j=>p.getZ(i+j));
    const left=Math.min(...xs),bottom=Math.min(...ys),w=Math.max(...xs)-left,h=Math.max(...ys)-bottom;
    if(w<.001||h<.001)continue;
    const hash=Math.abs(Math.sin(left*78.23+bottom*14.13+Math.max(...tri)*.6)*43758.54)%1;
    const tile=Math.floor(hash*tiles);
    for(let j=0;j<3;j++){
      uv[(i+j)*2]=(tile+.003+.994*(xs[j]-left)/w)/tiles;
      uv[(i+j)*2+1]=.003+.994*(ys[j]-bottom)/h;
    }
  }
  g.setAttribute('uv',new BufferAttribute(uv,2));mesh.geometry=g;
}
