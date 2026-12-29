// The trailer, shot by shot. from: where in the chapter's own solution the camera starts (step n of it, `plus` seconds later; or a moment t of the world; or a phase of the ending).
// secs: how long it is on screen. keys: the camera (see page.ts). rings: the tide's rings are shown. speed: so many seconds of the world to one of the film. `dir: true` leaves the game's own camera at work.
export const SHOTS = [
  { id: 'a1', ch: 1, from: { t: 2.5 }, secs: 6.3, keys: [{ t: 0, on: 'ebba', tilt: 66, zoom: 0.02, seat: [0, -0.55] }, { t: 7, on: 'ebba', tilt: 60, zoom: 0.16, seat: [0, -0.5] }] },
  { id: 'a2', ch: 1, from: { step: 5, plus: -1.2 }, secs: 5.95, rings: 1, keys: [{ t: 0, on: 'b', tilt: 30, zoom: 0.02, seat: [0, 0] }, { t: 7, on: 'b', tilt: 34, zoom: 0.2, seat: [0, 0] }] },
  { id: 'a3', ch: 1, from: { t: 18.9 }, secs: 5.85, keys: [{ t: 0, on: 'ebba', tilt: 64, zoom: 0.62, yaw: -35, seat: [-0.1, -0.35] }, { t: 7, on: 'ebba', tilt: 62, zoom: 0.86, yaw: 0, seat: [0, -0.4] }] },
  { id: 'a4', ch: 1, from: { t: 23.6 }, secs: 2.9, keys: [{ t: 0, on: 'b', tilt: 66, zoom: 0.95, yaw: 40, seat: [0.1, -0.4] }, { t: 4, on: 'b', tilt: 64, zoom: 0.86, yaw: 34, seat: [0.1, -0.4] }] },
  { id: 'a5', ch: 4, from: { step: 15, plus: 2 }, secs: 2.85, keys: [{ t: 0, on: 'ebba', tilt: 64, zoom: 0.8, yaw: 30, seat: [0.1, -0.35] }, { t: 4, on: 'ebba', tilt: 60, zoom: 0.68, yaw: 10, seat: [0, -0.35] }] },
  { id: 'h0', ch: 6, from: { lit: 'signe', plus: 0.2 }, secs: 2.8, keys: [{ t: 0, on: 'signe', tilt: 40, zoom: 0.74, yaw: -14, seat: [0, -0.1] }, { t: 3.4, on: 'signe', tilt: 34, zoom: 0.98, yaw: 0, seat: [0, 0] }] },
  { id: 'h1', ch: 7, from: { step: 12, plus: 1.1 }, secs: 5.35, speed: 0.75, keys: [{ t: 0, on: 'whale', tilt: 60, zoom: 0.62, yaw: -40, seat: [0, -0.3] }, { t: 7, on: 'whale', tilt: 62, zoom: 0.84, yaw: 6, seat: [0, -0.3] }] },
  { id: 'h3', ch: 8, from: { step: 18, plus: -4 }, secs: 2.7, keys: [{ t: 0, on: 'ebba', tilt: 60, zoom: 0.62, yaw: 0, seat: [0, -0.3] }, { t: 4, on: 'ebba', tilt: 56, zoom: 0.72, yaw: 14, seat: [0, -0.3] }] },
  { id: 'h4', ch: 9, from: { step: 14, plus: 3 }, secs: 2.7, keys: [{ t: 0, on: 'ebba', tilt: 66, zoom: 0.5, yaw: 24, seat: [0, -0.4] }, { t: 4, on: 'ebba', tilt: 62, zoom: 0.68, yaw: 8, seat: [0, -0.35] }] },
  { id: 'h5', ch: 10, from: { step: 49, plus: 0.5 }, secs: 2.75, dir: true },
  { id: 'h6', ch: 11, from: { step: 34, plus: 6 }, secs: 2.75, dir: true },
  { id: 'h7', ch: 12, from: { t: 57 }, secs: 2.75, keys: [{ t: 0, on: 'ebba', tilt: 64, zoom: 0.6, yaw: -20, seat: [0, -0.35] }, { t: 4, on: 'ebba', tilt: 60, zoom: 0.5, yaw: -6, seat: [0, -0.35] }] },
  { id: 't0', ch: 13, from: { lit: 'light', plus: 6 }, secs: 5.8, dir: true },
  { id: 't2', ch: 13, from: { phase: 'gone', plus: 1 }, secs: 7.2, speed: 5, dir: true },
  { id: 'c0', ch: 13, from: { phase: 'gone', plus: 80 }, secs: 16, dir: true },
];
