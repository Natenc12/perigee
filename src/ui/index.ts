import type { Ui } from '../game/api.ts';
// STUB — owned by the interface author.
export function createUi(): Ui { return { mount() {}, loading() {}, title() {}, async card() {}, play() {}, hud() {}, async say() {}, hint() {}, pause() {}, complete() {}, async ending() {}, clear() {}, busy: () => false }; }
