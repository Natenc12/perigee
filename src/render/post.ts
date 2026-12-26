// HDR target, bloom, and the final print: ink lines, paper, press.
import { GL, Prog, bindTex, program, texture } from './gl.ts';
import { NOISE } from './glsl.ts';
import { FULL_VS } from './sky.ts';

// What the numbers in the colour target's alpha mean, for everybody who draws into it: 0 = bare paper (the sky, the moon) which takes no ink line;
// 1 = a thing with an outline; 2 = a person, who gets a keyline of white paper outside the ink as well. Sums of light must leave it alone.
export const ALPHA = { paper: 0, thing: 1, person: 2 };

// (Colours on their way to being blurred do well with half the digits, which phones do twice as fast. Places and depths do not.)
const TAPS = `mediump vec3 blur(vec2 d){ return s(vec2(0))*.25+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625; }`;
// The first halving also looks for edges: a = 1 where the depths under this quarter bend anywhere near enough for a contour. Four pixels in five are plain sea or sky,
// and the last pass can then print those without searching each of them for a line.
const FIRST = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D uT; uniform highp sampler2D uD; uniform vec2 uPx,uNF; uniform float uLines;
mediump vec3 s(vec2 d){ mediump vec3 c=texture(uT,vUV+d*uPx).rgb; mediump float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.72,1.35,l); return min(c,vec3(6.)); }
${TAPS}
float z(ivec2 p){ return uNF.x*uNF.y/(uNF.y-texelFetch(uD,p,0).r*(uNF.y-uNF.x)); }
vec4 z4(ivec2 p){ return vec4(z(p),z(p+ivec2(1,0)),z(p+ivec2(2,0)),z(p+ivec2(3,0))); }
void main(){ float e=0.;
  if(uLines>.5){ ivec2 n=textureSize(uD,0), p=clamp(ivec2(vUV*vec2(n))-2,ivec2(0),n-4); vec4 a=z4(p),b=z4(p+ivec2(0,1)),c=z4(p+ivec2(0,2)),d=z4(p+ivec2(0,3));
    vec4 v=max(abs(a+c-2.*b),abs(b+d-2.*c)); vec4 h=max(max(abs(vec4(a.x+a.z-2.*a.y,a.y+a.w-2.*a.z,b.x+b.z-2.*b.y,b.y+b.w-2.*b.z)),abs(vec4(c.x+c.z-2.*c.y,c.y+c.w-2.*c.z,d.x+d.z-2.*d.y,d.y+d.w-2.*d.z))),v); e=step(.03,max(max(h.x,h.y),max(h.z,h.w))); }
  o=vec4(blur(vec2(0)),e); }`;
const DOWN = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D uT; uniform vec2 uPx; mediump vec3 s(vec2 d){ return texture(uT,vUV+d*uPx).rgb; }
${TAPS}
void main(){ o=vec4(blur(vec2(0)),0.); }`;
const UP = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D uT; uniform vec2 uPx; void main(){ mediump vec3 c=texture(uT,vUV).rgb*4.; c+=(texture(uT,vUV+uPx*vec2(1,0)).rgb+texture(uT,vUV-uPx*vec2(1,0)).rgb+texture(uT,vUV+uPx*vec2(0,1)).rgb+texture(uT,vUV-uPx*vec2(0,1)).rgb)*2.; c+=texture(uT,vUV+uPx).rgb+texture(uT,vUV-uPx).rgb+texture(uT,vUV+uPx*vec2(1,-1)).rgb+texture(uT,vUV+uPx*vec2(-1,1)).rgb; o=vec4(c/16.,0.); }`;
const FINAL = `${NOISE}
in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D uT,uB,uPaper; uniform highp sampler2D uD; uniform vec2 uPx; uniform vec2 uNF; uniform vec3 uInk,uKey; uniform float uBloom,uInkK,uTime,uFade,uScale,uCss,uSoft; uniform vec3 uFadeCol; uniform float uVig,uSat;
uniform vec4 uWho[4]; /* people: centre in pixels, reach in pixels, strength of the keyline */ uniform int uPeople; uniform float uPlain; /* 0..1: how far this is a picture and not play: then nothing but the ink is left of it */
float z(vec2 uv){ float d=texture(uD,uv).r; return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
uniform vec2 uSub; uniform int uTaps;
float line(vec2 iu,vec2 e){ iu=(floor(iu/uPx)+.5)*uPx; // from the middle of a texel, or left and right are not equally far off and every slope seen edgeways grows a comb of ink
  float d0=z(iu),dl=z(iu-vec2(e.x,0)),dr=z(iu+vec2(e.x,0)),du=z(iu+vec2(0,e.y)),dd=z(iu-vec2(0,e.y));
  if(max(d0,max(max(dl,dr),max(du,dd)))>uNF.y*.98) return 0.; float lap=abs(dl+dr-2.*d0)+abs(du+dd-2.*d0),sil=smoothstep(.10,.34,lap); if(sil<=0.) return 0.; // (what stands against the sky is rim's)
  return sil*smoothstep(.0,.5,max(texture(uT,iu).a,max(texture(uT,iu+vec2(e.x,0)).a,texture(uT,iu-vec2(e.x,0)).a)));
}
// Against the sky the plate itself knows how much of each of its pixels is covered, which is finer than any depth: where that swings from nothing to all within a stroke's width runs an even line. Round the whole planet it would otherwise break up into beads.
float rim(vec2 iu,vec2 e){ vec2 k=e*1.5; float a0=z(iu+vec2(k.x,k.y)),a1=z(iu+vec2(-k.x,k.y)),a2=z(iu+vec2(k.x,-k.y)),a3=z(iu-k),F=uNF.y*.98; if(max(max(a0,a1),max(a2,a3))<F||min(min(min(a0,a1),min(a2,a3)),z(iu))>F) return 0.;
  float hi=0.,lo=1.; for(int i=0;i<8;i++){ float a=float(i)*.7853982+.3, v=min(1.,texture(uT,iu+vec2(cos(a),sin(a))*e*.84).a); hi=max(hi,v); lo=min(lo,v); } return smoothstep(.08,.92,hi-lo); }
void main(){
  vec2 uv=vUV, fp=gl_FragCoord.xy/max(1.,uCss*.8); vec4 t=texture(uT,uv), glow=texture(uB,uv); vec3 c=t.rgb; vec4 pap=texture(uPaper,fp/512.);
  // On a plate that was never sampled more than once, the edges are softened here: only the edges, so it costs next to nothing.
  if(uSoft>.5&&glow.a>0.){ vec2 h=uPx*.62; c=mix(c,(texture(uT,uv+vec2(h.x,h.y*.4)).rgb+texture(uT,uv+vec2(-h.x*.4,h.y)).rgb+texture(uT,uv-vec2(h.x,h.y*.4)).rgb+texture(uT,uv+vec2(h.x*.4,-h.y)).rgb)*.25,.8); }
  // The keyline: a thin line of ink round a person at any size, and outside it white paper left standing; or, where the ground is as pale as the paper, more ink. Only looked for near one, and never where something nearer covers her.
  for(int i=0;i<uPeople;i++){ vec4 w=uWho[i]; if(w.w<=0.||t.a>1.6) continue; vec2 g=gl_FragCoord.xy-w.xy; if(dot(g,g)>w.z*w.z) continue;
    float hit=0., ink=0., me=z(uv); for(int k=0;k<16;k++){ bool in1=k>7; float an=float(k)*.7853982+(in1?.3927:0.), r=(in1?1.15:2.75)*uCss; vec2 q=uv+vec2(cos(an),sin(an))*r*uSub; float a=texture(uT,q).a; if(a>1.2&&z(q)<me+.12){ a=smoothstep(1.2,1.8,a); if(in1) ink=max(ink,a); hit=max(hit,a*(in1?1.:.86)); } }
    if(hit<=0.) break; float out1=1.-smoothstep(1.2,1.7,t.a), pale=smoothstep(.34,.56,dot(c,vec3(.2126,.7152,.0722)));
    c=mix(c,mix(uKey,uInk,pale),hit*w.w*(1.-uPlain)*mix(1.,.62,pale)*out1); c=mix(c,uInk,ink*min(.80,w.w*1.9)*out1); break; }
  // Key block: contour lines from depth, printed a hair out of register and pressed unevenly
  if(glow.a>0.){
    vec2 px=uPx*uScale; vec2 iu=uv+vec2(.55,-.35)*px; float w=.75+.55*pap.b; vec2 e=px*w;
    // Four presses a quarter-pixel apart: the resolved depth has hard steps, so the line is what gets softened. On a plate coarser than the screen the steps are larger, and so is the softening.
    float ink=0.; vec2 hp=max(uSub,uPx); int N=uTaps; for(int i=0;i<N;i++){ vec2 j=i==0?vec2(.125,.375):i==1?vec2(-.375,.125):i==2?vec2(.375,-.125):vec2(-.125,-.375); if(N==1) j=vec2(0); if(N==2) j=i==0?vec2(.25,.25):vec2(-.25,-.25); ink+=line(iu+j*hp*1.35,e); }
    ink=max(ink/float(N),rim(iu,e))*uInkK; ink*=.80+.20*pap.g;
    c=mix(c,uInk,ink*.86);
  }
  c+=glow.rgb*uBloom*mix(1.,.4,smoothstep(1.2,1.8,t.a)); // (people keep their own colour beside a fire)
  // soft shoulder so lamps bloom to paper-white without hue shift
  float mx=max(c.r,max(c.g,c.b)); if(mx>.82){ float n=.82+(1.-exp(-(mx-.82)*1.35))*.20; c*=n/mx; c=mix(c,vec3(n),smoothstep(1.2,4.5,mx)*.55); }
  float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uSat);
  vec2 v=uv-.5; c*=1.-uVig*smoothstep(.25,.95,dot(v,v)*2.2);
  c=mix(c,uFadeCol,uFade);
  c=pow(max(c,0.),vec3(1./2.2));
  // washi: a few long fibres, a soft cloudy tooth. Pale paper shows it least.
  float lum=dot(c,vec3(.3,.6,.1)); c*=1.+((pap.r-.5)*.17+(pap.g-.5)*.045)*mix(1.,.38,smoothstep(.45,.85,lum));
  o=vec4(c+(h21(gl_FragCoord.xy+fract(uTime))-.5)/255.,1.);
}`;

/** A sheet of washi, 512 px square and endless. r: long pale fibres and a few dark flecks, lying every way; g: fine cloudy tooth; b: slow unevenness of the press. Mean 0.5 throughout. */
function washi(gl: GL) {
  const S = 512, f = new Float32Array(S * S), d = new Uint8Array(S * S * 4); let a = 0x51ab37; const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const dab = (x: number, y: number, k: number) => { const X = Math.floor(x), Y = Math.floor(y), u = x - X, w = y - Y; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) f[(((Y + j) & 511) << 9) | ((X + i) & 511)] += k * (i ? u : 1 - u) * (j ? w : 1 - w); };
  for (let n = 0; n < 620; n++) { // most are short hairs you would only miss if they were gone; one in nine is a real fibre
    const long = n % 9 === 0; let x = rnd() * S, y = rnd() * S, h = rnd() * 6.2832, bend = (rnd() - 0.5) * (long ? 0.05 : 0.16); const L = long ? 60 + rnd() * 110 : 10 + rnd() * 26, k = (rnd() < 0.8 ? 1 : -0.7) * (long ? 0.30 : 0.15) * (0.5 + rnd() * 0.5);
    for (let s = 0; s < L; s += 0.7) { const e = Math.sin((Math.PI * s) / L); dab(x, y, k * e * 0.7); if (long) dab(x + Math.sin(h) * 0.8, y - Math.cos(h) * 0.8, k * e * 0.3); x += Math.cos(h) * 0.7; y += Math.sin(h) * 0.7; h += bend * 0.7; if (rnd() < 0.05) bend = (rnd() - 0.5) * (long ? 0.06 : 0.16); }
  }
  // tileable value noise at a few sizes
  const lat = (P: number) => { const t = new Float32Array(P * P); for (let i = 0; i < t.length; i++) t[i] = rnd(); return (x: number, y: number) => { const u = (x / S) * P, w = (y / S) * P, X = Math.floor(u), Y = Math.floor(w); let p = u - X, q = w - Y; p = p * p * (3 - 2 * p); q = q * q * (3 - 2 * q); const at = (i: number, j: number) => t[(j % P) * P + (i % P)]; return (at(X, Y) * (1 - p) + at(X + 1, Y) * p) * (1 - q) + (at(X, Y + 1) * (1 - p) + at(X + 1, Y + 1) * p) * q; }; };
  const n1 = lat(205), n2 = lat(64), n3 = lat(23); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, tooth = n1(x, y) * 0.55 + n2(x, y) * 0.45, o = i * 4; d[o] = Math.max(0, Math.min(255, 127.5 + f[i] * 255)); d[o + 1] = tooth * 255; d[o + 2] = n3(x, y) * 255; d[o + 3] = 255; }
  return texture(gl, { w: S, h: S, internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, data: d, wrap: gl.REPEAT });
}

interface FB { f: WebGLFramebuffer; t: WebGLTexture; w: number; h: number }
export class Post {
  w = 0; h = 0; samples = 4; private ms: WebGLFramebuffer | null = null; private rb: WebGLRenderbuffer[] = []; private main!: FB; depth!: WebGLTexture; private chain: FB[] = [];
  private first: Prog; private down: Prog; private up: Prog; private fin: Prog; private paper: WebGLTexture; private vao: WebGLVertexArrayObject; private hdr: boolean;
  constructor(private gl: GL) { this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); this.first = program(gl, FULL_VS, FIRST, 'first'); this.down = program(gl, FULL_VS, DOWN, 'down'); this.up = program(gl, FULL_VS, UP, 'up'); this.fin = program(gl, FULL_VS, FINAL, 'print'); this.vao = gl.createVertexArray()!; this.paper = washi(gl); }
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
    let cw = w, ch = h; for (let i = 0; i < 6 && (!i || Math.min(cw, ch) > 12); i++) /* (one at least, however small the window) */ { cw = Math.max(1, cw >> 1); ch = Math.max(1, ch >> 1); this.chain.push(this.fb(cw, ch)); }
  }
  begin() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms ?? this.main.f); gl.viewport(0, 0, this.w, this.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
  /** Resolve MSAA; afterwards `depth` may be sampled. */
  resolve() { if (!this.ms) return; const gl = this.gl; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.main.f); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); } // (a phone draws in tiles, and would otherwise carry every sample out to memory for nobody)
  finish(cw: number, ch: number, o: { ink: number[]; inkK: number; bloom: number; time: number; near: number; far: number; fade: number; fadeCol: number[]; vig: number; sat: number; scale: number; css: number; taps: number; key: number[]; plain: number; /** people: x, y, reach (canvas pixels), keyline strength */ who: number[][] }) {
    const gl = this.gl; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.vao);
    let src = this.main; this.chain.forEach((c, i) => {
      const p = i ? this.down : this.first; if (i < 2) { p.use(); gl.uniform1i(p.u('uT'), 0); } if (!i) { bindTex(gl, 2, this.depth); gl.uniform1i(p.u('uD'), 2); gl.uniform2f(p.u('uNF'), o.near, o.far); gl.uniform1f(p.u('uLines'), o.inkK > 0 ? 1 : 0); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, c.f); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, c.w, c.h); bindTex(gl, 0, src.t); gl.uniform2f(p.u('uPx'), 1 / src.w, 1 / src.h); gl.drawArrays(gl.TRIANGLES, 0, 3); src = c;
    });
    this.up.use(); gl.uniform1i(this.up.u('uT'), 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.chain.length - 1; i > 0; i--) { const a = this.chain[i], b = this.chain[i - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h); bindTex(gl, 0, a.t); gl.uniform2f(this.up.u('uPx'), 1 / a.w, 1 / a.h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch);
    const p = this.fin; p.use(); bindTex(gl, 0, this.main.t); bindTex(gl, 1, this.chain[0].t); bindTex(gl, 2, this.depth); gl.uniform1i(p.u('uT'), 0); gl.uniform1i(p.u('uB'), 1); gl.uniform1i(p.u('uD'), 2); bindTex(gl, 3, this.paper); gl.uniform1i(p.u('uPaper'), 3);
    const n = Math.min(4, o.who.length); gl.uniform1i(p.u('uPeople'), n); if (n) gl.uniform4fv(p.u('uWho'), o.who.slice(0, n).flat()); gl.uniform3fv(p.u('uKey'), o.key); gl.uniform1f(p.u('uPlain'), o.plain); gl.uniform1f(p.u('uCss'), o.css); gl.uniform1f(p.u('uSoft'), this.ms ? 0 : 1);
    gl.uniform2f(p.u('uPx'), 1 / this.w, 1 / this.h); gl.uniform2f(p.u('uNF'), o.near, o.far); gl.uniform2f(p.u('uSub'), 1 / cw, 1 / ch); gl.uniform1i(p.u('uTaps'), o.taps); gl.uniform3fv(p.u('uInk'), o.ink); gl.uniform1f(p.u('uInkK'), o.inkK); gl.uniform1f(p.u('uBloom'), o.bloom * 0.32); gl.uniform1f(p.u('uTime'), o.time); gl.uniform1f(p.u('uFade'), o.fade); gl.uniform3fv(p.u('uFadeCol'), o.fadeCol); gl.uniform1f(p.u('uVig'), o.vig); gl.uniform1f(p.u('uSat'), o.sat); gl.uniform1f(p.u('uScale'), o.scale);
    gl.drawArrays(gl.TRIANGLES, 0, 3); bindTex(gl, 2, null); gl.enable(gl.DEPTH_TEST);
  }
  programs() { return [this.first, this.down, this.up, this.fin]; }
}
