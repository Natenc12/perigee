// The interface. DOM over a canvas the shell owns: nothing here takes a pointer event unless it lands on a control.
//
// Keys: while a panel is open every key it understands is consumed on `window` in the capture phase (preventDefault + stopImmediatePropagation), so real
// keys and the shell's synthetic gamepad keys behave alike: arrows move, Enter/Space choose, Escape goes back. `busy()` stays true for ~140 ms after
// a panel closes, so the key that closed it is not also a move in the game. In play the interface leaves the keyboard alone unless Tab has put the focus on a control.
import type { LevelDef } from '../sim/types.ts';
import type { Host, HudState, Ui } from '../game/api.ts';
import { Almanac, ageAt } from './almanac.ts';
import { Clock, Nav, cap, esc, h, typo, words, yearLine, type Ctx, type Panel } from './core.ts';
import { Ending } from './ending.ts';
import { SEAL, figure, moon, phaseOf } from './glyphs.ts';
import { Hud } from './hud.ts';
import { Plates } from './plate.ts';
import { paperTile, trim } from './print.ts';
import { SettingsPanel } from './settings.ts';
import { css } from './style.ts';
import { Voice } from './voice.ts';
import { Wordmark } from './wordmark.ts';

const markOn = (box: HTMLElement, mark: HTMLElement) => (e: HTMLElement) => { box.querySelectorAll('.now').forEach((x) => x.classList.remove('now')); e.classList.add('now'); mark.style.transform = `translateY(${(e.offsetTop + e.offsetHeight / 2 - mark.offsetHeight * 0.54).toFixed(1)}px)`; };
/** A plain sentence about how long it took. There is no score; it is only an observation. */
function took(secs: number, swims: number, douses: number): string {
  const m = Math.round(secs / 60), t = secs < 50 ? 'Less than a minute.' : m <= 1 ? 'About a minute.' : m < 55 ? `About ${words(m)} minutes.` : m < 75 ? 'About an hour.' : 'Most of a night.';
  const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${words(n)} times`); return t + (swims > 0 && swims < 20 ? ` She got wet ${times(swims)}.` : douses > 0 && douses < 20 ? ` ${cap(words(douses))} ${douses === 1 ? 'lamp' : 'lamps'} had to be lit again.` : '');
}

export function createUi(): Ui {
  let c: Ctx, host: Host, root: HTMLElement, voice: Voice, hud: Hud, plates: Plates, almanac: Almanac, settings: SettingsPanel, ending: Ending, word: Wordmark, finger = false, def: LevelDef | null = null, free = false;
  const clock = new Clock(), nav = new Nav(() => host), still = matchMedia('(prefers-reduced-motion: reduce)');
  let title: Panel, titleMenu: HTMLElement, titleMark: HTMLElement, pauseP: Panel, pauseMenu: HTMLElement, pauseMark: HTMLElement, doneP: Panel, wordOn = false;

  const look = () => { root.dataset.text = host.settings.text; root.classList.toggle('calm', host.settings.motion === 'calm' || still.matches); requestAnimationFrame(() => { layWord(); const p = nav.top; if (p?.cur) p.mark?.(p.cur); }); };
  const held = () => { const on = nav.stack.length > 0 && !ending.running && nav.top !== doneP; root.classList.toggle('done-open', nav.top === doneP); clock.held = on; root.classList.toggle('held', on); root.classList.toggle('menu-open', on); };
  const open = (p: Panel, quiet = false) => { if (!quiet) host.sound('open'); nav.open(p); held(); }, close = (p?: Panel) => { nav.close(p); held(); };
  const button = (label: string, act: () => void, cls = '', snd: 'press' | 'back' | null = 'press') => { const b = h('button', cls, `<span>${label}</span>`, { 'data-f': '' }); b.onclick = () => { if (snd) host.sound(snd); act(); }; return b; };
  const layWord = () => { if (!wordOn) return; const e = title.el.querySelector<HTMLElement>('.entry')!, w = e.clientWidth, left = e.getBoundingClientRect().left; word.layout(w, left, Math.max(30, Math.min(innerWidth - left - w, w * 0.34))); };
  const openSettings = () => { settings.age(ageAt(def ? def.n - 1 : host.progress.last)); open(settings); };
  const openChapters = (at: number, wander = false) => { almanac.fill(Math.min(at, host.progress.unlocked), wander); almanac.settle(); open(almanac); };
  const leavePanels = () => { nav.clear(); clock.held = false; root.classList.remove('held', 'menu-open', 'done-open'); if (wordOn) { wordOn = false; window.setTimeout(() => { if (!wordOn) word.stop(); }, 700); } };

  function fillTitle() {
    const p = host.progress, L = host.levels, any = p.unlocked > 0 || Object.keys(p.done).length > 0, last = Math.min(Math.max(0, p.last | 0), L.length - 1), at = !p.finished && p.done[L[last]?.id] && last < p.unlocked ? last + 1 : last; titleMenu.replaceChildren(titleMark); titleMark.innerHTML = figure(ageAt(any ? at : 0)); // when the story is over `last` is 0 again, and she is seven
    if (p.finished) titleMenu.append(button('Wander', () => openChapters(at, true), '', null), button('Begin again', () => host.begin(0))); else if (any) titleMenu.append(button(`Continue<i>${esc(typo(L[at].title))}</i>`, () => host.begin(at))); else titleMenu.append(button('Begin', () => host.begin(0)));
    if (!p.finished) titleMenu.append(button('Chapters', () => openChapters(at), 'minor', null)); titleMenu.append(button('Settings', openSettings, 'minor', null)); word.aloof = p.finished ? 210 : 0;
  }
  const ui: Ui = {
    mount(r, hst) {
      host = hst; root = h('div', 'pg'); const st = document.createElement('style'); st.textContent = css(); document.head.append(st); r.append(root); finger = matchMedia('(pointer:coarse)').matches; root.tabIndex = -1; root.style.outline = 'none';
      c = { root, host, clock, nav, calm: () => host.settings.motion === 'calm' || still.matches, touch: () => finger }; nav.wire(root);
      hud = new Hud(c); voice = new Voice(c);
      // title
      word = new Wordmark(clock, c.calm, { touchable: true }); const el = h('section', 'screen title night', '<div class="wash"></div>', { 'aria-label': 'Perigee' }), entry = h('div', 'entry'), h1 = h('h1', '', '<span class="vh">Perigee</span>'); h1.append(word.el); titleMenu = h('nav', 'menu', '', { 'aria-label': 'Title' }); titleMark = h('span', 'mark');
      entry.append(h1, h('p', 'def', '<i>n.</i> the point at which the Moon comes closest to the Earth.'), titleMenu); el.append(entry); title = { el, first: () => titleMenu.querySelector('button'), mark: (e) => { if (titleMenu.contains(e)) markOn(titleMenu, titleMark)(e); } };
      // pause
      const pe = h('section', 'screen modal pause night', '<div class="wash"></div>', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Paused' }), body = h('div', 'body', '<h2 class="ti cn"></h2><p class="yr"></p>'); pauseMenu = h('nav', 'menu', '', { 'aria-label': 'Paused' }); pauseMark = h('span', 'mark'); body.append(pauseMenu); pe.append(body);
      pauseP = { el: pe, first: () => pauseMenu.querySelector('button'), back: () => host.resume(), mark: (e) => markOn(pauseMenu, pauseMark)(e) };
      // end plate
      const de = h('section', 'screen done night', '<div class="wash"></div><div class="slip"><div class="leaf"></div></div>', { role: 'dialog', 'aria-label': 'Chapter finished' }); { const l = de.querySelector<HTMLElement>('.leaf')!; l.style.backgroundImage = paperTile(); trim(l, 31, 1.3); } doneP = { el: de, first: () => de.querySelector('.big'), mark: (e) => { de.querySelectorAll('.now').forEach((x) => x.classList.remove('now')); e.classList.add('now'); } };
      almanac = new Almanac(c, () => close(almanac), () => window.setTimeout(leavePanels, 160)); settings = new SettingsPanel(c, () => { if (nav.stack.includes(title)) { fillTitle(); title.cur = titleMenu.querySelector<HTMLElement>('button:last-of-type'); } close(settings); }, look); ending = new Ending(c);
      plates = new Plates(c); root.append(el, pe, de, almanac.el, settings.el, ending.el, plates.front); for (const s of root.querySelectorAll<HTMLElement>('.screen')) s.inert = true; hud.show(false);

      const input = (e: PointerEvent) => { const f = e.pointerType !== 'mouse'; if (f !== finger) { finger = f; voice.retune(); } }; addEventListener('pointerdown', input, { capture: true, passive: true });
      addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; let used = false;
        if (plates.active) { if (!/^(Shift|Tab|F\d+)$/.test(e.key)) { plates.skip(); used = true; } } else if (nav.top) used = nav.key(e); else used = hud.key(e.key === ' ' ? 'Enter' : e.key);
        if (used) { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true });
      addEventListener('keyup', (e) => { if (e.key === ' ' && (nav.top || plates.active) && root.contains(document.activeElement)) e.preventDefault(); }, { capture: true }); // Firefox clicks on keyup
      addEventListener('resize', () => { layWord(); const p = nav.top; if (p?.cur) p.mark?.(p.cur); }); still.addEventListener('change', look); for (const f of ['1em Fell', 'italic 1em Fell', '1em "Fell Canon"']) void document.fonts?.load(f).then(look, () => {}); look();
    },
    loading(k) { if (k !== null && !plates.active && nav.stack.length) leavePanels(); plates.load(k); },
    title() {
      plates.abort(); const from = plates.moonAt(), again = nav.stack.length > 0; ending.stop(); leavePanels(); voice.clear(); hud.show(false); def = null; free = false; delete root.dataset.tone; fillTitle(); title.el.classList.toggle('again', again); title.cur = null; nav.open(title); held(); wordOn = true; layWord();
      word.arrive(from); void plates.drop(!!from);
    },
    async card(d) { def = d; free = false; voice.clear(); hud.show(false); const p = plates.card(d, host.levels.length || 13); window.setTimeout(() => { if (def === d) leavePanels(); }, c.calm() ? 200 : 420); host.sound('page'); await p; if (def === d) root.dataset.tone = d.palette === 'dawn' ? 'day' : 'night'; },
    play() { leavePanels(); hud.show(true); void plates.drop(); },
    hud(s: HudState) { if (s.free !== free) free = s.free; hud.update(s); },
    say(lines, opt) { return voice.say(lines, opt); },
    hint(t) { voice.hint(t); },
    pause(on) {
      if (!on) { if (nav.stack.includes(pauseP)) { while (nav.stack.length) nav.close(); held(); } return; } if (nav.stack.includes(pauseP)) return;
      const d = def, i = d ? d.n - 1 : 0; pauseP.el.querySelector('.ti')!.textContent = d ? typo(d.title) : 'Paused'; pauseP.el.querySelector('.yr')!.textContent = free ? 'Wandering' : d ? yearLine(d.year) : ''; pauseMark.innerHTML = figure(ageAt(i));
      pauseMenu.replaceChildren(pauseMark, button('Resume', () => host.resume(), '', 'back'), button(free ? 'Start over' : 'Restart chapter', () => host.restart(), 'minor'), button('Settings', openSettings, 'minor', null), button('Leave to title', () => host.toTitle(), 'minor')); pauseP.cur = null; nav.open(pauseP); held();
    },
    complete(d, isLast) {
      const i = d.n - 1, r = host.progress.done[d.id], leaf = doneP.el.querySelector<HTMLElement>('.leaf')!, nx = host.levels[i + 1], menu = h('nav', 'menu', '', { 'aria-label': 'What next' }); voice.hint(null);
      leaf.innerHTML = `${SEAL}${moon(phaseOf(i, host.levels.length || 13))}<h2 class="ti cn">${esc(typo(d.title))}</h2><p class="yr">${esc(yearLine(d.year))}</p>${r ? `<p class="nt">${took(r.secs, r.swims, r.douses)}</p>` : ''}`;
      menu.append(button(isLast || !nx ? 'Go on' : `Next: <i>${esc(typo(nx.title))}</i>`, () => host.next(), 'big'), button('Once more', () => host.restart()), button('Leave to title', () => host.toTitle())); leaf.append(menu); doneP.cur = null; hud.show(false); nav.open(doneP); held(); window.setTimeout(() => { if (nav.top === doneP) host.sound('press'); }, 1080);
    },
    async ending() { voice.clear(); hud.show(false); leavePanels(); const p = ending.play(); held(); await p; held(); },
    clear() { voice.clear(); if (!nav.stack.includes(title)) leavePanels(); },
    busy: () => nav.busy || plates.active,
  };
  return ui;
}
