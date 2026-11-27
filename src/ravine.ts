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

export function dressWindows(mesh: Mesh, material: MeshStandardMaterial) {
  // The atlas holds a dark opening and two candlelit variants with identical stonework.
  const canvas = document.createElement('canvas');
  canvas.width=384; canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  for(let i=0;i<3;i++) {
    ctx.save(); ctx.translate(i*128,0);
    ctx.beginPath(); ctx.moveTo(6,250); ctx.lineTo(6,88);
    ctx.quadraticCurveTo(12,52,64,6); ctx.quadraticCurveTo(116,52,122,88);
    ctx.lineTo(122,250); ctx.closePath(); ctx.fillStyle='#504b42';ctx.fill();
    ctx.save();ctx.translate(9,14);ctx.scale(.86,.91);
    ctx.fillStyle='#171b1d';ctx.fill();ctx.restore();
    for(const x of [30,70]) {
      const pane=ctx.createLinearGradient(0,65,0,236);
      pane.addColorStop(0,i===0?'#101921':'#38271d');
      pane.addColorStop(1,i===0?'#283037':i===1?'#bf8244':'#855735');
      ctx.fillStyle=pane;ctx.beginPath();ctx.moveTo(x,235);ctx.lineTo(x,100);
      ctx.quadraticCurveTo(x+2,83,x+14,67);ctx.quadraticCurveTo(x+28,83,x+28,100);
      ctx.lineTo(x+28,235);ctx.fill();
      ctx.fillStyle='#201f1c';for(const y of [126,176,214])ctx.fillRect(x,y,28,3);
    }
    ctx.fillStyle='#686157';ctx.fillRect(2,245,124,7);ctx.restore();
  }
  const atlas=new CanvasTexture(canvas);atlas.colorSpace=SRGBColorSpace;
  material.map=atlas;material.color.set(0xffffff);material.emissiveMap=atlas;
  material.emissive.set(0xffffff);material.emissiveIntensity=1.35;material.alphaTest=.45;
  const g=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
  const p=g.getAttribute('position'),uv=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i+=3) {
    const xs=[0,1,2].map(j=>p.getX(i+j)), ys=[0,1,2].map(j=>p.getY(i+j));
    const left=Math.min(...xs),bottom=Math.min(...ys),w=Math.max(...xs)-left,h=Math.max(...ys)-bottom;
    if(w<.001||h<.001)continue;
    const hash=Math.abs(Math.sin(left*78.23+bottom*14.13+p.getZ(i)*.6)*43758.54)%1;
    const tile=hash<.38?0:hash<.75?1:2;
    for(let j=0;j<3;j++){
      uv[(i+j)*2]=(tile+.003+.994*(xs[j]-left)/w)/3;
      uv[(i+j)*2+1]=.003+.994*(ys[j]-bottom)/h;
    }
  }
  g.setAttribute('uv',new BufferAttribute(uv,2));mesh.geometry=g;
}
