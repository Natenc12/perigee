// The effects' printing press: one instanced program for small cut shapes, one for long bands that bend with the globe.
// Everything is a flat block with a carved edge. Nothing here writes depth; opaque ink in a shape hides the contour ink beneath it.
import { GL, Prog, buffer, program } from './gl.ts';
import { FRAME, NOISE } from './glsl.ts';

/** Shapes, cut in the fragment shader. Local space: x across, y along; both −1..1. */
export const S = {
  DOT: 0, GLOW: 1, STREAK: 2, PUFF: 3, RING: 4, PETAL: 5, LEAF: 6, FLAKE: 7, WING: 8, SHAFT: 9, DROP: 10, FOOT: 11, GLINT: 12, STAR: 13, WISP: 14, HEAT: 15, BODY: 16, CROWN: 17, FOAM: 18, TRAIL: 19, SMOKE: 20, SPOUT: 21, DRAGON: 22, ARC: 23, DASH: 24, FLOE: 25, HEM: 26, FROST: 27,
} as const;
/** How the quad is held. BILL faces the eye with y toward the local zenith; AXIS turns about its own y; FLAT lies on the globe, y = heading; FREE carries a quaternion. */
export const H = { BILL: 0, AXIS: 32, FLAT: 64, FREE: 96 } as const;
/** Band kinds. HAZE and CLOUD hang in the sky a long way behind the planet, like the stars, and always lie level in the picture. */
export const B = { HAZE: 0, CLOUD: 1, AURORA: 2, SHEET: 3 } as const;
/** Signs: marks with a size on the screen rather than in the world, so that they can be found from any distance. LAMP and STAR belong to unlit lamps and to nothing else; HERE is for people, CLASP for whatever is to be tapped.
 *  From WAVES to BLOSSOM and from RAFT on they are words on a paper token. Those that speak of a height carry an arrow, UP or DOWN: added to the kind here, and handed to the press as the whole part of the seed. */
export const M = { LAMP: 0, STAR: 1, RING: 2, WAVES: 3, SUN: 4, LANTERN: 5, BLOSSOM: 6, DROWN: 7, HERE: 8, CLASP: 9, WHEEL: 10, RAFT: 11, BOAT: 12, ICE: 13, STEP: 14, NEARER: 15, TURN: 16, UP: 32, DOWN: 64 } as const;

/** floats per quad instance: pos.xyz size | axis.xyzw | rgb a | code aspect param k */
export const QF = 16;
/** floats per band instance: dir.xyz radius | heading.xyz kind | rgb a | half-length half-width seed param */
export const BF = 16;
/** floats per sign: pos.xyz half-size in CSS px | rgb a | ink rgb, how much shows through whatever stands in front | kind param seed waver px */
export const SF = 16;

// k: 0 = lit by the scene, 1 = its own colour, 2 = added light.
const LIT = `
vec3 airLight(vec3 p,vec3 up){
  vec3 L=uSun.w>.5?uSun.xyz:uMoon.xyz; float day=smoothstep(-.35,.5,dot(up,L));
  if(uEclipse.w>0.){ vec3 d=normalize(p)*10.-uEclipse.xyz*10.; d-=uSun.xyz*dot(d,uSun.xyz); day*=mix(.25,1.,smoothstep(uEclipse.w-.12,uEclipse.w+.18,length(d))); }
  vec3 c=uLightCol.rgb*uLightCol.w*(.10+.90*day)+uFill.rgb*uFill.w*.85, s=vec3(0);
  for(int i=0;i<uCount.x;i++){ float a=1.-length(uLampP[i].xyz-p)/uLampP[i].w; if(a>0.) s+=uLampI[i].rgb*(a*a*uLampI[i].w); }
  return c+s*uLampCol.rgb*uLampCol.w; }
`;
const QUAD_VS = `${FRAME}${LIT}
layout(location=0) in vec4 iPos; layout(location=1) in vec4 iAx; layout(location=2) in vec4 iCol; layout(location=3) in vec4 iFx;
uniform vec3 uR,uU; uniform float uPx;
out vec2 q; flat out vec4 vC; flat out vec4 vA; flat out int vS; flat out int vDry; flat out float vR;
vec3 qr(vec4 r,vec3 v){ return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v); }
void main(){
  int code=int(iFx.x+.5), mode=code>>5&3; vS=code&31; vDry=code>>7; vR=iPos.w; q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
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
in vec2 q; flat in vec4 vC; flat in vec4 vA; flat in int vS; flat in int vDry; flat in float vR; layout(location=0) out vec4 o;
float cut(float d){ return clamp(.5-d/max(fwidth(d),1e-4),0.,1.); }
uniform float uLive; float sq(float x){ return x*x; }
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
    case 4: { // ripple: a carved ring that thins, breaks and is gone; where it comes to a dry beach the stroke tapers off
      vec2 e=q/max(r,1e-3); float n=vn2(e*2.1+sd*41.)*.7+vn2(e*5.+sd*13.)*.3, w=mix(.050,.014,sqrt(t))*min(1.,.42/max(vR,.01)); if(vDry!=0){ float g=atan(y,x)*2.546479+16.; int k=int(floor(g)); w*=smoothstep(.5,.05,mix(float(vDry>>(k&15)&1),float(vDry>>(k+1&15)&1),fract(g))); if(w<.002) break; } float R1=.91+.03*(n-.5);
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
    case 15: { a=0.; for(int i=0;i<3;i++){ float f=float(i)-1.; float u=y*(1.+.22*abs(f)); if(abs(u)>1.) continue; float cx=f*.60+.16*sin(y*5.2-T*uLive*2.6+sd*17.+f*.35); a=max(a,cut(abs(x-cx)-.125*pow(1.-u*u,.7)*(.82+.18*sin(y*7.-T*uLive*3.+f*4.+sd*9.)))); } break; }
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
    case 21: { // whale: a bush of water, in arches to either side that open from the first moment (while they still climbed side by side they were a narwhal's tusk) and turn to beads as they fall
      float h=(y+1.)*.5, asp=vA.y, up=1.-sq(1.-min(1.,t*3.6)); a=0.; float sh=0.; for(int i=0;i<8;i++){ float s1=(i&1)==0?1.:-1., f=float(i>>1), hs=h21(vec2(float(i),sd*61.)); float Rr=(.30+.20*f)*(.84+.24*hs)*(.58+.42*up), Hh=(.90-.05*f-.055*f*f)*(.80+.20*hs)*(.34+.66*up), u=x*s1/Rr; if(u<-.12||u>1.05) continue; float yc=4.*Hh*max(u,0.)*(1.-u), sl=8.*Hh*(1.-2.*u)/(Rr*asp);
        float d=abs(h-yc)*2./sqrt(1.+sl*sl), lo=(t-.30)*1.75+.10*hs, hi=.42+t*2.4, bead=max(smoothstep(.56,.88,u),smoothstep(.36,.56,t)*smoothstep(.2,.5,u)); float w=(mix(.030,.030,u)+.022*smoothstep(.2,.6,u))*(1.-.75*bead*(1.+cos((h+t*1.6)*41.+float(i)*2.)))*smoothstep(hi,hi-.16,u)*smoothstep(lo-.02,lo+.14,u+step(lo,0.)); float m=w>.002?cut(d-w):0.; a=max(a,m); sh=max(sh,m*step(h,yc-w*.10*sqrt(1.+sl*sl))); }
      c*=mix(1.,.74,sh); break; }
    case 22: { // dragonfly
      float ax=abs(x); a=cut(max(ax-(y>.30?.13:.055),abs(y+.16)-.80)); float wg=0.; for(int i=0;i<2;i++){ float an=i==0?.30:-.16, y0=i==0?.34:.12; vec2 e=vec2(ax*cos(an)+(y-y0)*sin(an),(y-y0)*cos(an)-ax*sin(an)); wg=max(wg,cut(length(vec2((e.x-.50)/.48,e.y/.115))-1.)); }
      c=mix(vec3(.96,.93,.84),c,a); a=max(a,wg*.72); break; }
    case 23: { // a raindrop's ring as a block-cutter gives it: only the lower half, one stroke that swells and tapers
      vec2 e=q/max(r,1e-3); float n=vn2(e*1.7+sd*41.), g=smoothstep(-.25,.85,e.y), R1=.90+.05*(n-.5); a=cut(abs(r-R1)-mix(.085,.030,t)*g*(.6+.8*n)-(g>.01?0.:-1.))*smoothstep(1.,.35,t); break; }
    case 24: { // one dash of a broken line, laid down with a loaded brush
      float n=vn2(vec2(y*1.6+sd*17.,sd*5.)); a=cut(abs(x)-(.62+.30*n)*pow(max(0.,1.-y*y),.42)); break; }
    case 25: { // a floe: broken straight along five or six edges, with the side it sinks by in shadow. It wears away from the corners in
      float d=-9., m=-9.; int n=5+int(sd*1.99); for(int i=0;i<n;i++){ float h=h21(vec2(float(i)+.5,sd*83.)), g=(float(i)+.7*h)*6.2832/float(n)+sd*40.; vec2 e=vec2(cos(g),sin(g)); float R1=.60+.26*h21(vec2(float(i)+9.,sd*29.)); d=max(d,dot(q,e)-R1); m=max(m,dot(q-vec2(.05,.15),e)-R1); }
      a=cut(max(d,r-mix(1.02,.70,t))); c*=mix(.58,1.,cut(m)); break; }
    case 26: { // where the sea lies against a whale: a line of foam cut round him, broken, with a thinner one outside it. t: it closes, and swells
      vec2 e=vec2(x*vR*vA.y,y*vR); float g=clamp((e.y+1.10)/2.05,0.,1.), d=length(vec2(e.x,e.y-mix(-1.10,.95,g)))-mix(.09,.35,pow(sin(g*1.5708),1.35)), n=vn2(vec2(e.x*3.1+sd*31.,e.y*2.3+T*uLive*.22))*.7+vn2(vec2(e.x*8.-T*uLive*.15,e.y*7.+sd*9.))*.3, b=.012*sin(T*uLive*1.1+sd*9.)+.05*(vn2(e*2.4+sd*7.)-.5), px=.45*fwidth(d); // (never thinner than the block can hold)
      a=max(cut(abs(d-.075-b)-(px+(.012+.040*n)*mix(.8,1.25,t))*smoothstep(mix(.30,-.4,t),mix(.44,-.2,t),n)),mix(.55,.9,t)*cut(abs(d-.185-b*2.)-(px*.7+.004+.018*n)*smoothstep(mix(.48,.2,t),mix(.62,.4,t),n))); break; }
    case 27: { // the flower the frost would make of this water, with a rim of dark round it to hold it on glitter and on ice
      float d=9.; for(int i=0;i<3;i++){ float g=float(i)*1.0472; vec2 e=vec2(cos(g)*x+sin(g)*y,cos(g)*y-sin(g)*x); e.y=abs(e.y); e.x=abs(e.x); d=min(d,max(e.x-.075,e.y-.88)); vec2 b=vec2(e.x,e.y-.44); d=min(d,max(abs(b.y-b.x*.75)*.8-.062,b.x-.27)); }
      float ed=cut(d-.085), f=cut(d); a=max(f,ed*.62); c=mix(c*.13,c,f); break; }
    case 19: { float h=(y+1.)*.5; a=cut(abs(x)-pow(h,1.5)*sqrt(max(0.,1.-sq(max(0.,(h-.96)/.04)))))*pow(h,1.8); c*=mix(.7,1.4,smoothstep(.8,1.,h)); break; }
  }
  a*=vC.a; if(a<.003) discard; o=vec4(c*a,a*(1.-vA.w));
}`;

const BAND_VS = `${FRAME}${LIT}
layout(location=0) in vec2 aQ; layout(location=1) in vec4 iPos; layout(location=2) in vec4 iAx; layout(location=3) in vec4 iCol; layout(location=4) in vec4 iFx; uniform vec3 uR,uU;
out vec2 q; out vec4 vC; flat out vec4 vA; flat out int vS;
void main(){
  vS=int(iAx.w+.5); q=aQ; vec3 c=iPos.xyz,h=iAx.xyz,p; float al=iCol.a; vec3 col=iCol.rgb;
  if(vS<2){ // clouds keep their place among the stars and never come between the eye and the planet
    p=uEye.xyz+(c+uR*aQ.x*iFx.x+uU*(aQ.y*iFx.y+iFx.w*aQ.x*iFx.x))*iPos.w; vec3 L=uSun.w>.5?uSun.xyz:uMoon.xyz; col*=uLightCol.rgb*uLightCol.w*(.34+.30*dot(c,L))+uFill.rgb*uFill.w*.85;
  } else { float a=aQ.x*iFx.x; vec3 s=cross(c,h), d=c*cos(a)+h*sin(a); float k=vS==2?1.:.3, b=(sin(aQ.x*4.+iFx.z*20.+T*.10)*.045+sin(aQ.x*9.-T*.16+iFx.z*9.)*.014)*k, db=(cos(aQ.x*4.+iFx.z*20.+T*.10)*.18+cos(aQ.x*9.-T*.16+iFx.z*9.)*.126)*k/iFx.x; vec3 e=h*cos(a)-c*sin(a)+s*db; d=d*cos(b)+s*sin(b); p=d*(iPos.w+(aQ.y*.5+.5)*iFx.y); vec3 V=normalize(uEye.xyz-p); al*=smoothstep(.04,.75,abs(dot(normalize(cross(e,d)),V))); /* cloth seen edge-on would print as a hard line */ if(vS==2) al*=1.-smoothstep(.10,.55,dot(d,V)); }
  vC=vec4(col,al); vA=vec4(iFx.x/iFx.y,iFx.z,iFx.w,0.); gl_Position=uVP*vec4(p,1.); if(vS<2) gl_Position.z=gl_Position.w*.99998; // as far off as there is
}`;
const BAND_FS = `${FRAME}${NOISE}
in vec2 q; in vec4 vC; flat in vec4 vA; flat in int vS; layout(location=0) out vec4 o;
float cut(float d){ return clamp(.5-d/max(fwidth(d),1e-4),0.,1.); }
void main(){
  float sd=vA.y, a; vec3 c=vC.rgb;
  if(vS<2){ // kasumi: three long low banks, each cut along its upper edge and wiped away below it, the lesser ones reaching out from under the first. No stroke has a lower edge: that is what made them airships.
    float A=vA.x, sg=h21(vec2(sd,4.))<.5?-1.:1., gr=vn2(vec2(q.x*A*.24+sd*51.,q.y*5.+sd*9.))*.7+vn2(vec2(q.x*A*.6-sd*23.,q.y*15.))*.3; a=0.;
    for(int i=0;i<3;i++){ float f=float(i), h1=h21(vec2(sd,f+1.)), L=i==0?.90:i==1?.50+.14*h1:.30+.16*h1, x0=i==0?0.:i==1?sg*(.97-L):sg*(L-1.)*(.45+.4*h21(vec2(sd,2.))), xp=x0+(h21(vec2(sd,f+6.))-.5)*.8*L, y0=i==0?.06:i==1?-.40:.30;
      float u=1.-abs(q.x-xp)/(q.x<xp?xp-x0+L:x0+L-xp); if(u<=0.) continue; float n=vn2(vec2(q.x*A*.26+sd*31.+f*5.,sd*7.))*.34+vn2(vec2(q.x*A*.7+sd*17.,sd*3.+f))*.14, h=(i==0?.80:i==1?.44:.40)*(smoothstep(0.,.8,u)*.8+.2*u)*(.52+n);
      float e=q.y-y0-h, v=-e/(h*1.45+.012); a=max(a,(vS==1?cut(e):smoothstep(.10,-.22,e))*smoothstep(1.,.05,v+(gr-.5)*.7*smoothstep(0.,.35,v))*smoothstep(0.,.10,u)*(i==0?1.:.85)); }
  } else if(vS==2){ // aurora: hung cloth, three tones, sharp hem
    float h=q.y*.5+.5, u=q.x*vA.x; float n=vn2(vec2(u*1.7+sd*31.+T*.05,T*.07))*.55+vn2(vec2(u*6.5-T*.08+sd*7.,.3))*.45; float hem=.04+.10*vn2(vec2(u*1.2+sd*3.,2.)); float x=(h-hem)/max(.05,.30+.75*n);
    float pl=vn2(vec2(u*19.+sd*5.+T*.06,h*.7)); float v=smoothstep(.0,.05,h-hem)*pow(max(0.,1.-x),1.5)*(.30+.9*n)*(.72+.5*pl); v=.40*smoothstep(.10,.22,v)+.32*smoothstep(.34,.48,v)+.28*smoothstep(.60,.76,v)+v*.25; a=v*smoothstep(1.,.35,abs(q.x)); c=mix(c,uHalo.rgb,smoothstep(.2,1.1,x)*.6);
  } else { // sheet lightning: the undersides of far cloud, lit for a breath
    float h=q.y*.5+.5; vec2 p=vec2(q.x*vA.x*1.4,h*2.4)+sd*17.; float n=vn2(p)*.5+vn2(p*2.1+3.)*.3+vn2(p*4.3)*.2; float v=smoothstep(1.,.02,h+(n-.5)*.45)*smoothstep(1.,.1,abs(q.x)); a=(.16*smoothstep(.10,.34,v)+.16*smoothstep(.40,.62,v)+.62*v)*smoothstep(0.,.30,1.-abs(q.x))*vA.z;
  }
  a*=vC.a; if(a<.003) discard; o=vec4(c*a,vS<2?a:0.);
}`;

// Signs are placed in the world but measured in CSS pixels. Drawn twice: once where something stands in front of them, faintly, and once where nothing does.
const SIGN_VS = `${FRAME}
layout(location=0) in vec4 iPos; layout(location=1) in vec4 iCol; layout(location=2) in vec4 iInk; layout(location=3) in vec4 iFx; uniform vec2 uPix; uniform float uThru;
out vec2 q; flat out vec4 vC; flat out vec3 vI; flat out vec4 vA; flat out int vS;
void main(){ vS=int(iFx.x+.5); vec3 V=normalize(uEye.xyz-iPos.xyz); q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*(iPos.w+(iFx.w<0.?floor(-iFx.w*.1)+2.:0.)); vC=vec4(iCol.rgb,iCol.a*(uThru>.5?iInk.w:1.)); vI=iInk.rgb; vA=vec4(iFx.yzw,iPos.w);
  vec4 c=uVP*vec4(iPos.xyz+V*.28,1.); c.xy+=q*uPix*c.w; gl_Position=vC.a<=.004?vec4(2,2,2,1):c; }`;
const SIGN_FS = `${FRAME}${NOISE}
in vec2 q; flat in vec4 vC; flat in vec3 vI; flat in vec4 vA; flat in int vS; layout(location=0) out vec4 o;
uniform float uLive; float px; float cut(float d){ return clamp(.5-d/px,0.,1.); }
float seg(vec2 p,vec2 a,vec2 b){ vec2 u=p-a,v=b-a; return length(u-v*clamp(dot(u,v)/dot(v,v),0.,1.)); }
float drop(vec2 u,float r,float h){ u.x=abs(u.x); float b=(r-.03)/h,a=sqrt(1.-b*b),k=dot(u,vec2(-b,a)); return k<0.?length(u)-r:k>a*h?length(u-vec2(0,h))-.03:dot(u,vec2(a,b))-r; }
float flame(vec2 u){ u.y+=.42; float t=max(u.y,0.); return min(drop(vec2(u.x+.02+.34*sin(t*1.9),u.y),.66,1.72),drop(vec2(u.x-.30-.42*t*t*(1.-.45*t),u.y+.02),.42,1.02)); } // two tongues, a tall one and a short one: with one it would be a drop of water
float box(vec2 p,vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
float arrow(vec2 u,float w){ if(w>1.5) u.y=-u.y; return min(box(u+vec2(0,.19),vec2(.105,.31)),max(-u.y-.02,dot(vec2(abs(u.x),u.y-.50),vec2(.777,.629)))); } // one unit tall. w: 1 up, 2 down
float wave(vec2 u,float l,float now){ return max(abs(u.y-.13*sin(u.x*4.6+now*1.5))*.85-.10,abs(u.x)-l); }
void main(){
  px=max(fwidth(q.x),1e-3); vec2 p=q; float S=vA.w, t=vA.x, sd=vA.y, now=T*uLive; vec4 r=vec4(0); // premultiplied: paper over ink
  if(vA.z>0.){ float y=p.y+now*1.2; p.x+=(sin(y*.62+sd*9.)+.6*sin(y*1.31-now*2.1))*vA.z*(.35+.65*smoothstep(0.,S,abs(p.y)+S*.2)); } // seen through moving water
  float l=length(p); vec2 e=p/max(l,1e-3);
  if(vS==0){ // cold glass: a small flame of moonlight, the shape of what is wanted there (any mark with corners or rays in it reads as a ship's wheel inside that ring), a rim of ink so that it holds on pale ground, and a ring round it. t: 0 waiting to be noticed .. 1 chosen; +2 on pale ground, where the ink has to do the work
    float day=step(1.5,t); t-=2.*day; float n=vn2(e*1.5+sd*31.)-.5, R0=S*.235*(1.+.12*n), R1=S*.74*(1.+.05*(vn2(e*2.3+sd*7.)-.5)), pane=flame(p/S*2.75)*S/2.75+R0;
    float core=cut(pane-R0), ink=smoothstep(R0*mix(2.2,1.9,day),R0*mix(1.1,1.45,day),pane)*mix(.88,.96,day), brk=mix(smoothstep(.10,.34,vn2(e*2.6+sd*19.)),1.,t), ring=cut(abs(l-R1)-mix(S*.042,S*.078,t))*mix(.80,1.,max(t,day))*brk, gap=mix(smoothstep(S*.20,S*.03,abs(l-R1))*.55,smoothstep(S*.17,S*.09,abs(l-R1))*.88*brk,day);
    float k=max(ink,gap); r=vec4(vI*k,k); float w=max(core,ring); r=vec4(vC.rgb*mix(1.,1.12,core)*w,w)+r*(1.-w);
  } else if(vS==1){ // glint: four points, the upright one long. With six it was a wheel wherever it stood in a ring. t: 1 on pale ground, where it has to be cut round with ink
    float a=0., k=0.; for(int i=0;i<2;i++){ float g=float(i)*1.5708+sd, L=i==0?1.:.60; vec2 u=vec2(cos(g)*p.x+sin(g)*p.y,cos(g)*p.y-sin(g)*p.x)/S; float w=.15*pow(max(0.,1.-abs(u.y)/L),2.2); a=max(a,clamp(.5-(abs(u.x)-w)*S/px,0.,1.)); if(t>.5) k=max(k,smoothstep(3.4,1.5,max((abs(u.x)-w)*S,(abs(u.y)-L*.86)*S))); } r=vec4(vI,1.)*k*.92; r=vec4(vC.rgb*1.15,1.)*a+r*(1.-a);
  } else if(vS==2){ // ring: t 0..1 is how firmly it is drawn
    float R1=S*.88*(1.+.03*(vn2(e*2.+sd*7.)-.5)), w=mix(.55,1.25,t); float ring=cut(abs(l-R1)-w)*mix(smoothstep(.12,.5,vn2(e*2.2+sd*19.)+.2*t),1.,t*t), gap=smoothstep(4.,1.,abs(l-R1))*.72; r=vec4(vI*gap,gap); r=vec4(vC.rgb*ring,ring)+r*(1.-ring);
  } else if(vS==8){ // somebody: a band of lamplight round her, clear in the middle. t: how far it has opened
    float R1=S*mix(.50,.90,t)*(1.+.03*(vn2(e*2.+sd*7.)-.5)), x=l-R1, w=mix(3.6,1.6,t); float band=cut(abs(x)-w), glow=smoothstep(S*.30,0.,-x)*step(x,0.)*.30+smoothstep(S*.10,0.,x)*step(0.,x)*.42; float k=max(band,glow); r=vec4(mix(vC.rgb,vI,.55*(1.-band)*smoothstep(4.5,1.5,abs(x))),1.)*k;
  } else if(vS==9){ // four strokes of a loaded brush closing on a thing: never a whole ring, which would be a moon
    float R1=S*.86, k=abs(fract(atan(p.y,p.x)/1.5708)-.5)/.31, w=2.3*sqrt(max(0.,1.-k*k*k))*(.86+.4*vn2(e*2.4+sd*13.)); float d=max(abs(l-R1)-w,(k-1.)*.31*1.5708*l), m=cut(d), gap=smoothstep(3.2,.6,d)*.78; r=vec4(vI*gap,gap); r=vec4(vC.rgb*m,m)+r*(1.-m);
  } else if(vS==10){ // a hand wheel: a thin rim, four spokes, a hub. sd: how far it has been turned. t: 0 wanted .. 1 somebody is on her way to it
    float R1=S*.76, w=mix(.80,1.25,t); vec2 u=vec2(cos(sd)*p.x+sin(sd)*p.y,cos(sd)*p.y-sin(sd)*p.x); float d=min(min(abs(l-R1)-w,max(min(abs(u.x),abs(u.y))-w*.85,l-R1)),l-S*.21), m=cut(d), gap=smoothstep(2.8,.5,d)*.80; r=vec4(vI*gap,gap); r=vec4(vC.rgb*m,m)+r*(1.-m);
  } else if(vS==7){ // the sea is on its way to a flame that burns: a ring of foam draws in on it, and the flame ducks, leans and gutters. t: how near its end it is, 0..1, and tenfold how much of the flame there is to be seen
    float some=min(1.,floor(t)/9.); t=fract(t); float k=fract(now*.62+sd), n=vn2(e*3.1+sd*31.), b=S*mix(.92,.50,k)*(.90+.20*n), live=smoothstep(0.,.22,k)*smoothstep(1.,.84,k), wd=mix(.7,2.1,vn2(e*2.3+sd*9.+k))*max(1.,S/20.), torn=smoothstep(.16,.34,vn2(e*4.3+sd*5.)), ring=cut(abs(l-b)-wd)*live*torn;
    float gust=.5+.5*sin(now*15.)*sin(now*6.3+sd*9.), f=mix(.95,.60,t*(.35+.65*gust)); /* (any lower and it is an eye) */ vec2 u=vec2(p.x,p.y+S*.30)/S; u.x-=max(u.y,0.)*.75*t*(gust-.25); float d=flame(vec2(u.x,u.y/f-.17)*2.45)*S/2.45*f;
    float fl=cut(d)*some, ink=smoothstep(3.2,.8,d)*.90*some, gap=smoothstep(2.2,.4,abs(l-b)-wd)*.80*live*torn, core=cut(d+S*.105);
    float K=max(ink,gap); r=vec4(vI*K,K); r=vec4(vec3(.93,.96,.94)*ring,ring)+r*(1.-ring); r=vec4(mix(vC.rgb,vec3(1.,.95,.78),core)*fl,fl)+r*(1.-fl);
  } else { // a paper token with a word cut in it, for people who do not read, and a stem to whoever says it. It turns over like a card: t is how much of its width we see. vA.z below zero: ten times the length of the stem and, on top of that, which way it goes
    float tail=9.; if(vA.z<0.){ float L=floor(-vA.z*.1), an=-vA.z-L*10.; vec2 D=vec2(cos(an),sin(an)); float x=dot(p,D), h=mix(S*.40,.7,clamp((x-S*.62)/(S*.28+L),0.,1.)); tail=max(abs(dot(p,vec2(-D.y,D.x)))-h,max(S*.3-x,x-S*.90-L)); }
    float stem=cut(tail), pith=cut(tail+1.2); p.x/=max(t,.04); px/=max(t,.25); l=length(p); e=p/max(l,1e-3); float R1=S*.90, disc=cut(l-R1*(1.+.035*(vn2(e*1.9+fract(sd)*11.)-.5))), rim=cut(l-R1+1.1), s=S*.68; disc=max(disc,stem); rim=max(rim,pith); vec2 u=p/s; float d=9., w=floor(sd), hot=0.;
    if(vS==3){ d=min(wave(u+vec2(0,.46),.84,now),wave(u+vec2(.2,.86),.50,now)); d=min(d,arrow((u-vec2(0,.44))/1.05,w)*1.05); } // the sea, and which way it has to go
    else if(vS==11){ float y=clamp((u.y+.46)/.40,0.,1.), k=u.x/mix(.94,.62,y); d=max(max(abs(u.y+.26)-.20,(abs(k)-1.)*.8),.030-abs(fract(k*1.5)-.5)*.6); d=min(d,box(u+vec2(0,.60),vec2(.94,.075))); d=min(d,wave(u+vec2(0,.97),.62,now)); d=min(d,arrow((u-vec2(0,.52))/.92,w)*.92); } // a pontoon, seen as one stands before it: three planks and their edge, and the water under them. (On two barrels it had eyes and a mouth)
    else if(vS==12){ d=min(max(max(u.y+.16,-u.y-.60),abs(u.x)-.86-(u.y+.16)*.75),wave(u+vec2(0,.88),.56,now)); d=min(d,w>.5?arrow((u-vec2(0,.50))/.92,w)*.92:max(max(.05-u.x,-u.y-.02),dot(u-vec2(.05,1.02),vec2(.86,.51)))); if(w<.5) d=min(d,box(u-vec2(-.07,.40),vec2(.055,.62))); } // a boat; with a sail when she only wants fetching
    else if(vS==13){ float a=atan(u.x,u.y), k=floor(a/1.0472+.5)*1.0472; vec2 v=vec2(cos(k)*u.x-sin(k)*u.y,cos(k)*u.y+sin(k)*u.x); v.x=abs(v.x); d=min(seg(v,vec2(0),vec2(0,.98))-.085,seg(v,vec2(0,.48),vec2(.24,.76))-.07); } // frost
    else if(vS==14){ d=min(box(u-vec2(-.42,-.72),vec2(.50,.14)),box(u-vec2(.46,-.14),vec2(.38,.72))); d=min(d,arrow((u-vec2(-.42,-.02))/.86,w>1.5?2.:1.)*.86); } // too high a step, or too deep
    else if(vS==15){ d=max(length(u-vec2(-.05,.70))-.42,.36-length(u-vec2(.16,.82))); d=min(d,arrow((u-vec2(0,-.13))/.80,2.)*.80); d=min(d,length(u-vec2(0,-1.72))-1.06); } // the moon, nearer to the world
    else if(vS==16){ float a=now*.7; vec2 v=vec2(cos(a)*u.x+sin(a)*u.y,cos(a)*u.y-sin(a)*u.x); d=min(abs(length(u)-.74)-.09,min(length(u)-.22,max(min(abs(v.x),abs(v.y))-.065,length(u)-1.06))); } // a wheel that wants turning first
    else if(vS==4){ d=length(u)-.38; float a=atan(u.y,u.x), k=floor(a/.7854+.5)*.7854; vec2 v=vec2(cos(k)*u.x+sin(k)*u.y,cos(k)*u.y-sin(k)*u.x); d=min(d,box(v-vec2(.80,0.),vec2(.16,.075))); }
    else if(vS==5){ // hers, and out: the glass is black, and what is left of the flame goes up in a thread. As the token is put up one sees it happen (the whole part of sd: how far that has got, in thousandths), and after that it stays out
      float f=w*.001, on=1.-smoothstep(.10,.16,f), x=abs(u.x), glass=length((u+vec2(0,.36))/vec2(.94,1.))-.40;
      d=min(box(u+vec2(0,.90),vec2(.46,.10)),max(x-.27+(u.y-.10)*.5,abs(u.y-.12)-.10)); d=min(d,u.y<.10?max(abs(x-.60+.10*smoothstep(-.2,-.9,u.y))-.055,-u.y-.86):abs(length(vec2(x,(u.y-.10)*1.05))-.60)-.055); // foot and cap, and the wire she carries it by
      d=min(d,on>.5?abs(glass+.05)-.05:max(glass,.05-seg(u,vec2(-.20,-.40),vec2(-.13,-.18)))); if(on>.5){ float k=.32*(1.-.75*smoothstep(.02,.13,f)); hot=clamp(.5-flame((u+vec2(0,.42))/k)*k*s/px,0.,1.); }
      float v=(u.y-.24)/.92; if(v>0.&&v<1.&&on<.5) d=min(d,(abs(u.x-.17*sin(v*7.+.2-now*.9)*smoothstep(0.,.4,v))-mix(.10,.06,v)*smoothstep(0.,.5,(f-.14)*2.2-v+.5))*.8); }
    else { d=length(u)-.15; for(int i=0;i<5;i++){ float g=float(i)*1.2566+1.5708; vec2 v=u-vec2(cos(g),sin(g))*.50; vec2 w=vec2(cos(g)*v.x+sin(g)*v.y,cos(g)*v.y-sin(g)*v.x); d=min(d,length(w/vec2(1.25,.86))-.26); } }
    float g=clamp(.5-d*s/px,0.,1.); vec3 c=mix(vI,vC.rgb,rim); c=mix(c,vI,g*rim); c=mix(c,vec3(.95,.42,.10),hot*rim); r=vec4(c,1.)*disc;
  }
  r*=vC.a; if(r.a<.004) discard; o=r;
}`;

export class Press {
  readonly quads: Float32Array; readonly bands: Float32Array; readonly signs = new Float32Array(64 * SF); nq = 0; nb = 0; ns = 0;
  private qp: Prog; private bp: Prog; private sp: Prog; private sv: WebGLVertexArrayObject; private sb: WebGLBuffer; private qv: WebGLVertexArrayObject; private bv: WebGLVertexArrayObject; private qb: WebGLBuffer; private bb: WebGLBuffer; private bi: number;
  constructor(private gl: GL, readonly maxQ: number, readonly maxB: number) {
    this.qp = program(gl, QUAD_VS, QUAD_FS, 'fx'); this.bp = program(gl, BAND_VS, BAND_FS, 'fx bands'); this.sp = program(gl, SIGN_VS, SIGN_FS, 'signs');
    this.quads = new Float32Array(maxQ * QF); this.bands = new Float32Array(maxB * BF);
    this.qv = gl.createVertexArray()!; gl.bindVertexArray(this.qv); this.qb = buffer(gl, this.quads.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, QF * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    this.sv = gl.createVertexArray()!; gl.bindVertexArray(this.sv); this.sb = buffer(gl, this.signs.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SF * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    const U = 28, V = 3, g: number[] = [], ix: number[] = []; for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) g.push((i / U) * 2 - 1, (j / V) * 2 - 1);
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
    this.bv = gl.createVertexArray()!; gl.bindVertexArray(this.bv); buffer(gl, new Float32Array(g)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); buffer(gl, new Uint16Array(ix), gl.ELEMENT_ARRAY_BUFFER); this.bi = ix.length;
    this.bb = buffer(gl, this.bands.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, BF * 4, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
    gl.bindVertexArray(null);
  }
  programs() { return [this.qp, this.bp, this.sp]; }
  clear() { this.nq = this.nb = this.ns = 0; }
  /** One cut shape. ax..aw: roll,_,_,seed | axis xyz, seed | heading xyz, seed | quaternion, by hold. */
  quad(code: number, x: number, y: number, z: number, size: number, aspect: number, ax: number, ay: number, az: number, aw: number, r: number, g: number, b: number, a: number, param: number, k: number) {
    if (this.nq >= this.maxQ) return; const d = this.quads, o = this.nq++ * QF;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = ax; d[o + 5] = ay; d[o + 6] = az; d[o + 7] = aw; d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = a; d[o + 12] = code; d[o + 13] = aspect; d[o + 14] = param; d[o + 15] = k;
  }
  band(kind: number, x: number, y: number, z: number, radius: number, hx: number, hy: number, hz: number, r: number, g: number, b: number, a: number, halfLen: number, halfWid: number, seed: number, param = 0) {
    if (this.nb >= this.maxB) return; const d = this.bands, o = this.nb++ * BF;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = radius; d[o + 4] = hx; d[o + 5] = hy; d[o + 6] = hz; d[o + 7] = kind; d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = a; d[o + 12] = halfLen; d[o + 13] = halfWid; d[o + 14] = seed; d[o + 15] = param;
  }
  /** One sign, `size` CSS pixels from its centre to its edge. `thru`: how much of it shows where something stands in front. */
  sign(kind: number, x: number, y: number, z: number, size: number, c: ArrayLike<number>, a: number, ink: ArrayLike<number>, thru: number, param: number, seed: number, waver = 0) {
    if (this.ns >= 64 || a < 0.004) return; const d = this.signs, o = this.ns++ * SF;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = a; d[o + 8] = ink[0]; d[o + 9] = ink[1]; d[o + 10] = ink[2]; d[o + 11] = thru; d[o + 12] = kind; d[o + 13] = param; d[o + 14] = seed; d[o + 15] = waver;
  }
  /** `live`: 0 for people who have asked for less movement; the marks then hold still. */
  draw(right: number[], top: number[], px: number, live = 1) {
    if (!this.nq && !this.nb) return; const gl = this.gl; gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); // destination alpha is where contour ink may print
    if (this.nb) { this.bp.use(); gl.uniform3fv(this.bp.u('uR'), right); gl.uniform3fv(this.bp.u('uU'), top); gl.bindVertexArray(this.bv); gl.bindBuffer(gl.ARRAY_BUFFER, this.bb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.bands, 0, this.nb * BF); gl.drawElementsInstanced(gl.TRIANGLES, this.bi, gl.UNSIGNED_SHORT, 0, this.nb); }
    if (this.nq) {
      const p = this.qp; p.use(); gl.uniform3fv(p.u('uR'), right); gl.uniform3fv(p.u('uU'), top); gl.uniform1f(p.u('uPx'), px); gl.uniform1f(p.u('uLive'), live);
      gl.bindVertexArray(this.qv); gl.bindBuffer(gl.ARRAY_BUFFER, this.qb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.quads, 0, this.nq * QF); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nq);
    }
    gl.bindVertexArray(null); gl.enable(gl.CULL_FACE);
  }
  /** The signs: last of all, when the moon is there already, or she would lie over them as she does over everything else. */
  print(cssW: number, cssH: number, live = 1) {
    if (!this.ns) return; const gl = this.gl; gl.disable(gl.CULL_FACE); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    {
      const p = this.sp; p.use(); gl.uniform2f(p.u('uPix'), 2 / cssW, 2 / cssH); gl.uniform1f(p.u('uLive'), live); gl.bindVertexArray(this.sv); gl.bindBuffer(gl.ARRAY_BUFFER, this.sb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.signs, 0, this.ns * SF);
      gl.depthFunc(gl.GREATER); gl.uniform1f(p.u('uThru'), 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.ns); gl.depthFunc(gl.LESS); gl.uniform1f(p.u('uThru'), 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.ns);
    }
    gl.bindVertexArray(null); gl.enable(gl.CULL_FACE);
  }
}
