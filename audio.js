// Sound: Web Audio mit drei Kanälen (Atmosphäre, Effekte, Stimme), Ton-Schalter,
// Oszillator-Ersatz für fehlende Dateien und Stadionsprecher (eigene Aufnahme oder Sprachausgabe).

import { CONFIG } from './config.js';

const SFX = [
  'crowd-loop', 'whistle', 'whistle-end', 'kick', 'goal-cheer', 'crowd-ohh', 'post', 'net',
  'save', 'cheer-short', 'bells', 'hohoho', 'glass', 'record', 'tap',
];

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();     // Name → AudioBuffer (oder null = Datei fehlt → Ersatzton)
    this.raw = new Map();         // Name → Promise<ArrayBuffer> (vorab geladen)
    this.muted = false;
    this.unlocked = false;
    this.atmo = null;
    this.atmoLevel = CONFIG.sound.atmoMenue;
    this.voice = null;
    this.voiceSource = null;
  }

  /** Dateien schon vor dem ersten Tipp herunterladen (dekodiert wird erst nach der Freischaltung). */
  prefetch() {
    for (const name of SFX) this.#fetch(name, `assets/sfx/${name}.mp3`);
  }

  #fetch(name, url) {
    if (!this.raw.has(name)) {
      this.raw.set(
        name,
        fetch(url)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .catch(() => null),
      );
    }
    return this.raw.get(name);
  }

  async #load(name, url) {
    if (this.buffers.has(name)) return this.buffers.get(name);
    const data = await this.#fetch(name, url);
    let buf = null;
    if (data && this.ctx) {
      try {
        // slice(): decodeAudioData „verbraucht“ den Puffer in manchen Browsern
        buf = await this.ctx.decodeAudioData(data.slice(0));
      } catch {
        buf = null;
      }
    }
    this.buffers.set(name, buf);
    return buf;
  }

  /** Muss in einem Tipp-Ereignis aufgerufen werden (Browser-Regel). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.ch = {};
      for (const [name, vol] of Object.entries(CONFIG.sound.kanaele)) {
        const g = this.ctx.createGain();
        g.gain.value = vol;
        g.connect(this.master);
        this.ch[name] = g;
      }
      this.master.gain.value = this.muted ? 0 : 1;
      for (const name of SFX) this.#load(name, `assets/sfx/${name}.mp3`);
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    // iOS: einmal einen stillen Puffer abspielen
    const silent = this.ctx.createBuffer(1, 1, 22050);
    const src = this.ctx.createBufferSource();
    src.buffer = silent;
    src.connect(this.ctx.destination);
    src.start(0);
    // Sprachausgabe auf iOS ebenfalls im Tipp freischalten
    if (!this.unlocked && 'speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    }
    this.unlocked = true;
  }

  /** Nach Pausen (z. B. iOS-Unterbrechung) beim nächsten Tipp wieder aufwecken. */
  wake() {
    if (this.ctx && this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => {});
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(muted ? 0 : 1, t, 0.03);
    }
    if (muted) this.stopVoice();
  }

  /** Tab im Hintergrund: alles anhalten. */
  setBackground(hidden) {
    if (!this.ctx) return;
    if (hidden) {
      this.ctx.suspend().catch(() => {});
      this.stopVoice();
    } else {
      this.ctx.resume().catch(() => {});
    }
  }

  /**
   * Spielt einen Effekt.
   * @param name   Dateiname ohne .mp3
   * @param opts   { volume = 1, rate = 1, channel = 'effekte', delay = 0 }
   */
  play(name, { volume = 1, rate = 1, channel = 'effekte', delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const when = this.ctx.currentTime + delay;
    const out = this.ctx.createGain();
    out.gain.value = volume;
    out.connect(this.ch[channel] ?? this.ch.effekte);
    const buf = this.buffers.get(name);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      src.connect(out);
      src.start(when);
      return src;
    }
    if (buf === null) synth(this.ctx, out, name, when); // Datei fehlt → Ersatzton (noch nicht geladen → still)
    return null;
  }

  /** Stadionatmosphäre als nahtlose Schleife. */
  async startAtmo() {
    if (!this.ctx || this.atmo) return;
    const buf = await this.#load('crowd-loop', 'assets/sfx/crowd-loop.mp3');
    if (this.atmo) return;
    this.atmoGain = this.ctx.createGain();
    this.atmoGain.gain.value = 0;
    this.atmoGain.connect(this.ch.atmo);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = 0.05;
      src.loopEnd = buf.duration - 0.05;
      src.connect(this.atmoGain);
      src.start(0, 0.05);
      this.atmo = src;
    } else {
      this.atmo = crowdNoise(this.ctx, this.atmoGain);
    }
    this.setAtmoLevel(this.atmoLevel, 1.5);
  }

  /** Lautstärke der Atmosphäre (0..1), z. B. im Menü leiser als im Spiel. */
  setAtmoLevel(level, ramp = 0.6) {
    this.atmoLevel = level;
    if (!this.atmoGain) return;
    const t = this.ctx.currentTime;
    this.atmoGain.gain.cancelScheduledValues(t);
    this.atmoGain.gain.setTargetAtTime(level, t, ramp / 3);
  }

  /** Kurzes Aufbrausen des Publikums (Tor, Rekord). */
  swell(amount = 1.8, duration = 2.5) {
    if (!this.atmoGain) return;
    const t = this.ctx.currentTime;
    const g = this.atmoGain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(this.atmoLevel * amount, t, 0.08);
    g.setTargetAtTime(this.atmoLevel, t + duration, 0.6);
  }

  // ---------- Stadionsprecher ----------

  /**
   * Sagt einen Text an. Ist eine eigene Aufnahme angegeben und ladbar, wird sie abgespielt,
   * sonst die Sprachausgabe des Handys (de-DE).
   */
  async announce(text, { file = '', delay = 0 } = {}) {
    if (this.muted || !this.unlocked) return;
    this.stopVoice();
    if (file) {
      const buf = await this.#load(`ansage:${file}`, file);
      if (buf && this.ctx) {
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.ch.stimme);
        src.start(this.ctx.currentTime + delay);
        this.voiceSource = src;
        return;
      }
    }
    this.#speak(text, delay);
  }

  #speak(text, delay) {
    if (!('speechSynthesis' in window)) return;
    const say = () => {
      if (this.muted || document.hidden) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'de-DE';
      const v = germanVoice();
      if (v) u.voice = v;
      u.rate = CONFIG.sound.sprecherTempo;
      u.pitch = CONFIG.sound.sprecherTonhoehe;
      u.volume = CONFIG.sound.kanaele.stimme;
      speechSynthesis.speak(u);
    };
    clearTimeout(this.voiceTimer);
    if (delay > 0) this.voiceTimer = setTimeout(say, delay * 1000);
    else say();
  }

  stopVoice() {
    clearTimeout(this.voiceTimer);
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    try { this.voiceSource?.stop(); } catch { /* schon zu Ende */ }
    this.voiceSource = null;
  }
}

// ---------- Stimme ----------
let cachedVoice;
function germanVoice() {
  if (cachedVoice !== undefined && cachedVoice !== null) return cachedVoice;
  const voices = speechSynthesis.getVoices();
  if (!voices.length) return null; // werden auf manchen Geräten erst später geladen
  const de = voices.filter((v) => v.lang?.toLowerCase().replace('_', '-').startsWith('de'));
  // bevorzugt eine natürlich klingende Stimme
  cachedVoice = de.find((v) => /premium|enhanced|natural|google/i.test(v.name)) ?? de[0] ?? null;
  return cachedVoice;
}
if ('speechSynthesis' in window) {
  speechSynthesis.addEventListener?.('voiceschanged', () => {
    cachedVoice = undefined;
    germanVoice();
  });
}

// ---------- Ersatz-Töne per Oszillator (falls eine Datei fehlt) ----------
function env(ctx, out, t, attack, hold, release, peak = 1) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.001, t + attack + hold + release);
  g.connect(out);
  return g;
}

function tone(ctx, out, t, freq, dur, type = 'sine', peak = 0.4) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.connect(env(ctx, out, t, 0.005, dur * 0.3, dur * 0.7, peak));
  o.start(t);
  o.stop(t + dur + 0.05);
  return o;
}

function noise(ctx, out, t, dur, { freq = 1000, q = 0.7, type = 'bandpass', peak = 0.5, attack = 0.01 } = {}) {
  const len = Math.ceil(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  src.connect(f);
  f.connect(env(ctx, out, t, attack, dur * 0.2, dur * 0.8, peak));
  src.start(t);
}

function whistle(ctx, out, t, dur) {
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = 2900;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 32;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 120;
  lfo.connect(lfoGain);
  lfoGain.connect(o.frequency);
  o.connect(env(ctx, out, t, 0.02, dur - 0.1, 0.08, 0.35));
  o.start(t);
  lfo.start(t);
  o.stop(t + dur + 0.1);
  lfo.stop(t + dur + 0.1);
}

function synth(ctx, out, name, t) {
  switch (name) {
    case 'whistle': whistle(ctx, out, t, 0.6); break;
    case 'whistle-end': [0, 0.4, 0.8].forEach((d, i) => whistle(ctx, out, t + d, i === 2 ? 0.9 : 0.25)); break;
    case 'tap': tone(ctx, out, t, 900, 0.05, 'sine', 0.25); break;
    case 'kick':
      noise(ctx, out, t, 0.08, { freq: 400, type: 'lowpass', peak: 0.8 });
      tone(ctx, out, t, 110, 0.12, 'sine', 0.6);
      break;
    case 'post':
      tone(ctx, out, t, 1500, 0.5, 'triangle', 0.35);
      tone(ctx, out, t, 2310, 0.4, 'sine', 0.2);
      break;
    case 'net': noise(ctx, out, t, 0.35, { freq: 2500, q: 0.5, peak: 0.35 }); break;
    case 'save': noise(ctx, out, t, 0.12, { freq: 1800, q: 1.2, peak: 0.9, attack: 0.002 }); break;
    case 'glass': [2600, 3300, 4100, 2900].forEach((f, i) => tone(ctx, out, t + i * 0.04, f, 0.25, 'sine', 0.2)); break;
    case 'bells': [1320, 1760, 1568, 2093].forEach((f, i) => tone(ctx, out, t + i * 0.12, f, 0.5, 'sine', 0.25)); break;
    case 'record': [523, 659, 784, 1047].forEach((f, i) => tone(ctx, out, t + i * 0.14, f, i === 3 ? 0.8 : 0.2, 'square', 0.15)); break;
    case 'hohoho': [0, 0.35, 0.7].forEach((d) => tone(ctx, out, t + d, 150, 0.25, 'sawtooth', 0.25)); break;
    case 'goal-cheer': noise(ctx, out, t, 3, { freq: 900, q: 0.4, peak: 0.6, attack: 0.15 }); break;
    case 'cheer-short': noise(ctx, out, t, 1.4, { freq: 1000, q: 0.4, peak: 0.45, attack: 0.08 }); break;
    case 'crowd-ohh': {
      noise(ctx, out, t, 1.6, { freq: 500, q: 0.8, peak: 0.45, attack: 0.1 });
      break;
    }
    default: tone(ctx, out, t, 660, 0.1, 'sine', 0.2);
  }
}

function crowdNoise(ctx, out) {
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 700;
  f.Q.value = 0.5;
  const g = ctx.createGain();
  g.gain.value = 0.25;
  src.connect(f);
  f.connect(g);
  g.connect(out);
  src.start();
  return src;
}

export const audio = new AudioEngine();
