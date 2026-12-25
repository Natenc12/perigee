// Backdrop, stars, limb glow, the moon herself, and the marks drawn in her likeness: her outline through the world, the hint, the sun at noon.
import { R } from '../core/grid.ts';
import { DEG, V3 } from '../core/math.ts';
import { GL, Prog, program } from './gl.ts';
import { FRAME, NOISE } from './glsl.ts';

const FULL_VS = `out vec2 vUV; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vUV=p*.5+.5; gl_Position=vec4(p,1.,1.); }`;
const SKY_FS = `${FRAME}${NOISE}
in vec2 vUV; layout(location=0) out vec4 o; uniform mat4 uInv; uniform vec3 cTop,cSky,cLow; uniform float uStars;
void main(){
  vec4 a=uInv*vec4(vUV*2.-1.,1.,1.); vec3 rd=normalize(a.xyz/a.w-uEye.xyz); vec3 ro=uEye.xyz;
  // printed gradation, wiped by hand: slight waver, wood grain
  float y=vUV.y+(vn2(vUV*vec2(3.,1.3))-.5)*.10; vec3 c=mix(cLow,cSky,smoothstep(-.05,.52,y)); c=mix(c,cTop,smoothstep(.38,1.05,y));
  float asp=uRes.x*uRes.w; vec2 w=vUV*vec2(asp,1.); float gr=vn2(vec2(w.x*3.+vn2(w*2.)*1.4,w.y*170.+vn2(w*vec2(2.,5.))*9.)); c*=1.+(gr-.5)*.045;
  // stars live in the world, not on the screen
  if(uStars>0.){ vec3 q=rd*42.; vec3 id=floor(q); float s=0.; for(int k=0;k<2;k++){ vec3 g=id+vec3(k); float h=h31(g); if(h>.968){ vec3 ctr=g+.5+.35*(vec3(h31(g+3.),h31(g+5.),h31(g+9.))-.5); float d=length(cross(rd,normalize(ctr)))*42.; float m=(h-.968)/.032; float tw=.75+.25*sin(T*(1.+m*2.)+h*90.); s+=smoothstep(.040+.055*m,.015+.02*m,d)*(.35+.65*m)*tw; } }
    float band=smoothstep(.35,.0,abs(dot(rd,normalize(vec3(.42,.71,-.55)))))*fbm3(rd*5.+2.); c+=uHalo.rgb*band*.10*uStars; c+=vec3(1.,.96,.88)*s*uStars*smoothstep(-.1,.6,vUV.y+.25); }
  // breath of air around the planet's edge
  float b=-dot(ro,rd); vec3 pc=ro+rd*b; float h=length(pc)-${R.toFixed(1)}; if(b>0.){ float lit=smoothstep(-.7,.6,dot(normalize(pc),uSun.w>.5?uSun.xyz:uMoon.xyz)); c+=uHalo.rgb*(exp(-max(h,0.)*1.15)*.40+exp(-max(h,0.)*.33)*.13)*(.22+.78*lit); }
  o=vec4(c,0.); }`;

/** Where something round stands in the picture: normalised device x, y, z; radius as a fraction of half the picture's height; w the clip depth (≤ 0: behind the eye). */
export interface Disc { x: number; y: number; z: number; w: number; r: number }
// Every heavenly body is a flat disc laid on the paper, so it is round wherever it stands: a lens has no say in it.
const DISC_VS = `${FRAME} uniform vec4 uC; uniform float uPad; out vec2 q; void main(){ q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*uPad; gl_Position=vec4(uC.xy+q*uC.w*vec2(uRes.y*uRes.z,1.),uC.z,1.); }`;
// Her face: the seas as they really lie, cut as flat blocks in two impressions. lon° E, lat° N, size°.
const SEAS: [number, number, number][] = [[-17, 34, 21], [18, 27, 14], [29, 9, 17], [59, 17, 9], [52, -6, 12], [35, -15, 8], [-16, -20, 14], [-39, -24, 9], [-28, 3, 14], [-55, 16, 21], [-49, -3, 14], [2, 13, 7], [-30, 56, 7], [-6, 58, 6], [18, 57, 6]];
const PITS: [number, number, number][] = [[-11, -43, 6.5], [-20, 10, 5], [-38, 8, 3.6], [-47, 24, 3.4], [14, -56, 7], [-44, -50, 8]];
const v = (a: number[]) => { const l = a[0] * DEG, b = a[1] * DEG; return `vec4(${[Math.sin(l) * Math.cos(b), Math.sin(b), Math.cos(l) * Math.cos(b), a[2] * DEG].map((x) => x.toFixed(4)).join()})`; };
const MOON_FS = `${FRAME}${NOISE}
in vec2 q; layout(location=0) out vec4 o; uniform float uGlass,uPulse,uPx,uDash,uA,uTint,uLine,uTwin,uBold,uEtch,uFar,uAir; uniform vec3 uCol,uSea,uRim,cTop,cSky,cLow; uniform mat3 uFace; uniform mat4 uInv; uniform vec4 uWane,uHole[8]; uniform int uHoles;
const vec4 S[${SEAS.length}]=vec4[](${SEAS.map(v).join()}); const vec4 C[${PITS.length}]=vec4[](${PITS.map(v).join()});
float band(float d,float at,float w){ return clamp(w*.5+.5-abs(d-at),0.,1.); }
void main(){
  float r=length(q), d=(r-1.)*uPx, in1=clamp(.5-d,0.,1.); if(d>uLine*3.+1.) discard; // d: pixels outside her limb
  float z=sqrt(max(0.,1.-r*r)); vec3 m=uFace*vec3(q,z);
  float wob=(vn(m*9.+3.)-.5)*.17+(vn(m*23.)-.5)*.10, f=0.; for(int i=0;i<${SEAS.length};i++){ vec3 e=m-S[i].xyz; f+=exp(-1.4*dot(e,e)/(S[i].w*S[i].w)); }
  float aa=2.2/uPx, sea=smoothstep(-aa,aa,f+wob-.27), deep=smoothstep(-aa*1.5,aa*1.5,f+wob*1.6-.92);
  float mott=smoothstep(.56-aa,.58+aa,fbm3(m*3.1+11.))*(1.-sea), spot=0., arc=0.;
  vec3 tl=normalize(m-S[0].xyz); for(int i=0;i<${PITS.length};i++){ vec3 e=m-C[i].xyz; float l=length(e), R=C[i].w; float side=dot(e/max(l,1e-4),vec3(.62,-.74,.25)); // lit from her upper left, like everything on this block
    spot+=smoothstep(R*.75+aa*.6,R*.55,l)*.5+smoothstep(R*2.4,R*.6,l)*.35*sea; arc=max(arc,clamp(1.1-abs(l-R*.92)*uPx*z-.25,0.,1.)*smoothstep(.05,.45,side)); }
  // the long rays thrown out by Tycho
  vec3 e=m-C[0].xyz; float ln=length(e), an=atan(dot(e,vec3(-.98,.13,.13)),dot(e,vec3(-.09,-.72,.69))); float ray=smoothstep(.60,.78,vn2(vec2(an*2.6+4.,ln*.7)))*smoothstep(1.15,.25,ln)*smoothstep(.10,.18,ln);
  float big=smoothstep(20.,42.,uPx); sea*=1.-min(1.,spot+ray*.5);
  vec3 c=mix(uCol,uSea,sea*.62+deep*sea*.30+mott*.13); c=mix(c,uInk.rgb,arc*.46*big);
  // wiped toward one edge, so she is a ball and not a hole in the paper
  float wipe=smoothstep(.25,1.02,dot(q,normalize(vec2(.55,-.83)))*.72+r*.34); c=mix(c,uSea*.82,wipe*.34*(1.-uFar)); c*=1.08+uPulse*.22;
  // solid: paper and ink. glass: a ring of ink, a hairline of paper inside it, and a breath of tint with her seas left out
  float noon=max(0.,uBold-1.) /* by day, over the world: pale sand swallows a pale rim, so there she has a dark one, and all the way round */, ink=max(band(d,uLine*.2,uLine*1.25),band(d,-uLine*2.2,uLine)*max(uTwin,noon)), hair=band(d,-uLine*1.05,uLine);
  if(uDash>0.){ float s=fract(atan(q.y,q.x)*.1591549*uDash+.04), g=abs(s-.5)*2.; float cut=clamp((.60-g)*uPx*3.1416/uDash+.5,0.,1.); ink*=cut; hair*=cut; }
  // where she is glass: past the line between her day and her night, which runs over her as it does over any ball, from horn to horn, wiped soft; and close round whatever must stay in sight behind her
  float glass=uGlass, thin=1.; if(uWane.w>0.){ thin=mix(.30+.45*noon,1.,smoothstep(-.95,.45,dot(q,uWane.xy))); /* and the further into her night, the less there is of her: no rim closes her off on that side */ float t=dot(q,vec2(-uWane.y,uWane.x)), s=dot(q,uWane.xy)/sqrt(max(1e-3,1.-t*t))+(vn(m*6.5)-.5)*.05+(vn(m*21.+5.)-.5)*.035; glass=max(glass,smoothstep(uWane.z+uWane.w*.45,uWane.z-uWane.w,s)); } float open1=0.; for(int i=0;i<uHoles;i++){ vec4 h=uHole[i]; float l=length(q*uPx-h.xy); open1=max(open1,h.w*(h.z<0.?clamp(.5-h.z-l,0.,1.):max(smoothstep(h.z,h.z*.74,l),.94*smoothstep(h.z*2.6,h.z*1.1,l)) /* (a clean hole in white paper is still all glare: round it she thins out, wide and soft, until there is no more of her there than her rim) */)); } glass=max(glass,open1);
  float body=in1*uTint*(1.-.55*sea)*(uDash>0.?.35:1.); vec4 gl=uWane.w>0.?vec4(mix(uInk.rgb,uSea,.12),1.)*.19*thin*in1:vec4(uCol*body,body); /* her night is a breath of ink, never of white: white over the world is mist under a glass */ if(uEtch>0.){ float sl=f+wob-.27, et=in1*uEtch*clamp(1.15-abs(sl)/max(fwidth(sl),1e-4),0.,1.); gl=mix(gl,vec4(uRim,1.),et); } gl=mix(gl,vec4(uInk.rgb,1.),ink*thin*mix(.62,.94,max(uTwin,noon))); gl=mix(gl,vec4(uRim*1.05,1.),hair*thin*(uWane.w>0.?.36:.86));
  float rim=band(d,-.35,1.1)*.30; vec4 so=vec4(mix(c,uInk.rgb,rim),1.)*in1; so=mix(so,vec4(uInk.rgb,1.),ink*min(uBold,1.)*.9);
  // Beyond the world she hangs in the air behind it: the light round its edge lies over her, thickest where she comes nearest to it, and further out the sky's own colour.
  if(uFar>0.){ vec2 w=gl_FragCoord.xy*uRes.zw; vec4 a=uInv*vec4(w*2.-1.,1.,1.); vec3 rd=normalize(a.xyz/a.w-uEye.xyz), pc=uEye.xyz-rd*dot(uEye.xyz,rd); float h=max(0.,length(pc)-${R.toFixed(1)}), lit=smoothstep(-.7,.6,dot(normalize(pc),uSun.w>.5?uSun.xyz:uMoon.xyz));
    vec3 air=mix(mix(cLow,cSky,smoothstep(-.05,.52,w.y)),cTop,smoothstep(.38,1.05,w.y))+uHalo.rgb*(exp(-h*1.15)*.40+exp(-h*.33)*.13)*(.22+.78*lit); so.rgb=mix(so.rgb,air*so.a,uFar*(.40*uAir+.32*exp(-h*.45))); }
  o=mix(so,gl,glass)*uA*(uDash>0.?1.-open1:1.); }`;
const GLOW_VS = `${FRAME} uniform vec4 uAt; uniform vec3 uX,uY; out vec2 q; void main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; q=p; vec3 w=uAt.xyz+(uX*p.x+uY*p.y)*uAt.w; gl_Position=uVP*vec4(w,1.); }`;
const GLOW_FS = `${FRAME}${NOISE} in vec2 q; layout(location=0) out vec4 o; uniform vec4 uCol; uniform float uInner; void main(){ float r=length(q); if(r>1.) discard; float g=pow(1.-r,2.4); float ring=smoothstep(.012,.0,abs(r-.62))*.05; o=vec4(uCol.rgb*(g*smoothstep(uInner*.7,uInner,r)+ring)*uCol.a,0.); }`;
// The same soft light round a disc on the paper: r = 1 at uC.w × uPad.
const AURA_FS = `${FRAME}${NOISE} in vec2 q; layout(location=0) out vec4 o; uniform vec4 uCol; uniform float uPad,uInner,uHalo2; void main(){ float r=length(q)/uPad; if(r>1.) discard; float g=pow(1.-r,2.4)*(uInner<0.?smoothstep(-uInner*.985,-uInner,r):smoothstep(uInner*.7,uInner,r)); float ring=smoothstep(.012,.0,abs(r-.62))*uHalo2; o=vec4(uCol.rgb*(g+ring)*uCol.a,0.); }`;
// Noon's sun: a flat red seal with cut rays. She has nothing red about her, so nobody can take the one for the other.
const SUN_FS = `${FRAME}${NOISE} in vec2 q; layout(location=0) out vec4 o; uniform float uGlass,uPx,uLine,uA; uniform vec3 uCol,uPaper;
float band(float d,float at,float w){ return clamp(w*.5+.5-abs(d-at),0.,1.); }
void main(){ float r=length(q), d=(r-1.)*uPx, in1=clamp(.5-d,0.,1.); float a=atan(q.y,q.x)*2.5464791+T*.05, k=floor(a+.5), s=abs(a-k), odd=mod(k,2.); // sixteen wedges, long and short
  float L=mix(1.62,1.95,odd), t=clamp((r-1.3)/(L-1.3),0.,1.), wd=mix(.24,.03,t)*(.9+.2*vn2(vec2(k*3.7,r*5.))); float ray=clamp((wd-s)*r*.3926991*uPx+.5,0.,1.)*clamp((r-1.3)*uPx+.5,0.,1.)*clamp((L-r)*uPx+.5,0.,1.);
  float seal=step(uGlass,1.5), body=mix(1.,.16,uGlass)*in1*seal, ln=max(ray*.92,band(d,-uLine*.5,uLine*1.4)*uGlass*seal), hair=band(d,uLine*.9,uLine*1.1)*.8*seal; /* (glass 2: nothing but the rays) */ vec4 c=vec4(uCol*body,body); c=mix(c,vec4(uPaper,1.),hair); c=mix(c,vec4(uCol,1.),ln); o=c*uA; }`;
// Beads along the way from her to where she ought to be, always the same size on the paper.
const BEAD_VS = `${FRAME} uniform vec4 uP0,uP1,uD0,uD1; /* dir + distance, twice; the discs at both ends */ uniform vec3 uN; /* count, march, px */ out vec2 q; out float vA;
void main(){ vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; float t=(float(gl_InstanceID)+uN.y)/uN.x, w=acos(clamp(dot(uP0.xyz,uP1.xyz),-1.,1.)), s=max(sin(w),1e-3); vec3 p=(uP0.xyz*sin((1.-t)*w)+uP1.xyz*sin(t*w))/s*mix(uP0.w,uP1.w,t);
  vec4 c=uVP*vec4(p,1.); float asp=uRes.x*uRes.w; vec2 n=c.xy/c.w*vec2(asp,1.); float r=uN.z*mix(.8,1.25,t); vec2 e0=n-uD0.xy*vec2(asp,1.), e1=n-uD1.xy*vec2(asp,1.); vA=c.w<=0.?0.:clamp((length(e0)-uD0.w*1.06)*uRes.y*.25/uN.z,0.,1.)*clamp((length(e1)-uD1.w*1.06)*uRes.y*.25/uN.z,0.,1.)*smoothstep(0.,.03,t)*smoothstep(1.,.97,t);
  q=k*(r+2.5); gl_Position=c; gl_Position.xy+=q*2.*uRes.zw*c.w; q/=r; }`;
const BEAD_FS = `${FRAME} in vec2 q; in float vA; layout(location=0) out vec4 o; uniform vec4 uCol; uniform vec3 uN; void main(){ float d=(length(q)-1.)*uN.z; float core=clamp(.5-d,0.,1.), ink=clamp(2.-d,0.,1.); if(ink<=0.||vA<=0.) discard; o=vec4(mix(uInk.rgb,uCol.rgb,core),max(core,ink*.7))*vA*uCol.a; o.rgb*=max(core,ink*.7); }`;

// The plumb line: a thread of light let down from her to the place right under her, in dots that keep their size on the paper and sink along it like something falling slowly.
const LINE_VS = `${FRAME} uniform vec4 uP0,uP1; /* both ends in the picture: x, y, depth; w of the first: how long, px */ uniform vec4 uL; /* dot, step, march, 0..1 how bright the sky is it has to stand out from */ out vec2 q;
void main(){ vec2 k=vec2(gl_VertexID&1,(gl_VertexID>>1)*2-1); float w=uL.x+2.5; vec2 d=(uP1.xy-uP0.xy)*uRes.xy; d=normalize(d+vec2(0.,1e-6)); q=vec2(k.x*uP0.w,k.y*w); gl_Position=vec4(mix(uP0.xyz,uP1.xyz,k.x),1.); gl_Position.xy+=vec2(-d.y,d.x)*k.y*w*2.*uRes.zw; }`;
const LINE_FS = `${FRAME} in vec2 q; layout(location=0) out vec4 o; uniform vec4 uP0,uL,uCol; uniform float uGap;
void main(){ float c=(q.x-uL.z*uL.y)/uL.y, n=floor(c), s=(c-n-.5)*uL.y, r=uL.x, d=length(vec2(s,q.y))-r; float on=uGap>0.?step(mod(n,uGap),uGap*.5-.5):1.;
  float a=smoothstep(0.,uL.y*2.5,q.x)*smoothstep(0.,uL.y,uP0.w-q.x), core=clamp(.5-d,0.,1.)*on, ink=clamp(1.7+.5*uL.w-d,0.,1.)*on*(.62+.2*uL.w), thread=clamp(r*.42+.5-abs(q.y),0.,1.)*(uGap>0.?0.:.30);
  vec4 c4=vec4(uCol.rgb*thread,thread); c4=mix(c4,vec4(uInk.rgb,1.),ink*(1.-core)); c4=mix(c4,vec4(uCol.rgb,1.),core); o=c4*a*uCol.a; if(o.a<.004) discard; }`;
// …and where it comes down: a drop's ripples on the sea or the ground. Two rings, each of them open on one side, and nothing in the middle: a dot in a broken ring is a gunsight.
const MARK_VS = `${FRAME} uniform vec4 uAt; /* place, reach */ uniform vec3 uX,uY; uniform float uNear; out vec2 q; void main(){ q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*1.25; vec3 w=uAt.xyz+(uX*q.x+uY*q.y)*uAt.w; gl_Position=uVP*vec4(w,1.); vec4 n=uVP*vec4(w+normalize(uEye.xyz-w)*uNear,1.); gl_Position.z=n.z/n.w*gl_Position.w; }`;
const MARK_FS = `${FRAME} in vec2 q; layout(location=0) out vec4 o; uniform vec4 uCol; uniform vec2 uK; /* phase, line px */
void main(){ float r=length(q), a=atan(q.y,q.x), f=max(fwidth(r),1e-4), w=f*uK.y, core=0., ink=0., base=floor(uK.x);
  // A ring is born small, opens, and is gone before it has gone far, and by then the next is on its way, open on another side.
  for(int i=0;i<2;i++){ float p=(float(i)+fract(uK.x))/2., n=base-float(i), R=mix(.26,1.02,p), an=2.2+n*2.6, open1=mix(2.5,1.9,p), e=abs(mod(a-an+3.1415927,6.2831853)-3.1415927), k=smoothstep(0.,.25,p)*smoothstep(1.,.62,p), end=(open1-e)*r/f, l=abs(r-R)/w;
    core=max(core,clamp(1.05-l,0.,1.)*clamp(end+.5,0.,1.)*k); ink=max(ink,clamp(2.3-l,0.,1.)*clamp(end+1.5,0.,1.)*k); }
  float al=max(max(core,ink*.72),.16*smoothstep(1.15,.2,r)); if(al<=.003) discard; o=vec4(mix(uInk.rgb,uCol.rgb,core/al),1.)*al*uCol.a; }`;

const NONE = [0, 0, 0, 0];
export class Sky {
  private sp: Prog; private mp: Prog; private gp: Prog; private hp: Prog; private up: Prog; private bp: Prog; private lp: Prog; private kp: Prog; private empty: WebGLVertexArrayObject;
  constructor(private gl: GL) {
    this.sp = program(gl, FULL_VS, SKY_FS, 'sky'); this.mp = program(gl, DISC_VS, MOON_FS, 'moon'); this.gp = program(gl, GLOW_VS, GLOW_FS, 'glow');
    this.hp = program(gl, DISC_VS, AURA_FS, 'halo'); this.up = program(gl, DISC_VS, SUN_FS, 'sun'); this.bp = program(gl, BEAD_VS, BEAD_FS, 'beads'); this.lp = program(gl, LINE_VS, LINE_FS, 'plumb'); this.kp = program(gl, MARK_VS, MARK_FS, 'ripples'); this.empty = gl.createVertexArray()!;
  }
  programs() { return [this.sp, this.mp, this.gp, this.hp, this.up, this.bp, this.lp, this.kp]; }
  draw(inv: Float32Array, c: Record<string, number[]>, stars: number) { const gl = this.gl, p = this.sp; p.use(); gl.uniformMatrix4fv(p.u('uInv'), false, inv); gl.uniform3fv(p.u('cTop'), c.skyTop); gl.uniform3fv(p.u('cSky'), c.sky); gl.uniform3fv(p.u('cLow'), c.skyLow); gl.uniform1f(p.u('uStars'), stars); gl.bindVertexArray(this.empty); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); }
  private quad(p: Prog, d: Disc, pad: number) { const gl = this.gl; p.use(); gl.uniform4f(p.u('uC'), d.x, d.y, d.z, d.r); gl.uniform1f(p.u('uPad'), pad); gl.bindVertexArray(this.empty); }
  /** The moon. `glass` 0 is paper, 1 is a ring you can see through; `dash` breaks the ring into that many strokes; `face` turns her seas. Premultiplied. */
  moon(d: Disc, px: number, o: { glass: number; pulse?: number; col: number[]; sea: number[]; rim: number[]; face: Float32Array; line: number; dash?: number; a?: number; tint?: number; /** 1: a second line of ink inside the ring, to carry it over a bright sky */ twin?: number; /** where her paper is wiped thin: how many places, and x, y, reach (px from her middle; below zero: cut with a clean edge), strength of each */ holes?: number; hole?: Float32Array; /** what is left of her: which way she shines (x, y), how far the line of her night has come over her (−1 none … 0 half … 1 all) and how softly it is wiped; `glass` is then how clear she is at her clearest day; softness 0: it alone decides */ wane?: number[]; /** strength of the ink round her paper, and of the outlines of her seas where she is clear */ bold?: number; etch?: number; /** 0..1: how much of the air round the world lies before her; then `inv` and `sky`, the picture's inverse matrix and the colours of its sky, and `air`, how thick it is away from the world */ far?: number; air?: number; inv?: Float32Array; sky?: Record<string, number[]> }) {
    const gl = this.gl, p = this.mp; this.quad(p, d, 1 + (o.line * 3 + 2) / Math.max(4, px)); gl.uniform1f(p.u('uGlass'), o.glass); gl.uniform1f(p.u('uPulse'), o.pulse ?? 0); gl.uniform1f(p.u('uPx'), px); gl.uniform1f(p.u('uDash'), o.dash ?? 0); gl.uniform1f(p.u('uA'), o.a ?? 1); gl.uniform1f(p.u('uTint'), o.tint ?? 0.12); gl.uniform1f(p.u('uLine'), o.line); gl.uniform1f(p.u('uTwin'), o.twin ?? 0); gl.uniform1i(p.u('uHoles'), o.holes ?? 0); if (o.holes && o.hole) gl.uniform4fv(p.u('uHole'), o.hole); gl.uniform4fv(p.u('uWane'), o.wane ?? NONE); gl.uniform1f(p.u('uBold'), o.bold ?? 0); gl.uniform1f(p.u('uEtch'), o.etch ?? 0);
    gl.uniform1f(p.u('uFar'), o.far ?? 0); gl.uniform1f(p.u('uAir'), o.air ?? 1); if (o.far && o.inv && o.sky) { gl.uniformMatrix4fv(p.u('uInv'), false, o.inv); gl.uniform3fv(p.u('cTop'), o.sky.skyTop); gl.uniform3fv(p.u('cSky'), o.sky.sky); gl.uniform3fv(p.u('cLow'), o.sky.skyLow); }
    gl.uniform3fv(p.u('uCol'), o.col); gl.uniform3fv(p.u('uSea'), o.sea); gl.uniform3fv(p.u('uRim'), o.rim); gl.uniformMatrix3fv(p.u('uFace'), false, o.face); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** Noon's seal: `glass` 0 is solid, 1 a ring, 2 its rays alone. */
  sun(d: Disc, px: number, glass: number, col: number[], paper: number[], line: number, a = 1) { const gl = this.gl, p = this.up; this.quad(p, d, 2.1); gl.uniform1f(p.u('uGlass'), glass); gl.uniform1f(p.u('uPx'), px); gl.uniform1f(p.u('uLine'), line); gl.uniform1f(p.u('uA'), a); gl.uniform3fv(p.u('uCol'), col); gl.uniform3fv(p.u('uPaper'), paper); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  /** Additive light round a disc, `pad` radii wide. `inner`: where it begins, as a part of its reach; below zero, sharply, as at the disc's own edge. `ring`: strength of the thin lunar halo in it. */
  halo(d: Disc, pad: number, col: ArrayLike<number>, a: number, inner: number, ring: number) { const gl = this.gl, p = this.hp; this.quad(p, d, pad); gl.uniform4f(p.u('uCol'), col[0], col[1], col[2], a); gl.uniform1f(p.u('uInner'), inner); gl.uniform1f(p.u('uHalo2'), ring); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  /** A dotted way through the sky between two moons. `march` 0..1 carries the beads one step along. */
  beads(a: V3, ra: number, da: Disc, b: V3, rb: number, db: Disc, n: number, march: number, px: number, col: ArrayLike<number>, alpha: number) {
    const gl = this.gl, p = this.bp; p.use(); gl.uniform4f(p.u('uP0'), a[0], a[1], a[2], ra); gl.uniform4f(p.u('uP1'), b[0], b[1], b[2], rb); gl.uniform4f(p.u('uD0'), da.x, da.y, da.z, da.w > 0 ? da.r : 0); gl.uniform4f(p.u('uD1'), db.x, db.y, db.z, db.w > 0 ? db.r : 0); gl.uniform3f(p.u('uN'), n, march, px); gl.uniform4f(p.u('uCol'), col[0], col[1], col[2], alpha); gl.bindVertexArray(this.empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  /** A straight thread of dots between two places in the picture (x, y, depth), `len` px long. `gap`: this many dots to a stroke and the pause after it, 0 for none; `day` 0..1: more ink round each, before a bright sky. */
  thread(a: ArrayLike<number>, b: ArrayLike<number>, len: number, dot: number, step: number, march: number, gap: number, day: number, col: ArrayLike<number>, alpha: number) {
    const gl = this.gl, p = this.lp; p.use(); gl.uniform4f(p.u('uP0'), a[0], a[1], a[2], len); gl.uniform4f(p.u('uP1'), b[0], b[1], b[2], 0); gl.uniform4f(p.u('uL'), dot, step, march, day); gl.uniform1f(p.u('uGap'), gap); gl.uniform4f(p.u('uCol'), col[0], col[1], col[2], alpha); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** Ripples lying flat at a place in the world; x and y span the ground there. `near`: how much closer to the eye they are taken to be, so that a tuft of grass does not cut them up. */
  ripples(at: ArrayLike<number>, r: number, x: ArrayLike<number>, y: ArrayLike<number>, near: number, phase: number, line: number, col: ArrayLike<number>, alpha: number) {
    const gl = this.gl, p = this.kp; p.use(); gl.uniform4f(p.u('uAt'), at[0], at[1], at[2], r); gl.uniform3fv(p.u('uX'), x as number[]); gl.uniform3fv(p.u('uY'), y as number[]); gl.uniform1f(p.u('uNear'), near); gl.uniform2f(p.u('uK'), phase, line); gl.uniform4f(p.u('uCol'), col[0], col[1], col[2], alpha); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** Additive camera-facing glow. */
  glow(at: ArrayLike<number>, r: number, col: ArrayLike<number>, a: number, x: ArrayLike<number>, y: ArrayLike<number>, inner = 0) { const gl = this.gl, p = this.gp; p.use(); gl.uniform4f(p.u('uAt'), at[0], at[1], at[2], r); gl.uniform4f(p.u('uCol'), col[0], col[1], col[2], a); gl.uniform3fv(p.u('uX'), x as number[]); gl.uniform3fv(p.u('uY'), y as number[]); gl.uniform1f(p.u('uInner'), inner); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
}
export { FULL_VS };
