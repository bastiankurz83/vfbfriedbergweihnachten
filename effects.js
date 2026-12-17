// Canvas-Skalierung, Schnee, Flutlicht, Konfetti, Kamerawackeln, Punkte-Texte.

import { CONFIG } from './config.js';

/** Grobe Einschätzung, ob das Gerät eher schwach ist. */
export function isLowEndDevice() {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  return cores <= 4 && mem <= 2;
}

/**
 * Skaliert ein Canvas auf seine CSS-Größe × devicePixelRatio.
 *
 * mode 'fill':  logische Größe = CSS-Größe (für Hintergründe)
 * mode 'world': logische Welt 390 × 844 wird eingepasst und zentriert;
 *               ctx ist danach so transformiert, dass in Weltkoordinaten
 *               gezeichnet wird. Mit view.toWorld(x, y) rechnet man
 *               Pointer-Koordinaten um.
 */
export function fitCanvas(canvas, mode = 'fill') {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(1, rect.width);
  const cssH = Math.max(1, rect.height);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');

  const view = { dpr, cssW, cssH, scale: 1, offsetX: 0, offsetY: 0, width: cssW, height: cssH };

  if (mode === 'world') {
    const { breite, hoehe, zuschnitt } = CONFIG.welt;
    // Breite füllen; oben/unten darf bis zu `zuschnitt` abgeschnitten werden.
    // Sehr lange Handys bekommen oben/unten Rand (füllt das Spiel selbst).
    view.scale = Math.min(cssW / breite, cssH / (hoehe * (1 - zuschnitt)));
    view.offsetX = (cssW - breite * view.scale) / 2;
    view.offsetY = (cssH - hoehe * view.scale) / 2;
    view.width = breite;
    view.height = hoehe;
  }

  ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.offsetX, dpr * view.offsetY);
  view.toWorld = (clientX, clientY) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: (clientX - r.left - view.offsetX) / view.scale,
      y: (clientY - r.top - view.offsetY) / view.scale,
    };
  };
  // Sichtbarer Bereich in Weltkoordinaten (bei Zuschnitt kleiner als die Welt)
  view.visTop = Math.max(0, -view.offsetY / view.scale);
  view.visBottom = view.visTop + cssH / view.scale;
  return { ctx, view };
}

/** Fallender Schnee. Positionen sind relativ (0..1), damit Größenänderungen egal sind. */
export class Snow {
  constructor(count = isLowEndDevice() ? CONFIG.schnee.flockenSchwach : CONFIG.schnee.flocken) {
    this.flakes = Array.from({ length: count }, () => this.#newFlake(true));
  }

  #newFlake(anywhere) {
    const depth = Math.random(); // 0 = fern, 1 = nah
    return {
      x: Math.random(),
      y: anywhere ? Math.random() : -0.02,
      r: 1 + depth * 2.6,
      speed: 0.035 + depth * 0.07,       // Bildschirmhöhen pro Sekunde
      drift: (Math.random() - 0.5) * 0.02,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.45 + depth * 0.5,
    };
  }

  update(dt) {
    for (const f of this.flakes) {
      f.phase += dt * 1.4;
      f.y += f.speed * dt;
      f.x += (f.drift + Math.sin(f.phase) * 0.012) * dt;
      if (f.y > 1.02) Object.assign(f, this.#newFlake(false));
      if (f.x < -0.02) f.x += 1.04;
      if (f.x > 1.02) f.x -= 1.04;
    }
  }

  draw(ctx, w, h) {
    ctx.fillStyle = '#fff';
    for (const f of this.flakes) {
      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

/** Nachthimmel mit Sternen, Flutlicht-Glow und angedeutetem Rasen. */
export class NightSky {
  constructor() {
    this.stars = Array.from({ length: 50 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.55,
      r: Math.random() * 1.2 + 0.3,
      t: Math.random() * Math.PI * 2,
    }));
    this.time = 0;
  }

  update(dt) {
    this.time += dt;
  }

  draw(ctx, w, h) {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#06122a');
    sky.addColorStop(0.6, '#0B1D3A');
    sky.addColorStop(1, '#123063');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Sterne funkeln
    ctx.fillStyle = '#fff';
    for (const s of this.stars) {
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(this.time * 1.5 + s.t);
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Flutlicht: zwei Lichtkegel von oben links/rechts
    const flicker = 0.92 + 0.08 * Math.sin(this.time * 0.7);
    for (const side of [-1, 1]) {
      const x = side < 0 ? -w * 0.05 : w * 1.05;
      const g = ctx.createRadialGradient(x, -h * 0.02, 0, x, -h * 0.02, h * 0.75);
      g.addColorStop(0, `rgba(255, 250, 225, ${0.38 * flicker})`);
      g.addColorStop(0.35, `rgba(255, 245, 210, ${0.12 * flicker})`);
      g.addColorStop(1, 'rgba(255, 245, 210, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Rasen mit Schneerand am unteren Rand
    const grassTop = h * 0.9;
    const grass = ctx.createLinearGradient(0, grassTop, 0, h);
    grass.addColorStop(0, '#2E8B3E');
    grass.addColorStop(1, '#1f6a2d');
    ctx.fillStyle = grass;
    ctx.fillRect(0, grassTop, w, h - grassTop);
    ctx.fillStyle = '#F5F9FF';
    ctx.beginPath();
    ctx.moveTo(0, grassTop + 6);
    const bumps = Math.ceil(w / 40);
    for (let i = 0; i <= bumps; i++) {
      const bx = (i / bumps) * w;
      ctx.quadraticCurveTo(bx - w / bumps / 2, grassTop - 6, bx, grassTop + 6);
    }
    ctx.lineTo(w, grassTop + 14);
    ctx.lineTo(0, grassTop + 14);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Hintergrund-Animation für die Menü-Screens (Start, Auswahl, Ergebnis).
 * Läuft nur, solange start() aktiv ist.
 */
export class Backdrop {
  constructor(canvas) {
    this.canvas = canvas;
    this.sky = new NightSky();
    this.snow = new Snow();
    this.running = false;
    this.last = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const { ctx, view } = fitCanvas(this.canvas, 'fill');
    this.ctx = ctx;
    this.view = view;
    if (!this.running) this.#frame(0);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.#frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
  }

  #frame(dt) {
    const { ctx, view } = this;
    this.sky.update(dt);
    this.snow.update(dt);
    this.sky.draw(ctx, view.width, view.height);
    this.snow.draw(ctx, view.width, view.height);
  }
}

/** Konfetti in Vereinsfarben (und Gold). */
export class Confetti {
  constructor() {
    this.parts = [];
  }

  burst(x, y, { count = 60, colors = ['#C8081B', '#FFFFFF', '#F2C14E'], power = 260, up = 0.6 } = {}) {
    const max = isLowEndDevice() ? 120 : 260;
    for (let i = 0; i < count && this.parts.length < max; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * (2 - up);
      const v = power * (0.4 + Math.random() * 0.8);
      this.parts.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        w: 4 + Math.random() * 5,
        h: 2.5 + Math.random() * 3,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 14,
        color: colors[i % colors.length],
        life: 1.6 + Math.random() * 1.0,
      });
    }
  }

  /** Schneeflocken-Explosion (z. B. Schneeball gehalten). */
  puff(x, y, count = 24) {
    this.burst(x, y, { count, colors: ['#FFFFFF', '#E3F0FF'], power: 160, up: 0 });
  }

  update(dt) {
    for (const p of this.parts) {
      p.vy += 420 * dt;           // Schwerkraft
      p.vx *= 1 - 1.8 * dt;       // Luftwiderstand
      p.vy *= 1 - 1.2 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.life -= dt;
    }
    this.parts = this.parts.filter((p) => p.life > 0);
  }

  draw(ctx) {
    for (const p of this.parts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.cos(p.rot * 1.7)); // Flattern
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
  }
}

/** Kurzes Kamerawackeln. */
export class Shake {
  constructor() {
    this.time = 0;
    this.strength = 0;
    this.x = 0;
    this.y = 0;
  }

  start(strength = 8, duration = 0.35) {
    this.strength = strength;
    this.time = duration;
    this.duration = duration;
  }

  update(dt) {
    if (this.time > 0) {
      this.time -= dt;
      const k = Math.max(0, this.time / this.duration) * this.strength;
      this.x = (Math.random() * 2 - 1) * k;
      this.y = (Math.random() * 2 - 1) * k;
    } else {
      this.x = this.y = 0;
    }
  }

  /** Wackeln mit leichtem Zoom, damit an den Rändern nichts aufblitzt. */
  apply(ctx, w = CONFIG.welt.breite, h = CONFIG.welt.hoehe) {
    if (!this.x && !this.y) return;
    const z = 1 + (this.strength * 2.2) / w;
    ctx.translate(w / 2 + this.x, h / 2 + this.y);
    ctx.scale(z, z);
    ctx.translate(-w / 2, -h / 2);
  }
}

/** Aufsteigende Texte wie „+150“. */
export class FloatTexts {
  constructor() {
    this.items = [];
  }

  add(text, x, y, { color = '#F2C14E', size = 26 } = {}) {
    this.items.push({ text, x, y, color, size, t: 0 });
  }

  update(dt) {
    for (const it of this.items) {
      it.t += dt;
      it.y -= 40 * dt;
    }
    this.items = this.items.filter((it) => it.t < 1.3);
  }

  draw(ctx) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const it of this.items) {
      ctx.globalAlpha = Math.min(1, (1.3 - it.t) * 2.5);
      ctx.font = `700 ${it.size}px Fredoka, system-ui, sans-serif`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(it.text, it.x, it.y);
      ctx.fillStyle = it.color;
      ctx.fillText(it.text, it.x, it.y);
    }
    ctx.globalAlpha = 1;
  }
}

/** Großer Schriftzug in der Bildmitte („TOOOR!“, „Gehalten!“ …) mit Plopp-Animation. */
export class BigText {
  constructor() {
    this.text = '';
    this.t = 0;
    this.duration = 0;
  }

  show(text, { color = '#FFFFFF', stroke = '#C8081B', size = 64, duration = 1.3, sub = '' } = {}) {
    Object.assign(this, { text, color, stroke, size, duration, sub, t: 0 });
  }

  update(dt) {
    if (this.text) {
      this.t += dt;
      if (this.t > this.duration) this.text = '';
    }
  }

  draw(ctx, x, y) {
    if (!this.text) return;
    const t = this.t;
    const pop = t < 0.18 ? 0.4 + (t / 0.18) * 0.75 : t < 0.3 ? 1.15 - ((t - 0.18) / 0.12) * 0.15 : 1;
    const alpha = Math.min(1, (this.duration - t) * 4);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    ctx.rotate(-0.05);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${this.size}px Fredoka, system-ui, sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = this.size * 0.2;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.strokeText(this.text, 3, 5);
    ctx.strokeStyle = this.stroke;
    ctx.strokeText(this.text, 0, 0);
    ctx.fillStyle = this.color;
    ctx.fillText(this.text, 0, 0);
    if (this.sub) {
      ctx.font = `700 ${this.size * 0.4}px Fredoka, system-ui, sans-serif`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(this.sub, 0, this.size * 0.75);
      ctx.fillStyle = '#F2C14E';
      ctx.fillText(this.sub, 0, this.size * 0.75);
    }
    ctx.restore();
  }
}
