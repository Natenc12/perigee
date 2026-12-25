// Contracts between the shell and the two things it doesn't write itself: the interface and the sound.
import type { V3 } from '../core/math.ts';
import type { GameEvent, LevelDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Camera } from '../render/camera.ts';

export interface Settings {
  music: number; sound: number;            // 0..1
  quality: 'auto' | 'high' | 'medium' | 'low';
  text: 'normal' | 'large'; motion: 'full' | 'calm'; rings: 'dragging' | 'always' | 'never'; hints: boolean;
}
export const DEFAULTS: Settings = { music: 0.8, sound: 0.9, quality: 'auto', text: 'normal', motion: 'full', rings: 'dragging', hints: true };
export interface Progress { /** highest chapter index unlocked (0-based) */ unlocked: number; /** how each chapter went when it was last played to its end */ done: Record<string, { secs: number; douses: number; swims: number }>; finished: boolean; last: number; /** what is said once in a player's life and has been said (firsts.ts) */ told?: string[] }

/** What the interface can ask the shell to do. */
export interface Host {
  settings: Settings; progress: Progress; levels: LevelDef[];
  begin(index: number): void;              // start a chapter (from title or chapter select)
  resume(): void; pause(): void; restart(): void; toTitle(): void; next(): void;
  set<K extends keyof Settings>(k: K, v: Settings[K]): void;
  hint(): void;                            // ask for the ghost-moon hint
  near(k: number): void;                   // moon distance control, 0 far … 1 near
  selectWalker(id: string): void;
  /** Turn the world to a lamp (its mark in the counter was pressed), or to the moon (her marker was pressed). */
  findLamp(id: string): void; findMoon(): void; /** …or back to the one the player is with (the sign that stands in for her was pressed). */ findHer?(): void;
  /** Send the one the player is with to a lamp that cannot be seen (the sign that stands in for it was pressed), and turn the world to it. */ goTo?(id: string): void;
  /** What the player last used: prompts are worded and drawn for it. */ readonly device: 'mouse' | 'touch' | 'keys' | 'pad';
  /** The pause menu's way to a picture with nothing printed over it. */ alone?(): void;
  /** The whole screen, for as long as the player likes. Null where the page this one stands in does not allow it, and then nobody offers it. */ readonly full?: { readonly on: boolean; toggle(): void } | null;
  freePlay(index: number): void;           // after finishing: any planet, no goals
  erase(): void;
  /** The credits count how far away the moon has got; 0..1, as they count, so that the one in the sky goes with it. */ distance?(u: number): void;
  sound(kind: UiSound): void;
  /** The scene itself, for reading only: captions look where Ebba, the moon and the dark lamps are before they choose a corner, and what a menu calls itself comes from `index`. */ readonly world?: World; readonly cam?: Camera; readonly index?: number; /** what the help is showing just now */ readonly about?: { moon: V3 | null; at: V3 | null } | null;
  /** The picture that is on its way, while this one is still turning into it, and the lamp the chapter means to have lit next: words stand for four seconds and more, and what will lie under them by then counts as much as what lies there now. */ readonly coming?: Camera | null; readonly due?: string | null; /** The sign beside each of the walkers, if there is one: how far off the middle of them it stands, and its half-width, CSS px. */ readonly signs?: ({ x: number; y: number; r: number } | null)[];
}
export type UiSound = 'move' | 'press' | 'back' | 'open' | 'page' | 'tick' | /** a tap on nothing */ 'miss' | /** a tap that took hold of something */ 'hit' | /** not that one, not now */ 'refuse' | /** the answer to a question sets out… */ 'help' | /** …and has come to its place */ 'ghost';

export interface HudState {
  lamps: { id: string; lit: boolean; /** must be left till last, and it is not time yet */ saved?: boolean; /** where the moon is being taken now the sea will put it out, 0..1 */ peril?: number }[]; walkers: { id: string; name: string; flame: boolean; active: boolean }[];
  near: null | { value: number; min: number; max: number; /** the help button is showing how far away to stand, 0..1 */ mark?: number | null };   // null hides the distance control
  /** No part of the moon's disc can be seen. x, y: which way she is, in screen space (y down). hidden: she is behind the world, not past the frame; `at` is then the nearest point of the planet's rim in CSS px. */
  moonAway: null | { x: number; y: number; hidden: boolean; at?: { x: number; y: number } };
  /** The same of the woman the player is with, when nothing of her can be seen and the picture is not on its way back to her by itself. */
  herAway?: null | { x: number; y: number; hidden: boolean; at?: { x: number; y: number }; id: string };
  /** …and of the lamp that is next, when it is out of sight and nobody is on her way to it: a small unlit lamp stands for it. */
  ahead?: null | { x: number; y: number; hidden: boolean; at?: { x: number; y: number }; id: string };
  /** Projected pointer targets under the cursor, for a small label */ hover: null | { x: number; y: number; text: string };
  canHint: boolean; free: boolean; paused: boolean;
  /** The last lamp is lit and the closing words are being said: nothing of all this is needed any more. */ done?: boolean; /** She is in the player's hand just now. */ held?: boolean;
  /** the ghost moon is on stage */ asking?: boolean; /** somebody below is standing at the water's edge, waiting for the moon */ waiting?: boolean;
  /** Somebody who has never moved the moon has just been asked to: a hand shows how, taking her this far across the picture, CSS px. */ lead?: [number, number] | null;
}
export interface Ui {
  mount(root: HTMLElement, host: Host): void;
  loading(k: number | null): void;                       // 0..1 while preparing, null when done
  title(): void;                                         // title screen over the live planet
  /** Chapter card. Resolves when it has finished (or was skipped) and the scene should be revealed. */
  card(def: LevelDef): Promise<void>;
  play(): void;                                          // show HUD, hide menus
  hud(s: HudState): void;                                // called every few frames; must diff cheaply
  /** The moon speaks. Queue lines; each stays long enough to read. Resolves when the queue empties. */
  say(lines: string[], opt?: { speaker?: 'moon' | 'ebba'; slow?: boolean }): Promise<void>;
  /** So long nothing happens, by the clock the words are written by: it stops with the game, and no sooner. */ rest(secs: number): Promise<void>;
  hint(text: string | null): void;                       // control prompt; null clears
  pause(open: boolean): void;
  /** Chapter finished panel → Host.next / toTitle. `run`: how it went this time. */
  complete(def: LevelDef, isLast: boolean, run?: Progress['done'][string]): void;
  ending(): Promise<void>;                               // credits over the dawn planet
  clear(): void;                                         // drop captions/prompts/panels
  /** How much of the window's edges is covered by paper just now (the end plate), 0..1 each: the camera keeps the scene in what is left. */
  cover?(): { left: number; right: number; top: number; bottom: number };
  /** The part of the window that the title leaves for the world, CSS px: beside the word, or above it. Null when there is no title. */
  /** Everything printed over the picture goes, or comes back. */ bare?(on: boolean): void;
  room?(): { left: number; right: number; top: number; bottom: number } | null;
  /** nothing is open any more, but only just */ hushed(): boolean;
  busy(): boolean;                                       // a panel that should swallow input is open
}

export interface AudioFrame {
  /** Camera right, for panning. */ right?: [number, number, number];
  dt: number; time: number; world: World | null;
  focus: V3;                       // where the camera is looking (unit)
  zoom: number;                    // 0 whole planet … 1 close
  dragging: boolean; moonSpeed: number;  // rad/s
  tide: number;                    // equilibrium tide at the focus, −1..1 (relative to pull)
  surf: number;                    // 0..~4 mean water speed near the focus: how loud the sea should be
  ending: number;                  // 0..1 progress of letting go in chapter 13
  /** Something is being said just now (the music and the chimes make room for it). Left out, the sound judges by the `say` events alone, which the last act does not send. */ talking?: boolean;
}
export interface Audio {
  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock(): Promise<void>;
  volumes(music: number, sound: number): void;
  scene(s: 'title' | 'chapter' | 'between' | 'ending', def?: LevelDef): void;
  frame(f: AudioFrame): void;
  event(e: GameEvent, w: World, focus: V3): void;
  ui(kind: UiSound, /** where, if it has a place: it is heard from that side */ at?: V3): void;
  pause(on: boolean): void;        // duck & filter while a menu is open; full silence when the tab hides
}
