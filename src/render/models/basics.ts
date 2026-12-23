import { Mesh } from '../kit.ts';
export const BASICS: Record<string, () => Mesh> = {
  lamp: () => new Mesh().lathe([[0.16, 0], [0.13, 0.08], [0.05, 0.12], [0.04, 0.5], [0.12, 0.55]], 6, { color: '#6d6a72' }).box(0.17, 0.17, 0.17, { at: [0, 0.55, 0], color: '#ffdca0', emit: 1 }).lathe([[0.17, 0.72], [0.02, 0.86]], 4, { color: '#3d3a48', rot: [0, 0.785, 0] }),
  house: () => new Mesh().box(0.9, 0.5, 0.65, { color: '#d9cdb8' }).gable(1.1, 0.42, 0.95, { at: [0, 0.5, 0], color: '#4a4f68', flare: 0.4 }).box(0.2, 0.32, 0.03, { at: [0.1, 0, 0.33], color: '#5a4034' }).box(0.16, 0.14, 0.03, { at: [-0.25, 0.2, 0.33], color: '#ffd9a0', emit: 1 }),
  pine: () => new Mesh().cyl(0.05, 0.03, 0.5, 6, { color: '#5b4638' }).cone(0.34, 0.45, 7, { at: [0, 0.3, 0], color: '#4f7356', sway: 0.2 }).cone(0.26, 0.42, 7, { at: [0, 0.55, 0], color: '#567c5b', sway: 0.4 }).cone(0.17, 0.36, 7, { at: [0, 0.82, 0], color: '#64895f', sway: 0.6 }),
  body: () => new Mesh().lathe([[0.17, 0.04], [0.15, 0.2], [0.08, 0.38]], 8, { color: '#c8503c', smooth: true }).ball(0.1, { at: [0, 0.46, 0], color: '#f0cfae', smooth: true }).ball([0.115, 0.1, 0.115], { at: [0, 0.49, -0.02], color: '#2c2430', smooth: true }),
};
