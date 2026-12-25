// The same instruction for a finger, a mouse, a keyboard and a gamepad.
//
// Authors write prompts for a finger ("Tap a lamp", "Drag the moon", "Pinch", "with two fingers", "Slide"). Everybody else gets a translation that is true for
// what they hold. Where a rule would sound wrong, spell the versions out in braces, in the order touch | mouse | keys | pad; keys and pad may be left off:
//   '{Tap the ice|Click the ice|Tab to the ice and press Enter|Pick the ice with the bumpers and press A}. It holds.'
import type { Host } from '../game/api.ts';

export type Device = Host['device'];
export type Gesture = 'drag' | 'tap' | 'near' | 'turn' | 'zoom' | 'who';
const ORDER: Device[] = ['touch', 'mouse', 'keys', 'pad'];

/** What the hand is being asked to do, read from the author's words before they are translated. */
export function gestureOf(text: string, dev?: Device): Gesture | null {
  if (/^\{drag the world\b/i.test(text) && (dev === 'mouse' || dev === 'touch')) return 'drag'; // (two fingers or the right button do it as well, but one is what the words say)
  const t = text.replace(/[{}|]/g, ' ').toLowerCase();
  if (/\b(two fingers|turn the (world|view)|look round|right-drag)\b/.test(t)) return 'turn';
  if (/\b(pinch|scroll|zoom)\b/.test(t)) return 'zoom';
  if (/\blet go\b|\bscale\b|\bslide\b|\bmoon (closer|nearer|further|far away)\b|\bcome(s)? (closer|nearer)\b/.test(t)) return 'near';
  if (/\b(her|his) name\b|\bnames\b/.test(t)) return 'who';
  if (/\b(tap|click)\b|\bsend (her|him|ebba|flora)\b/.test(t)) return 'tap';
  if (/\b(drag|moon|shadow)\b/.test(t)) return 'drag';
  return null;
}

type Rule = [RegExp, string];
/** The thing tapped: up to the next stop, or the "and" / "to" that says what comes of it. */
const IT = '([^.,;:]+?)', END = '(?=[.,;:]|$| and | to )';
const verbs = (go: string, press: string, moon: string, it: string): Rule[] => [
  [/\bTap ([A-Z]\w+), or her name, to call her instead\b/g, go === 'Tab to' ? 'The number keys choose Ebba or $1' : 'Press Y to call $1 instead'],
  [/ or a shore\b/g, ''], // only things with a name can be picked without a pointer
  [new RegExp(`, and tap ${IT}(?=[.,;:]|$)`, 'g'), `. Then ${go.toLowerCase().replace('tab', 'Tab')} $1${press.replace(',', ' and')}`],
  [new RegExp(`\\b(Tap|tap) ${IT} and (?=she|he|it|they)`, 'g'), `${go} $2${press}, and `],
  [new RegExp(`\\b(Tap|tap) ${IT}${END}`, 'g'), `${go} $2${press.replace(',', ' and')}`],
  [/\bDrag the moon to move the sea\b/g, `${moon[0].toUpperCase() + moon.slice(1)} move${moon.endsWith('s') ? '' : 's'} the moon, and the moon moves the sea`],
  [/\bDrag anywhere to move the moon\b/g, `Move the moon with ${moon}`], [/\bDrag to bring it round\b/g, `Bring it round with ${moon}`], [/\bDrag the moon\b/g, `Move the moon with ${moon}`], [/\bdrag the moon\b/g, `move the moon with ${moon}`],
  [/\bWhile you drag\b/g, 'While you move it'], [/\bDrag\b/g, 'Move it'], [/\bdrag\b/g, 'move'], [/\bScale on the right\b/gi, it],
];
const RULES: Record<Device, Rule[]> = {
  touch: [],
  mouse: [[/\bTurn (the \w+|it) with two fingers\b/g, 'Hold the right button and drag to turn $1'], [/\bTap\b/g, 'Click'], [/\btap\b/g, 'click'], [/\bPinch\b/g, 'Scroll'], [/\bpinch\b/g, 'scroll'], [/\bwith two fingers\b/g, 'with the right button'], [/\btwo fingers\b/g, 'the right button']],
  keys: [
    [/\bSlide the moon further away, or closer\b/g, 'Hold Z to send the moon away, X to bring it closer'], [/\b(Use|With) the scale on the right to send the moon away, or bring it closer\b/g, 'Hold Z to send the moon away, X to bring it closer'],
    [/^(Let go\b.*?)\.?$/g, '$1. Hold Z.'], ...verbs('Tab to', ', press Enter', 'the arrow keys', 'scale on the right'),
    [/\bPinch to see more\b/g, 'Press the minus key to see more'], [/\bPinch\b/g, 'Press minus or equals'], [/\bwith two fingers\b/g, 'with Q and E'], [/\btwo fingers\b/g, 'Q and E'],
  ],
  pad: [
    [/\bSlide the moon further away, or closer\b/g, 'The left trigger sends the moon away, the right one brings it closer'], [/\b(Use|With) the scale on the right to send the moon away, or bring it closer\b/g, 'The left trigger sends the moon away, the right one brings it closer'],
    [/^(Let go\b.*?)\.?$/g, '$1. Hold the left trigger.'], ...verbs('Pick', ' with the bumpers, press A', 'the left stick', 'scale on the right'),
    [/\bPinch to see more\b/g, 'Press down on the d-pad to see more'], [/\bPinch\b/g, 'Press up or down on the d-pad'], [/\bwith two fingers\b/g, 'with the right stick'], [/\btwo fingers\b/g, 'the right stick'],
  ],
};
/** Word a prompt for what the player is holding. */
export function forDevice(text: string, dev: Device): string {
  let t = text.replace(/\{([^{}]*)\}/g, (_, s: string) => { const v = s.split('|'); return v[ORDER.indexOf(dev)] ?? v[1] ?? v[0]; });
  t = t.replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap').replace(/\bScroll\b/g, 'Pinch').replace(/\bscroll\b/g, 'pinch').replace(/\bRight-drag to turn (the \w+)/g, 'Turn $1 with two fingers'); // whichever hand the author had in mind
  for (const [a, b] of RULES[dev]) t = t.replace(a, b);
  return t;
}
