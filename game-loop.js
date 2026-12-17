// Gemeinsamer Rahmen für beide Spiele: Canvas-Skalierung, Schleife, Countdown, Pause, Eingabe.
//
// Ein Spiel ist ein Objekt mit:
//   letterbox: { top, bottom }        Farben für Ränder außerhalb der Welt
//   update(dt), draw(ctx, view, time)
//   pointerDown(p, e), pointerMove(p, e), pointerUp(p, e)   (p = Weltkoordinaten)
//   started()                         nach dem Countdown
// und ruft zum Ende die Funktion auf, die ihm als onEnd übergeben wurde.

import { CONFIG } from './config.js';
import { fitCanvas } from './effects.js';

export class GameShell {
  constructor(canvas) {
    this.canvas = canvas;
    this.game = null;
    this.running = false;
    this.paused = false;
    this.time = 0;
    this.countdown = 0;
    this.raf = 0;

    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);

    const toWorld = (e) => this.view.toWorld(e.clientX, e.clientY);
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.#acceptsInput()) return;
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      this.game.pointerDown?.(toWorld(e), e);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.#acceptsInput()) return;
      e.preventDefault();
      this.game.pointerMove?.(toWorld(e), e);
    });
    const up = (e) => {
      if (!this.#acceptsInput()) return;
      this.game.pointerUp?.(toWorld(e), e);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
  }

  #acceptsInput() {
    return this.running && !this.paused && this.countdown <= 0 && this.game;
  }

  resize() {
    if (!this.running) return;
    const { ctx, view } = fitCanvas(this.canvas, 'world');
    this.ctx = ctx;
    this.view = view;
    this.game?.resized?.(view);
  }

  /** Startet ein Spiel mit Countdown „3 – 2 – 1 – Pfiff“. */
  start(game) {
    this.stop();
    this.game = game;
    this.running = true;
    this.paused = false;
    this.time = 0;
    this.countdown = CONFIG.ui.countdownSchritt * 4;
    this.lastStep = -1;
    this.resize();
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (!this.paused) this.#step(dt);
      this.#draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  #step(dt) {
    this.time += dt;
    if (this.countdown > 0) {
      this.countdown -= dt;
      const step = Math.floor((CONFIG.ui.countdownSchritt * 4 - Math.max(0, this.countdown)) / CONFIG.ui.countdownSchritt);
      if (step !== this.lastStep && step <= 3) {
        this.lastStep = step;
        this.game.onEvent?.(step >= 3 ? 'pfiff' : 'countdown');
      }
      if (this.countdown <= 0) this.game.started?.();
      // Hintergrund (Schnee, Zuschauer) läuft während des Countdowns weiter
      this.game.idle?.(dt);
      return;
    }
    this.game.update(dt);
  }

  #draw() {
    const { ctx, view, game } = this;
    if (!ctx || !game) return;
    // Ränder außerhalb der Welt füllen
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    const lb = game.letterbox ?? { top: '#06122a', bottom: '#2E8B3E' };
    ctx.fillStyle = lb.top;
    ctx.fillRect(0, 0, view.cssW, view.cssH / 2);
    ctx.fillStyle = lb.bottom;
    ctx.fillRect(0, view.cssH / 2, view.cssW, view.cssH / 2);

    ctx.setTransform(
      view.dpr * view.scale, 0, 0, view.dpr * view.scale,
      view.dpr * view.offsetX, view.dpr * view.offsetY,
    );
    game.draw(ctx, view, this.time);

    if (this.countdown > 0) this.#drawCountdown(ctx);
    if (this.paused) {
      ctx.fillStyle = 'rgba(6,18,42,0.55)';
      ctx.fillRect(0, 0, CONFIG.welt.breite, CONFIG.welt.hoehe);
    }
  }

  #drawCountdown(ctx) {
    const total = CONFIG.ui.countdownSchritt * 4;
    const elapsed = total - this.countdown;
    const step = Math.min(3, Math.floor(elapsed / CONFIG.ui.countdownSchritt));
    const local = (elapsed % CONFIG.ui.countdownSchritt) / CONFIG.ui.countdownSchritt;
    const text = ['3', '2', '1', 'Pfiff!'][step];
    const scale = 0.6 + Math.min(1, local * 4) * 0.5 - local * 0.15;
    const { breite, hoehe } = CONFIG.welt;
    ctx.save();
    ctx.fillStyle = 'rgba(6,18,42,0.35)';
    ctx.fillRect(0, 0, breite, hoehe);
    ctx.translate(breite / 2, hoehe * 0.5);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 1 - Math.max(0, local - 0.75) * 4;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${step === 3 ? 86 : 150}px Fredoka, system-ui, sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#C8081B';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  pause() {
    if (!this.running) return;
    this.paused = true;
    this.game?.paused?.(true);
  }

  resume() {
    if (!this.running) return;
    this.paused = false;
    this.last = performance.now();
    this.game?.paused?.(false);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.game?.destroy?.();
    this.game = null;
  }
}
