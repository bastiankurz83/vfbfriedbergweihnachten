// Die Weihnachts-Torhüter fürs Elfmeterschießen, aus einfachen Formen gezeichnet.
// Alle Figuren stehen mit den Füßen bei (0, 0) und sind ca. 100 px hoch.

import { poseFor } from './player-sprite.js';

const RAD = Math.PI / 180;
const easeOut = (t) => 1 - (1 - t) ** 3;

/**
 * Zustand eines Torhüters (wird vom Spiel verändert):
 *  type, x, y (Torlinie), homeX, targetX, dir (-1/0/1), diveP (0..1), jump (px), noseLost, noseFall
 */
export function createKeeper(type, x, y, sprite = null) {
  return {
    type, x, y, homeX: x, targetX: x, dir: 0, diveP: 0, diving: false, jump: 0,
    noseLost: false, noseFall: null, bubble: null, sprite,
  };
}

export function resetKeeper(k) {
  Object.assign(k, { x: k.homeX, targetX: k.homeX, dir: 0, diveP: 0, diving: false, jump: 0, noseLost: false, noseFall: null });
}

export function keeperSay(k, text, duration = 1.6) {
  k.bubble = { text, t: 0, duration };
}

export function updateKeeper(k, dt, diveDuration) {
  if (k.diving && k.diveP < 1) {
    k.diveP = Math.min(1, k.diveP + dt / diveDuration);
    k.x = k.homeX + (k.targetX - k.homeX) * easeOut(k.diveP);
  }
  if (k.bubble) {
    k.bubble.t += dt;
    if (k.bubble.t > k.bubble.duration) k.bubble = null;
  }
  if (k.noseFall) {
    const n = k.noseFall;
    n.vy += 600 * dt;
    n.x += n.vx * dt;
    n.y += n.vy * dt;
    n.rot += 8 * dt;
    if (n.y > k.y) { n.y = k.y; n.vy *= -0.3; n.vx *= 0.6; }
  }
}

/** Nase fällt ab (Schneemann bei einem Tor). */
export function dropNose(k, headX, headY) {
  // headY: Höhe der Nase relativ zur Torlinie (unskaliert)
  if (k.type !== 'schneemann' || k.noseLost) return;
  k.noseLost = true;
  k.noseFall = { x: headX, y: headY, vx: (Math.random() - 0.5) * 120, vy: -160, rot: 0 };
}

export function drawKeeper(ctx, k, time) {
  // Trainer: echte Spielfigur mit Foto
  if (k.type === 'trainer' && k.sprite) {
    const pose = k.diving
      ? poseFor('hecht', time, { progress: k.diveP, dir: k.dir || 1 })
      : poseFor('bereit', time);
    // beim Hechtsprung liegt der Oberkörper seitlich: Figur zurückversetzen, damit sie im Tor bleibt
    const shift = k.diving ? -k.dir * 38 * easeOut(k.diveP) : 0;
    k.sprite.draw(ctx, k.x + shift, k.y - k.jump * Math.sin(k.diveP * Math.PI * 0.5), 116, { pose, view: 'front' });
    drawBubble(ctx, k, k.x, k.y - 126);
    return;
  }

  const p = k.diving ? easeOut(k.diveP) : 0;
  const tilt = k.dir * p * 62 * RAD;
  const lift = k.jump * Math.sin(p * Math.PI * 0.5);
  const armUp = 55 + p * 115; // Grad: 55 = bereit, 170 = gestreckt über dem Kopf
  // Seite des Sprungs bekommt den längeren Arm
  const arms = k.dir >= 0 ? [armUp - p * 25, armUp] : [armUp, armUp - p * 25];

  const S = 1.1; // Größe passend zum Tor
  ctx.save();
  ctx.translate(k.x, k.y - 50 * S - lift);
  ctx.rotate(tilt);
  ctx.translate(0, 50 * S);
  ctx.scale(S, S);

  let headTop = -100;
  if (k.type === 'schneemann') headTop = drawSnowman(ctx, k, time, arms);
  else if (k.type === 'rentier') headTop = drawReindeer(ctx, k, time, arms);
  else headTop = drawSanta(ctx, k, time, arms);
  ctx.restore();

  // abgefallene Karottennase
  if (k.noseFall) {
    const n = k.noseFall;
    ctx.save();
    ctx.translate(n.x, n.y);
    ctx.rotate(n.rot);
    carrot(ctx, 0, 0, 1);
    ctx.restore();
  }
  drawBubble(ctx, k, k.x, k.y + headTop * S - 8);
}

// ---------- Bauteile ----------

function arm(ctx, sx, sy, angleDeg, side, len, color, width, glove) {
  const a = angleDeg * RAD;
  const ex = sx + Math.sin(a) * len * side;
  const ey = sy + Math.cos(a) * len;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  // Handschuh
  ctx.fillStyle = glove.fill;
  ctx.strokeStyle = glove.stroke;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ex, ey, glove.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Daumen
  ctx.beginPath();
  ctx.arc(ex - side * glove.r * 0.75, ey + glove.r * 0.2, glove.r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function eyes(ctx, x, y, gap, r = 2.2, color = '#111') {
  ctx.fillStyle = color;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + s * gap, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function carrot(ctx, x, y, dir) {
  ctx.fillStyle = '#ff8a1f';
  ctx.beginPath();
  ctx.moveTo(x, y - 3.2);
  ctx.lineTo(x + 15 * dir, y + 1.5);
  ctx.lineTo(x, y + 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d96a00';
  ctx.lineWidth = 1;
  ctx.stroke();
}

const KEEPER_GLOVE = { fill: '#ffffff', stroke: '#C8081B', r: 7.5 };

// ---------- Schneemann ----------
function drawSnowman(ctx, k, t, arms) {
  // lustiges Wackeln
  ctx.rotate(Math.sin(t * 4.2) * 0.07);
  const snow = '#F5F9FF';
  const shade = '#cfdcef';
  const ball = (y, r) => {
    const g = ctx.createRadialGradient(-r * 0.35, y - r * 0.4, r * 0.2, 0, y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, shade);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  ball(-22, 23);
  // Arme aus Ästen
  arm(ctx, -14, -60, arms[0], -1, 30, '#6b4423', 3.5, { fill: '#C8081B', stroke: '#8a0412', r: 6.5 });
  arm(ctx, 14, -60, arms[1], 1, 30, '#6b4423', 3.5, { fill: '#C8081B', stroke: '#8a0412', r: 6.5 });
  ball(-58, 17);
  // Knöpfe
  ctx.fillStyle = '#222';
  for (const y of [-64, -56, -48]) {
    ctx.beginPath();
    ctx.arc(0, y, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ball(-84, 13);
  // Schal
  ctx.fillStyle = '#C8081B';
  ctx.beginPath();
  ctx.roundRect(-13, -74, 26, 6, 3);
  ctx.fill();
  ctx.fillRect(5, -71, 6, 15);
  ctx.fillStyle = '#fff';
  ctx.fillRect(5, -62, 6, 2);
  // Gesicht
  eyes(ctx, 0, -88, 4.5, 1.9);
  if (!k.noseLost) carrot(ctx, 0, -83, 1);
  ctx.fillStyle = '#222';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(i * 3, -77 + Math.abs(i) * -0.9, 1, 0, Math.PI * 2);
    ctx.fill();
  }
  // Zylinder
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(-14, -97, 28, 3.5);
  ctx.fillRect(-9, -112, 18, 16);
  ctx.fillStyle = '#C8081B';
  ctx.fillRect(-9, -100, 18, 3);
  return -112;
}

// ---------- Rentier ----------
function drawReindeer(ctx, k, t, arms) {
  const brown = '#8b5a2b', dark = '#5e3a19', light = '#d9b48a';
  const bob = Math.sin(t * 5) * 1.5;
  // Beine
  ctx.strokeStyle = brown;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 8, -30);
    ctx.lineTo(s * 11, -4);
    ctx.stroke();
    ctx.fillStyle = '#2a1a0c';
    ctx.beginPath();
    ctx.ellipse(s * 11, -2, 6, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Körper im Torwarttrikot (grün)
  ctx.fillStyle = '#1f7a3a';
  ctx.beginPath();
  ctx.ellipse(0, -48 + bob, 19, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 15px Fredoka, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('R', 0, -46 + bob);
  arm(ctx, -15, -62 + bob, arms[0], -1, 26, '#1f7a3a', 7, KEEPER_GLOVE);
  arm(ctx, 15, -62 + bob, arms[1], 1, 26, '#1f7a3a', 7, KEEPER_GLOVE);

  const hy = -84 + bob;
  // Geweih (wippt, um abzulenken)
  const sway = Math.sin(t * 6) * 0.25;
  ctx.strokeStyle = dark;
  ctx.lineWidth = 3;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * 8, hy - 12);
    ctx.rotate(s * (0.35 + sway));
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(s * 4, -22);
    ctx.moveTo(s * 1.5, -8);
    ctx.lineTo(s * 10, -13);
    ctx.moveTo(s * 3, -15);
    ctx.lineTo(s * -3, -22);
    ctx.moveTo(s * 3.5, -18);
    ctx.lineTo(s * 11, -25);
    ctx.stroke();
    ctx.restore();
  }
  // Ohren
  ctx.fillStyle = brown;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 15, hy - 6, 7, 3.5, s * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Kopf
  ctx.fillStyle = brown;
  ctx.beginPath();
  ctx.ellipse(0, hy, 14, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.ellipse(0, hy + 8, 10, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Augen
  ctx.fillStyle = '#fff';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * 5.5, hy - 4, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  eyes(ctx, 0.6, hy - 3.6, 5.5, 1.8);
  // rote Nase mit Leuchten
  const glow = ctx.createRadialGradient(0, hy + 5, 0, 0, hy + 5, 12);
  glow.addColorStop(0, 'rgba(255,60,60,0.6)');
  glow.addColorStop(1, 'rgba(255,60,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, hy + 5, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e0141e';
  ctx.beginPath();
  ctx.arc(0, hy + 5, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.arc(-1.6, hy + 3.4, 1.4, 0, Math.PI * 2);
  ctx.fill();
  return hy - 38;
}

// ---------- Weihnachtsmann ----------
function drawSanta(ctx, k, t, arms) {
  const red = '#d0101e', fur = '#ffffff';
  // Stiefel und Beine
  for (const s of [-1, 1]) {
    ctx.fillStyle = red;
    ctx.fillRect(s * 10 - 5, -28, 10, 22);
    ctx.fillStyle = '#151515';
    ctx.beginPath();
    ctx.roundRect(s * 10 - 7 + s * 2, -10, 14, 10, 3);
    ctx.fill();
  }
  // Mantel mit Bauch
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.ellipse(0, -48, 25, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.roundRect(-24, -30, 48, 7, 3.5);
  ctx.fill();
  ctx.fillRect(-3, -72, 6, 44);
  // Gürtel
  ctx.fillStyle = '#151515';
  ctx.fillRect(-25, -49, 50, 7);
  ctx.strokeStyle = '#F2C14E';
  ctx.lineWidth = 2;
  ctx.strokeRect(-5, -50, 10, 9);
  arm(ctx, -19, -64, arms[0], -1, 26, red, 9, { fill: '#151515', stroke: '#000', r: 7 });
  arm(ctx, 19, -64, arms[1], 1, 26, red, 9, { fill: '#151515', stroke: '#000', r: 7 });

  const hy = -84;
  // Gesicht
  ctx.fillStyle = '#f3c9a6';
  ctx.beginPath();
  ctx.arc(0, hy, 13, 0, Math.PI * 2);
  ctx.fill();
  // Bart
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.moveTo(-14, hy - 1);
  ctx.quadraticCurveTo(-18, hy + 20, 0, hy + 26);
  ctx.quadraticCurveTo(18, hy + 20, 14, hy - 1);
  ctx.quadraticCurveTo(0, hy + 8, -14, hy - 1);
  ctx.fill();
  // Schnurrbart
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 5, hy + 4, 6, 3, s * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#e8908a';
  ctx.beginPath();
  ctx.arc(0, hy + 1, 3, 0, Math.PI * 2);
  ctx.fill();
  eyes(ctx, 0, hy - 4, 5, 1.9);
  // Mütze
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.moveTo(-14, hy - 8);
  ctx.quadraticCurveTo(-4, hy - 34, 18, hy - 26);
  ctx.lineTo(14, hy - 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.roundRect(-15, hy - 12, 30, 7, 3.5);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(19, hy - 26, 4.5, 0, Math.PI * 2);
  ctx.fill();
  return hy - 32;
}

// ---------- Sprechblase ----------
function drawBubble(ctx, k, x, y) {
  if (!k.bubble) return;
  const b = k.bubble;
  const a = Math.min(1, b.t * 6, (b.duration - b.t) * 4);
  ctx.save();
  ctx.globalAlpha = Math.max(0, a);
  ctx.font = '700 17px Fredoka, system-ui, sans-serif';
  const w = Math.min(260, ctx.measureText(b.text).width + 24);
  const h = 32;
  // im Bild halten
  const bx = Math.max(8 + w / 2, Math.min(390 - 8 - w / 2, x));
  const by = Math.max(110, y - h);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0B1D3A';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(bx - w / 2, by - h / 2, w, h, 14);
  ctx.moveTo(x - 6, by + h / 2 - 1);
  ctx.lineTo(x, by + h / 2 + 10);
  ctx.lineTo(x + 6, by + h / 2 - 1);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(x - 5, by + h / 2 - 3, 10, 4);
  ctx.fillStyle = '#0B1D3A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(b.text, bx, by + 1, w - 16);
  ctx.restore();
}
