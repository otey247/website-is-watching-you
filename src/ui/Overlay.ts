import type { Settings } from '../persistence/Persistence';
import { isLocalEndpoint } from '../narrative/llm';

export interface OverlayCallbacks {
  onEnter(): void;
  onResume(): void;
  onMenuOpen(): void;
  onMenuClose(): void;
  onSave(): void;
  onRestart(): void;
  onReset(): void;
  onExit(): void;
  /** From the "left the room" screen: continue the saved session (true) or start a new one (false). */
  onReturn(resumeSaved: boolean): void;
  onSettings(s: Settings): void;
}

/** True on phones and tablets, where controls are described as touch gestures. */
const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

const CHEVRON = '<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const PRIVACY_HTML = `
  <h2 id="panel-title">Privacy</h2>
  <p class="lede">This is a work of fiction that happens entirely inside this browser tab.</p>
  <h3>What the room observes</h3>
  <ul>
    <li>Only what you do inside the 3D room: which objects you click, inspect or move, where the in-room camera points, and where the pointer is over the room.</li>
    <li>These events stay in this tab's memory. Closing the tab or deleting saved data discards them.</li>
  </ul>
  <h3>What it never touches</h3>
  <ul>
    <li>No webcam, microphone, location, contacts or files. The site never asks for those permissions.</li>
    <li>No browsing history, other tabs, cookies, fingerprinting or analytics. Nothing is sent to a server.</li>
    <li>The computer inside the room is part of the story. It cannot see your real computer.</li>
  </ul>
  <h3>Saving</h3>
  <p>A session is stored only when you choose <strong>Save and leave</strong>, and only in this browser's local storage. Settings are also kept there. <strong>Delete saved data</strong> in the pause menu removes both.</p>
  <h3>Local language model</h3>
  <p>Off by default. When it is on, a short summary of in-room events (for example "opened the drawer, 3 minutes ago") goes to a model server on <em>your own computer</em> (localhost) to vary the wording of messages. Other addresses are refused. Every line is checked against what actually happened before it is shown.</p>
`;

const CONTROLS: { action: string; pointer: string; touch: string }[] = [
  { action: 'Look around', pointer: 'Drag on empty space, or use the arrow keys', touch: 'Swipe on empty space' },
  { action: 'Use or inspect', pointer: 'Click it. Enter or Space uses what is in the centre of the view', touch: 'Tap it' },
  { action: 'Move the chair', pointer: 'Drag it', touch: 'Drag it' },
  { action: 'Hold an object', pointer: 'Click a book, the cup or the figurine. Drag to turn it. Click a shelf slot to put it down', touch: 'Tap it, drag to turn it, tap a shelf slot to put it down' },
  { action: 'Zoom', pointer: 'Mouse wheel', touch: 'Pinch' },
  { action: 'Stop inspecting', pointer: 'Click elsewhere or press Esc', touch: 'Tap elsewhere' },
  { action: 'Pause', pointer: 'Esc, or the pause button at the top right', touch: 'The pause button at the top right' },
];

function controlsHtml(): string {
  const rows = CONTROLS.map((c) => `<div class="kv"><dt>${c.action}</dt><dd>${coarse ? c.touch : c.pointer}</dd></div>`).join('');
  return `<h2 id="panel-title">Controls</h2><dl class="kv-list">${rows}</dl>`;
}

/** DOM chrome: entry, hint, menu, settings, privacy, controls, endings. Neutral, high-contrast, solid controls. */
export class Overlay {
  readonly root: HTMLElement;
  private gate: HTMLElement;
  private hint: HTMLElement;
  private fade: HTMLElement;
  private scrim: HTMLElement;
  private panel: HTMLElement;
  private end: HTMLElement;
  private left: HTMLElement;
  private menuBtn: HTMLButtonElement;
  private live: HTMLElement;
  private loading: HTMLElement;
  menuOpen = false;
  private settings: Settings;
  private lastFocus: HTMLElement | null = null;

  constructor(
    parent: HTMLElement,
    private readonly cb: OverlayCallbacks,
    settings: Settings,
    private readonly opts: { hasSave: boolean; canSave: boolean },
  ) {
    this.settings = { ...settings };
    this.root = el('div', 'overlay');
    parent.appendChild(this.root);

    const controlsLine = coarse
      ? 'Swipe to look around. Tap things to use them. The pause button is at the top right.'
      : 'Drag to look around. Click things to use them. Esc pauses.';

    this.gate = el('section', 'gate');
    this.gate.setAttribute('aria-labelledby', 'gate-title');
    this.gate.innerHTML = `
      <div class="gate-inner">
        <h1 class="wordmark" id="gate-title">The Website<br/>Is Watching You</h1>
        <p class="gate-lede">A quiet room that learns how you explore it, and changes the things you are not looking at.</p>
        <dl class="facts">
          <div><dt>Content</dt><dd>Psychological horror with sudden sounds and light changes. You can turn those off in Settings.</dd></div>
          <div><dt>Sound</dt><dd>Best with headphones.</dd></div>
          <div><dt>Controls</dt><dd>${controlsLine}</dd></div>
          <div><dt>Privacy</dt><dd>Runs in this tab. No camera, microphone or network requests.</dd></div>
        </dl>
        <div class="row">
          <button class="btn primary" data-act="enter">Enter the room</button>
          ${opts.hasSave ? '<button class="btn" data-act="resume">Resume saved session</button>' : ''}
        </div>
        <div class="row links">
          <button class="btn text" data-act="settings">Settings</button>
          <button class="btn text" data-act="controls">Controls</button>
          <button class="btn text" data-act="privacy">Privacy</button>
        </div>
        <p class="loading" role="status"></p>
      </div>`;
    this.loading = this.gate.querySelector('.loading')!;
    this.root.appendChild(this.gate);

    this.hint = el('div', 'hint');
    this.hint.textContent = 'Take a look around.';
    this.hint.setAttribute('role', 'status');
    this.root.appendChild(this.hint);

    this.menuBtn = document.createElement('button');
    this.menuBtn.className = 'menu-btn';
    this.menuBtn.setAttribute('aria-label', 'Pause menu');
    this.menuBtn.innerHTML = '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><rect x="3.5" y="2.5" width="3.5" height="13" rx="1"/><rect x="11" y="2.5" width="3.5" height="13" rx="1"/></svg>';
    this.menuBtn.style.display = 'none';
    this.menuBtn.addEventListener('click', () => (this.menuOpen ? this.closeMenu() : this.openMenu()));
    this.root.appendChild(this.menuBtn);

    this.fade = el('div', 'fade');
    this.root.appendChild(this.fade);

    this.scrim = el('div', 'scrim');
    this.scrim.setAttribute('role', 'dialog');
    this.scrim.setAttribute('aria-modal', 'true');
    this.scrim.setAttribute('aria-labelledby', 'panel-title');
    this.panel = el('div', 'panel');
    this.scrim.appendChild(this.panel);
    this.root.appendChild(this.scrim);

    this.end = el('section', 'end');
    this.end.setAttribute('aria-live', 'polite');
    this.root.appendChild(this.end);

    this.left = el('section', 'left-screen');
    this.left.setAttribute('aria-labelledby', 'left-title');
    this.root.appendChild(this.left);

    this.live = el('div', 'sr-only');
    this.live.setAttribute('aria-live', 'polite');
    this.root.appendChild(this.live);

    this.root.addEventListener('click', (e) => this.onClick(e));
    this.scrim.addEventListener('keydown', (e) => this.onPanelKey(e));
  }

  private onClick(e: MouseEvent): void {
    const t = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!t) return;
    const act = t.dataset.act;
    switch (act) {
      case 'enter':
        this.cb.onEnter();
        break;
      case 'resume':
        this.cb.onResume();
        break;
      case 'privacy':
        this.showPanel(PRIVACY_HTML + this.backButton(), true);
        break;
      case 'controls':
        this.showPanel(controlsHtml() + this.backButton(), true);
        break;
      case 'settings':
        this.showSettings();
        break;
      case 'close':
        this.closeMenu();
        break;
      case 'menu':
        this.renderMenu();
        break;
      case 'save':
        this.cb.onSave();
        break;
      case 'restart':
        this.confirm({
          title: 'Start a new session?',
          body: 'This session ends and the room resets. Anything you have not saved is lost.',
          action: 'Restart',
          act: 'restart-confirmed',
        });
        break;
      case 'restart-confirmed':
        this.closeMenu();
        this.cb.onRestart();
        break;
      case 'reset':
        this.confirm({
          title: 'Delete saved data?',
          body: 'This removes your saved session and your settings from this browser, then starts a new session. You can\u2019t undo this.',
          action: 'Delete and restart',
          act: 'reset-confirmed',
        });
        break;
      case 'reset-confirmed':
        this.closeMenu();
        this.cb.onReset();
        break;
      case 'exit':
        this.closeMenu();
        this.cb.onExit();
        break;
      case 'return-saved':
        this.left.classList.remove('open');
        this.cb.onReturn(true);
        break;
      case 'return-new':
        this.left.classList.remove('open');
        this.cb.onReturn(false);
        break;
    }
  }

  private backButton(): string {
    return this.menuOpen
      ? '<div class="back"><button class="btn" data-act="menu">Back</button></div>'
      : '<div class="back"><button class="btn" data-act="close">Close</button></div>';
  }

  /** Status under the Enter button while the room is being built. */
  setLoading(text: string): void {
    this.loading.textContent = text;
  }

  /** Move keyboard focus to the Enter button, unless the player has already focused something. */
  focusEnter(): void {
    const active = document.activeElement;
    if (active && active !== document.body) return;
    this.gate.querySelector<HTMLButtonElement>('[data-act="enter"]')?.focus();
  }

  hideGate(): void {
    this.gate.classList.add('hidden');
    this.gate.inert = true;
    this.gate.setAttribute('aria-hidden', 'true');
    this.menuBtn.style.display = '';
  }

  showGate(): void {
    this.gate.classList.remove('hidden');
    this.gate.inert = false;
    this.gate.removeAttribute('aria-hidden');
    this.menuBtn.style.display = 'none';
  }

  showHint(text = 'Take a look around.'): void {
    this.hint.textContent = text;
    this.hint.classList.add('show');
  }

  hideHint(): void {
    this.hint.classList.remove('show');
  }

  get hintVisible(): boolean {
    return this.hint.classList.contains('show');
  }

  setFade(on: boolean, ms = 1600): void {
    this.fade.style.transitionDuration = `${ms}ms`;
    this.fade.classList.toggle('on', on);
  }

  announce(text: string): void {
    this.live.textContent = text;
  }

  openMenu(): void {
    if (this.menuOpen) return;
    this.menuOpen = true;
    this.lastFocus = document.activeElement as HTMLElement;
    this.renderMenu();
    this.cb.onMenuOpen();
  }

  private renderMenu(): void {
    const row = (act: string, label: string, desc: string) =>
      `<button class="row-btn" data-act="${act}" aria-labelledby="m-${act}" aria-describedby="m-${act}-d"><span class="row-text"><span class="row-label" id="m-${act}">${label}</span><span class="row-desc" id="m-${act}-d">${desc}</span></span>${CHEVRON}</button>`;
    const nav = (act: string, label: string) => `<button class="row-btn" data-act="${act}"><span class="row-label">${label}</span>${CHEVRON}</button>`;
    this.showPanel(`
      <h2 id="panel-title">Paused</h2>
      <p class="lede">Time in the room is stopped until you resume.</p>
      <button class="btn primary block" data-act="close">Resume</button>
      <div class="list" role="group" aria-label="Options">
        ${nav('settings', 'Settings')}
        ${nav('controls', 'Controls')}
        ${nav('privacy', 'Privacy')}
      </div>
      <h3>This session</h3>
      <div class="list" role="group" aria-label="This session">
        ${this.opts.canSave ? row('save', 'Save and leave', 'Keep this session in this browser and continue it later.') : ''}
        ${row('restart', 'Restart', 'Start a new session. Unsaved progress is lost.')}
        ${row('exit', 'Leave without saving', 'Stop the room. This session is not kept.')}
        ${row('reset', 'Delete saved data', 'Remove the saved session and your settings from this browser.')}
      </div>`);
  }

  private confirm(c: { title: string; body: string; action: string; act: string }): void {
    this.showPanel(`
      <h2 id="panel-title">${c.title}</h2>
      <p class="lede">${c.body}</p>
      <div class="row confirm">
        <button class="btn" data-act="menu">Cancel</button>
        <button class="btn danger" data-act="${c.act}">${c.action}</button>
      </div>`);
  }

  closeMenu(): void {
    this.scrim.classList.remove('open');
    if (this.menuOpen) {
      this.menuOpen = false;
      this.cb.onMenuClose();
      this.lastFocus?.focus?.();
    }
  }

  private showPanel(html: string, scroll = false): void {
    this.panel.innerHTML = html;
    this.scrim.classList.add('open');
    if (scroll) this.panel.scrollTop = 0;
    const first = this.panel.querySelector<HTMLElement>('button, input, select');
    first?.focus();
  }

  /** Replace the values the settings panel shows (after a reset). */
  setSettings(s: Settings): void {
    this.settings = { ...s };
  }

  private showSettings(): void {
    const s = this.settings;
    const sw = (id: string, checked: boolean, describedBy?: string) =>
      `<span class="switch"><input id="${id}" type="checkbox" role="switch" ${checked ? 'checked' : ''} ${describedBy ? `aria-describedby="${describedBy}"` : ''}/><span></span></span>`;
    this.showPanel(`
      <h2 id="panel-title">Settings</h2>
      <h3>Sound</h3>
      <div class="field"><label for="vol">Volume</label><span class="range"><input id="vol" type="range" min="0" max="1" step="0.05" value="${s.volume}"/><output for="vol" id="volOut">${pct(s.volume)}</output></span></div>
      <div class="field"><label for="mute">Mute</label>${sw('mute', s.muted)}</div>
      <h3>Comfort</h3>
      <div class="field"><div><label for="rm">Reduced motion</label><small id="rm-d">Faster camera moves, no sway, fewer moving effects.</small></div>${sw('rm', s.reducedMotion, 'rm-d')}</div>
      <div class="field"><div><label for="sudden">Sudden events</label><small id="sudden-d">Turn off to remove abrupt light and sound events.</small></div>${sw('sudden', s.suddenEvents, 'sudden-d')}</div>
      <h3>Graphics</h3>
      <div class="field"><div><label for="q">Quality</label><small id="q-d">Low turns off depth of field and floating dust. Try it if the room stutters.</small></div><select id="q" aria-describedby="q-d"><option value="high" ${s.quality === 'high' ? 'selected' : ''}>High</option><option value="low" ${s.quality === 'low' ? 'selected' : ''}>Low</option></select></div>
      <h3>Local language model</h3>
      <div class="field"><div><label for="llm">Vary messages with a local model</label><small id="llm-d">Off by default. Sends short summaries of in-room events to a model on this computer only. See Privacy.</small></div>${sw('llm', s.localModel, 'llm-d')}</div>
      <div class="llm-fields"${s.localModel ? '' : ' hidden'}>
        <div class="field stacked"><label for="llmUrl">Endpoint</label><input id="llmUrl" type="url" value="${attr(s.localModelEndpoint)}" spellcheck="false" autocomplete="off" aria-describedby="llmUrl-e"/><small class="error" id="llmUrl-e"></small></div>
        <div class="field stacked"><label for="llmName">Model</label><input id="llmName" type="text" value="${attr(s.localModelName)}" spellcheck="false" autocomplete="off"/></div>
      </div>
      ${this.backButton()}`);
    const q = <T extends HTMLElement>(id: string) => this.panel.querySelector<T>(`#${id}`)!;
    const llmFields = this.panel.querySelector<HTMLElement>('.llm-fields')!;
    const validateEndpoint = () => {
      const input = q<HTMLInputElement>('llmUrl');
      const ok = isLocalEndpoint(input.value.trim());
      input.setAttribute('aria-invalid', String(!ok));
      q<HTMLElement>('llmUrl-e').textContent = ok
        ? ''
        : 'Use a localhost address, such as http://localhost:11434. Other addresses are refused, so the model stays off.';
    };
    const commit = () => {
      this.settings = {
        volume: Number(q<HTMLInputElement>('vol').value),
        muted: q<HTMLInputElement>('mute').checked,
        reducedMotion: q<HTMLInputElement>('rm').checked,
        suddenEvents: q<HTMLInputElement>('sudden').checked,
        quality: q<HTMLSelectElement>('q').value as 'high' | 'low',
        localModel: q<HTMLInputElement>('llm').checked,
        localModelEndpoint: q<HTMLInputElement>('llmUrl').value.trim(),
        localModelName: q<HTMLInputElement>('llmName').value.trim(),
      };
      q<HTMLOutputElement>('volOut').textContent = pct(this.settings.volume);
      llmFields.hidden = !this.settings.localModel;
      if (this.settings.localModel) validateEndpoint();
      this.cb.onSettings(this.settings);
    };
    this.panel.querySelectorAll('input, select').forEach((i) => i.addEventListener('change', commit));
    q<HTMLInputElement>('vol').addEventListener('input', commit);
    if (s.localModel) validateEndpoint();
  }

  /** The end card. `note` is a quieter line under the summary. */
  showEnd(kicker: string, title: string, body: string, note: string, onRestart: () => void, onExit: () => void): void {
    this.end.innerHTML = `<div class="end-inner"><p class="kicker">${kicker}</p><h2>${title}</h2><p class="summary">${body}</p><p class="note">${note}</p><div class="row"><button class="btn primary" data-end="restart">Start again</button><button class="btn" data-end="exit">Leave</button></div></div>`;
    this.end.classList.add('open');
    this.end.querySelector<HTMLButtonElement>('[data-end="restart"]')!.onclick = () => {
      this.end.classList.remove('open');
      onRestart();
    };
    this.end.querySelector<HTMLButtonElement>('[data-end="exit"]')!.onclick = () => {
      this.end.classList.remove('open');
      onExit();
    };
    this.end.querySelector<HTMLButtonElement>('button')?.focus();
  }

  hideEnd(): void {
    this.end.classList.remove('open');
  }

  /** The screen after leaving. It says whether anything was kept and offers only what is possible. */
  showLeft(hasSave: boolean): void {
    const body = hasSave
      ? 'Nothing is running. Your saved session is in this browser.'
      : 'Nothing is running, and this session was not saved.';
    const actions = hasSave
      ? '<button class="btn primary" data-act="return-saved">Resume saved session</button><button class="btn" data-act="return-new">Start a new session</button>'
      : '<button class="btn primary" data-act="return-new">Start a new session</button>';
    this.left.innerHTML = `<div class="gate-inner"><h1 class="wordmark" id="left-title">You left the room.</h1><p class="gate-lede">${body}</p><div class="row">${actions}</div></div>`;
    this.left.classList.add('open');
    this.menuBtn.style.display = 'none';
    this.left.querySelector<HTMLButtonElement>('button')?.focus();
  }

  hideMenuButton(hidden: boolean): void {
    this.menuBtn.style.display = hidden ? 'none' : '';
  }

  /** Report an outcome inside the open panel (and to screen readers). */
  toast(text: string): void {
    this.announce(text);
    const p = this.panel.querySelector('p');
    if (p && this.scrim.classList.contains('open')) {
      p.textContent = text;
      p.classList.add('error');
    }
  }

  private onPanelKey(e: KeyboardEvent): void {
    // Panels opened from the entry screen close with Escape; in the room, the app's Escape handler closes the menu.
    if (e.key === 'Escape' && !this.menuOpen) {
      e.preventDefault();
      this.closeMenu();
      this.gate.querySelector<HTMLButtonElement>('[data-act="enter"]')?.focus();
      return;
    }
    if (e.key !== 'Tab') return;
    const f = [...this.panel.querySelectorAll<HTMLElement>('button, input, select')].filter((x) => !x.closest('[hidden]'));
    if (!f.length) return;
    const i = f.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && i <= 0) {
      f[f.length - 1].focus();
      e.preventDefault();
    } else if (!e.shiftKey && i === f.length - 1) {
      f[0].focus();
      e.preventDefault();
    }
  }
}

function el(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

function attr(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
