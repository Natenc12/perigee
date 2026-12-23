// Thin WebGL2 helpers. Nothing clever: programs with cached uniforms, buffers, textures, framebuffers.
export type GL = WebGL2RenderingContext;
export interface Prog { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null; use(): void }

export function program(gl: GL, vs: string, fs: string, name = '', attribs: Record<string, number> = {}): Prog {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!; gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DArray;precision highp sampler2DShadow;\n' + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) { const log = gl.getShaderInfoLog(s) ?? ''; const n = +(log.match(/0:(\d+)/)?.[1] ?? 1); throw new Error(`${name} ${type === gl.VERTEX_SHADER ? 'VS' : 'FS'}: ${log}\n` + src.split('\n').slice(Math.max(0, n - 5), n + 2).join('\n')); }
    return s;
  };
  const p = gl.createProgram()!; const a = mk(gl.VERTEX_SHADER, vs), b = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, a); gl.attachShader(p, b); for (const k in attribs) gl.bindAttribLocation(p, attribs[k], k); gl.linkProgram(p); gl.deleteShader(a); gl.deleteShader(b);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name} link: ${gl.getProgramInfoLog(p)}`);
  const c = new Map<string, WebGLUniformLocation | null>();
  return { p, use: () => gl.useProgram(p), u: (n) => { let l = c.get(n); if (l === undefined) c.set(n, (l = gl.getUniformLocation(p, n))); return l; } };
}
export const buffer = (gl: GL, data: ArrayBufferView | number, target: number = gl.ARRAY_BUFFER, usage: number = gl.STATIC_DRAW) => {
  const b = gl.createBuffer()!; gl.bindBuffer(target, b); if (typeof data === 'number') gl.bufferData(target, data, usage); else gl.bufferData(target, data, usage); return b;
};
export interface TexOpt { w: number; h: number; layers?: number; internal: number; format: number; type: number; data?: ArrayBufferView | null; filter?: number; wrap?: number; compare?: boolean }
export function texture(gl: GL, o: TexOpt): WebGLTexture {
  const t = gl.createTexture()!, T = o.layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, f = o.filter ?? gl.LINEAR, w = o.wrap ?? gl.CLAMP_TO_EDGE;
  gl.bindTexture(T, t);
  if (o.layers) gl.texImage3D(T, 0, o.internal, o.w, o.h, o.layers, 0, o.format, o.type, o.data ?? null); else gl.texImage2D(T, 0, o.internal, o.w, o.h, 0, o.format, o.type, o.data ?? null);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(T, gl.TEXTURE_WRAP_S, w); gl.texParameteri(T, gl.TEXTURE_WRAP_T, w);
  if (o.compare) { gl.texParameteri(T, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(T, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
  return t;
}
export const bindTex = (gl: GL, unit: number, t: WebGLTexture | null, target: number = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); };
/** IEEE half from float — for uploading simulation fields with linear filtering on every GPU. */
const fb = new Float32Array(1), ib = new Int32Array(fb.buffer);
export function half(v: number) {
  fb[0] = v; const x = ib[0], s = (x >> 16) & 0x8000, e = (x >> 23) & 0xff, m = x & 0x7fffff;
  if (e < 103) return s; if (e > 142) return s | 0x7bff; if (e < 113) return s | ((m | 0x800000) >> (126 - e)); return s | ((e - 112) << 10) | (m >> 13);
}
