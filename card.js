// Persönliche Weihnachtskarte (1080 × 1350) zum Speichern und Teilen.

const CW = 1080;
const CH = 1350;
const FONT = 'Fredoka, system-ui, sans-serif';

const imageCache = new Map();
function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (!imageCache.has(src)) {
    imageCache.set(
      src,
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      }),
    );
  }
  return imageCache.get(src);
}

// fester Zufall, damit die Karte immer gleich aussieht
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Zusatzspruch je nach Punktzahl. */
function spruch(result) {
  if (result.spiel === 'elfmeter') {
    if (result.punkte >= 3000) return 'Weltklasse vom Punkt!';
    if (result.punkte >= 1500) return 'Eiskalt vor dem Tor!';
    return 'Starke Schüsse!';
  }
  if (result.punkte >= 400) return 'Unbezwingbar im Tor!';
  if (result.punkte >= 150) return 'Was für Reflexe!';
  return 'Starke Paraden!';
}

/**
 * Zeichnet die Karte.
 * @param canvas  Ziel-Canvas (wird auf 1080 × 1350 gesetzt)
 * @param o       { data, player, result, record }
 */
export async function drawCard(canvas, { data, player, result, record }) {
  canvas.width = CW;
  canvas.height = CH;
  const g = canvas.getContext('2d');
  const farben = data.farben ?? {};
  const rot = farben.primaer ?? '#C8081B';
  const gold = farben.gold ?? '#F2C14E';
  const nacht = farben.nacht ?? '#0B1D3A';

  if (document.fonts?.load) {
    await Promise.all([document.fonts.load(`700 40px ${FONT}`), document.fonts.load(`600 40px ${FONT}`)]).catch(() => {});
  }
  const [logo, photo, trainerPhoto] = await Promise.all([
    loadImage(data.logo),
    loadImage(player.foto),
    loadImage(data.trainer?.foto),
  ]);

  // ---------- Hintergrund ----------
  const bg = g.createLinearGradient(0, 0, 0, CH);
  bg.addColorStop(0, '#06122a');
  bg.addColorStop(0.55, nacht);
  bg.addColorStop(1, '#16336a');
  g.fillStyle = bg;
  g.fillRect(0, 0, CW, CH);
  // Lichtschein hinter dem Foto
  const glow = g.createRadialGradient(CW / 2, 620, 40, CW / 2, 620, 520);
  glow.addColorStop(0, 'rgba(255,240,200,0.22)');
  glow.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, CW, CH);

  const rnd = seeded(2026);
  // Sterne
  for (let i = 0; i < 90; i++) {
    g.globalAlpha = 0.3 + rnd() * 0.6;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(rnd() * CW, rnd() * CH, 0.8 + rnd() * 2.2, 0, Math.PI * 2);
    g.fill();
  }
  // Schneeflocken
  for (let i = 0; i < 22; i++) {
    g.globalAlpha = 0.18 + rnd() * 0.3;
    snowflake(g, rnd() * CW, rnd() * CH, 10 + rnd() * 26);
  }
  g.globalAlpha = 1;
  // Schneehügel unten
  g.fillStyle = 'rgba(245,249,255,0.10)';
  g.beginPath();
  g.moveTo(0, CH);
  g.lineTo(0, CH - 150);
  g.quadraticCurveTo(CW * 0.3, CH - 230, CW * 0.6, CH - 150);
  g.quadraticCurveTo(CW * 0.85, CH - 90, CW, CH - 170);
  g.lineTo(CW, CH);
  g.fill();

  // goldener Rahmen
  g.strokeStyle = gold;
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(30, 30, CW - 60, CH - 60, 44);
  g.stroke();
  g.globalAlpha = 0.45;
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(48, 48, CW - 96, CH - 96, 32);
  g.stroke();
  g.globalAlpha = 1;

  // ---------- Logo ----------
  g.fillStyle = '#ffffff';
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 24;
  g.beginPath();
  g.arc(CW / 2, 168, 104, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  if (logo) {
    const w = 184;
    const h = (w * logo.naturalHeight) / logo.naturalWidth;
    g.drawImage(logo, CW / 2 - w / 2, 168 - h / 2 + 4, w, h);
  }

  // ---------- Gruß ----------
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  text(g, 'Frohe Weihnachten,', CW / 2, 342, 62, '#ffffff', { stroke: 'rgba(0,0,0,0.35)' });
  text(g, `${player.vorname}!`, CW / 2, 428, 88, gold, { stroke: rot, strokeW: 10, maxW: CW - 160 });

  // ---------- Foto ----------
  const pc = { x: CW / 2, y: 618, r: 132 };
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 30;
  g.fillStyle = gold;
  g.beginPath();
  g.arc(pc.x, pc.y, pc.r + 16, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  const ring = g.createLinearGradient(pc.x - pc.r, pc.y - pc.r, pc.x + pc.r, pc.y + pc.r);
  ring.addColorStop(0, '#fff3c4');
  ring.addColorStop(0.5, gold);
  ring.addColorStop(1, '#b98a1e');
  g.fillStyle = ring;
  g.beginPath();
  g.arc(pc.x, pc.y, pc.r + 16, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.beginPath();
  g.arc(pc.x, pc.y, pc.r, 0, Math.PI * 2);
  g.clip();
  if (photo) {
    const s = Math.min(photo.naturalWidth, photo.naturalHeight);
    g.drawImage(photo, (photo.naturalWidth - s) / 2, (photo.naturalHeight - s) / 2, s, s, pc.x - pc.r, pc.y - pc.r, pc.r * 2, pc.r * 2);
  } else {
    g.fillStyle = rot;
    g.fillRect(pc.x - pc.r, pc.y - pc.r, pc.r * 2, pc.r * 2);
    const ini = player.vorname.split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    text(g, ini, pc.x, pc.y + 6, 120, '#ffffff');
  }
  g.restore();
  // Rückennummer
  const nb = { x: pc.x + pc.r * 0.78, y: pc.y + pc.r * 0.78, r: 50 };
  g.fillStyle = rot;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(nb.x, nb.y, nb.r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  text(g, String(player.nummer), nb.x, nb.y + 3, player.nummer >= 10 ? 46 : 54, '#ffffff');

  if (player.positionText) text(g, player.positionText, CW / 2, 800, 34, '#cfe0ff', { weight: 600 });

  // ---------- Ergebnis ----------
  const spielName = result.spiel === 'elfmeter' ? 'Elfmeterschießen' : 'Torwart-Challenge';
  text(g, spielName, CW / 2, 858, 40, 'rgba(255,255,255,0.88)', { weight: 600 });
  text(g, `${result.punkte.toLocaleString('de-DE')} Punkte`, CW / 2, 940, 92, gold, { stroke: 'rgba(0,0,0,0.45)', strokeW: 10 });

  // Abzeichen: Rekord / Trainer-Bezwinger, sonst ein Spruch
  const badges = [];
  if (record) badges.push({ text: '⭐ Neuer Rekord!', bg: gold, fg: nacht });
  if (result.trainerBezwinger) {
    badges.push({ text: `🏆 Trainer-Bezwinger${player.geschlecht === 'w' ? 'in' : ''}`, bg: rot, fg: '#ffffff' });
  }
  if (!badges.length) badges.push({ text: spruch(result), bg: 'rgba(255,255,255,0.12)', fg: '#ffffff', border: gold });
  drawBadges(g, badges, CW / 2, 1026);

  // persönlicher Gruß
  if (player.gruss) {
    g.font = `600 34px ${FONT}`;
    const lines = wrap(g, `„${player.gruss}“`, CW - 220).slice(0, 2);
    lines.forEach((line, i) => text(g, line, CW / 2, 1092 + i * 44, 34, '#ffffff', { weight: 600 }));
  }

  // ---------- Trainer ----------
  const fy = 1246;
  g.strokeStyle = 'rgba(242,193,78,0.5)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(160, fy - 64);
  g.lineTo(CW - 160, fy - 64);
  g.stroke();
  const trainerName = data.trainer?.name ?? 'Trainer';
  const line1 = `Dein Trainer ${trainerName}`;
  const line2 = `${data.verein ?? ''} ${data.mannschaft ?? ''}`.trim();
  g.font = `700 36px ${FONT}`;
  const tw = Math.max(g.measureText(line1).width, (g.font = `600 28px ${FONT}`, g.measureText(line2).width));
  const tr = 46;
  const startX = CW / 2 - (tr * 2 + 24 + tw) / 2;
  const tc = { x: startX + tr, y: fy };
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(tc.x, tc.y, tr + 5, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.beginPath();
  g.arc(tc.x, tc.y, tr, 0, Math.PI * 2);
  g.clip();
  if (trainerPhoto) g.drawImage(trainerPhoto, tc.x - tr, tc.y - tr, tr * 2, tr * 2);
  else {
    g.fillStyle = rot;
    g.fillRect(tc.x - tr, tc.y - tr, tr * 2, tr * 2);
  }
  g.restore();
  g.textAlign = 'left';
  text(g, line1, tc.x + tr + 24, fy - 18, 36, '#ffffff', { align: 'left' });
  text(g, line2, tc.x + tr + 24, fy + 24, 28, '#cfe0ff', { align: 'left', weight: 600 });
  g.textAlign = 'center';
  return canvas;
}

function text(g, str, x, y, size, color, { stroke, strokeW = 8, weight = 700, maxW, align = 'center' } = {}) {
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  // zu lange Texte verkleinern
  if (maxW) {
    let s = size;
    while (g.measureText(str).width > maxW && s > 30) {
      s -= 4;
      g.font = `${weight} ${s}px ${FONT}`;
    }
  }
  if (stroke) {
    g.lineJoin = 'round';
    g.lineWidth = strokeW;
    g.strokeStyle = stroke;
    g.strokeText(str, x, y);
  }
  g.fillStyle = color;
  g.fillText(str, x, y);
}

function wrap(g, str, maxW) {
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawBadges(g, badges, cx, y) {
  const h = 66;
  const gap = 22;
  g.font = `700 34px ${FONT}`;
  const widths = badges.map((b) => g.measureText(b.text).width + 56);
  let x = cx - (widths.reduce((a, b) => a + b, 0) + gap * (badges.length - 1)) / 2;
  badges.forEach((b, i) => {
    const w = widths[i];
    g.fillStyle = b.bg;
    g.beginPath();
    g.roundRect(x, y - h / 2, w, h, h / 2);
    g.fill();
    if (b.border) {
      g.strokeStyle = b.border;
      g.lineWidth = 3;
      g.stroke();
    }
    text(g, b.text, x + w / 2, y + 2, 34, b.fg);
    x += w + gap;
  });
}

function snowflake(g, x, y, r) {
  g.save();
  g.translate(x, y);
  g.strokeStyle = '#ffffff';
  g.lineWidth = Math.max(1.5, r / 9);
  g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -r);
    g.moveTo(0, -r * 0.55);
    g.lineTo(-r * 0.22, -r * 0.75);
    g.moveTo(0, -r * 0.55);
    g.lineTo(r * 0.22, -r * 0.75);
    g.stroke();
  }
  g.restore();
}

/**
 * Teilt die Karte (WhatsApp, Fotos …) über das Teilen-Menü des Handys.
 * Ohne Teilen-Funktion wird sie als PNG heruntergeladen.
 * @returns 'geteilt' | 'abgebrochen' | 'heruntergeladen'
 */
export async function shareCard(canvas, player) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const name = `weihnachtskarte-${player.id}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Frohe Weihnachten!', text: `Frohe Weihnachten von ${player.vorname}! ⚽🎄` });
      return 'geteilt';
    } catch (err) {
      if (err?.name === 'AbortError') return 'abgebrochen';
      // sonst unten herunterladen
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'heruntergeladen';
}
