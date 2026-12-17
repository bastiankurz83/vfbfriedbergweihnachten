// Winter-Stadion bei Flutlicht: Himmel, Masten, Tribüne mit Zuschauern, Banner, Banden, Rasen.
// Der unbewegte Teil wird einmal in ein Offscreen-Canvas gezeichnet (schnell auf alten Handys),
// darüber kommen pro Frame nur die blinkenden Handylichter und Lichterketten.

import { CONFIG } from './config.js';

const W = CONFIG.welt.breite;
const H = CONFIG.welt.hoehe;

// fester Zufall, damit das Stadion bei jedem Neuzeichnen gleich aussieht
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class Stadium {
  /**
   * @param opts.horizon     y-Position, an der der Rasen beginnt (Unterkante der Banden)
   * @param opts.standsTop   Oberkante der Tribüne
   * @param opts.colors      farben aus players.json
   * @param opts.texts       Texte für Banner und Banden
   */
  constructor({ horizon = 332, standsTop = 150, colors = {}, texts = {} } = {}) {
    this.horizon = horizon;
    this.standsTop = standsTop;
    this.primaer = colors.primaer ?? '#C8081B';
    this.sekundaer = colors.sekundaer ?? '#FFFFFF';
    this.texts = {
      verein: texts.verein ?? 'VfB Friedberg',
      gruss: texts.gruss ?? 'Frohe Weihnachten',
      team: texts.team ?? 'E-Jugend',
    };
    this.cache = null;
    this.cacheScale = 0;

    const rnd = seeded(7);
    const boardTop = horizon - 30;
    // Handylichter im Publikum
    this.phoneLights = Array.from({ length: 34 }, () => ({
      x: rnd() * W,
      y: standsTop + 18 + rnd() * (boardTop - standsTop - 30),
      p: rnd() * Math.PI * 2,
      s: 0.6 + rnd() * 1.6,
    }));
    // Lichterketten unter dem Tribünendach
    this.bulbs = [];
    const colorsBulb = ['#ff4d4d', '#ffd24d', '#4dff88', '#4dc3ff', '#ffffff'];
    for (let seg = 0; seg < 4; seg++) {
      const x0 = (seg / 4) * W, x1 = ((seg + 1) / 4) * W;
      for (let i = 0; i <= 9; i++) {
        const u = i / 9;
        this.bulbs.push({
          x: x0 + (x1 - x0) * u,
          y: standsTop + 6 + Math.sin(u * Math.PI) * 14,
          c: colorsBulb[(seg * 10 + i) % colorsBulb.length],
          p: rnd() * Math.PI * 2,
        });
      }
    }
  }

  /** pixelScale = Welt-px → Geräte-px (view.scale × dpr) */
  draw(ctx, time, pixelScale) {
    const s = Math.min(pixelScale, 3);
    if (!this.cache || Math.abs(this.cacheScale - s) > 0.01) this.#build(s);
    ctx.drawImage(this.cache, 0, 0, W, H);

    // Lichterkette
    for (const b of this.bulbs) {
      const on = 0.55 + 0.45 * Math.sin(time * 3 + b.p);
      ctx.globalAlpha = on;
      ctx.fillStyle = b.c;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = on * 0.35;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Handylichter
    ctx.fillStyle = '#fffbe6';
    for (const l of this.phoneLights) {
      const a = Math.sin(time * l.s + l.p);
      if (a < 0.2) continue;
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(l.x, l.y, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  #build(scale) {
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale);
    c.height = Math.round(H * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);
    this.#paint(g);
    this.cache = c;
    this.cacheScale = scale;
  }

  #paint(g) {
    const hz = this.horizon;
    const top = this.standsTop;
    const boardTop = hz - 30;
    const rnd = seeded(42);

    // Himmel
    const sky = g.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#040c1f');
    sky.addColorStop(1, '#0d2147');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, hz);
    g.fillStyle = '#fff';
    for (let i = 0; i < 40; i++) {
      g.globalAlpha = 0.25 + rnd() * 0.5;
      g.beginPath();
      g.arc(rnd() * W, rnd() * top * 0.9, rnd() * 1.1 + 0.3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    // Flutlichtmasten (2 große außen, 2 kleine hinten)
    const masts = [
      { x: 16, top: 40, h: 40, w: 54, big: true },
      { x: W - 16, top: 40, h: 40, w: 54, big: true },
      { x: 104, top: 96, h: 18, w: 28 },
      { x: W - 104, top: 96, h: 18, w: 28 },
    ];
    for (const m of masts) {
      g.strokeStyle = '#1b2a44';
      g.lineWidth = m.big ? 6 : 3;
      g.beginPath();
      g.moveTo(m.x, m.top + m.h);
      g.lineTo(m.x, hz);
      g.stroke();
    }
    // Rasen (vor der Tribüne, damit die Masten unten verdeckt sind)
    this.#paintGrass(g, hz);

    // Tribüne
    const stand = g.createLinearGradient(0, top, 0, boardTop);
    stand.addColorStop(0, '#0a1630');
    stand.addColorStop(1, '#13264a');
    g.fillStyle = stand;
    g.beginPath();
    g.moveTo(0, top + 14);
    g.lineTo(W, top + 14);
    g.lineTo(W, boardTop);
    g.lineTo(0, boardTop);
    g.closePath();
    g.fill();
    // Dach
    g.fillStyle = '#060e1f';
    g.fillRect(0, top - 6, W, 16);
    g.fillStyle = '#22385f';
    g.fillRect(0, top + 9, W, 2);

    // Zuschauer: Reihen aus Köpfen und Schals
    const shirtColors = ['#26365a', '#2f2f3f', '#3a2a2a', this.primaer, '#e6e6e6', '#203a2a'];
    for (let y = top + 24; y < boardTop - 4; y += 9) {
      const offset = ((y / 9) % 2) * 5;
      for (let x = -4 + offset; x < W + 4; x += 10) {
        if (rnd() < 0.08) continue; // Lücken
        g.fillStyle = shirtColors[Math.floor(rnd() * shirtColors.length)];
        g.fillRect(x - 3.5, y + 1, 7, 5);
        g.fillStyle = rnd() < 0.18 ? '#d9d9d9' : rnd() < 0.5 ? '#2b1e16' : '#5b4030';
        g.beginPath();
        g.arc(x, y, 2.8, 0, Math.PI * 2);
        g.fill();
        if (rnd() < 0.12) {
          // Mütze in Vereinsfarbe
          g.fillStyle = this.primaer;
          g.beginPath();
          g.arc(x, y - 1.2, 2.8, Math.PI, 0);
          g.fill();
        }
      }
    }
    // Banner an der Tribüne
    this.#banner(g, 18, top + 40, 170, 24, this.primaer, this.sekundaer, this.texts.verein);
    this.#banner(g, 202, top + 40, 170, 24, '#1f7a3a', '#ffffff', this.texts.gruss);

    // Flutlicht-Strahler oben an den Masten + Lichtkegel
    for (const m of masts) {
      g.fillStyle = '#1b2a44';
      g.fillRect(m.x - m.w / 2 - 3, m.top - 3, m.w + 6, m.h + 6);
      const cols = m.big ? 4 : 3, rows = m.big ? 3 : 2;
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
          const cx = m.x - m.w / 2 + (k + 0.5) * (m.w / cols);
          const cy = m.top + (r + 0.5) * (m.h / rows);
          g.fillStyle = '#fffbe8';
          g.beginPath();
          g.arc(cx, cy, m.big ? 4.6 : 2.8, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    g.globalCompositeOperation = 'lighter';
    for (const m of masts) {
      const r = m.big ? 260 : 130;
      const glow = g.createRadialGradient(m.x, m.top + m.h / 2, 0, m.x, m.top + m.h / 2, r);
      glow.addColorStop(0, 'rgba(255,248,220,0.55)');
      glow.addColorStop(0.15, 'rgba(255,248,220,0.18)');
      glow.addColorStop(1, 'rgba(255,248,220,0)');
      g.fillStyle = glow;
      g.fillRect(m.x - r, m.top + m.h / 2 - r, r * 2, r * 2);
    }
    // breite Lichtkegel auf den Rasen
    for (const side of [-1, 1]) {
      const mx = side < 0 ? 16 : W - 16;
      const cone = g.createLinearGradient(mx, 60, W / 2, H);
      cone.addColorStop(0, 'rgba(255,250,225,0.10)');
      cone.addColorStop(1, 'rgba(255,250,225,0)');
      g.fillStyle = cone;
      g.beginPath();
      g.moveTo(mx - 10 * side, 60);
      g.lineTo(mx + 8 * side, 60);
      g.lineTo(W / 2 + 160 * side, H);
      g.lineTo(W / 2 - 120 * side, H);
      g.closePath();
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';

    // Werbebanden mit Schneehaube
    this.#boards(g, boardTop, hz);
  }

  #paintGrass(g, hz) {
    const grass = g.createLinearGradient(0, hz, 0, H);
    grass.addColorStop(0, '#2a7f39');
    grass.addColorStop(1, '#2E8B3E');
    g.fillStyle = grass;
    g.fillRect(0, hz, W, H - hz);
    // Mähstreifen in Perspektive (nach vorn breiter)
    const n = 9;
    for (let i = 0; i < n; i++) {
      if (i % 2) continue;
      const y0 = hz + (H - hz) * (i / n) ** 1.5;
      const y1 = hz + (H - hz) * ((i + 1) / n) ** 1.5;
      g.fillStyle = 'rgba(255,255,255,0.05)';
      g.fillRect(0, y0, W, y1 - y0);
    }
    // leichter Schnee auf dem Rasen am Rand
    const rnd = seeded(99);
    g.fillStyle = 'rgba(245,249,255,0.55)';
    for (let i = 0; i < 90; i++) {
      const side = rnd() < 0.5 ? rnd() * 40 : W - rnd() * 40;
      g.beginPath();
      g.ellipse(side, hz + rnd() * (H - hz), 4 + rnd() * 10, 1.5 + rnd() * 3, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  #banner(g, x, y, w, h, bg, fg, text) {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(x + 2, y + 3, w, h);
    g.fillStyle = bg;
    g.fillRect(x, y, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 1.5;
    g.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
    g.fillStyle = fg;
    g.font = `700 ${h * 0.6}px Fredoka, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, x + w / 2, y + h / 2 + 1, w - 12);
  }

  #boards(g, top, bottom) {
    const h = bottom - top;
    const items = [
      { bg: this.sekundaer, fg: this.primaer, text: this.texts.verein },
      { bg: this.primaer, fg: this.sekundaer, text: this.texts.gruss },
      { bg: this.sekundaer, fg: this.primaer, text: this.texts.team },
      { bg: this.primaer, fg: this.sekundaer, text: this.texts.verein },
    ];
    const segW = W / items.length;
    items.forEach((it, i) => {
      const x = i * segW;
      g.fillStyle = it.bg;
      g.fillRect(x, top, segW, h);
      g.fillStyle = it.fg;
      g.font = `700 ${h * 0.48}px Fredoka, system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(it.text, x + segW / 2, top + h * 0.56, segW - 10);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(x + segW - 1, top, 1, h);
    });
    // Schatten unter den Banden
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, bottom, W, 4);
    // Schneehaube
    g.fillStyle = '#F5F9FF';
    g.beginPath();
    g.moveTo(0, top + 3);
    for (let x = 0; x <= W; x += 13) {
      g.quadraticCurveTo(x + 6.5, top - 6 - ((x * 7) % 5), x + 13, top + 2);
    }
    g.lineTo(W, top + 4);
    g.lineTo(0, top + 4);
    g.closePath();
    g.fill();
  }
}
