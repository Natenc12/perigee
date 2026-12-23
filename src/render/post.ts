// HDR target, bloom, and the final print: ink lines, paper, press.
import { GL, Prog, bindTex, program, texture } from './gl.ts';
import { NOISE } from './glsl.ts';
import { FULL_VS } from './sky.ts';

const DOWN = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 d){ vec3 c=texture(uT,vUV+d*uPx).rgb; if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.72,1.35,l); c=min(c,vec3(6.)); } return c; }
void main(){ o=vec4(s(vec2(0))*.25+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625,1.); }`;
const UP = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D uT; uniform vec2 uPx; void main(){ vec3 c=texture(uT,vUV).rgb*4.; c+=(texture(uT,vUV+uPx*vec2(1,0)).rgb+texture(uT,vUV-uPx*vec2(1,0)).rgb+texture(uT,vUV+uPx*vec2(0,1)).rgb+texture(uT,vUV-uPx*vec2(0,1)).rgb)*2.; c+=texture(uT,vUV+uPx).rgb+texture(uT,vUV-uPx).rgb+texture(uT,vUV+uPx*vec2(1,-1)).rgb+texture(uT,vUV+uPx*vec2(-1,1)).rgb; o=vec4(c/16.,1.); }`;
const FINAL = `${NOISE}
in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D uT,uB; uniform highp sampler2D uD; uniform vec2 uPx; uniform vec2 uNF; uniform vec3 uInk; uniform float uBloom,uInkK,uTime,uFade,uScale; uniform vec3 uFadeCol; uniform float uVig,uSat;
float z(vec2 uv){ float d=texture(uD,uv).r; return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
uniform vec2 uSub; uniform int uTaps;
float line(vec2 iu,vec2 e){
  float d0=z(iu),dl=z(iu-vec2(e.x,0)),dr=z(iu+vec2(e.x,0)),du=z(iu+vec2(0,e.y)),dd=z(iu-vec2(0,e.y));
  float m=min(d0,min(min(dl,dr),min(du,dd))),lap=abs(dl+dr-2.*d0)+abs(du+dd-2.*d0),sil=smoothstep(.10,.34,lap)*step(m,min(84.,uNF.y*.6)); if(sil<=0.) return 0.;
  return sil*smoothstep(.0,.5,max(texture(uT,iu).a,max(texture(uT,iu+vec2(e.x,0)).a,texture(uT,iu-vec2(e.x,0)).a)));
}
void main(){
  vec2 uv=vUV; vec4 t=texture(uT,uv); vec3 c=t.rgb;
  // Key block: contour lines from depth, printed a hair out of register and pressed unevenly
  vec2 px=uPx*uScale; vec2 iu=uv+vec2(.55,-.35)*px; float w=.75+.55*vn2(gl_FragCoord.xy/uScale*.045); vec2 e=px*w;
  // Four presses a quarter-pixel apart: the resolved depth has hard steps, so the line is what gets softened.
  float ink=0.; vec2 hp=uSub; int N=uTaps; for(int i=0;i<N;i++){ vec2 j=i==0?vec2(.125,.375):i==1?vec2(-.375,.125):i==2?vec2(.375,-.125):vec2(-.125,-.375); if(N==1) j=vec2(0); if(N==2) j=i==0?vec2(.25,.25):vec2(-.25,-.25); ink+=line(iu+j*hp*1.35,e); }
  ink=ink/float(N)*uInkK; ink*=.80+.20*vn2(gl_FragCoord.xy/uScale*.35);
  c=mix(c,uInk,ink*.86);
  c+=texture(uB,uv).rgb*uBloom;
  // soft shoulder so lamps bloom to paper-white without hue shift
  float mx=max(c.r,max(c.g,c.b)); if(mx>.82){ float n=.82+(1.-exp(-(mx-.82)*1.35))*.20; c*=n/mx; c=mix(c,vec3(n),smoothstep(1.2,4.5,mx)*.55); }
  float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uSat);
  vec2 v=uv-.5; c*=1.-uVig*smoothstep(.25,.95,dot(v,v)*2.2);
  c=mix(c,uFadeCol,uFade);
  c=pow(max(c,0.),vec3(1./2.2));
  // washi: long fibres and tooth
  vec2 q=gl_FragCoord.xy/uScale; float fib=vn2(vec2(q.x*.035+vn2(q*.02)*3.,q.y*.9))*.5+vn2(vec2(q.x*.8,q.y*.05+vn2(q*.013+9.)*4.))*.5; float tooth=h21(floor(q))-.5; c*=1.+(fib-.5)*.050+tooth*.022;
  o=vec4(c+(h21(gl_FragCoord.xy+fract(uTime))-.5)/255.,1.);
}`;

interface FB { f: WebGLFramebuffer; t: WebGLTexture; w: number; h: number }
export class Post {
  w = 0; h = 0; samples = 4; private ms: WebGLFramebuffer | null = null; private rb: WebGLRenderbuffer[] = []; private main!: FB; depth!: WebGLTexture; private chain: FB[] = [];
  private down: Prog; private up: Prog; private fin: Prog; private vao: WebGLVertexArrayObject; private hdr: boolean;
  constructor(private gl: GL) { this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); this.down = program(gl, FULL_VS, DOWN, 'down'); this.up = program(gl, FULL_VS, UP, 'up'); this.fin = program(gl, FULL_VS, FINAL, 'print'); this.vao = gl.createVertexArray()!; }
  private tex(w: number, h: number) { const gl = this.gl; return this.hdr ? texture(gl, { w, h, internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }) : texture(gl, { w, h, internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }); }
  private fb(w: number, h: number, depth?: WebGLTexture): FB { const gl = this.gl, t = this.tex(w, h), f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); return { f, t, w, h }; }
  resize(w: number, h: number, samples: number) {
    if (w === this.w && h === this.h && samples === this.samples && this.main) return; const gl = this.gl; this.w = w; this.h = h; this.samples = samples;
    if (this.main) { gl.deleteFramebuffer(this.main.f); gl.deleteTexture(this.main.t); gl.deleteTexture(this.depth); for (const c of this.chain) { gl.deleteFramebuffer(c.f); gl.deleteTexture(c.t); } this.chain = []; } if (this.ms) { gl.deleteFramebuffer(this.ms); this.rb.forEach((r) => gl.deleteRenderbuffer(r)); this.ms = null; this.rb = []; }
    this.depth = texture(gl, { w, h, internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, filter: gl.NEAREST }); this.main = this.fb(w, h, this.depth);
    const n = Math.min(samples, gl.getParameter(gl.MAX_SAMPLES));
    if (n > 1) {
      this.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms); const a = gl.createRenderbuffer()!, b = gl.createRenderbuffer()!; this.rb = [a, b];
      gl.bindRenderbuffer(gl.RENDERBUFFER, a); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, this.hdr ? gl.RGBA16F : gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, a);
      gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, b);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.deleteFramebuffer(this.ms); this.ms = null; }
    }
    let cw = w, ch = h; for (let i = 0; i < 6 && Math.min(cw, ch) > 12; i++) { cw = Math.max(1, cw >> 1); ch = Math.max(1, ch >> 1); this.chain.push(this.fb(cw, ch)); }
  }
  begin() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms ?? this.main.f); gl.viewport(0, 0, this.w, this.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
  /** Resolve MSAA; afterwards `depth` may be sampled. */
  resolve() { if (!this.ms) return; const gl = this.gl; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.main.f); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST); }
  finish(cw: number, ch: number, o: { ink: number[]; inkK: number; bloom: number; time: number; near: number; far: number; fade: number; fadeCol: number[]; vig: number; sat: number; scale: number; taps: number }) {
    const gl = this.gl; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.vao);
    this.down.use(); gl.uniform1i(this.down.u('uT'), 0); let src = this.main;
    this.chain.forEach((c, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, c.f); gl.viewport(0, 0, c.w, c.h); bindTex(gl, 0, src.t); gl.uniform2f(this.down.u('uPx'), 1 / src.w, 1 / src.h); gl.uniform1f(this.down.u('uFirst'), i ? 0 : 1); gl.drawArrays(gl.TRIANGLES, 0, 3); src = c; });
    this.up.use(); gl.uniform1i(this.up.u('uT'), 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.chain.length - 1; i > 0; i--) { const a = this.chain[i], b = this.chain[i - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h); bindTex(gl, 0, a.t); gl.uniform2f(this.up.u('uPx'), 1 / a.w, 1 / a.h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch);
    const p = this.fin; p.use(); bindTex(gl, 0, this.main.t); bindTex(gl, 1, this.chain[0].t); bindTex(gl, 2, this.depth); gl.uniform1i(p.u('uT'), 0); gl.uniform1i(p.u('uB'), 1); gl.uniform1i(p.u('uD'), 2);
    gl.uniform2f(p.u('uPx'), 1 / this.w, 1 / this.h); gl.uniform2f(p.u('uNF'), o.near, o.far); gl.uniform2f(p.u('uSub'), 1 / cw, 1 / ch); gl.uniform1i(p.u('uTaps'), o.taps); gl.uniform3fv(p.u('uInk'), o.ink); gl.uniform1f(p.u('uInkK'), o.inkK); gl.uniform1f(p.u('uBloom'), o.bloom * 0.32); gl.uniform1f(p.u('uTime'), o.time); gl.uniform1f(p.u('uFade'), o.fade); gl.uniform3fv(p.u('uFadeCol'), o.fadeCol); gl.uniform1f(p.u('uVig'), o.vig); gl.uniform1f(p.u('uSat'), o.sat); gl.uniform1f(p.u('uScale'), o.scale);
    gl.drawArrays(gl.TRIANGLES, 0, 3); bindTex(gl, 2, null); gl.enable(gl.DEPTH_TEST);
  }
  programs() { return [this.down, this.up, this.fin]; }
}
