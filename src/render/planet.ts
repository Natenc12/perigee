// Terrain and ocean meshes with their shaders.
import { FACES, N, R, grid, faceDir } from '../core/grid.ts';
import { V3, cross, norm, sub } from '../core/math.ts';
import type { Paint } from '../sim/terrain.ts';
import type { World } from '../sim/world.ts';
import { GL, Prog, bindTex, buffer, half, program, texture } from './gl.ts';
import { FRAME, LIGHT, NOISE } from './glsl.ts';

const M = N + 2;

const TERRAIN_VS = `${FRAME}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aPaint; layout(location=3) in vec4 aST; /* s,t,face,height */
out vec3 vP,vN; out vec4 vPaint; out vec3 vST; out float vH;
void main(){ vP=aPos; vN=aNor; vPaint=aPaint; vST=aST.xyz; vH=aST.w; gl_Position=uVP*vec4(aPos,1.); }`;
const TERRAIN_FS = `${FRAME}${NOISE}${LIGHT}
in vec3 vP,vN; in vec4 vPaint; in vec3 vST; in float vH; layout(location=0) out vec4 o;
uniform sampler2DArray uSea; uniform vec3 cSand,cWet,cGrass,cMeadow,cRock,cPath,cStone,cGarden,cSnow; uniform float uSnow;
void main(){
  vec3 n=normalize(vN), up=normalize(vP); float slope=1.-dot(n,up);
  vec4 sea=texture(uSea,vec3((vST.xy*${N}.+1.)/${M}.,vST.z));
  float g=vn(vP*9.), g2=vn(vP*31.), big=vn(vP*1.7+4.);
  // Colour blocks, cut along wandering lines the way a carver would.
  float h=vH+(g-.5)*.13+(g2-.5)*.05;
  vec3 a=cSand; a=mix(a,cSand*1.07,smoothstep(.0,.01,h-.04));
  float gr=smoothstep(.215,.235,h); a=mix(a,cGrass,gr);
  a=mix(a,cMeadow,gr*smoothstep(.52,.56,h+(big-.5)*.5));
  float tuft=smoothstep(.80,.83,vn(vP*vec3(22.)))*gr*.5; a=mix(a,a*.80,tuft);
  float rk=smoothstep(.30,.34,slope+(g-.5)*.10); a=mix(a,cRock,rk);
  // Strata: engraved lines on steep faces
  float st=abs(fract(vH*7.5+g*.35)-.5)*2.; float fw=fwidth(vH*7.5)*1.2; a=mix(a,a*.62,rk*(1.-smoothstep(fw,fw+.22,st))*.75);
  a=mix(a,cGarden,vPaint.z*smoothstep(.35,.5,vPaint.z+(g-.5)*.4));
  float pth=smoothstep(.34,.46,vPaint.x+(g2-.5)*.25+(g-.5)*.2); a=mix(a,cPath*(.94+.1*g2),pth*(1.-rk*.6));
  float stn=smoothstep(.4,.5,vPaint.y); if(stn>.01){ vec2 q=vST.xy*150.; q.x+=mod(floor(q.y),2.)*.5; vec2 f=abs(fract(q)-.5); float jl=smoothstep(.40,.47,max(f.x,f.y)); a=mix(a,cStone*(.9+.2*h21(floor(q)+vST.z*7.))*(1.-.35*jl),stn); }
  float sn=max(vPaint.w,uSnow*smoothstep(.16,.24,h)*(1.-smoothstep(.36,.46,slope))); a=mix(a,cSnow,smoothstep(.4,.55,sn+(g-.5)*.3));
  // The sea leaves the sand dark for a while.
  float wet=max(sea.w,smoothstep(.05,.0,vH-sea.x)); a=mix(a,mix(a*.62,cWet,.5*(1.-gr)),smoothstep(.15,.55,wet+(g-.5)*.3)*(1.-.5*gr));
  float under=smoothstep(.0,.5,sea.x-vH); a=mix(a,cWet*.8,under*.6);
  vec3 c=shadeSurface(a,vP,n,.32,g2*.6+g*.4);
  o=vec4(c,1.);
}`;

const WATER_VS = `${FRAME}${NOISE}
layout(location=0) in vec3 aDir; layout(location=1) in vec3 aST; uniform sampler2DArray uSea;
out vec3 vP,vD; out vec3 vST; out vec4 vSea;
void main(){ vec4 s=textureLod(uSea,vec3((aST.xy*${N}.+1.)/${M}.,aST.z),0.); vSea=s; vD=aDir; vST=aST;
  float sw=(vn(aDir*9.+vec3(0,T*.35,0))-.5)*.05+(vn(aDir*21.-vec3(T*.5,0,0))-.5)*.022; vP=aDir*(${R.toFixed(1)}+s.x+sw*.55); gl_Position=uVP*vec4(vP,1.); }`;
const WATER_FS = `${FRAME}${NOISE}${LIGHT}
in vec3 vP,vD; in vec3 vST; in vec4 vSea; layout(location=0) out vec4 o;
uniform sampler2DArray uSea,uGround,uFlow; uniform vec3 cDeep,cSea,cShallow,cFoam,cIce; uniform float uTH,uPull;
uniform vec3 uU[6],uV[6];
float line(float v,float w){ float f=fwidth(v); return 1.-smoothstep(w*f,(w+1.1)*f,abs(fract(v-.5)-.5)); }
void main(){
  vec2 uv=(vST.xy*${N}.+1.)/${M}.; vec4 s=texture(uSea,vec3(uv,vST.z)); float gh=texture(uGround,vec3((vST.xy*uTH+1.)/(uTH+2.),vST.z)).x;
  float dep=length(vP)-${R.toFixed(1)}-gh; if(dep<-.01) discard;
  vec4 fl=texture(uFlow,vec3(uv,vST.z)); float ice=smoothstep(.45,.55,fl.w);
  vec3 up=normalize(vP), V=normalize(uEye.xyz-vP), L=keyDir();
  // surface slope from the simulation + printed ripples that drift with the current
  vec3 d=vD; vec3 dr=fl.xyz*.10; float ph=fract(T*.22), ph2=fract(T*.22+.5), bl=abs(ph*2.-1.);
  vec3 q0=d*13.-dr*(ph-.5)*13.+vec3(0,T*.10,0), q1=d*13.-dr*(ph2-.5)*13.+vec3(3.7,T*.10,1.1);
  float r0=mix(vn(q0)+.5*vn(q0*2.3),vn(q1)+.5*vn(q1*2.3),bl)/1.5;
  float e=.018; vec3 tx=normalize(cross(up,abs(up.y)<.9?vec3(0,1,0):vec3(1,0,0))), ty=cross(up,tx);
  vec3 q=d*26.+vec3(T*.33,0,-T*.21); float n0=vn(q), nx=vn(q+tx*.35)-n0, ny=vn(q+ty*.35)-n0;
  float calm=mix(1.,.15,ice); vec3 n=normalize(up-(tx*nx+ty*ny)*.42*calm-(dFdx(s.x)*0.)*up);
  float macro=dot(up,L), day=smoothstep(-.5,.45,macro);
  // Bokashi: depth wiped from jade through blue to near-black blue
  float dd=dep+(r0-.5)*.10; vec3 c=mix(cShallow,cSea,smoothstep(.02,.62,dd)); c=mix(c,cDeep,smoothstep(.45,1.7,dd));
  c*=mix(.80,1.12,day);
  // carved water lines: isobaths near shore, wandering grain offshore
  float shore=exp(-max(0.,dep)*2.1); float iso=line(sqrt(max(dep,0.))*5.2-T*.05+(r0-.5)*.7,.35)*smoothstep(.02,.07,dep)*shore;
  // Offshore the block is combed in long arcs concentric with the moon: the drawing shows the pull.
  float th=acos(clamp(dot(up,uMoon.xyz),-1.,1.)); vec3 mx=normalize(cross(uMoon.xyz,abs(uMoon.y)<.9?vec3(0,1,0):vec3(1,0,0))), my=cross(uMoon.xyz,mx); float az=atan(dot(up,my),dot(up,mx));
  float warp=(vn(d*3.1+4.)-.5)*1.1+(r0-.5)*.55; float v=th*15.+warp+T*.05*(th<1.5708?1.:-1.); float id=floor(v+.5);
  float seg=vn(vec3(az*sin(max(th,.05))*7.+id*3.7,id*1.31,T*.05)); float brk=smoothstep(.46,.60,seg+(vn(d*2.3+T*.015)-.5)*.35); float wd=.25+1.1*smoothstep(.5,.9,seg);
  float gl=line(v,wd)*brk*(1.-shore)*smoothstep(.04,.2,min(th,3.1416-th));
  float sp=clamp(s.y*.30,0.,1.); c=mix(c,mix(cShallow,cFoam,.30),(iso*.75+gl*(.26+sp*.35))*(.35+.65*day));
  // The pull made visible while the moon is being moved: rings of high water, and the low road between them.
  if(uPull>0.){ float hi=max(line(th*7.64,.8),0.)*smoothstep(1.0,.2,min(th,3.1416-th)); float lo=smoothstep(.016,.007,abs(th-1.5708)); float dash=step(.38,fract(az*18.)); c=mix(c,cFoam,uPull*(hi*.30+lo*dash*.75)); }
  // foam: white paper left uncut, torn into lace
  float lace=vn(d*34.+dr*2.+vec3(0,T*.25,0))*.6+vn(d*71.-vec3(T*.3,0,0))*.4;
  float dsh=max(dep,0.)/max(length(vec2(dFdx(dep),dFdy(dep)))/max(length(dFdx(vP))+length(dFdy(vP)),1e-5)*2.,.02); float ed=1.-smoothstep(.02,.035+.06*r0,dsh); float fm=smoothstep(.0,.10,s.z*.62+sp*.16*shore-.10-lace*.55)*smoothstep(.62,.40,lace); float lap=line(sqrt(max(dep,0.))*3.-T*.16,.8)*smoothstep(.20,.05,dep)*smoothstep(.48,.62,r0+.12);
  float f=max(max(ed,fm*.85),lap*.75);
  float sh=mix(1.,shadowAt(vP,up),.75*smoothstep(.05,.5,macro))*eclipseAt(vP);
  vec3 lit=c*(uLightCol.rgb*uLightCol.w*(.50+.40*day)*mix(.55,1.,sh)+uFill.rgb*uFill.w*.75);
  lit=mix(lit,cFoam*(uLightCol.rgb*.75*day*mix(.6,1.,sh)+uFill.rgb*uFill.w*.8+.06),f*(1.-ice));
  // skin ice: frost ferns creeping over water that is about to freeze
  float fz=clamp(fl.w*2.6,0.,1.); if(fz>.02&&ice<1.){ float fn=vn(d*24.)*.5+vn(d*58.+7.)*.32+vn(d*8.)*.18, th2=mix(.86,.34,fz), fe=smoothstep(th2-.035,th2+.035,fn); lit=mix(lit,cIce*(uLightCol.rgb*(.30+.5*day)*mix(.6,1.,sh)+uFill.rgb*uFill.w*.8),fe*.72); }
  if(ice>.0){ float cr=line(vn(d*7.+2.)*3.+vn(d*19.)*.8,.5); vec3 ic=mix(cIce*.86,cIce,smoothstep(.3,.7,vn(d*11.)));ic=mix(ic,cSea,cr*.55); lit=mix(lit,shadeSurface(ic,vP,normalize(mix(n,up,.8)),.4,r0),ice); }
  // the light's road on the water: cut into glints
  vec3 H=normalize(L+V); float hu=max(0.,dot(up,H)); float road=pow(hu,70.)+.30*pow(hu,14.);
  vec3 sr=normalize(vec3(uVP[0][0],uVP[1][0],uVP[2][0])), su=normalize(vec3(uVP[0][1],uVP[1][1],uVP[2][1])); vec2 sq=vec2(dot(vP,sr),dot(vP,su)*(1.+1.4*(1.-dot(up,V))));
  float bars=vn(vec3(sq.x*1.25+T*.12,sq.y*7.5,T*.45))*.62+vn(vec3(sq.x*3.1-T*.2,sq.y*15.,T*.7+3.))*.38; float gg=road*.60+.06-bars; float gw=fwidth(gg)+.004;
  float cutg=smoothstep(-gw,gw,gg)*smoothstep(.02,.16,road); lit+=uLightCol.rgb*cutg*.80*smoothstep(-.12,.12,macro)*sh*(1.-ice*.6)*(1.-f*.6);
  // lamplight: warm pools and long wavering streaks toward the eye
  for(int i=0;i<uCount.x;i++){ vec3 lp=uLampP[i].xyz-vP; float ll=length(lp), rr=uLampP[i].w*2.1; if(ll>rr) continue; vec3 l=lp/ll; vec3 rf=reflect(-V,normalize(mix(up,n,.55))); float a=1.-ll/rr;
    vec3 side=normalize(cross(up,V)); float across=dot(l-rf,side), along=dot(l-rf,normalize(cross(side,up))); float k=exp(-across*across*55.)*exp(-along*along*2.4); 
    lit=mix(lit,uLampCol.rgb*uLampI[i].rgb*1.25,min(1.,uLampI[i].w)*smoothstep(.30,.5,k*(.6+.8*n0))*a*.95); lit+=uLampCol.rgb*uLampI[i].rgb*uLampI[i].w*a*a*.10; }
  float fr=pow(1.-max(0.,dot(up,V)),3.5); lit+=uHalo.rgb*fr*.32*(.25+.75*day);
  float al=mix(.42,.97,smoothstep(.0,.42,dep)); al=max(al,max(f,fr)); al=mix(al,1.,ice);
  al*=smoothstep(-.01,.012,dep); o=vec4(lit,al);
}`;
const DEPTH_FS = `out vec4 o; void main(){o=vec4(1);}`;
const TERRAIN_DEPTH_VS = `${FRAME} layout(location=0) in vec3 aPos; void main(){ gl_Position=uShadow*vec4(aPos,1.); }`;

export class Planet {
  private tp: Prog; private wp: Prog; private dp: Prog;
  private tVao!: WebGLVertexArrayObject; private tCount = 0; private wVao!: WebGLVertexArrayObject; private wCount = 0;
  private bufs: WebGLBuffer[] = [];
  seaTex: WebGLTexture; flowTex: WebGLTexture; groundTex: WebGLTexture | null = null;
  private sea?: Uint16Array; private flow?: Uint16Array; private wet = new Float32Array(6 * N * N);
  private Q = 160;
  /** 0..1 strength of the tide-ring overlay */ pull = 0;
  constructor(private gl: GL) {
    this.tp = program(gl, TERRAIN_VS, TERRAIN_FS, 'terrain'); this.wp = program(gl, WATER_VS, WATER_FS, 'water'); this.dp = program(gl, TERRAIN_DEPTH_VS, DEPTH_FS, 'terrain depth');
    const o = { w: M, h: M, layers: 6, internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
    this.seaTex = texture(gl, o); this.flowTex = texture(gl, o); this.buildWater();
  }
  programs() { return [this.tp, this.wp, this.dp]; }

  /** Sculpt the mesh for a world. Yields between faces so the chapter card can keep breathing. */
  *build(w: World, quality: number): Generator<number> {
    const gl = this.gl, Q = (this.Q = quality > 1 ? 168 : quality > 0 ? 128 : 96), S = Q + 3, V = Q + 1, vn = 6 * V * V;
    const pos = new Float32Array(vn * 3), nor = new Int8Array(vn * 4), paint = new Uint8Array(vn * 4), st = new Float32Array(vn * 4), idx = new Uint32Array(6 * Q * Q * 6), hs = new Uint16Array(6 * (Q + 2) * (Q + 2));
    const ext = new Float32Array(S * S * 3), eh = new Float32Array(S * S), pt: Paint = [0, 0, 0, 0]; let vi = 0, ii = 0;
    for (let f = 0; f < 6; f++) {
      const pc = new Uint8Array(S * S * 4);
      for (let j = 0; j < S; j++) { for (let i = 0; i < S; i++) {
        const d = faceDir(f, (i - 1) / Q, (j - 1) / Q), h = w.terrain.height(d, pt), k = j * S + i, r = R + h;
        eh[k] = h; ext[k * 3] = d[0] * r; ext[k * 3 + 1] = d[1] * r; ext[k * 3 + 2] = d[2] * r; for (let m = 0; m < 4; m++) pc[k * 4 + m] = Math.min(255, pt[m] * 255);
      } if (j % 40 === 39) yield (f + j / S) / 6; }
      const base = vi;
      for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
        const k = (j + 1) * S + i + 1, P = (q: number): V3 => [ext[q * 3], ext[q * 3 + 1], ext[q * 3 + 2]];
        const n = norm(cross(sub(P(k + 1), P(k - 1)), sub(P(k + S), P(k - S))));
        pos.set(P(k), vi * 3); nor[vi * 4] = n[0] * 127; nor[vi * 4 + 1] = n[1] * 127; nor[vi * 4 + 2] = n[2] * 127;
        paint.set(pc.subarray(k * 4, k * 4 + 4), vi * 4); st.set([i / Q, j / Q, f, eh[k]], vi * 4); vi++;
      }
      for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const a = base + j * V + i, b = a + 1, c = a + V, e = c + 1; if ((i + j) & 1) { idx.set([a, b, e, a, e, c], ii); } else idx.set([a, b, c, b, e, c], ii); ii += 6; }
      // height texture: texel centres at (i+.5)/Q with a one-texel border
      const T2 = Q + 2, u = (x: number) => x * Q + 1;
      for (let j = 0; j < T2; j++) for (let i = 0; i < T2; i++) {
        const x = Math.min(S - 1.001, Math.max(0, u((i - 0.5) / Q))), y = Math.min(S - 1.001, Math.max(0, u((j - 0.5) / Q))), X = x | 0, Y = y | 0, a = x - X, b = y - Y, k = Y * S + X;
        hs[f * T2 * T2 + j * T2 + i] = half((eh[k] * (1 - a) + eh[k + 1] * a) * (1 - b) + (eh[k + S] * (1 - a) + eh[k + S + 1] * a) * b);
      }
      yield (f + 1) / 6;
    }
    for (const b of this.bufs) gl.deleteBuffer(b); if (this.tVao) gl.deleteVertexArray(this.tVao);
    this.tVao = gl.createVertexArray()!; gl.bindVertexArray(this.tVao); this.bufs = [];
    const at = (l: number, data: ArrayBufferView, size: number, type: number, nrm = false) => { this.bufs.push(buffer(gl, data)); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, type, nrm, 0, 0); };
    at(0, pos, 3, gl.FLOAT); gl.bindBuffer(gl.ARRAY_BUFFER, null); this.bufs.push(buffer(gl, nor)); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0);
    at(2, paint, 4, gl.UNSIGNED_BYTE, true); at(3, st, 4, gl.FLOAT); this.bufs.push(buffer(gl, idx, gl.ELEMENT_ARRAY_BUFFER)); gl.bindVertexArray(null); this.tCount = idx.length;
    if (this.groundTex) gl.deleteTexture(this.groundTex);
    this.groundTex = texture(gl, { w: Q + 2, h: Q + 2, layers: 6, internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, data: hs }); this.wet.fill(0);
  }
  private buildWater() {
    const gl = this.gl, Q = 96, V = Q + 1, dir = new Float32Array(6 * V * V * 3), st = new Float32Array(6 * V * V * 3), idx = new Uint32Array(6 * Q * Q * 6); let v = 0, k = 0;
    for (let f = 0; f < 6; f++) { const b = v; for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) { dir.set(faceDir(f, i / Q, j / Q), v * 3); st.set([i / Q, j / Q, f], v * 3); v++; } for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const a = b + j * V + i; idx.set([a, a + 1, a + V, a + 1, a + V + 1, a + V], k); k += 6; } }
    this.wVao = gl.createVertexArray()!; gl.bindVertexArray(this.wVao); buffer(gl, dir); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); buffer(gl, st); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); buffer(gl, idx, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); this.wCount = idx.length;
  }
  /** Push the simulated sea to the GPU. */
  upload(w: World, dt: number) {
    const gl = this.gl, W = w.water, dry = Math.exp(-dt * 0.22), ice = !!w.def.ice; let [sea, flow] = W.pack(dry, ice ? w.cold : null) ?? [];
    if (!sea || !flow) { // no WebAssembly: the same thing by hand
      const B = grid().border, wet = this.wet; sea = this.sea ??= new Uint16Array(B.length * 4); flow = this.flow ??= new Uint16Array(B.length * 4); for (let c = 0; c < wet.length; c++) wet[c] = W.d[c] > 0.015 ? 1 : wet[c] * dry;
      for (let i = 0, o = 0; i < B.length; i++, o += 4) { const c = B[i]; sea[o] = half(W.surf[c]); sea[o + 1] = half(W.speed[c]); sea[o + 2] = half(W.foam[c]); sea[o + 3] = half(wet[c]); flow[o] = half(W.vel[c * 3]); flow[o + 1] = half(W.vel[c * 3 + 1]); flow[o + 2] = half(W.vel[c * 3 + 2]); flow[o + 3] = !ice ? 0 : W.open[c] ? half(w.cold[c] * 0.4) : 0x3c00; }
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.seaTex); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, M, M, 6, gl.RGBA, gl.HALF_FLOAT, sea);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.flowTex); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, M, M, 6, gl.RGBA, gl.HALF_FLOAT, flow);
  }
  drawShadow() { this.dp.use(); this.gl.bindVertexArray(this.tVao); this.gl.drawElements(this.gl.TRIANGLES, this.tCount, this.gl.UNSIGNED_INT, 0); }
  drawTerrain(col: Record<string, number[]>, snow: number) {
    const gl = this.gl, p = this.tp; p.use(); bindTex(gl, 1, this.seaTex, gl.TEXTURE_2D_ARRAY); gl.uniform1i(p.u('uSea'), 1); gl.uniform1i(p.u('uShadowMap'), 0); gl.uniform1f(p.u('uSnow'), snow);
    for (const [k, v] of [['cSand', 'sand'], ['cWet', 'wet'], ['cGrass', 'grass'], ['cMeadow', 'meadow'], ['cRock', 'rock'], ['cPath', 'path'], ['cStone', 'stone'], ['cGarden', 'garden'], ['cSnow', 'snow']]) gl.uniform3fv(p.u(k), col[v]);
    gl.bindVertexArray(this.tVao); gl.drawElements(gl.TRIANGLES, this.tCount, gl.UNSIGNED_INT, 0);
  }
  drawWater(col: Record<string, number[]>) {
    const gl = this.gl, p = this.wp; p.use(); bindTex(gl, 1, this.seaTex, gl.TEXTURE_2D_ARRAY); bindTex(gl, 2, this.groundTex, gl.TEXTURE_2D_ARRAY); bindTex(gl, 3, this.flowTex, gl.TEXTURE_2D_ARRAY);
    gl.uniform1i(p.u('uShadowMap'), 0); gl.uniform1i(p.u('uSea'), 1); gl.uniform1i(p.u('uGround'), 2); gl.uniform1i(p.u('uFlow'), 3); gl.uniform1f(p.u('uTH'), this.Q); gl.uniform1f(p.u('uPull'), this.pull);
    for (const [k, v] of [['cDeep', 'deep'], ['cSea', 'sea'], ['cShallow', 'shallow'], ['cFoam', 'foam'], ['cIce', 'snow']]) gl.uniform3fv(p.u(k), col[v]);
    gl.bindVertexArray(this.wVao); gl.drawElements(gl.TRIANGLES, this.wCount, gl.UNSIGNED_INT, 0);
  }
}
void FACES;
