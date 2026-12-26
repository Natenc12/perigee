// The contract between level authors, the simulation, and everything that draws, sounds or explains it.
import type { V3 } from '../core/math.ts';
import type { Terrain } from './terrain.ts';
import type { World } from './world.ts';

export type Age = 'child' | 'youth' | 'woman' | 'elder' | 'old';
export type PaletteId = 'prussian' | 'farside' | 'kelp' | 'dusk' | 'locks' | 'wreck' | 'whale' | 'garden' | 'ice' | 'noon' | 'maple' | 'storm' | 'dawn';

export interface LampDef { id: string; at: V3; /** what to call it when it is pointed at; without one it is counted ("Third lamp") */ name?: string; kind?: 'post' | 'stone' | 'shrine' | 'light'; lit?: boolean; /** flame height above ground; water above it douses the lamp */ h?: number; /** kept for the end: nobody lights it until every other lamp is lit (fires `event:saving`) */ last?: boolean; /** it takes two: whoever is there first waits beside it until the other has come (fires `event:company`), and then they light it together */ both?: boolean; /** …but not at once: so many seconds they stand before it in the dark and cannot agree (fires `event:both` when that begins) */ argue?: number; /** the open sea comes to it: its flame begins to gutter as soon as the moon is taken where the sea will drown it */ low?: boolean; /** whoever has lit it goes up there and stands: where it is lit from is no place to stay */ rest?: V3 }
export interface WalkerDef { id: 'ebba' | 'flora'; at: V3; age: Age; speed?: number; /** carries fire at the start (default true for ebba) */ flame?: boolean }
export interface BoatDef { id: string; at: V3; /** as in LampDef */ name?: string; heading?: V3 }
/** Moored pontoon: rides the water between its keel resting height and `max`; a dry step at whatever height the sea holds it. */
export interface RaftDef { id: string; at: V3; /** as in LampDef */ name?: string; /** degrees */ r: number; max?: number; /** elongated pontoon toward this point */ to?: V3 }
/** Moon-blossom bridge: a span that unfolds only while the moon stands within `angle`° of it (default 50). */
export interface BloomDef { id: string; from: V3; to: V3; w?: number; angle?: number; h?: number }
/** Gate she can crank. Cells along from→to are bed-raised to `closed` when shut, `openH` when open. */
export interface SluiceDef { id: string; at: V3; /** as in LampDef */ name?: string; from: V3; to: V3; closed: number; openH: number; w?: number; open?: boolean; /** whoever turns it stays beside it till she is sent somewhere, and does not go on to the lamp she had in mind before */ stay?: boolean; /** nobody opens it while this is so (the sea stands against it): she waits beside the wheel (fires `event:held`) */ hold?: (w: World) => boolean; /** while this is so for somebody who waits, this wheel has to be turned before anything the moon can do is of use to her (World.first) */ first?: (w: World, x: World['walkers'][number]) => boolean; /** what its door is the way into: whoever is sent there stands before it while it is shut, and does not set off round the world to come in at the back */ court?: { at: V3; r: number } }
export interface WhaleDef { id: string; at: V3; /** as in LampDef */ name?: string; heading?: V3 }
export interface PropDef { kind: string; at: V3; /** degrees clockwise from north, or a point to face */ rot?: number | V3; s?: number; /** blocked radius in degrees */ solid?: number; /** variant seed */ v?: number; /** extra lift above ground */ up?: number }

export interface Closing { at?: V3 | string; zoom?: number; tilt?: number; yaw?: number; /** `yaw` is counted from where the moon stands for her, and not from the north: 0 = the eye is behind her and the moon before them both, 180 = it looks from the moon's side, into her face. In the last picture it also means that the moon has to be seen: she comes up over the edge for it (World.rise) */ moon?: boolean }
export interface Beat {
  /** 'start' | 'time:12' | 'lamp:id' | 'lamps:3' | 'douse:id' (that one went out) | 'event:relit' (one that had gone out burns again) | 'near:id' (walker reaches entity) | 'at:lat,lon,deg' | 'event:type' | 'idle:20' | 'complete' | 'call:id' (somebody is sent to it) | 'sluice:id'. Several joined with | mean: whichever comes first. */
  on: string;
  /** Dropped, unspoken, if any of these (joined with |) has already happened when its moment comes. */
  unless?: string;
  /** …and only while this is so: `time`, `idle` and `at` wait for it; any beat is dropped if it is not so when it comes to be spoken. */
  when?: (w: World) => boolean;
  /** May come round again, at most once in this many seconds. Without it a beat is spoken once. */
  every?: number;
  /** The moon's narration. An array is spoken line by line. */
  say?: string | string[];
  /** For so many seconds from its first word on, the dashed ring of low water on the globe is what this line speaks of, and what the eye must find (`World.ring`): drawn though nobody drags the moon, and more strongly than while somebody does. */
  ring?: number;
  /** A short control prompt (UI voice, not the moon's). `until` clears it: 'moved' | 'called' | 'lamp' | 'boarded' | 'near' | 'seconds:6'; several joined with | */
  hint?: string; until?: string; /** what the prompt means, if the words alone do not tell it from its neighbours: the ring of the help lies round it as long as the prompt stands */ mark?: V3;
  /** Look at something for a moment. `tilt`: as in `camera`, 0 = from straight above, 60 = low over the horizon; without it the shell chooses. What is given by its id shines meanwhile. */
  look?: { at: string | V3; zoom?: number; secs?: number; tilt?: number };
  after?: number;
  /** Several beats with the same name here say the same thing: only the first of them whose moment comes is spoken. */
  once?: string;
  /** She sets out for this of her own accord, if she is standing about. */
  go?: string;
}
export type BotStep =
  /** Send the moon to a direction and wait until it arrives (plus `settle` seconds). */
  | { moon: V3; settle?: number; speed?: number }
  | { near: number; settle?: number }
  /** Call a walker to an entity id or point; `wait` seconds max until she arrives/does it (default 0: do not wait). */
  | { call: string | V3; who?: string; wait?: number }
  /** Wait for a condition, failing after `max` seconds. */
  | { until: string; max: number }
  | { wait: number };

export interface LevelDef {
  id: string; n: number; title: string; /** e.g. "Ebba, seven" */ year: string; palette: PaletteId; seed: number;
  terrain: (t: Terrain) => void;
  floor?: { h?: number; amp?: number; freq?: number };
  /** mean sea level (default 0) and tidal amplitude at normal distance (default 0.9) */
  sea?: number; tide?: number;
  moon: { at: V3; /** near/far slider unlocked, 0 = far, 0.5 = ordinary, 1 = perigee */ range?: [number, number]; near?: number; speed?: number };
  sun?: { at: V3; amp?: number; scorch?: boolean; /** deg/s about +Y */ drift?: number; shade?: { at: V3; r: number }[] };
  ice?: { angle?: number; time?: number; thaw?: number }; /** nobody steps down onto a low road before the moon has been at rest for so many seconds (what falls dry while she passes is under water again behind her), nor before it is dry as far as the next high ground */ patient?: number;
  hearth?: V3; walkers: WalkerDef[]; lamps: LampDef[];
  boats?: BoatDef[]; rafts?: RaftDef[]; blooms?: BloomDef[]; sluices?: SluiceDef[]; whales?: WhaleDef[];
  pools?: { at: V3; r: number; level: number }[];
  props?: PropDef[];
  /** After every lamp is lit, walkers must also reach this point (default: chapter completes at once). */
  finish?: { at: V3; r?: number; who?: string };
  /** Chapter 13 only: places where lamps wake as the sea goes down, and Flora's walk home along the bared road */
  lamps2?: V3[]; flora?: { from: V3; to: V3 };
  beats: Beat[];
  /** Opening shot. zoom 0 = whole globe … 1 = close; yaw degrees around the focus */
  camera?: { at?: V3; zoom?: number; tilt?: number; yaw?: number; /** how far the picture leans from her toward where she is sent: 1 as usual, 0 not at all */ lead?: number };
  /** Where they go of their own accord once the chapter is complete, before the last lines: e.g. to a bench, to sit and face the water. Of several places for one of them, the first she has a dry way to. */
  after?: { who?: string; to: V3; /** by way of this place, if she can get there */ via?: V3; sit?: boolean; face?: V3; /** only if she is no more than so many degrees from there */ within?: number; /** no hurry any more: units a second, instead of her usual walk */ pace?: number; /** somebody who was not in the chapter comes in here, on her own feet and nobody's to send (she needs no `who`) */ join?: WalkerDef }[];
  /** The closing picture held under the last lines and beside the end plate. Default: low and close on her. */
  closing?: Closing & { /** another picture before it, for so many seconds after the last lamp */ first?: Closing & { secs: number }; /** the last line and this picture have so many seconds more to themselves before the plate comes */ hold?: number };
  /** A scripted solution. The test suite plays it; the hint system reads it. */
  solution: BotStep[];
}

export type GameEvent =
  | { type: 'light' | 'douse'; id: string; at: V3 }
  | { type: 'lantern-out' | 'lantern-lit' | 'swim' | 'ashore' | 'flee' | 'wait' | 'arrive'; who: string; at: V3 }
  | { type: 'step'; who: string; at: V3; ground: 'sand' | 'grass' | 'stone' | 'wet' | 'wood' | 'snow' | 'ice' }
  | { type: 'call'; who: string; at: V3; target?: string; ok: boolean }
  | { type: 'board' | 'alight'; who: string; id: string; at: V3 }
  | { type: 'float' | 'ground' | 'strand' | 'freed' | 'breach' | 'bloom' | 'wilt' | 'sluice'; id: string; at: V3; open?: boolean }
  | { type: 'freeze' | 'thaw'; at: V3; n: number }
  | { type: 'scorch'; who: string; at: V3 }
  /** She will not do it: that lamp is kept for the end. */ | { type: 'refuse'; who: string; at: V3; target?: string }
  /** Asked to go by sea, but the boat she would use lies dry. */ | { type: 'aground'; who: string; id: string; at: V3 }
  | { type: 'sit'; who: string; at: V3 }
  | { type: 'say'; lines: string[] } | { type: 'hint'; text: string; until?: string; mark?: V3 } | { type: 'look'; at: V3; zoom?: number; secs?: number; /** degrees away from straight above */ tilt?: number; /** who or what it is, if it has a name */ id?: string }
  | { type: 'complete' };
