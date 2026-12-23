// Backdrop, stars, limb glow, and the moon herself.
import { R } from '../core/grid.ts';
import { GL, Prog, bindTex, buffer, program } from './gl.ts';
import { FRAME, NOISE } from './glsl.ts';

const FULL_VS = `out vec2 vUV; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vUV=p*.5+.5; gl_Position=vec4(p,1.,1.); }`;
const SKY_FS = `${FRAME}${NOISE}
in vec2 vUV; layout(location=0) out vec4 o; uniform mat4 uInv; uniform vec3 cTop,cSky,cLow; uniform float uStars;
void main(){
  vec4 a=uInv*vec4(vUV*2.-1.,1.,1.); vec3 rd=normalize(a.xyz/a.w-uEye.xyz); vec3 ro=uEye.xyz;
  // printed gradation, wiped by hand: slight waver, wood grain
  float y=vUV.y+(vn2(vUV*vec2(3.,1.3))-.5)*.10; vec3 c=mix(cLow,cSky,smoothstep(-.05,.52,y)); c=mix(c,cTop,smoothstep(.38,1.05,y));
  float asp=uRes.x*uRes.w; vec2 w=vUV*vec2(asp,1.); float gr=vn2(vec2(w.x*3.+vn2(w*2.)*1.4,w.y*170.+vn2(w*vec2(2.,5.))*9.)); c*=1.+(gr-.5)*.055;
  // stars live in the world, not on the screen
  if(uStars>0.){ vec3 q=rd*42.; vec3 id=floor(q); float s=0.; for(int k=0;k<2;k++){ vec3 g=id+vec3(k); float h=h31(g); if(h>.968){ vec3 ctr=g+.5+.35*(vec3(h31(g+3.),h31(g+5.),h31(g+9.))-.5); float d=length(cross(rd,normalize(ctr)))*42.; float m=(h-.968)/.032; float tw=.75+.25*sin(T*(1.+m*2.)+h*90.); s+=smoothstep(.040+.055*m,.015+.02*m,d)*(.35+.65*m)*tw; } }
    float band=smoothstep(.35,.0,abs(dot(rd,normalize(vec3(.42,.71,-.55)))))*fbm3(rd*5.+2.); c+=uHalo.rgb*band*.10*uStars; c+=vec3(1.,.96,.88)*s*uStars*smoothstep(-.1,.6,vUV.y+.25); }
  // breath of air around the planet's edge
  float b=-dot(ro,rd); vec3 pc=ro+rd*b; float h=length(pc)-${R.toFixed(1)}; if(b>0.){ float lit=smoothstep(-.7,.6,dot(normalize(pc),uSun.w>.5?uSun.xyz:uMoon.xyz)); c+=uHalo.rgb*(exp(-max(h,0.)*1.15)*.40+exp(-max(h,0.)*.33)*.13)*(.22+.78*lit); }
  if(uSun.w>.5){ float d=dot(rd,uSun.xyz); c+=uLightCol.rgb*(smoothstep(.9965,.9972,d)*1.6+pow(max(0.,d),90.)*.35); }
  o=vec4(c,0.); }`;
const MOON_VS = `${FRAME} layout(location=0) in vec3 aPos; uniform vec4 uAt; out vec3 vN,vP; void main(){ vN=aPos; vP=uAt.xyz+aPos*uAt.w; gl_Position=uVP*vec4(vP,1.); }`;
const MOON_FS = `${FRAME}${NOISE}
in vec3 vN,vP; layout(location=0) out vec4 o; uniform float uFade,uPulse; uniform vec3 uCol;
void main(){ vec3 n=normalize(vN), V=normalize(uEye.xyz-vP); float f=dot(n,V);
  // she always turns the same face to the planet
  vec3 z=-uMoon.xyz, x=normalize(cross(vec3(0,1,0),z)+vec3(1e-4)), y=cross(z,x); vec3 m=vec3(dot(n,x),dot(n,y),dot(n,z));
  float sea=fbm3(m*2.1+vec3(4.2,1.,.3)); float mare=smoothstep(.50,.56,sea+(vn(m*13.)-.5)*.08); float cr=0.; for(int i=0;i<7;i++){ vec3 c=normalize(vec3(h21(vec2(i,1.))-.5,h21(vec2(i,2.))-.5,h21(vec2(i,3.))*.6)); float d=length(m-c), r=.07+.12*h21(vec2(i,7.)); cr+=smoothstep(r,r-.02,d)*.10-smoothstep(r+.03,r,d)*smoothstep(r-.05,r,d)*.16; }
  float grain=vn(m*40.); vec3 c=uCol*(1.02-.20*mare-cr-.05*grain); c*=mix(.80,1.,smoothstep(.0,.55,f));
  float rim=smoothstep(.42,.16,f); float a=mix(1.,rim*.85+.05,uFade); float hatch=step(.5,fract((gl_FragCoord.x+gl_FragCoord.y)*.16)); a=mix(a,max(a,.10*hatch),uFade);
  o=vec4(c*(1.10+uPulse*.25),a); }`;
const GLOW_VS = `${FRAME} uniform vec4 uAt; uniform vec3 uX,uY; out vec2 q; void main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; q=p; vec3 w=uAt.xyz+(uX*p.x+uY*p.y)*uAt.w; gl_Position=uVP*vec4(w,1.); }`;
const GLOW_FS = `${FRAME}${NOISE} in vec2 q; layout(location=0) out vec4 o; uniform vec4 uCol; uniform float uInner; void main(){ float r=length(q); if(r>1.) discard; float g=pow(1.-r,2.4); float ring=smoothstep(.012,.0,abs(r-.62))*.05; o=vec4(uCol.rgb*(g*smoothstep(uInner*.7,uInner,r)+ring)*uCol.a,0.); }`;

export class Sky {
  private sp: Prog; private mp: Prog; private gp: Prog; private vao: WebGLVertexArrayObject; private empty: WebGLVertexArrayObject; private n: number;
  constructor(private gl: GL) {
    this.sp = program(gl, FULL_VS, SKY_FS, 'sky'); this.mp = program(gl, MOON_VS, MOON_FS, 'moon'); this.gp = program(gl, GLOW_VS, GLOW_FS, 'glow');
    const S = 48, H = 24, v: number[] = [], ix: number[] = []; for (let j = 0; j <= H; j++) for (let i = 0; i <= S; i++) { const t = (j / H) * Math.PI, a = (i / S) * Math.PI * 2; v.push(Math.sin(t) * Math.sin(a), Math.cos(t), Math.sin(t) * Math.cos(a)); } for (let j = 0; j < H; j++) for (let i = 0; i < S; i++) { const a = j * (S + 1) + i, b = a + S + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    this.vao = gl.createVertexArray()!; gl.bindVertexArray(this.vao); buffer(gl, new Float32Array(v)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); buffer(gl, new Uint16Array(ix), gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); this.n = ix.length; this.empty = gl.createVertexArray()!;
  }
  programs() { return [this.sp, this.mp, this.gp]; }
  draw(inv: Float32Array, c: Record<string, number[]>, stars: number) { const gl = this.gl, p = this.sp; p.use(); gl.uniformMatrix4fv(p.u('uInv'), false, inv); gl.uniform3fv(p.u('cTop'), c.skyTop); gl.uniform3fv(p.u('cSky'), c.sky); gl.uniform3fv(p.u('cLow'), c.skyLow); gl.uniform1f(p.u('uStars'), stars); gl.bindVertexArray(this.empty); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); }
  moon(at: number[], r: number, fade: number, pulse: number, col: number[]) { const gl = this.gl, p = this.mp; p.use(); gl.uniform4f(p.u('uAt'), at[0], at[1], at[2], r); gl.uniform1f(p.u('uFade'), fade); gl.uniform1f(p.u('uPulse'), pulse); gl.uniform3fv(p.u('uCol'), col); gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_SHORT, 0); }
  /** Additive camera-facing glow. */
  glow(at: number[], r: number, col: number[], a: number, x: number[], y: number[], inner = 0) { const gl = this.gl, p = this.gp; p.use(); gl.uniform4f(p.u('uAt'), at[0], at[1], at[2], r); gl.uniform4f(p.u('uCol'), col[0], col[1], col[2], a); gl.uniform3fv(p.u('uX'), x); gl.uniform3fv(p.u('uY'), y); gl.uniform1f(p.u('uInner'), inner); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
}
export { FULL_VS }; void bindTex;
