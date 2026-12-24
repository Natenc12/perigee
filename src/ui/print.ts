// The physical side of a print, made on canvases: the loaded brush that wipes the screen, the paper, and edges that a knife has been round.
import { rng } from './glyphs.ts';

/** Paint a plate `w`×`h` css px whose two ends are the track of a dry brush. The solid middle covers `inner` px, centred. */
export function brush(cv: HTMLCanvasElement, w: number, h: number, inner: number, colour: string, seed: number) {
  const k = Math.min(1, 2200 / w); cv.width = Math.round(w * k); cv.height = Math.round(h * k); const g = cv.getContext('2d')!, R = rng(seed), rag = (w - inner) / 2; g.scale(k, k); g.fillStyle = colour;
  const sweep = [R() * 6, R() * 6, R() * 6], bow = (y: number, s: number) => (0.52 + 0.2 * Math.sin((y / h) * 3.1 + sweep[0] + s) + 0.12 * Math.sin((y / h) * 9 + sweep[1] + s * 2) + 0.05 * Math.sin((y / h) * 31 + sweep[2])) * rag;
  g.fillRect(rag * 0.86, -1, w - rag * 1.72, h + 2);
  for (const side of [0, 1]) for (let y = -2; y < h + 2; ) { // bristles: some long and thin, some stopping short
    const t = 1.1 + R() * R() * 9, reach = Math.max(rag * 0.2, bow(y, side * 2.4) + (R() - 0.35) * rag * 0.34) + (R() < 0.12 ? rag * 0.24 * R() : 0), x0 = rag + 2, x1 = Math.max(2, rag - reach), X = (x: number) => (side ? w - x : x);
    g.beginPath(); g.moveTo(X(x0), y); g.lineTo(X(x1 + t), y + t * 0.1); g.quadraticCurveTo(X(x1 - t), y + t * 0.5, X(x1 + t * 1.6), y + t); g.lineTo(X(x0), y + t + 0.6); g.fill(); y += t; }
  g.globalCompositeOperation = 'destination-out'; // where the brush ran dry
  for (let i = 0; i < h / 5; i++) { const side = R() < 0.5, y = R() * h, x = rag * (0.15 + R() * 0.5), l = (rag * 0.94 - x) * (0.3 + R() * 0.7), t = 0.5 + R() * 1.7; g.globalAlpha = 0.5 + R() * 0.5; g.beginPath(); const X = (v: number) => (side ? w - v : v); g.moveTo(X(x), y); g.quadraticCurveTo(X(x + l * 0.5), y - t, X(x + l), y + (R() - 0.5) * 2); g.quadraticCurveTo(X(x + l * 0.5), y + t, X(x), y); g.fill(); }
  g.globalCompositeOperation = 'source-atop'; const area = (w * h) / 1000; // goma-zuri: the sesame speckle of thin ink
  for (let i = 0; i < area * 3; i++) { g.globalAlpha = 0.03 + R() * 0.06; g.fillStyle = R() < 0.62 ? '#fff' : '#000'; const s = 0.4 + R() * 0.9; g.beginPath(); g.ellipse(R() * w, R() * h, s * (1 + R() * 0.8), s, R() * 3, 0, 6.3); g.fill(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

let paper = '';
/** A tile of washi: long fibres, a little unevenness. Returns a CSS url(), or '' where canvases are not readable. */
export function paperTile(): string {
  if (paper) return paper; const n = 384, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), R = rng(71); if (!g) return '';
  g.fillStyle = '#f1e9d5'; g.fillRect(0, 0, n, n);
  const wrap = (f: () => void) => { for (const x of [-n, 0, n]) for (const y of [-n, 0, n]) { g.save(); g.translate(x, y); f(); g.restore(); } };
  for (let i = 0; i < 22; i++) { const x = R() * n, y = R() * n, r = 24 + R() * 60, c = R() < 0.5 ? '255,252,240' : '205,186,146'; wrap(() => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${c},.1)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }); }
  for (let i = 0; i < 70; i++) { const x = R() * n, y = R() * n, a = R() * 6.3, l = 6 + R() * 26, b = (R() - 0.5) * 7; g.lineWidth = 0.4 + R() * 0.7; const s = R() < 0.6 ? `rgba(255,253,244,${0.2 + R() * 0.3})` : `rgba(140,112,72,${0.06 + R() * 0.12})`; wrap(() => { g.strokeStyle = s; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 - Math.sin(a) * b, y + Math.sin(a) * l * 0.5 + Math.cos(a) * b, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }); }
  try { paper = `url(${cv.toDataURL('image/png')})`; } catch { paper = ''; } return paper;
}
/** A clip-path for a w×h sheet trimmed by hand. */
export function trimmed(w: number, h: number, seed = 5, by = 1.3): string {
  const R = rng(seed), p: string[] = [], j = () => (R() * by).toFixed(1), step = 13; const nx = Math.max(2, Math.round(w / step)), ny = Math.max(2, Math.round(h / step));
  for (let i = 0; i < nx; i++) p.push(`${((i / nx) * w).toFixed(1)}px ${j()}px`); for (let i = 0; i < ny; i++) p.push(`calc(100% - ${j()}px) ${((i / ny) * h).toFixed(1)}px`);
  for (let i = nx; i > 0; i--) p.push(`${((i / nx) * w).toFixed(1)}px calc(100% - ${j()}px)`); for (let i = ny; i > 0; i--) p.push(`${j()}px ${((i / ny) * h).toFixed(1)}px`);
  return `polygon(${p.join(',')})`;
}
/** Keep an element's hand-trimmed edge right as it resizes. */
export function trim(el: HTMLElement, seed = 5, by = 1.3) { new ResizeObserver(() => { const w = el.offsetWidth, hh = el.offsetHeight; if (w && hh) el.style.clipPath = trimmed(w, hh, seed, by); }).observe(el); }
/** A ring drawn round a word in one go, a little past where it began. */
export const ring = (seed: number) => { const R = rng(seed), j = (n: number) => (R() - 0.5) * n; return `<svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" vector-effect="non-scaling-stroke" d="M${66 + j(8)} ${4 + j(2)}C${36 + j(8)} ${0.5 + j(1)} ${3 + j(2)} ${5 + j(3)} ${2 + j(1)} ${20 + j(4)}C${1 + j(1)} ${35 + j(3)} ${28 + j(8)} ${39 + j(1)} ${52 + j(6)} ${38.6 + j(1)}C${82 + j(6)} ${38 + j(1)} ${99 + j(1)} ${32 + j(3)} ${98.5 + j(1)} ${19 + j(3)}C${98 + j(1)} ${7 + j(2)} ${74 + j(6)} ${1.6 + j(1)} ${52 + j(6)} ${2.6 + j(1.4)}"/></svg>`; };
/** Soften whichever edge of a scrolling form has more behind it. */
export function fades(r: HTMLElement) { const f = () => { r.classList.toggle('more', r.scrollTop + r.clientHeight < r.scrollHeight - 3); r.classList.toggle('less', r.scrollTop > 3); }; r.addEventListener('scroll', f, { passive: true }); new ResizeObserver(f).observe(r); return f; }
