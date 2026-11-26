import { BufferAttribute, CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';

// Sample the cliff volume continuously across faces, with a different shape at each scale.
export function shadeRavine(material: MeshStandardMaterial) {
  material.color.set('#4c4756');
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 cliffPosition;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\ncliffPosition = (modelMatrix * vec4(position, 1.)).xyz;');
    shader.fragmentShader = `
      varying vec3 cliffPosition;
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
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 p = cliffPosition;
      float mass = cliffNoise(p*.068);
      float strata = cliffNoise(p*vec3(.16,.85,.19)+mass*2.);
      float fissure = smoothstep(.02,.14,abs(strata-.48));
      float grit = cliffNoise(p*2.8);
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
