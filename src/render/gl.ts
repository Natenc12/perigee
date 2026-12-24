// Thin WebGL2 helpers. Nothing clever: programs with cached uniforms, buffers, textures, framebuffers.
export type GL = WebGL2RenderingContext;
export interface Prog { p: WebGLProgram; name: string; u: (n: string) => WebGLUniformLocation | null; use(): void }

/** Every program handed over so far, per context, so that somebody can ask for all of them before the curtain goes up. */
const made = new WeakMap<GL, Prog[]>();
/** Look at every program now, in place of at its first use in the middle of a frame. Returns what the driver said about the ones it refused, or null when all are sound. A lost context is not a shader's fault: ask `isContextLost` about that. */
export function checkPrograms(gl: GL): string | null {
  const bad: string[] = []; if (gl.isContextLost()) return null;
  for (const p of made.get(gl) ?? []) try { p.use(); } catch (e) { bad.push(String((e as Error)?.message ?? e)); }
  gl.useProgram(null); return bad.length ? bad.join('\n') : null;
}
/** How many programs the driver is still building, without waiting for it (0 also where it cannot say). */
export function buildingPrograms(gl: GL): number { const x = gl.getExtension('KHR_parallel_shader_compile'); let n = 0; if (x && !gl.isContextLost()) for (const p of made.get(gl) ?? []) if (!gl.getProgramParameter(p.p, x.COMPLETION_STATUS_KHR)) n++; return n; }

/** Shaders are handed over all at once and only looked at when first used, so drivers that can will build them side by side. */
export function program(gl: GL, vs: string, fs: string, name = '', attribs: Record<string, number> = {}): Prog {
  const head = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DArray;precision highp sampler3D;precision highp sampler2DShadow;\n';
  const mk = (type: number, src: string) => { const s = gl.createShader(type); if (!s) throw new Error('webgl2 context lost'); gl.shaderSource(s, head + src); gl.compileShader(s); return s; };
  const p = gl.createProgram(); if (!p) throw new Error('webgl2 context lost'); const a = mk(gl.VERTEX_SHADER, vs), b = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, a); gl.attachShader(p, b); for (const k in attribs) gl.bindAttribLocation(p, attribs[k], k); gl.linkProgram(p);
  const c = new Map<string, WebGLUniformLocation | null>(); let fresh = true;
  const check = () => {
    fresh = false;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) for (const [s, src, t] of [[a, vs, 'VS'], [b, fs, 'FS'], [null, '', 'link']] as const) {
      const log = s ? gl.getShaderInfoLog(s) : gl.getProgramInfoLog(p); if (s && gl.getShaderParameter(s, gl.COMPILE_STATUS)) continue;
      const n = +(log?.match(/0:(\d+)/)?.[1] ?? 1); throw new Error(`${name} ${t}: ${log}\n` + src.split('\n').slice(Math.max(0, n - 5), n + 2).join('\n'));
    }
    gl.deleteShader(a); gl.deleteShader(b); gl.useProgram(p);
    const i = gl.getUniformBlockIndex(p, 'Frame'); if (i !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, i, 0); const z = gl.getUniformLocation(p, 'uNoise'); if (z) gl.uniform1i(z, NOISE_UNIT);
  };
  const g: Prog = { p, name, use: () => { if (fresh) check(); else gl.useProgram(p); }, u: (n) => { let l = c.get(n); if (l === undefined) { if (fresh) check(); c.set(n, (l = gl.getUniformLocation(p, n))); } return l; } };
  let all = made.get(gl); if (!all) made.set(gl, (all = [])); all.push(g); return g;
}
/** Where the noise lives for good. */
export const NOISE_UNIT = 7;
/** A block of random numbers, wrapped at the edges: one filtered look-up does what eight hashes used to. */
export function noiseTexture(gl: GL) {
  const S = 64, d = new Uint8Array(S * S * S); let a = 0x2f6e2b1; for (let i = 0; i < d.length; i++) { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; d[i] = (t ^ (t >>> 14)) >>> 24; }
  const t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0 + NOISE_UNIT); gl.bindTexture(gl.TEXTURE_3D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, S, S, S, 0, gl.RED, gl.UNSIGNED_BYTE, d); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.activeTexture(gl.TEXTURE0); return t;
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
