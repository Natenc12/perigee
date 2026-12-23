// The effects' printing press: one instanced program for small cut shapes, one for long bands that bend with the globe.
// Everything is a flat block with a carved edge. Nothing here writes depth; opaque ink in a shape hides the contour ink beneath it.
import { GL, Prog, buffer, program } from './gl.ts';
import { FRAME, NOISE } from './glsl.ts';

/** Shapes, cut in the fragment shader. Local space: x across, y along; both −1..1. */
export const S = {
  DOT: 0, GLOW: 1, STREAK: 2, PUFF: 3, RING: 4, PETAL: 5, LEAF: 6, FLAKE: 7, WING: 8, SHAFT: 9, DROP: 10, FOOT: 11, GLINT: 12, STAR: 13, WISP: 14, HEAT: 15, BODY: 16, CROWN: 17, FOAM: 18, TRAIL: 19, SMOKE: 20, SPOUT: 21, DRAGON: 22,
} as const;
/** How the quad is held. BILL faces the eye with y toward the local zenith; AXIS turns about its own y; FLAT lies on the globe, y = heading; FREE carries a quaternion. */
export const H = { BILL: 0, AXIS: 32, FLAT: 64, FREE: 96 } as const;
/** Band kinds. */
export const B = { MIST: 0, CLOUD: 1, AURORA: 2, SHEET: 3 } as const;

/** floats per quad instance: pos.xyz size | axis.xyzw | rgb a | code aspect param k */
export const QF = 16;
/** floats per band instance: dir.xyz radius | heading.xyz kind | rgb a | half-length half-width seed param */
export const BF = 16;

// k: 0 = lit by the scene, 1 = its own colour, 2 = added light.
const LIT = `
vec3 airLight(vec3 p,vec3 up){
  vec3 L=uSun.w>.5?uSun.xyz:uMoon.xyz; float day=smoothstep(-.35,.5,dot(up,L));
  if(uEclipse.w>0.){ vec3 d=p-uEclipse.xyz*10.; d-=uSun.xyz*dot(d,uSun.xyz); day*=mix(.25,1.,smoothstep(uEclipse.w-.12,uEclipse.w+.18,length(d))); }
  vec3 c=uLightCol.rgb*uLightCol.w*(.10+.90*day)+uFill.rgb*uFill.w*.85, s=vec3(0);
  for(int i=0;i<uCount.x;i++){ float a=1.-length(uLampP[i].xyz-p)/uLampP[i].w; if(a>0.) s+=uLampI[i].rgb*(a*a*uLampI[i].w); }
  return c+s*uLampCol.rgb*uLampCol.w; }
`;
const QUAD_VS = `${FRAME}${LIT}
layout(location=0) in vec4 iPos; layout(location=1) in vec4 iAx; layout(location=2) in vec4 iCol; layout(location=3) in vec4 iFx;
uniform vec3 uR,uU; uniform float uPx;
out vec2 q; flat out vec4 vC; flat out vec4 vA; flat out int vS; flat out float vR;
vec3 qr(vec4 r,vec3 v){ return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v); }
void main(){
  int code=int(iFx.x+.5), mode=code>>5; vS=code&31; vR=iPos.w; q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  vec3 c=iPos.xyz, V=uEye.xyz-c, up=normalize(c); float D=length(V); V/=D; vec3 X,Y; float s=iPos.w, w=s*iFx.y, al=iCol.a, seed=iAx.w, k=iFx.w, nl=1.;
  // a mark is never thinner than the finest line the block can hold: it goes paler instead
  float mn=uPx*D*.72*max(1.,uRes.y/900.); if(w<mn){ al*=max(.22,w/mn); w=mn; } if(s<mn) s=mn;
  if(mode==0){ vec3 y=up-V*dot(up,V)+uU*.12; y=normalize(y-V*dot(y,V)); vec3 x=cross(y,V); float a=cos(iAx.x), b=sin(iAx.x); X=x*a+y*b; Y=y*a-x*b; }
  else if(mode==1){ Y=iAx.xyz; X=normalize(cross(Y,V)+uR*1e-3); }
  else if(mode==2){ Y=iAx.xyz; X=cross(Y,up); }
  else { X=qr(iAx,vec3(1,0,0)); Y=qr(iAx,vec3(0,1,0)); seed=fract(iAx.x*7.31+iAx.y*3.7); vec3 L=uSun.w>.5?uSun.xyz:uMoon.xyz; nl=.45+.75*abs(dot(cross(X,Y),L)); }
  float lit=1.-min(k,1.); vec3 col=iCol.rgb; if(lit>0.) col*=mix(vec3(1),airLight(c,up)*nl,lit);
  vec3 p=c+X*(q.x*w)+Y*(q.y*s); float bias=mode==0?min(s,.3):mode==1?.05:.045; p+=normalize(uEye.xyz-p)*bias; // toward the eye along its own ray: only the depth moves
  vC=vec4(col,al); vA=vec4(iFx.z,iFx.y,seed,max(0.,k-1.)); gl_Position=uVP*vec4(p,1.); if(al<=.002) gl_Position=vec4(2,2,2,1);
}`;
const QUAD_FS = `${FRAME}${NOISE}
in vec2 q; flat in vec4 vC; flat in vec4 vA; flat in int vS; flat in float vR; layout(location=0) out vec4 o;
float cut(float d){ return clamp(.5-d/max(fwidth(d),1e-4),0.,1.); }
float sq(float x){ return x*x; }
void main(){
  float t=vA.x, sd=vA.z, a=0.; vec3 c=vC.rgb; float x=q.x,y=q.y,r=length(q);
  switch(vS){
    case 0: a=cut(r-.92); break;
    case 1: { // a small light: core and two stepped halos, the way a lantern is printed
      float n=(vn2(q*2.2+sd*19.)-.5)*.10; a=max(max(smoothstep(.27,.20,r),.30*smoothstep(.56+n,.46+n,r)),.12*smoothstep(.98+n,.84+n,r)); c*=mix(.85,1.5,smoothstep(.34,.16,r)); break; }
    case 2: a=cut(abs(x)-sqrt(max(0.,1.-y*y))*.95)*mix(.12,1.,y*.5+.5); break;
    case 3: { // puff: overlapping lobes, two tones, torn away with age
      float d=length(q*vec2(.95,1.2)+vec2(0,.12))-.52; for(int i=0;i<4;i++){ float h=h21(vec2(float(i),sd*97.)), g=float(i)*1.5708+sd*6.28; vec2 m=vec2(cos(g),sin(g))*(.30+.14*h); d=min(d,length(q-m)-(.36+.14*h)); }
      float n=vn2(q*1.9+sd*31.)*.7+vn2(q*4.7-sd*17.)*.3; d+=smoothstep(.10,1.,t)*(n*1.25+.08*t); a=cut(d); c*=mix(.80,1.05,cut(length(q-vec2(-.20,.30))-.62+(n-.5)*.4+t*.5)); break; }
    case 4: { // ripple: a carved ring that thins, breaks and is gone
      vec2 e=q/max(r,1e-3); float n=vn2(e*2.1+sd*41.)*.7+vn2(e*5.+sd*13.)*.3, w=mix(.050,.014,sqrt(t))*min(1.,.42/max(vR,.01)); float R1=.91+.03*(n-.5);
      a=cut(abs(r-R1)-w*(.55+.9*n))*cut(t*t*1.15-.04-n); float R2=mix(.35,.66,t); if(sd>.45) a=max(a,.7*cut(abs(r-R2)-w*.7*(.4+n))*cut(t*1.2+.02-n)); break; }
    case 5: { float h=(y+1.)*.5; float w=.80*pow(max(0.,sin(3.1416*pow(h,.72))),.85); a=cut(max(abs(x)-w,y-(.70+.42*abs(x)))); c*=mix(vec3(.90,.62,.66),vec3(1.04),smoothstep(-.9,.35,y)); break; }
    case 6: { // maple: five points and a stalk
      float g=atan(x,y+.12), rr=length(q+vec2(0,.12)), m=0.; for(int i=-2;i<=2;i++){ float f=float(i), ag=f*.98, L=i==0?1.08:(abs(f)<1.5?1.:.70), u=max(0.,1.-abs(g-ag)/.60); m=max(m,L*(.44+.56*u*u*(1.+.35*sin(u*9.)*(1.-u)))); }
      float d=min(rr-m*.96,max(abs(x+.06*y)-.045,max(y,-y-1.))); a=cut(d); float v=abs(sin(g*3.2)); c*=mix(.72,1.,smoothstep(.02,.12,v*rr))*mix(.86,1.1,rr); break; }
    case 7: a=cut(r-(.66+.30*vn2(q/max(r,1e-3)*1.3+sd*53.))); break;
    case 8: { float h=(y+1.)*.5, w,x0; if(t<.5){ w=mix(.86,.72,h); x0=mix(0.,.14,h); } else { w=.72*pow(1.-h,.62); x0=.14-.72*h*h; } a=cut(max(abs(x-x0)-w,abs(y)-1.)); if(t>.5) c*=mix(1.,.28,smoothstep(.62,.70,h)); break; }
    case 9: { // moonbeam: two wiped tones, gone before the top
      float h=(y+1.)*.5, w=mix(.94,.62,h), e=abs(x)/w; a=(.42*smoothstep(1.,.86,e)+.58*smoothstep(.55,.40,e))*pow(1.-h,1.6)*cut(.05*(1.-sqrt(max(0.,1.-e*e)))-(y+1.))*smoothstep(-.02,.05,1.-t*4.+h); break; }
    case 10: { float w=y>.35?sqrt(max(0.,.4225-sq(y-.35))):.65*pow(max(0.,(y+1.)/1.35),1.5); a=cut(abs(x)-w*1.35); break; }
    case 11: { float n=(vn2(q*3.+sd*9.)-.5)*.16; a=cut(min(length((q-vec2(.02,.32))/vec2(.74,.62))-1.,length((q-vec2(-.04,-.62))/vec2(.54,.33))-1.)+n); break; }
    case 12: a=cut(abs(y)-sq(1.-x*x)*.9+max(0.,vn2(vec2(x*3.5+sd*37.,sd*11.))-.62)*2.); break;
    case 13: { a=0.; for(int i=0;i<3;i++){ float g=float(i)*1.0472; vec2 e=vec2(cos(g)*x+sin(g)*y,cos(g)*y-sin(g)*x); a=max(a,cut(abs(e.x)-.13*sq(max(0.,1.-abs(e.y)/(i==0?1.:.62))))); } break; }
    case 14: { // smoke: one ribbon of brushwork climbing and coming apart
      float h=(y+1.)*.5, p=h*7.4-t*4.2+sd*6.283, g=.10+.62*h; float cx=g*sin(p)*(.62+.2*sin(sd*40.+h*3.)); float w=(.050+.17*h*(.55+.45*sin(p*1.31+1.)))*smoothstep(0.,.06,h)*smoothstep(1.,.80,h);
      float n=vn2(vec2(x*2.2,h*5.-t*2.)+sd*23.)*.7+vn2(vec2(x*5.,h*13.-t*3.)+sd*7.)*.3; float lo=t*1.15-.22, hi=min(1.02,t*4.+.10); a=cut(abs(x-cx)*.9-w+max(0.,n-.34+t*.35)*t*.62+smoothstep(lo+.22,lo-.06,h)*.5+smoothstep(hi-.16,hi+.02,h)*.5); c*=mix(.76,1.08,cut((x-cx)+w*.15)); break; }
    case 15: { a=0.; for(int i=0;i<3;i++){ float f=float(i)-1.; float cx=f*.56+.17*sin(y*4.6+T*2.1+sd*17.+f*2.1); a=max(a,cut(abs(x-cx)-.075*(1.-y*y)*(.5+.5*sin(y*7.-T*3.+f*4.+sd*9.)))); } break; }
    case 16: { float w=y>0.?sqrt(max(0.,1.-sq(y/1.)))*.8:.8*pow(1.-abs(y),.7)+smoothstep(-.7,-1.,y)*.55; a=cut(abs(x)-w); break; }
    case 17: { // thrown water: jets that neck at the foot and swell to a round head, curling over, each letting go of a bead
      float env=sin(3.1416*pow(min(1.,t),.50)), h=(y+1.)*.5-.07, X=x*vA.y*.5, sh=0.; a=0.;
      for(int i=0;i<5;i++){ float f=(float(i)-2.)*.5, hs=h21(vec2(float(i)+.5,sd*71.)), hr=h21(vec2(float(i)+7.,sd*37.)), g=f*.50+(hr-.5)*.30, H=(.30+.56*hs)*(1.-.35*f*f), L=env*H, W=(.022+.027*hr)*(1.05-.35*t)*smoothstep(.0,.35,env), k=clamp(h/max(L,.02),0.,1.), xc=g*(h*.30+h*h*(1.1+1.5*t)), neck=mix(1.,.30+.55*k*k,smoothstep(.10,.45,t));
        float w=W*neck+.045*env*exp(-h*22.), d=h>L-W?length(vec2(X-xc,h-L+W))-W:abs(X-xc)-w; float m=cut(max(d,-h))*step(.03,L); a=max(a,m); sh=max(sh,m*cut(W*.25-(X-xc)*sign(g+.001))*step(.03,W));
        float hb=H*(.62+1.5*t-1.1*t*t)+.10*hr, xb=g*(hb*.30+hb*hb*(1.1+1.5*t)); if(hs>.30&&t>.16) a=max(a,cut(length(vec2(X-xb,h-hb))-W*(.80-.5*t)*(.55+.7*hr))); }
      float n=vn2(vec2(X*17.+sd*19.,t*3.)); a=max(a,cut(length(vec2(X/.20,h/(h>0.?max(.01,.10*env):.028)))-min(1.,env*1.6)*(.72+.5*n))); c*=mix(1.,.76,sh); break; }
    case 18: { float n=vn2(vec2(y*3.+sd*29.,x*2.+sd*7.)); float d=abs(x-.55*(y*y-.45))-(1.-y*y)*.42+max(0.,n-.45+t*.35)*1.1; a=cut(d); break; }
    case 20: { // chimney smoke: a steady ribbon, widening and coming apart as it climbs
      float h=(y+1.)*.5; float p=h*6.4-t*1.15+sd*6.283; float cx=pow(h,1.15)*(.46*sin(p)+.16*sin(p*2.3+1.)); float w=mix(.045,.24,pow(h,.8))*(.78+.34*sin(p*1.7+.7)); float n=vn2(vec2(x*2.2+sd*9.,h*5.-t*.95))*.65+vn2(vec2(x*5.,h*11.-t*1.6)+sd*31.)*.35;
      a=cut(abs(x-cx)-w+smoothstep(.25,1.05,h)*max(0.,n-.18)*.55)*smoothstep(1.,.55,h)*smoothstep(0.,.03,h); c*=mix(.76,1.08,cut((x-cx)+w*(.25-.5*n))); break; }
    case 21: { // whale: water thrown up in arches to either side, turning to beads as it falls
      float h=(y+1.)*.5, asp=vA.y; a=0.; float sh=0.; for(int i=0;i<8;i++){ float s1=(i&1)==0?1.:-1., f=float(i>>1), hs=h21(vec2(float(i),sd*61.)); float Rr=(.20+.245*f)*(.86+.24*hs), Hh=(.95-.10*f-.075*f*f)*(.84+.16*hs), u=x*s1/Rr; if(u<-.12||u>1.05) continue; float yc=4.*Hh*max(u,0.)*(1.-u), sl=8.*Hh*(1.-2.*u)/(Rr*asp);
        float d=abs(h-yc)*2./sqrt(1.+sl*sl), lo=(t-.34)*1.75+.10*hs, hi=t*3.0-.03, bead=max(smoothstep(.56,.88,u),smoothstep(.42,.62,t)*smoothstep(.2,.5,u)); float w=(mix(.036,.030,u)+.022*smoothstep(.2,.6,u))*(1.-.75*bead*(1.+cos((h+t*1.6)*41.+float(i)*2.)))*smoothstep(hi,hi-.16,u)*smoothstep(lo-.02,lo+.14,u+step(lo,0.)); float m=w>.002?cut(d-w):0.; a=max(a,m); sh=max(sh,m*step(h,yc-w*.10*sqrt(1.+sl*sl))); }
      c*=mix(1.,.74,sh); break; }
    case 22: { // dragonfly
      float ax=abs(x); a=cut(max(ax-(y>.30?.13:.055),abs(y+.16)-.80)); float wg=0.; for(int i=0;i<2;i++){ float an=i==0?.30:-.16, y0=i==0?.34:.12; vec2 e=vec2(ax*cos(an)+(y-y0)*sin(an),(y-y0)*cos(an)-ax*sin(an)); wg=max(wg,cut(length(vec2((e.x-.50)/.48,e.y/.115))-1.)); }
      c=mix(vec3(.96,.93,.84),c,a); a=max(a,wg*.72); break; }
    case 19: { float h=(y+1.)*.5; a=cut(abs(x)-pow(h,1.5)*sqrt(max(0.,1.-sq(max(0.,(h-.96)/.04)))))*pow(h,1.8); c*=mix(.7,1.4,smoothstep(.8,1.,h)); break; }
  }
  a*=vC.a; if(a<.003) discard; o=vec4(c*a,a*(1.-vA.w));
}`;

const BAND_VS = `${FRAME}${LIT}
layout(location=0) in vec2 aQ; layout(location=1) in vec4 iPos; layout(location=2) in vec4 iAx; layout(location=3) in vec4 iCol; layout(location=4) in vec4 iFx;
out vec2 q; out vec4 vC; flat out vec4 vA; flat out int vS;
void main(){
  vS=int(iAx.w+.5); q=aQ; vec3 c=iPos.xyz,h=iAx.xyz,s=cross(c,h); float a=aQ.x*iFx.x; vec3 d=c*cos(a)+h*sin(a),p; float al=iCol.a;
  if(vS==1){ // a cloud stands on edge behind the limb and always shows its long side
    vec3 v0=normalize(uEye.xyz-c*iPos.w); h=normalize(cross(v0,c)+vec3(1e-4)); d=c*cos(a)+h*sin(a); p=d*(iPos.w+aQ.y*iFx.y*10.); }
  else if(vS==0){ float b=aQ.y*iFx.y; d=d*cos(b)+s*sin(b); p=d*iPos.w; }
  else { float k=vS==2?1.:.3, b=(sin(aQ.x*4.+iFx.z*20.+T*.10)*.045+sin(aQ.x*9.-T*.16+iFx.z*9.)*.014)*k, db=(cos(aQ.x*4.+iFx.z*20.+T*.10)*.18+cos(aQ.x*9.-T*.16+iFx.z*9.)*.126)*k/iFx.x; vec3 e=h*cos(a)-c*sin(a)+s*db; d=d*cos(b)+s*sin(b); p=d*(iPos.w+(aQ.y*.5+.5)*iFx.y); al*=smoothstep(.04,.75,abs(dot(normalize(cross(e,d)),normalize(uEye.xyz-p)))); /* cloth seen edge-on would print as a hard line */ }
  vec3 V=normalize(uEye.xyz-p); float f=dot(d,V);
  if(vS==1) al*=(1.-smoothstep(.07,.24,f))*smoothstep(-.62,-.38,f); else if(vS==0) al*=mix(1.,.07,smoothstep(.30,.78,f))*smoothstep(.02,.16,f); else if(vS==2) al*=1.-smoothstep(.10,.55,f);
  vC=vec4(vS<2?iCol.rgb*airLight(p,d):iCol.rgb,al); vA=vec4(iFx.x/iFx.y,iFx.z,iFx.w,0.); gl_Position=uVP*vec4(p,1.);
}`;
const BAND_FS = `${FRAME}${NOISE}
in vec2 q; in vec4 vC; flat in vec4 vA; flat in int vS; layout(location=0) out vec4 o;
float cut(float d){ return clamp(.5-d/max(fwidth(d),1e-4),0.,1.); }
float bar(vec2 p,float x0,float L,float y0,float th){ p-=vec2(x0,y0); p.x=max(0.,abs(p.x)-L); return length(p)-th; }
float smn(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
void main(){
  float sd=vA.y, a; vec3 c=vC.rgb;
  if(vS<2){ // kasumi: stacked bars with round ends, wiped from one edge to nothing
    float A=vA.x; vec2 p=vec2(q.x*A,q.y); float h1=h21(vec2(sd,1.)),h2=h21(vec2(sd,2.)),h3=h21(vec2(sd,3.)),h4=h21(vec2(sd,4.));
    float d=bar(p,(h1-.5)*A*.35,A*(.38+.16*h2),.46,.24); d=smn(d,bar(p,(h3-.5)*A*.25,A*(.58+.14*h1),.06,.26),.22); d=smn(d,bar(p,(h2-.5)*A*.55,A*(.26+.22*h4),-.40,.22),.22);
    float g=vn2(vec2(p.x*.9,q.y*7.)+sd*13.); a=smoothstep(.02,-.06,d); a*=mix(.06,1.,smoothstep(-.80,.66,q.y+(g-.5)*.22)); a*=.86+.28*g;
  } else if(vS==2){ // aurora: hung cloth, three tones, sharp hem
    float h=q.y*.5+.5, u=q.x*vA.x; float n=vn2(vec2(u*1.7+sd*31.+T*.05,T*.07))*.55+vn2(vec2(u*6.5-T*.08+sd*7.,.3))*.45; float hem=.04+.10*vn2(vec2(u*1.2+sd*3.,2.)); float x=(h-hem)/max(.05,.30+.75*n);
    float pl=vn2(vec2(u*19.+sd*5.+T*.06,h*.7)); float v=smoothstep(.0,.05,h-hem)*pow(max(0.,1.-x),1.5)*(.30+.9*n)*(.72+.5*pl); v=.40*smoothstep(.10,.22,v)+.32*smoothstep(.34,.48,v)+.28*smoothstep(.60,.76,v)+v*.25; a=v*smoothstep(1.,.35,abs(q.x)); c=mix(c,uHalo.rgb,smoothstep(.2,1.1,x)*.6);
  } else { // sheet lightning: the undersides of far cloud, lit for a breath
    float h=q.y*.5+.5; vec2 p=vec2(q.x*vA.x*1.4,h*2.4)+sd*17.; float n=vn2(p)*.5+vn2(p*2.1+3.)*.3+vn2(p*4.3)*.2; float v=smoothstep(1.,.02,h+(n-.5)*.45)*smoothstep(1.,.1,abs(q.x)); a=(.16*smoothstep(.10,.34,v)+.16*smoothstep(.40,.62,v)+.62*v)*smoothstep(0.,.30,1.-abs(q.x))*vA.z;
  }
  a*=vC.a; if(a<.003) discard; o=vec4(c*a,vS<2?a:0.);
}`;

export class Press {
  readonly quads: Float32Array; readonly bands: Float32Array; nq = 0; nb = 0;
  private qp: Prog; private bp: Prog; private qv: WebGLVertexArrayObject; private bv: WebGLVertexArrayObject; private qb: WebGLBuffer; private bb: WebGLBuffer; private bi: number;
  constructor(private gl: GL, readonly maxQ: number, readonly maxB: number) {
    this.qp = program(gl, QUAD_VS, QUAD_FS, 'fx'); this.bp = program(gl, BAND_VS, BAND_FS, 'fx bands');
    this.quads = new Float32Array(maxQ * QF); this.bands = new Float32Array(maxB * BF);
    this.qv = gl.createVertexArray()!; gl.bindVertexArray(this.qv); this.qb = buffer(gl, this.quads.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, QF * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    const U = 28, V = 3, g: number[] = [], ix: number[] = []; for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) g.push((i / U) * 2 - 1, (j / V) * 2 - 1);
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
    this.bv = gl.createVertexArray()!; gl.bindVertexArray(this.bv); buffer(gl, new Float32Array(g)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); buffer(gl, new Uint16Array(ix), gl.ELEMENT_ARRAY_BUFFER); this.bi = ix.length;
    this.bb = buffer(gl, this.bands.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, BF * 4, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
    gl.bindVertexArray(null);
  }
  programs() { return [this.qp, this.bp]; }
  clear() { this.nq = this.nb = 0; }
  /** One cut shape. ax..aw: roll,_,_,seed | axis xyz, seed | heading xyz, seed | quaternion, by hold. */
  quad(code: number, x: number, y: number, z: number, size: number, aspect: number, ax: number, ay: number, az: number, aw: number, r: number, g: number, b: number, a: number, param: number, k: number) {
    if (this.nq >= this.maxQ) return; const d = this.quads, o = this.nq++ * QF;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = ax; d[o + 5] = ay; d[o + 6] = az; d[o + 7] = aw; d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = a; d[o + 12] = code; d[o + 13] = aspect; d[o + 14] = param; d[o + 15] = k;
  }
  band(kind: number, x: number, y: number, z: number, radius: number, hx: number, hy: number, hz: number, r: number, g: number, b: number, a: number, halfLen: number, halfWid: number, seed: number, param = 0) {
    if (this.nb >= this.maxB) return; const d = this.bands, o = this.nb++ * BF;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = radius; d[o + 4] = hx; d[o + 5] = hy; d[o + 6] = hz; d[o + 7] = kind; d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = a; d[o + 12] = halfLen; d[o + 13] = halfWid; d[o + 14] = seed; d[o + 15] = param;
  }
  draw(right: number[], top: number[], px: number) {
    if (!this.nq && !this.nb) return; const gl = this.gl; gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); // destination alpha is where contour ink may print
    if (this.nb) { this.bp.use(); gl.bindVertexArray(this.bv); gl.bindBuffer(gl.ARRAY_BUFFER, this.bb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.bands, 0, this.nb * BF); gl.drawElementsInstanced(gl.TRIANGLES, this.bi, gl.UNSIGNED_SHORT, 0, this.nb); }
    if (this.nq) {
      const p = this.qp; p.use(); gl.uniform3fv(p.u('uR'), right); gl.uniform3fv(p.u('uU'), top); gl.uniform1f(p.u('uPx'), px);
      gl.bindVertexArray(this.qv); gl.bindBuffer(gl.ARRAY_BUFFER, this.qb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.quads, 0, this.nq * QF); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nq);
    }
    gl.bindVertexArray(null); gl.enable(gl.CULL_FACE);
  }
}
