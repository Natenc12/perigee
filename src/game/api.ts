// Contracts between the shell and the two things it doesn't write itself: the interface and the sound.
import type { V3 } from '../core/math.ts';
import type { GameEvent, LevelDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';

export interface Settings {
  music: number; sound: number;            // 0..1
  quality: 'auto' | 'high' | 'medium' | 'low';
  text: 'normal' | 'large'; motion: 'full' | 'calm'; rings: 'dragging' | 'always' | 'never'; hints: boolean;
}
export const DEFAULTS: Settings = { music: 0.8, sound: 0.9, quality: 'auto', text: 'normal', motion: 'full', rings: 'dragging', hints: true };
export interface Progress { /** highest chapter index unlocked (0-based) */ unlocked: number; done: Record<string, { secs: number; douses: number; swims: number }>; finished: boolean; last: number }

/** What the interface can ask the shell to do. */
export interface Host {
  settings: Settings; progress: Progress; levels: LevelDef[];
  begin(index: number): void;              // start a chapter (from title or chapter select)
  resume(): void; pause(): void; restart(): void; toTitle(): void; next(): void;
  set<K extends keyof Settings>(k: K, v: Settings[K]): void;
  hint(): void;                            // ask for the ghost-moon hint
  near(k: number): void;                   // moon distance control, 0 far … 1 near
  selectWalker(id: string): void;
  freePlay(index: number): void;           // after finishing: any planet, no goals
  erase(): void;
  sound(kind: UiSound): void;
}
export type UiSound = 'move' | 'press' | 'back' | 'open' | 'page' | 'tick';

export interface HudState {
  lamps: { id: string; lit: boolean }[]; walkers: { id: string; name: string; flame: boolean; active: boolean }[];
  near: null | { value: number; min: number; max: number };   // null hides the distance control
  /** The moon off-screen: direction in screen space, or null while visible */ moonAway: null | { x: number; y: number };
  /** Projected pointer targets under the cursor, for a small label */ hover: null | { x: number; y: number; text: string };
  canHint: boolean; free: boolean; paused: boolean;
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
  hint(text: string | null): void;                       // control prompt; null clears
  pause(open: boolean): void;
  complete(def: LevelDef, isLast: boolean): void;        // chapter finished panel → Host.next / toTitle
  ending(): Promise<void>;                               // credits over the dawn planet
  clear(): void;                                         // drop captions/prompts/panels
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
}
export interface Audio {
  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock(): Promise<void>;
  volumes(music: number, sound: number): void;
  scene(s: 'title' | 'chapter' | 'between' | 'ending', def?: LevelDef): void;
  frame(f: AudioFrame): void;
  event(e: GameEvent, w: World, focus: V3): void;
  ui(kind: UiSound): void;
  pause(on: boolean): void;        // duck & filter while a menu is open; full silence when the tab hides
}
