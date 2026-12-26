// Terrain and ocean meshes with their shaders.
import { FACES, N, R, grid, faceDir, sample } from '../core/grid.ts';
import { V3, clamp, cross, damp, dot, mad, norm, scale, smooth, sub } from '../core/math.ts';
import type { Paint } from '../sim/terrain.ts';
import { FORD } from '../sim/world.ts';
import type { World } from '../sim/world.ts';
import { Floes } from './floes.ts';
import { GL, Prog, bindTex, buffer, half, program, texture } from './gl.ts';
import { FRAME, LIGHT, NOISE } from './glsl.ts';

const M = N + 2;
/** Where walking ends, for the shaders: the depth of the deepest step she still takes, and a hair to either side for a soft edge. */
const LIMIT = `${(FORD - 0.008).toFixed(3)},${(FORD + 0.008).toFixed(3)}`;
/** Both meshes are cut up, and only the pieces are drawn that somebody could see: the ground into 6 × 6 patches on each face, the sea into 6 bands. */
const CUT = 6;
/** For each patch: the direction of its middle, its reach, the largest radius in it; then the ball round it (middle, radius); cosine and sine of how far beyond the edge of the world it still shows. `at`: its first index, one more than there are patches. */
interface Patches { d: Float32Array; at: Uint32Array; n: number }
const FLAT = 11, planes = new Float32Array(16), runs = new Int32Array(6 * CUT * CUT * 2 + 2);
/** `rows(t)`: which corners a patch has: the first, how many in a row, how many rows, and from one row to the next. */
function patches(n: number, at: Uint32Array, pos: Float32Array, more: number, rows: (t: number) => [number, number, number, number]): Patches {
  const d = new Float32Array(n * FLAT); for (let t = 0; t < n; t++) {
    const [first, wide, high, step] = rows(t); let x = 0, y = 0, z = 0, hi = 0, lo = 1e9, co = 1;
    for (let j = 0; j < high; j++) for (let i = 0, q = (first + j * step) * 3; i < wide; i++, q += 3) { const a = pos[q], b = pos[q + 1], c = pos[q + 2], l = Math.sqrt(a * a + b * b + c * c); x += a / l; y += b / l; z += c / l; if (l > hi) hi = l; if (l < lo) lo = l; }
    const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    for (let j = 0; j < high; j++) for (let i = 0, q = (first + j * step) * 3; i < wide; i++, q += 3) { const a = pos[q], b = pos[q + 1], c = pos[q + 2], k = (a * x + b * y + c * z) / Math.sqrt(a * a + b * b + c * c); if (k < co) co = k; }
    hi += more; lo -= more; const mid = (hi + lo) / 2, r = Math.sqrt(Math.max(hi * hi + mid * mid - 2 * hi * mid * co, lo * lo + mid * mid - 2 * lo * mid * co)); d.set([x, y, z, Math.acos(Math.min(1, co)) + 0.002, hi, x * mid, y * mid, z * mid, r + 0.02, 1, 0], t * FLAT);
  } return { d, at, n };
}

const TERRAIN_VS = `${FRAME}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aPaint; layout(location=3) in vec4 aST; /* s,t,face,height */ layout(location=4) in vec3 aCrag; /* which way the whole wall faces */
out vec3 vP,vN,vC; out vec4 vPaint; out vec3 vST; out float vH;
void main(){ vP=aPos; vN=aNor; vC=aCrag; vPaint=aPaint; vST=aST.xyz; vH=aST.w; gl_Position=uVP*vec4(aPos,1.); }`;
/** The dashed ring of low water, on the sea and, while the words are about it, over the ground too: just where a road is bare there is no sea to draw it on. `rim`: angle from it; `pw`: width of a pixel there. */
const DASHES = `uniform vec4 uPull; // the rings of high water, the dashed ring, how much that one is being spoken of, and how much broader it is for that
uniform vec4 uFord; // where the sea lies over the road somebody waits at, and how much that matters: there the dashes light up, and grow, for there it is that they are wanted
float ford(vec3 up){ return uFord.w<=0.?0.:uFord.w*smoothstep(.075,.012,1.-dot(up,uFord.xyz)); }
float dashes(vec3 up,float rim,float pw){ float pd=smoothstep(.05,.8,uPull.y); if(pd<=0.||rim>.05) return 0.; vec3 mx=normalize(cross(uMoon.xyz,abs(uMoon.y)<.9?vec3(0,1,0):vec3(1,0,0)));
  float az=atan(dot(up,cross(uMoon.xyz,mx)),dot(up,mx)), hw=min(.012,uRes.y*.00055*pw)*pd*uPull.w*(1.+.7*ford(up)) /* close to, no broader than a line should be */, e=abs(fract(az*17.825)-.5)-.31*pd; return (1.-smoothstep(hw-.05*pw,hw+.05*pw+.002,rim))*(1.-smoothstep(-.02,.02,e))*pd; }`;
const TERRAIN_FS = `${FRAME}${NOISE}${LIGHT}${DASHES}
in vec3 vP,vN,vC; in vec4 vPaint; in vec3 vST; in float vH; layout(location=0) out vec4 o;
uniform sampler2DArray uSea,uGround; uniform float uTH; uniform vec3 cSand,cWet,cGrass,cMeadow,cRock,cPath,cStone,cGarden,cSnow,cFoam; uniform float uSnow;
void main(){
  vec3 n=normalize(vN), up=normalize(vP);
  vec4 sea=texture(uSea,vec3((vST.xy*${N}.+1.)/${M}.,vST.z));
  float g=vn(vP*9.), g2=vn(vP*31.), big=vn(vP*1.7+4.);
  // How steep it is here, asked of the ground itself and not of the triangle: colours that go by the triangles end in a row of their corners.
  // And not of the nearest four corners of the grid either, or every shore of grass that runs slantwise through it comes out in square steps: a smooth sheet is laid over sixteen of them, and asked how it leans (gh) and bends (gc).
  vec2 gh=vec2(0.); float rise=0.; if(1.-dot(n,up)>.0015){ vec2 gp=vST.xy*uTH+.5, gi=floor(gp), f=gp-gi, e=1.-f, q=f*f, p=e*e, gc=vec2(0.); float mid=0.; ivec3 g0=ivec3(ivec2(gi)-1,int(vST.z+.5)); int gN=int(uTH)+1;
    vec4 wx=vec4(p.x*e.x,3.*q.x*f.x-6.*q.x+4.,3.*p.x*e.x-6.*p.x+4.,q.x*f.x)/6., wy=vec4(p.y*e.y,3.*q.y*f.y-6.*q.y+4.,3.*p.y*e.y-6.*p.y+4.,q.y*f.y)/6., dx=vec4(-p.x,3.*q.x-4.*f.x,4.*e.x-3.*p.x,q.x)*.5, dy=vec4(-p.y,3.*q.y-4.*f.y,4.*e.y-3.*p.y,q.y)*.5, cx=vec4(e.x,3.*f.x-2.,1.-3.*f.x,f.x), cy=vec4(e.y,3.*f.y-2.,1.-3.*f.y,f.y);
    for(int j=0;j<4;j++){ vec4 r; for(int i=0;i<4;i++) r[i]=texelFetch(uGround,ivec3(clamp(g0.xy+ivec2(i,j),0,gN),g0.z),0).x; float a=dot(r,wx); mid+=a*wy[j]; gh+=vec2(dot(r,dx)*wy[j],a*dy[j]); gc+=vec2(dot(r,cx)*wy[j],a*cy[j]); }
    // (the lip of a wall has a drop beside it and is not one: nothing round it stands higher, where a face lies half way between its neighbours)
    vec2 hi=abs(gh)+gc*.5, lo=gc*.5-abs(gh); float top=max(hi.x,hi.y), foot=min(lo.x,lo.y); gh*=uTH; rise=length(gh)*.0637*smoothstep(.10,.24,top/max(top-foot,.02)); }
  float slope=1.-inversesqrt(1.+rise*rise);
  float along=abs(gh.x)>abs(gh.y)?vST.y:vST.x, low=(1.-smoothstep(.10,.26,vH))*(1.-smoothstep(.3,.6,vPaint.y)), fine=smoothstep(.030,.010,length(fwidth(vP))), fx=rise+(g-.5)*.5+(g2-.5)*.25*fine-low*(1.1+.9*uSnow), fw0=clamp(fwidth(fx)*.6,.2,.6), face=smoothstep(1.15-fw0,1.15+fw0,fx); // sand banks up steeper than turf before it is rock (and under snow, where the ice has left a bank bare, steeper still: a scrap of dark rock in all that white is a hole)
  // Colour blocks, cut along wandering lines the way a carver would.
  float h=vH+(g-.5)*.13+(g2-.5)*.05;
  vec3 a=cSand; a=mix(a,cSand*1.07,smoothstep(.0,.01,h-.04));
  float gr=smoothstep(.215,.235,h); a=mix(a,cGrass,gr);
  a=mix(a,cMeadow,gr*smoothstep(.52,.56,h+(big-.5)*.5));
  float tuft=smoothstep(.80,.83,vn(vP*vec3(22.)))*gr*.5; a=mix(a,a*.80,tuft);
  float rx=slope+(g-.5)*.10+(g2-.5)*.07*fine-low*(.28+.14*uSnow), rw=clamp(fwidth(rx)*.6,.015,.045), rk=max(smoothstep(.32-rw,.32+rw,rx),face);  a=mix(a,cRock,rk);
  // Strata: engraved lines on steep faces, level with the sea, with a crack dropped from one to the next here and there
  float sv=vH*5.2+(big-.5)*2.2+(g-.5)*.22, st=abs(fract(sv)-.5)*2., fw=fwidth(vH*5.2)*1.2, co=along*42.+(g-.5)*.18, cj=floor(co), jt=h21(vec2(cj,floor(sv+.5)+vST.z*9.));
  float eng=(1.-smoothstep(fw,fw+.16,st))*smoothstep(.22,.42,g*.5+big*.6), cw=fwidth(co)+.02; eng=max(eng,face*step(.66,jt)*(1.-smoothstep(cw,cw*2.,abs(co-cj-.2-.6*fract(jt*17.))))*.8); a=mix(a,a*.64,rk*eng*.75*smoothstep(1.2,.5,fw));
  a=mix(a,cGarden,vPaint.z*smoothstep(.35,.5,vPaint.z+(g-.5)*.4)*(1.-face));
  float pth=smoothstep(.34,.46,vPaint.x+(g2-.5)*.25+(g-.5)*.2)*(1.-face); a=mix(a,cPath*(.94+.1*g2),pth*(1.-rk*.6));
  float stn=smoothstep(.4,.5,vPaint.y); if(stn>.01){ vec2 q=face>.5?vec2(along*150.,vH*9.5):vST.xy*150.; q.x+=mod(floor(q.y),2.)*.5; vec2 f=abs(fract(q)-.5); float jl=smoothstep(.40,.47,max(f.x,f.y)); a=mix(a,cStone*(.9+.2*h21(floor(q)+vST.z*7.))*(1.-.35*jl)*(1.-.16*face),stn); }
  float sn=max(vPaint.w,uSnow*smoothstep(.16,.24,h)*(1.-smoothstep(.36,.46,slope)))*(1.-.8*face); float sx=sn+(g-.5)*.3, sw=clamp(fwidth(sx)*.6,.075,.2); float white=smoothstep(.475-sw,.475+sw,sx); a=mix(a,cSnow,white);
  // Ground the sea has left is cooler and a shade darker for a few seconds. No more than that: a road that opens must look open.
  float over=sea.x-vH, film=smoothstep(.0,.02,over), damp=max(sea.w*sea.w,smoothstep(.045,.0,-over))*(1.-.5*gr), dry=(1.-damp)*(1.-film)*(1.-rk);
  a=mix(a,mix(a*.84,cWet,.16),damp*(1.-film)); a=mix(a,mix(a*.90,cWet,.12),film); a=mix(a,cWet*.8,smoothstep(.10,.5,over)*.7);
  float pale=max(1.-gr,pth)*(1.-rk)*(1.-smoothstep(${LIMIT},over)); a*=1.+.10*pale*dry; // (what can still be walked on keeps the warmth of sand at night too, wet as it is)
  vec3 c=shadeLand(a,vP,normalize(mix(n,normalize(vC),face)),.32,g2*.6+g*.4,pale*(.62+.38*dry),mix(mix(.060,.037,max(rk,face)),.27,white*smoothstep(-.10,.40,dot(up,keyDir())))); // (snow gives back what light there is: where she shines at all, a hollow in it is blue, and not a dark hole)
  if(uPull.z>0.||uFord.w>0.) c=mix(c,cFoam,max(uPull.z,ford(up))*.8*dashes(up,abs(acos(clamp(dot(up,uMoon.xyz),-1.,1.))-1.5708),max(length(dFdx(vP)),length(dFdy(vP)))));
  o=vec4(c,1.);
}`;

const WATER_VS = `${FRAME}${NOISE}
layout(location=0) in vec3 aDir; layout(location=1) in vec3 aST; uniform sampler2DArray uSea,uFloe; uniform float uIce;
out vec3 vP,vD; out vec3 vST;
void main(){ vec3 q=vec3((aST.xy*${N}.+1.)/${M}.,aST.z); vec4 s=textureLod(uSea,q,0.); vD=aDir; vST=aST;
  float sw=(vn(aDir*9.+vec3(0,T*.35,0))-.5)*.05+(vn(aDir*21.-vec3(T*.5,0,0))-.5)*.022, h=s.x+sw*.55;
  if(uIce>.5){ vec4 e=textureLod(uFloe,q,0.); h=mix(h,e.x,smoothstep(.05,.45,e.y)); } // one sheet, and it does not rock
  vP=aDir*(${R.toFixed(1)}+h); gl_Position=uVP*vec4(vP,1.); }`;
const WATER_FS = `${FRAME}${NOISE}${LIGHT}${DASHES}
in vec3 vP,vD; in vec3 vST; layout(location=0) out vec4 o;
uniform sampler2DArray uSea,uGround,uFlow,uFloe; uniform vec3 cDeep,cSea,cShallow,cFoam,cIce; uniform float uTH,uIce,uMean;
uniform int uGn; uniform vec4 uGf[16]; /* foot of a lamp, its tint's strength */ uniform vec3 uGa[16]; /* along the water toward the eye */ uniform uint uGm[16]; /* its strength at eight distances, four bits each */
uniform vec4 uSunk[4]; uniform int uDeep; /* 1: only where nothing can be seen through it, ahead of the ground, which then need not be painted there */ uniform vec4 uHull[8]; /* and not where a boat or a raft lies: what keeps the sea out of them is drawn later */
float line(float v,float w){ float f=fwidth(v); return 1.-smoothstep(w*f,(w+1.1)*f,abs(fract(v-.5)-.5)); }
void main(){
  vec2 uv=(vST.xy*${N}.+1.)/${M}.; vec4 s=texture(uSea,vec3(uv,vST.z)); float gh=texture(uGround,vec3((vST.xy*uTH+1.)/(uTH+2.),vST.z)).x;
  float dep=length(vP)-${R.toFixed(1)}-gh; if(dep<-.01) discard;
  vec3 up=normalize(vP), V=normalize(uEye.xyz-vP), L=keyDir(), d=vD, px=dFdx(vP), py=dFdy(vP); float pw=max(length(px),length(py)), lie=abs(dot(normalize(cross(px,py)),up));
  if(uDeep>0){ bool bare=dep<.53||lie<.901||dot(up,V)<.30; for(int i=0;i<4;i++) bare=bare||(uSunk[i].w>0.&&1.-dot(up,uSunk[i].xyz)<.0053); for(int i=0;i<8;i++) bare=bare||dot(up,uHull[i].xyz)>uHull[i].w; if(bare) discard; } // (the limits are those of al and clear below: this is where it comes to exactly 1. Toward the rim one sheet lies behind another, and there the order in which they are drawn must stay what it was)
  // The edge of the ice is torn by a noise as wide as the edge is soft, which also leaves loose floes outside. fl.w: how near the open water is to freezing.
  float i0=0.,i1=0.,ice=0.,lip=0.; vec4 fl=texture(uFlow,vec3(uv,vST.z)), fo=vec4(0); if(uIce>.5){ i0=vn(d*9.); i1=vn(d*30.+3.); fo=texture(uFloe,vec3(uv,vST.z));
    float e=mix(min(fo.y-.50+(i1-.5)*1.05+(i0-.5)*.4,fo.y*4.-.15),.4,smoothstep(.95,.99,fo.y)); ice=smoothstep(-.012,.02,e); lip=smoothstep(.16,.05,e); fl.w=fo.z*.4; }
  // surface slope from the simulation + printed ripples that drift with the current
  vec3 dr=fl.xyz*.10; float ph=fract(T*.22), ph2=fract(T*.22+.5), bl=abs(ph*2.-1.);
  vec3 q0=d*13.-dr*(ph-.5)*13.+vec3(0,T*.10,0), q1=d*13.-dr*(ph2-.5)*13.+vec3(3.7,T*.10,1.1);
  float r0=mix(vn(q0)+.5*vn(q0*2.3),vn(q1)+.5*vn(q1*2.3),bl)/1.5;
  float macro=dot(up,L), day=smoothstep(-.5,.45,macro);
  // Bokashi: depth wiped from jade through blue to near-black blue
  float lean=length(vec2(dFdx(gh),dFdy(gh)))/pw; // how steep the bed is
  float real=s.x-gh, film=smoothstep(${LIMIT},real); // up to the very depth she still steps into (World.free) it is wet sand; what stops her is water, from edge to edge, and between the two there is one line
  float dd=dep+(r0-.5)*.10; vec3 c=mix(cShallow,cSea,max(smoothstep(.02,.62,dd),film*.84));
  // Where a bank or a shelf falls away to the sea floor the knife goes round it once, and outside the cut the sea is as deep as anywhere. The cut lies on the ground, so it stays put while the tide passes over it.
  float br=gh-uMean+.95, off=step(br,0.), rimk=0.; if(abs(br)<.45){ vec3 gt=vec3((vST.xy*uTH+1.)/(uTH+2.),vST.z); vec2 ge=vec2(1.5/(uTH+2.),0.); float ln=length(vec2(textureLod(uGround,gt+ge.xyy,0.).x-textureLod(uGround,gt-ge.xyy,0.).x,textureLod(uGround,gt+ge.yxy,0.).x-textureLod(uGround,gt-ge.yxy,0.).x))*uTH*.0212;
    float brink=br/max(ln,.05)+(vn(d*8.+2.)-.5)*.30+(r0-.5)*.10, lw=max(.012,.6*pw); off=smoothstep(.5*pw,-.5*pw,brink); rimk=(1.-smoothstep(lw,lw+pw,abs(brink-.02)))*smoothstep(.07,.18,ln)*smoothstep(1.4,.8,ln); }
  c=mix(c,cDeep,mix(smoothstep(.45,1.7,dd)*.68,smoothstep(.45,1.7,max(dd,dd+gh-uMean+1.36)),off));
  c*=mix(.80,1.12,day);
  // carved water lines: isobaths hugging the coast, wandering grain offshore
  float shore=exp(-max(0.,dep)*2.1), iso=line(sqrt(max(dep,0.))*5.2-T*.05+(r0-.5)*.7,.35)*smoothstep(.02,.07,dep)*(1.-smoothstep(.34,.62,dep))*smoothstep(.05,.15,lean)*mix(.35,1.,film); // on a level bank a contour means nothing and wanders
  // Offshore the block is combed in long arcs concentric with the moon: the drawing shows the pull. They are born on the ring of low water and drift to where the sea stands high.
  float th=acos(clamp(dot(up,uMoon.xyz),-1.,1.)), rim=abs(th-1.5708), warp=(vn(d*3.1+4.)-.5)*1.1+(r0-.5)*.55, v=rim*15.+warp-T*.05, id=floor(v+.5);
  float seg=vn(d*7.+vec3(id*3.7,id*1.31,T*.05)), brk=smoothstep(.46,.60,seg+(vn(d*2.3+T*.015)-.5)*.35), wd=.25+1.1*smoothstep(.5,.9,seg);
  float gl=line(v,wd)*brk*(1.-shore)*smoothstep(.012,.05,rim)*smoothstep(1.55,1.40,rim)*(1.-clamp(fl.w*3.,0.,1.));
  // Over a road that is still too deep the same arcs come close together and hurry: that is water, not sand.
  float rv=rim*42.+warp*2.6-T*.42, rip=line(rv,.30)*smoothstep(.40,.56,vn(d*17.+vec3(0,T*.12,0)))*film*smoothstep(.40,.15,lean)*smoothstep(.46,.24,dep)*smoothstep(.5,.25,fwidth(rv));
  float churn=clamp(s.z*1.5+s.y*.10-.06,0.,1.); c=mix(c,mix(cShallow,cFoam,.30),max(iso*.75+gl*(.26+churn*.5),rimk*.42)*(.35+.65*day)); c=mix(c,mix(cShallow,cFoam,.55),rip*(.30+.35*day));
  // The pull made visible while the moon is being moved: rings of high water, and the low road between them. The dashes shrink to nothing as they go.
  float pl=smoothstep(.05,.8,uPull.x), hi=0., dash=dashes(up,rim,pw); if(pl>0.) hi=line(th*7.64,.8)*smoothstep(1.0,.2,min(th,3.1416-th))*pl; c=mix(c,cFoam,hi*.30+dash*.75);
  // foam: white paper left uncut, a thread along the waterline and, where the sea is running, a few more behind it
  float run=smoothstep(.10,.55,churn), dsh=abs(dep)/max(length(vec2(dFdx(dep),dFdy(dep)))/max(length(px)+length(py),1e-5)*2.,.02), ed=1.-smoothstep(.02,.035+.05*r0*(1.+1.5*run),dsh);
  float sq=sqrt(max(dep,0.)), lap=line(sq*3.-T*.16,.7)*smoothstep(.20,.05,dep)*smoothstep(.50,.64,r0+.12), fm=line(sq*7.5+(r0-.5)*1.5-T*.55,.25+.5*run)*run*smoothstep(.42,.60,seg*.6+r0*.4+run*.12)*smoothstep(.75,.30,dep)*smoothstep(.0,.03,dep)*smoothstep(.05,.15,lean);
  float f=max(max(ed,fm*.8),lap*.7);
  if(f>.01){ float z=0.; for(int i=0;i<4;i++){ vec2 g=vec2(i==0?1.:i==1?-1.:0.,i==2?1.:i==3?-1.:0.)*1.3; vec3 t=vec3(vST.xy+g/${N}.,vST.z); z=max(z,texture(uSea,vec3((t.xy*${N}.+1.)/${M}.,t.z)).x-texture(uGround,vec3((t.xy*uTH+1.)/(uTH+2.),t.z)).x); } f*=smoothstep(.015,.06,z); } // where there is no more than a film for a pace around there is no sea to have an edge: on a floor run dry that drew a scribble
  float ec=mix(1.,eclipseAt(vP),smoothstep(.02,.42,dot(up,uSun.xyz))) /* toward the evening her shadow is drawn out for ever: at sea it thins away there, or it would stop at a straight edge */, sh=mix(1.,shadowAt(vP,up),.75*smoothstep(.05,.5,macro))*ec;
  vec3 lit=c*(uLightCol.rgb*uLightCol.w*(.50+.40*day)*mix(.55,1.,sh)+uFill.rgb*uFill.w*.75);
  lit=mix(lit,cFoam*(uLightCol.rgb*.75*day*mix(.6,1.,sh)+uFill.rgb*uFill.w*.8+.06),f*(1.-ice));
  lit*=mix(vec3(.60,.56,.74),vec3(1.),ec); // (the sea is dark as it is: on it her shadow needs a colour of its own, or nobody sees it lie there)
  lit=mix(lit,cFoam,dash*max(uPull.z,ford(up)*.95)*.8); // (while the words are about it, and where it is wanted, it has a light of its own)
  // A drowned lamp keeps a window of clear water over it, or nobody would ever find it.
  float clear=0.; for(int i=0;i<4;i++) if(uSunk[i].w>0.) clear=max(clear,uSunk[i].w*smoothstep(.0052,.0010,1.-dot(up,uSunk[i].xyz)));
  // Toward the limb a look down through the window would miss the bed and come out at the sky: how near the ray passes the planet's centre says whether anything lies behind.
  if(clear>0.){ float up2=dot(up,V); clear*=smoothstep(.22,.50,up2)*smoothstep(-.12,-.55,length(vP)*sqrt(max(0.,1.-up2*up2))-(length(vP)-dep)); }
  lit=mix(lit,cShallow*(uLightCol.rgb*.45+uFill.rgb*uFill.w),clear*.35);
  // Young ice: plates with straight edges, each beginning somewhere in its own time and growing until only a dark lead is left between it and the next. The same stuff as the ice, in the same light, but a skin with the water showing through it: it is white only once it carries.
  float fz=clamp(fl.w*2.6,0.,1.)*uIce, fe=0.; if(fz>.02&&ice<1.){ float id=.37, m=9., wv=(i0-.5)*.02+(i1-.5)*.012; for(int k=0;k<17;k++){ float a=float(k)*2.39996+.8, y=1.-(float(k)+.5)*.11765; vec3 nn=vec3(cos(a)*sqrt(1.-y*y),y,sin(a)*sqrt(1.-y*y)); float t=dot(up,nn)-(fract(a*3.1)-.5)*1.1+wv; m=min(m,abs(t)); id=fract(id*1.6180+(t>0.?.5471:.1093)+float(k)*.0137); }
    float th2=mix(.04,.62,id), gr=smoothstep(th2,th2+.36,fz), gap=mix(.05,.0028,gr); fe=step(th2,fz)*smoothstep(gap,gap+pw*.12+.0006,m)*mix(.16,.50,gr*fz); }
  if(ice>0.||fe>.0){ vec3 ic=cIce*.96, n=up;
    if(ice>0.){ // Cracks are straight and they stop: a handful of planes through the globe, each opened only where a slow noise lets it.
      float big=vn(d*2.2+9.), wob=(i0-.5)*.16+(i1-.5)*.05, cr=0., fine=0.; for(int k=0;k<11;k++){ float a=float(k)*2.39996, y=1.-(float(k)+.5)*.1818; vec3 nn=vec3(cos(a)*sqrt(1.-y*y),y,sin(a)*sqrt(1.-y*y)); float t=dot(up,nn)*10., gate=smoothstep(.13,.05,abs(fract(big*2.1+float(k)*.618)-.5)-.12), w=.026*gate;
        cr=max(cr,smoothstep(0.,.35,gate)*(1.-smoothstep(w,w+pw*.9,abs(t-(fract(a*3.1)-.5)*13.+wob)))); float q=abs(fract(t*.37+a)-.5)/.37, h=step(.90,h21(vec2(floor(t*.37+a),k)))*(1.-smoothstep(.006,.006+pw*1.2,abs(q-.2+wob*.6))); if(h>.01) fine=max(fine,h*smoothstep(.62,.70,vn(d*5.+float(k)*3.7))); }
      float drift=vn(vec3(d.x*2.6,d.y*27.,d.z*2.6)+i0*.35), cliff=smoothstep(.90,.72,lie)*smoothstep(.99,.85,fo.y); vec3 fi=mix(cIce*.84,cIce*1.02,smoothstep(.47,.56,drift));
      fi=mix(fi,mix(cSea,cIce,.25),max(cr*.78,fine*.42)); fi=mix(fi,cIce*1.06,lip); fi=mix(fi,mix(cSea,cIce,.45),cliff*.8);
      // Where two levels meet, the sheet has broken along one crooked line: a dark crack under a white lip. No line where they are all but level.
      float A=dot(px,px), B=dot(px,py), C=dot(py,py), gx=dFdx(fo.w), gy=dFdy(fo.w), gd=sqrt(max(0.,(C*gx*gx-2.*B*gx*gy+A*gy*gy)/max(A*C-B*B,1e-12))), at=fo.w/max(gd,.004)+wob*.9, st=smoothstep(.055,.16,gd-.05*smoothstep(.45,.62,vn(d*6.+5.))), rw=.012*smoothstep(.0,.2,st)+.030*st, ra=pw*.9; fi*=1.+clamp(fo.w*2.6,-.10,.05);
      if(rw>.001){ fi=mix(fi,cIce*1.07,(1.-smoothstep(rw*3.,rw*3.+ra,abs(at-rw*2.5)))*.8); fi=mix(fi,mix(cSea,cIce,.22),max((1.-smoothstep(rw,rw+ra,abs(at+rw)))*.9,smoothstep(.10,.30,gd)*.42*smoothstep(-.30,-.02,at)*step(at,0.))); } ic=mix(ic,fi,ice); n=normalize(up+(vec3(i0,i1,drift)-.5)*.15); }
    lit=mix(lit,shadeSurface(ic,vP,n,.4,r0),max(ice,fe)); }
  // Lamplight hangs under each lamp toward the eye. How strong it is at eight distances from the foot, and that no land stands in its way, was settled beforehand: see lamps().
  float lk=0.; for(int i=0;i<uGn;i++){ vec4 g=uGf[i]; if(dot(up,g.xyz)<.74) continue; float v1=dot(up,uGa[i])*10.; if(v1<=0.) continue; float q=min(3.9*log(1.+.9*v1)-.5,6.99), j=max(floor(q),0.); uint m=uGm[i]; float k=mix(float((m>>uint(4.*j))&15u),float((m>>uint(4.*j+4.))&15u),clamp(q-j,0.,1.))/15.; if(k<=0.||q>6.98) continue;
    float x=dot(up,cross(g.xyz,uGa[i]))*10./(.17+.105*v1); lk=max(lk,k*exp(-x*x)); }
  // The light's road on the water, hers and theirs, cut into glints with the same knife
  vec3 H=normalize(L+V); float hu=max(0.,dot(up,H)), road=pow(hu,70.)+.30*pow(hu,14.);
  vec3 sr=normalize(vec3(uVP[0][0],uVP[1][0],uVP[2][0])), su=normalize(vec3(uVP[0][1],uVP[1][1],uVP[2][1])); vec2 sp=vec2(dot(vP,sr),dot(vP,su)*(1.+1.4*(1.-dot(up,V)))); float bars=1.;
  if(road>.014||lk>.03) bars=vn(vec3(sp.x*1.25+T*.12,sp.y*7.5,T*.45))*.62+vn(vec3(sp.x*3.1-T*.2,sp.y*15.,T*.7+3.))*.38; float gg=road*.60+.06-bars, gw=fwidth(gg)+.004;
  float cutg=smoothstep(-gw,gw,gg)*smoothstep(.02,.16,road); lit+=uLightCol.rgb*cutg*.80*smoothstep(-.12,.12,macro)*sh*(1.-ice*.6)*(1.-f*.6)*mix(.22,1.,max(film*.7,smoothstep(.10,.34,real+ice)))*(1.-.75*clear)*(uSun.w>.5?1.:1.-uEye.w);
  // Looked down on, a lamp's dashes come so close that they would run into one patch: there they are fewer, and a gap is kept open after each.
  float lg=lk*.56+.015-bars; if(lk>.03){ float dn=smoothstep(.42,.76,dot(up,V)); lg-=dn*(.07*lk+.42*smoothstep(.42,.80,abs(fract(sp.y*4.6+(vn(vec3(sp.x*1.1,sp.y*.7,T*.3+8.))-.5)*1.1)-.5)*2.)); } float lw=fwidth(lg)+.004, lamp=smoothstep(-lw,lw,lg)*smoothstep(.03,.16,lk)*(.55+.45*lk)*(1.-ice*.8); lit=mix(lit,mix(uLampCol.rgb,vec3(1.,.52,.13),.6)*1.05,lamp);
  float al=mix(.15,.88,film); al=mix(al,1.,smoothstep(.13,.52,dep)); al*=1.-.72*clear; al=max(al,lamp);
  // and a little of it soaks into the water close by, in the water's own colour
  vec3 soak=vec3(0); for(int i=0;i<uCount.x;i++){ vec3 lp=uLampP[i].xyz-vP; float q=dot(lp,lp), rr=uLampP[i].w; if(q>rr*rr) continue; float a=1.-sqrt(q)/rr; soak+=uLampI[i].rgb*min(1.,uLampI[i].w)*a*a; }
  lit+=(c*.8+vec3(.030,.017,.003))*min(soak,vec3(1.))*(1.-ice);
  float fr=pow(1.-max(0.,dot(up,V)),3.5); lit+=uHalo.rgb*fr*.32*(.25+.75*day);
  al=max(al,max(f,max(fr,smoothstep(.40,.16,dot(up,V))))); al=mix(al,1.,ice);
  // Water left hanging on a crag is drained from the picture: a sheet that steep is not a sea. Unless it runs: the front of a flood is as steep, and over a level bed there is water in it.
  float surge=smoothstep(.25,.9,s.y)*smoothstep(.04,.16,real)*smoothstep(1.4,.7,lean);
  al*=smoothstep(-.01,.012,dep)*mix(smoothstep(.70,.90,lie),1.,max(max(ice,surge),uIce*smoothstep(.10,.25,dep))); o=vec4(lit,al); // (between floes a step in the sea is only the edge of the ice, drawn a little further in than it is)
}`;
const DEPTH_FS = `out vec4 o; void main(){o=vec4(1);}`;
const TERRAIN_DEPTH_VS = `${FRAME} layout(location=0) in vec3 aPos; void main(){ gl_Position=uShadow*vec4(aPos,1.); }`;

export class Planet {
  private tp: Prog; private wp: Prog; private dp: Prog;
  private tVao!: WebGLVertexArrayObject; private tCut!: Patches; private wVao!: WebGLVertexArrayObject; private wCut!: Patches;
  /** no ground lies deeper than this */ private low = R - 2; private sent: World | null = null; private sentAt = -1; private owed = 0;
  private bufs: WebGLBuffer[] = [];
  private clear = new Float32Array(32); readonly floes: Floes; seaTex: WebGLTexture; flowTex: WebGLTexture; groundTex: WebGLTexture | null = null;
  private sea?: Uint16Array; private flow?: Uint16Array; private wet = new Float32Array(6 * N * N);
  private Q = 160; /** whose ground the mesh shows */ private made: object | null = null;
  /** 0..1 strength of the tide-ring overlay */ pull = 0; /** …of the dashed ring in it, which outlasts the hand: it stays until the sea has come to rest, so that whoever looks on sees where it is still going */ ring = 0; private call = 0; private broad = 1; /** where the dashes ought to lie, and how much somebody waits for that; Fx knows */ readonly ford = new Float32Array(4); calm = false;
  /** lamps on the water: foot + strength, bearing of the eye, strength along it; and up to four drowned lamps */
  private gn = 0; private gf = new Float32Array(64); private ga = new Float32Array(48); private gm = new Uint32Array(16); private sunk = new Float32Array(16); private icy = 0; private mean = 0;
  constructor(private gl: GL) {
    this.tp = program(gl, TERRAIN_VS, TERRAIN_FS, 'terrain'); this.wp = program(gl, WATER_VS, WATER_FS, 'water'); this.dp = program(gl, TERRAIN_DEPTH_VS, DEPTH_FS, 'terrain depth');
    const o = { w: M, h: M, layers: 6, internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
    this.seaTex = texture(gl, o); this.flowTex = texture(gl, o); this.floes = new Floes(gl); this.buildWater();
  }
  programs() { return [this.tp, this.wp, this.dp]; }

  /** Sculpt the mesh for a world. Yields between faces so the chapter card can keep breathing. */
  *build(w: World, quality: number): Generator<number> {
    const gl = this.gl, Q = quality > 1 ? 168 : quality > 0 ? 128 : 96; this.wet.fill(0); this.floes.reset(); this.sent = null; this.owed = this.ring = this.call = 0; this.ford.fill(0); if (w.def.ice) for (const _ of this.floes.ready(w)) { void _; yield 0; } // (the first sheet takes as long as four frames: not in one of them)
    if (this.made === w.terrain && this.Q === Q) return; this.made = null; this.Q = Q; // begun again, or from the title: the same ground is still here
    const S = Q + 3, V = Q + 1, vn = 6 * V * V;
    const pos = new Float32Array(vn * 3), nor = new Int8Array(vn * 4), crag = new Int8Array(vn * 4), paint = new Uint8Array(vn * 4), st = new Float32Array(vn * 4), idx = new Uint32Array(6 * Q * Q * 6), hs = new Uint16Array(6 * (Q + 2) * (Q + 2));
    const ext = new Float32Array(S * S * 3), eh = new Float32Array(S * S), pt: Paint = [0, 0, 0, 0], sl = new Float32Array(V * V), n: V3 = [0, 0, 0], cutAt = new Uint32Array(6 * CUT * CUT + 1); let vi = 0, ii = 0;
    for (let f = 0; f < 6; f++) {
      const pc = new Uint8Array(S * S * 4);
      for (let j = 0; j < S; j++) { for (let i = 0; i < S; i++) {
        const d = faceDir(f, (i - 1) / Q, (j - 1) / Q), h = w.terrain.height(d, pt), k = j * S + i, r = R + h;
        eh[k] = h; ext[k * 3] = d[0] * r; ext[k * 3 + 1] = d[1] * r; ext[k * 3 + 2] = d[2] * r; for (let m = 0; m < 4; m++) pc[k * 4 + m] = Math.min(255, pt[m] * 255);
      } if (j % 40 === 39) yield (f + (0.5 * j) / S) / 6; }
      const base = vi, at2: [number, number] = [0, 0];
      // Where a crag runs slantwise through the grid its lip would come out as a row of teeth. Each corner beside a steep drop slides along the ground to the lip (or, from below, to the foot) of it; those on the rim of a face stay, the next face must meet them.
      const slip = (i: number, j: number) => {
        at2[0] = i / Q; at2[1] = j / Q; if (i < 1 || j < 1 || i >= Q || j >= Q) return false; const k = (j + 1) * S + i + 1, h = eh[k], T: number[] = [0, 0];
        for (let ax = 0; ax < 2; ax++) { const st1 = ax ? S : 1, da = h - eh[k + st1], db = h - eh[k - st1]; if (Math.max(Math.abs(da), Math.abs(db)) < 0.17 || (Math.abs(da) > 0.1 && Math.abs(db) > 0.1)) continue; // on the slope itself, or on a wall one cell thick: leave it
          const sg = Math.abs(da) > Math.abs(db) ? 1 : -1, D = sg > 0 ? da : db; let lo = 0, hi = 1; for (let n = 0; n < 6; n++) { const m = (lo + hi) / 2, g = (m * sg) / Q; if (Math.abs(h - w.terrain.height(faceDir(f, i / Q + (ax ? 0 : g), j / Q + (ax ? g : 0)))) < Math.abs(D) * 0.14) lo = m; else hi = m; } T[ax] = lo * sg; }
        let [x, y] = T; if (!x && !y) return false; if (x && y) { const q = x * x + y * y, X = (x * y * y) / q; y = (y * x * x) / q; x = X; } at2[0] += clamp(x, -0.8, 0.8) / Q; at2[1] += clamp(y, -0.8, 0.8) / Q; return true;
      };
      for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
        const k = (j + 1) * S + i + 1, k3 = k * 3, S3 = S * 3, ax = ext[k3 + 3] - ext[k3 - 3], ay = ext[k3 + 4] - ext[k3 - 2], az = ext[k3 + 5] - ext[k3 - 1], bx = ext[k3 + S3] - ext[k3 - S3], by = ext[k3 + S3 + 1] - ext[k3 - S3 + 1], bz = ext[k3 + S3 + 2] - ext[k3 - S3 + 2];
        n[0] = ay * bz - az * by; n[1] = az * bx - ax * bz; n[2] = ax * by - ay * bx; const nl = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1; n[0] /= nl; n[1] /= nl; n[2] /= nl;
        if (slip(i, j)) { const d = faceDir(f, at2[0], at2[1]), h = w.terrain.height(d, pt), v = vi * 4; pos.set(scale(d, R + h), vi * 3); for (let m = 0; m < 4; m++) paint[v + m] = Math.min(255, pt[m] * 255); st.set([at2[0], at2[1], f, h], v); } else { const v = vi * 4, w3 = vi * 3; for (let m = 0; m < 3; m++) pos[w3 + m] = ext[k3 + m]; for (let m = 0; m < 4; m++) paint[v + m] = pc[k * 4 + m]; st[v] = i / Q; st[v + 1] = j / Q; st[v + 2] = f; st[v + 3] = eh[k]; }
        nor[vi * 4] = n[0] * 127; nor[vi * 4 + 1] = n[1] * 127; nor[vi * 4 + 2] = n[2] * 127;
        sl[j * V + i] = 1 - dot(n, faceDir(f, i / Q, j / Q)); vi++; if (i === Q && j % 24 === 23) yield (f + 0.5 + (0.3 * j) / V) / 6;
      }
      // A cliff is cut slantwise through the grid, so the normals along it flicker from corner to corner and the light would run down it in splinters. Every steep corner also learns which way its whole neighbourhood leans.
      const D = 3; crag.set(nor.subarray(base * 4, vi * 4), base * 4);
      for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
        if (!i && j % 24 === 23) yield (f + 0.8 + (0.1 * j) / V) / 6; let near = 0; for (let y = Math.max(0, j - 1); y <= Math.min(V - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(V - 1, i + 1); x++) near = Math.max(near, sl[y * V + x]); if (near < 0.12) continue;
        const o = (base + j * V + i) * 4, u = faceDir(f, i / Q, j / Q), a0 = nor[o], a1 = nor[o + 1], a2 = nor[o + 2], k0 = a0 * u[0] + a1 * u[1] + a2 * u[2]; let X = 0, Y = 0, Z = 0;
        for (let y = Math.max(0, j - D); y <= Math.min(V - 1, j + D); y++) for (let x = Math.max(0, i - D); x <= Math.min(V - 1, i + D); x++) {
          const q = y * V + x, e = sl[q]; if (e < 0.08) continue; const p = (base + q) * 4, b0 = nor[p], b1 = nor[p + 1], b2 = nor[p + 2], kb = b0 * u[0] + b1 * u[1] + b2 * u[2], side = (a0 - u[0] * k0) * (b0 - u[0] * kb) + (a1 - u[1] * k0) * (b1 - u[1] * kb) + (a2 - u[2] * k0) * (b2 - u[2] * kb); if (side < 0) continue; // the far wall of a narrow ridge has its own opinion
          const W = e * e * side; X += b0 * W; Y += b1 * W; Z += b2 * W; }
        if (X || Y || Z) { const c = norm([X, Y, Z]); crag[o] = c[0] * 127; crag[o + 1] = c[1] * 127; crag[o + 2] = c[2] * 127; }
      }
      for (let t = 0; t < CUT * CUT; t++) { cutAt[f * CUT * CUT + t] = ii; const i0 = t % CUT, j0 = (t / CUT) | 0; for (let j = ((j0 * Q) / CUT) | 0, J = (((j0 + 1) * Q) / CUT) | 0; j < J; j++) for (let i = ((i0 * Q) / CUT) | 0, I = (((i0 + 1) * Q) / CUT) | 0; i < I; i++) { const a = base + j * V + i, b = a + 1, c = a + V, e = c + 1, H = (q: number) => st[q * 4 + 3], t = Math.abs(H(a) - H(e)) - Math.abs(H(b) - H(c)); if (Math.abs(t) > 0.04 ? t < 0 : (i + j) & 1) { // fold each square along the level: lips run straight instead of in teeth
           idx.set([a, b, e, a, e, c], ii); } else idx.set([a, b, c, b, e, c], ii); ii += 6; } }
      // height texture: texel centres at (i+.5)/Q with a one-texel border
      const T2 = Q + 2, u = (x: number) => x * Q + 1;
      for (let j = 0; j < T2; j++) for (let i = 0; i < T2; i++) {
        const x = Math.min(S - 1.001, Math.max(0, u((i - 0.5) / Q))), y = Math.min(S - 1.001, Math.max(0, u((j - 0.5) / Q))), X = x | 0, Y = y | 0, a = x - X, b = y - Y, k = Y * S + X;
        hs[f * T2 * T2 + j * T2 + i] = half((eh[k] * (1 - a) + eh[k + 1] * a) * (1 - b) + (eh[k + S] * (1 - a) + eh[k + S + 1] * a) * b);
      }
      yield (f + 1) / 6;
    }
    for (const b of this.bufs) if (gl.isBuffer(b)) gl.deleteBuffer(b); if (this.tVao && gl.isVertexArray(this.tVao)) gl.deleteVertexArray(this.tVao); // (what belonged to a context that has been lost is nobody's any more)
    this.tVao = gl.createVertexArray()!; gl.bindVertexArray(this.tVao); this.bufs = [];
    const at = (l: number, data: ArrayBufferView, size: number, type: number, nrm = false) => { this.bufs.push(buffer(gl, data)); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, type, nrm, 0, 0); };
    at(0, pos, 3, gl.FLOAT); gl.bindBuffer(gl.ARRAY_BUFFER, null); this.bufs.push(buffer(gl, nor)); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0);
    at(2, paint, 4, gl.UNSIGNED_BYTE, true); at(3, st, 4, gl.FLOAT); this.bufs.push(buffer(gl, crag)); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.BYTE, true, 4, 0); this.bufs.push(buffer(gl, idx, gl.ELEMENT_ARRAY_BUFFER)); gl.bindVertexArray(null);
    cutAt[6 * CUT * CUT] = ii; const edge = (k: number) => ((k * Q) / CUT) | 0; this.tCut = patches(6 * CUT * CUT, cutAt, pos, 0, (t) => { const f = (t / (CUT * CUT)) | 0, i = t % CUT, j = ((t / CUT) | 0) % CUT; return [f * V * V + edge(j) * V + edge(i), edge(i + 1) - edge(i) + 1, edge(j + 1) - edge(j) + 1, V]; }); let low = 1e9; for (let i = 0; i < vn; i++) low = Math.min(low, st[i * 4 + 3]); this.low = R + low - 0.01; this.beyond(this.tCut); this.beyond(this.wCut);
    if (this.groundTex && gl.isTexture(this.groundTex)) gl.deleteTexture(this.groundTex);
    this.groundTex = texture(gl, { w: Q + 2, h: Q + 2, layers: 6, internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, data: hs }); this.made = w.terrain;
  }
  private buildWater() {
    const gl = this.gl, Q = 96, V = Q + 1, dir = new Float32Array(6 * V * V * 3), st = new Float32Array(6 * V * V * 3), idx = new Uint32Array(6 * Q * Q * 6), at = new Uint32Array(6 * CUT + 1), W = Q / CUT; let v = 0, k = 0;
    for (let f = 0; f < 6; f++) { const b = v; for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) { dir.set(faceDir(f, i / Q, j / Q), v * 3); st.set([i / Q, j / Q, f], v * 3); v++; } for (let j = 0; j < Q; j++) { if (j % W === 0) at[f * CUT + j / W] = k; for (let i = 0; i < Q; i++) { const a = b + j * V + i; idx.set([a, a + 1, a + V, a + 1, a + V + 1, a + V], k); k += 6; } } } // (in bands of whole rows: where one sheet of water lies over another, what is seen depends on which was drawn first)
    this.wVao = gl.createVertexArray()!; gl.bindVertexArray(this.wVao); buffer(gl, dir); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); buffer(gl, st); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); buffer(gl, idx, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); at[6 * CUT] = k; for (let i = 0; i < dir.length; i++) dir[i] *= R; this.wCut = patches(6 * CUT, at, dir, 3, (t) => [((t / CUT) | 0) * V * V + (t % CUT) * W * V, V, W + 1, V]); // (no sea stands three above or below its rest)
  }
  /** Push the simulated sea to the GPU. */
  upload(w: World, dt: number) {
    const gl = this.gl, W = w.water, ice = !!w.def.ice; this.icy = ice ? 1 : 0; this.mean = w.sea; const still = w === this.sent && w.steps === this.sentAt; if (ice && !(still && this.floes.idle)) this.floes.update(w); this.rest(w, dt);
    { let n = 0; this.sunk.fill(0); for (const l of w.lamps) if (n < 4 && !l.lit) { const k = smooth(0.12, 0.45, sample(W.d, l.at)); if (k > 0) { this.sunk.set(l.at, n * 4); this.sunk[n++ * 4 + 3] = k; } } } 
    this.owed += dt; if (still && this.owed < 0.05) return; const dry = Math.exp(-this.owed * 0.22); this.owed = 0; this.sent = w; this.sentAt = w.steps; // no step since: the same sea (screens faster than sixty, or a game at rest)
    let [sea, flow] = W.pack(dry, ice ? w.cold : null) ?? [];
    if (!sea || !flow) { // no WebAssembly: the same thing by hand
      const B = grid().border, wet = this.wet; sea = this.sea ??= new Uint16Array(B.length * 4); flow = this.flow ??= new Uint16Array(B.length * 4); for (let c = 0; c < wet.length; c++) wet[c] = W.d[c] > 0.015 ? 1 : wet[c] * dry;
      for (let i = 0, o = 0; i < B.length; i++, o += 4) { const c = B[i]; sea[o] = half(W.surf[c]); sea[o + 1] = half(W.speed[c]); sea[o + 2] = half(W.foam[c]); sea[o + 3] = half(wet[c]); flow[o] = half(W.vel[c * 3]); flow[o + 1] = half(W.vel[c * 3 + 1]); flow[o + 2] = half(W.vel[c * 3 + 2]); flow[o + 3] = !ice ? 0 : W.open[c] ? half(w.cold[c] * 0.4) : 0x3c00; }
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.seaTex); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, M, M, 6, gl.RGBA, gl.HALF_FLOAT, sea);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.flowTex); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, M, M, 6, gl.RGBA, gl.HALF_FLOAT, flow);
  }
  /** The dashed ring comes with the pull and goes a while after it: not before the sea lies still (three to five seconds; a wild one is not waited for longer than seven). */
  private rest(w: World, dt: number) {
    let v = 0, n = 0; if (this.ring > this.pull && w.still < 7 && !w.complete) { const { d, speed, open } = w.water; for (let c = 0; c < d.length; c += 37) if (d[c] > 0.4 && open[c]) { v += speed[c]; n++; } }
    this.ring = this.pull >= this.ring ? this.pull : v > 0.07 * n ? this.ring : Math.max(this.pull, this.ring * Math.exp(-dt * 1.4)); this.call = damp(this.call, w.t < w.ring && this.pull > 0.02 ? 1 : 0, 3, dt); if (this.call < 0.004) this.call = 0; this.broad = 1 + this.call * (0.25 + (this.calm ? 0 : 0.2 * Math.sin(w.t * 4)));
  }
  /** What each lamp does to the sea this frame, seen from `eye`: its strength at eight growing distances from its foot toward the eye. Nothing where
   *  land stands between the water and the flame, so no light leaks through a hill. In daylight they are a hint. Call before drawWater; without it there are none. */
  lamps(w: World, L: { p: V3; r: number; k: number }[], eye: V3) {
    const Y = this.day, W = w.water, ground = W.bed; let n = 0;
    for (const l of L) {
      if (n === 16) break; const h = Math.hypot(...l.p), u = scale(l.p, 1 / h), e = sub(eye, l.p), up = dot(e, u), t = mad(e, u, -up), far = Math.hypot(...t), k = Math.min(1, l.k * (l.r < 2.5 ? 0.62 : 0.8)) * Y; if (far < 1e-3 || k < 0.05 || up < -6) continue;
      const a = scale(t, 1 / far), sea = Math.max(-0.4, sample(W.surf, u) > -1 && sample(W.d, u) > 0.02 ? sample(W.surf, u) : 0), hl = Math.max(0.15, h - R - sea), mid = hl * Math.min(5, far / Math.max(0.05, up)), from = Math.min(2.4, mid * 0.3), to = Math.min(3.9, mid * 1.25 + 1.1); let bits = 0, land = 0;
      for (let j = 0; j < 8; j++) {
        const x = (Math.exp((j + 0.5) / 3.9) - 1) / 0.9; if (x > to) break; const d = norm(mad(u, a, x / R)); if (sample(W.d, d) < 0.02) { if (!bits) land = x; continue; } if (land > mid * 1.05 + 0.45) break; if (x < from - 0.3) continue; // the place where the flame would stand mirrored is ashore: what lies beyond is only spilt paint
        const q = scale(d, R + sample(W.surf, d)), m = Math.max(2, Math.ceil(x / 0.17)); let gap = 1;
        for (let i = 1; i < m && gap > 0; i++) { const f = i / m, s: V3 = [l.p[0] + (q[0] - l.p[0]) * f, l.p[1] + (q[1] - l.p[1]) * f, l.p[2] + (q[2] - l.p[2]) * f]; gap = Math.min(gap, Math.hypot(...s) - R - sample(ground, s) + 0.05); }
        bits |= Math.round(15 * k * smooth(0, 0.07, gap) * (1 - 0.75 * smooth(from + (to - from) * 0.55, to, x))) << (4 * j);
      }
      if (!bits) continue; this.gf.set(u, n * 4); this.gf[n * 4 + 3] = k; this.ga.set(a, n * 3); this.gm[n++] = bits >>> 0;
    }
    this.gn = n;
  }
  private day = 1;
  /** How far round the ball of solid ground each patch can be seen. */
  private beyond(c: Patches) { for (let t = 0, o = 0; t < c.n; t++, o += FLAT) { const a = c.d[o + 3] + Math.acos(Math.min(1, this.low / c.d[o + 4])); c.d[o + 9] = Math.cos(a); c.d[o + 10] = Math.sin(a); } }
  /** Draw the patches of a mesh that can be seen from `eye`, or, without `vp`, along parallel rays from that direction. What is left out lies wholly behind the ball of solid ground, or outside the picture. */
  private patchwork(c: Patches, eye: ArrayLike<number>, vp?: Float32Array) {
    const gl = this.gl, { d, at, n } = c, D = Math.hypot(eye[0], eye[1], eye[2]), cr = vp ? Math.min(1, this.low / D) : 0, sr = Math.sqrt(1 - cr * cr), ex = eye[0] / D, ey = eye[1] / D, ez = eye[2] / D; let k = 0;
    if (vp) for (let i = 0; i < 4; i++) { const s = i & 1 ? -1 : 1, a = i >> 1, o = i * 4; for (let j = 0; j < 4; j++) planes[o + j] = vp[j * 4 + 3] + s * vp[j * 4 + a]; const l = 1 / Math.hypot(planes[o], planes[o + 1], planes[o + 2]); for (let j = 0; j < 4; j++) planes[o + j] *= l; }
    for (let t = 0, o = 0; t < n; t++, o += FLAT) {
      let see = cr < -d[o + 9] /* it reaches all the way round */ || d[o] * ex + d[o + 1] * ey + d[o + 2] * ez >= cr * d[o + 9] - sr * d[o + 10] - 1e-4;
      if (see && vp) for (let p = 0; p < 16; p += 4) if (planes[p] * d[o + 5] + planes[p + 1] * d[o + 6] + planes[p + 2] * d[o + 7] + planes[p + 3] < -d[o + 8]) { see = false; break; }
      if (!see) continue; if (k && runs[k - 1] === at[t]) runs[k - 1] = at[t + 1]; else { runs[k++] = at[t]; runs[k++] = at[t + 1]; }
    }
    for (let i = 0; i < k; i += 2) gl.drawElements(gl.TRIANGLES, runs[i + 1] - runs[i], gl.UNSIGNED_INT, runs[i] * 4);
  }
  drawShadow(key: V3) { this.dp.use(); this.gl.bindVertexArray(this.tVao); this.patchwork(this.tCut, key); }
  drawTerrain(col: Record<string, number[]>, snow: number, eye: V3, vp: Float32Array) {
    const gl = this.gl, p = this.tp; p.use(); bindTex(gl, 1, this.seaTex, gl.TEXTURE_2D_ARRAY); bindTex(gl, 2, this.groundTex, gl.TEXTURE_2D_ARRAY); gl.uniform1i(p.u('uSea'), 1); gl.uniform1i(p.u('uGround'), 2); gl.uniform1f(p.u('uTH'), this.Q); gl.uniform1i(p.u('uShadowMap'), 0); gl.uniform1f(p.u('uSnow'), snow);
    for (const [k, v] of [['cSand', 'sand'], ['cWet', 'wet'], ['cGrass', 'grass'], ['cMeadow', 'meadow'], ['cRock', 'rock'], ['cPath', 'path'], ['cStone', 'stone'], ['cGarden', 'garden'], ['cSnow', 'snow'], ['cFoam', 'foam']]) gl.uniform3fv(p.u(k), col[v]); gl.uniform4f(p.u('uPull'), this.pull, this.ring, this.call, this.broad); gl.uniform4fv(p.u('uFord'), this.ford);
    gl.bindVertexArray(this.tVao); this.patchwork(this.tCut, eye, vp);
  }
  /** With `hulls` (see Actors): only the open sea nothing shows through, before the ground is painted (depth on, no blending); afterwards, without them, the rest. */
  drawWater(col: Record<string, number[]>, eye: V3, vp: Float32Array, hulls: number[] | null = null) {
    const deep = !!hulls; if (hulls && hulls.length > 32) return; // (more than the shader can keep clear of: then all of it comes afterwards)
    const gl = this.gl, p = this.wp, S = col.sky; p.use(); this.day = 1 - 0.75 * Math.min(1, Math.max(0, (0.21 * S[0] + 0.72 * S[1] + 0.07 * S[2] - 0.12) / 0.28));
    gl.uniform1i(p.u('uDeep'), deep ? 1 : 0); if (hulls) { for (let i = 0; i < 32; i++) this.clear[i] = i < hulls.length ? hulls[i] : i % 4 === 3 ? 2 : 0; gl.uniform4fv(p.u('uHull'), this.clear); } gl.uniform1i(p.u('uGn'), this.gn); if (this.gn) { gl.uniform4fv(p.u('uGf'), this.gf); gl.uniform3fv(p.u('uGa'), this.ga); gl.uniform1uiv(p.u('uGm'), this.gm); } gl.uniform4fv(p.u('uSunk'), this.sunk); gl.uniform1f(p.u('uIce'), this.icy); gl.uniform1f(p.u('uMean'), this.mean); bindTex(gl, 1, this.seaTex, gl.TEXTURE_2D_ARRAY); bindTex(gl, 2, this.groundTex, gl.TEXTURE_2D_ARRAY); bindTex(gl, 3, this.flowTex, gl.TEXTURE_2D_ARRAY); bindTex(gl, 4, this.floes.tex, gl.TEXTURE_2D_ARRAY); gl.uniform1i(p.u('uFloe'), 4);
    gl.uniform1i(p.u('uShadowMap'), 0); gl.uniform1i(p.u('uSea'), 1); gl.uniform1i(p.u('uGround'), 2); gl.uniform1i(p.u('uFlow'), 3); gl.uniform1f(p.u('uTH'), this.Q); gl.uniform4f(p.u('uPull'), this.pull, this.ring, this.call, this.broad); gl.uniform4fv(p.u('uFord'), this.ford);
    for (const [k, v] of [['cDeep', 'deep'], ['cSea', 'sea'], ['cShallow', 'shallow'], ['cFoam', 'foam'], ['cIce', 'snow']]) gl.uniform3fv(p.u(k), col[v]);
    gl.bindVertexArray(this.wVao); this.patchwork(this.wCut, eye, vp);
  }
}
void FACES;
