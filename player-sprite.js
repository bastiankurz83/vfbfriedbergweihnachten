// Spielfigur aus Foto-Kopf, VfB-Trikot und Rückennummer – komplett im Canvas gezeichnet.
//
// Koordinaten: Die Figur wird in Einheiten ihrer eigenen Höhe gebaut (Füße bei y = 0,
// Scheitel bei y = -1). draw() skaliert auf die gewünschte Höhe in Weltkoordinaten.
// Kopf ≈ 40 % der Figurhöhe (Comic-Stil), damit die Fotos gut zu erkennen sind.
//
// Varianten: 'feld' (Feldspieler) und 'torwart'
// Ansichten: 'front' (Torwart-Challenge) und 'back' (Elfmeter, Blick von hinten)
// Posen:     siehe POSES und poseFor() unten

const RAD = Math.PI / 180;

// ---------- Maße (Anteile der Figurhöhe) ----------
const M = {
  headR: 0.2,
  neck: 0.035,          // so weit überlappt der Kopf den Kragen
  torso: 0.29,          // Hüfte → Schulter
  shoulderW: 0.15,      // halbe Schulterbreite
  hipW: 0.065,          // Abstand Beinansatz von der Mitte
  waistW: 0.12,         // halbe Breite unten am Trikot
  upperArm: 0.12,
  foreArm: 0.11,
  armW: 0.07,
  thigh: 0.13,
  shin: 0.13,
  legW: 0.08,
  shortsLen: 0.09,
};

// ---------- Hilfen ----------
function shade(hex, f) {
  // f < 0 dunkler, f > 0 heller
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const t = f < 0 ? 0 : 255;
  const p = Math.abs(f);
  r = Math.round((t - r) * p + r);
  g = Math.round((t - g) * p + g);
  b = Math.round((t - b) * p + b);
  return `rgb(${r},${g},${b})`;
}

/** Punkt am Ende eines Gliedes. angle in Grad: 0 = nach unten, 90 = nach außen, 180 = nach oben. */
function limbEnd(x, y, angleDeg, len, side) {
  const a = angleDeg * RAD;
  return { x: x + Math.sin(a) * len * side, y: y + Math.cos(a) * len };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpPose(p, q, t) {
  const out = {};
  for (const k of Object.keys(p)) {
    const a = p[k], b = q[k] ?? a;
    out[k] = Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], t)) : lerp(a, b, t);
  }
  return out;
}

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// ---------- Posen ----------
// lArm/rArm: [Oberarm-Winkel, Ellenbogen-Beugung]
// lLeg/rLeg: [Oberschenkel-Winkel, Knie-Beugung, Unterschenkel-Länge (1 = normal, negativ = Fuß hinten hoch)]
// tilt: Neigung des Oberkörpers (Grad, + = nach rechts), headTilt: Kopfneigung, lift: Sprunghöhe, reach: Armlänge
const BASE = {
  lArm: [14, 10], rArm: [14, 10],
  lLeg: [4, 0, 1], rLeg: [4, 0, 1],
  tilt: 0, headTilt: 0, lift: 0,
  reach: 1, // Armlänge (1 = normal; beim Hechtsprung gestreckt, damit die Hände über den Kopf hinausreichen)
};

export const POSES = {
  // Feldspieler
  stand: { ...BASE },
  jubel: { ...BASE, reach: 1.2, lArm: [150, -15], rArm: [150, -15], lLeg: [10, -10, 1], rLeg: [10, -10, 1] },
  traurig: { ...BASE, lArm: [4, 4], rArm: [4, 4], headTilt: -8, tilt: 0 },
  ausholen: { ...BASE, lArm: [55, 10], rArm: [35, 30], lLeg: [2, 0, 1], rLeg: [8, 60, -0.55], tilt: -6 },
  schuss: { ...BASE, lArm: [70, 0], rArm: [25, 40], lLeg: [-4, 0, 1], rLeg: [-12, 0, 0.35], tilt: 8 },

  // Torwart
  bereit: { ...BASE, reach: 1.15, lArm: [62, 50], rArm: [62, 50], lLeg: [24, -40, 1], rLeg: [24, -40, 1] },
  hecht: { ...BASE, reach: 1.5, lArm: [166, 0], rArm: [150, 4], lLeg: [10, -10, 1], rLeg: [30, -25, 1] },
  fangen: { ...BASE, reach: 1.15, lArm: [40, 105], rArm: [40, 105], lLeg: [16, -26, 1], rLeg: [16, -26, 1] },
};

/**
 * Liefert die Pose für einen Zustand und eine Zeit (Sekunden).
 *  state: 'stand' | 'anlauf' | 'schuss' | 'jubel' | 'traurig' | 'bereit' | 'hecht' | 'fangen'
 *  t:     Zeit seit Beginn des Zustands
 *  opts.dir: Richtung beim Hechtsprung (-1 links, 1 rechts), opts.progress: 0..1 für Schuss/Hecht
 */
export function poseFor(state, t = 0, opts = {}) {
  switch (state) {
    case 'anlauf': {
      // Laufbewegung von hinten: Beine abwechselnd, Arme pendeln gegengleich
      const s = Math.sin(t * 11);
      return {
        ...BASE,
        lArm: [20 + s * 22, 40], rArm: [20 - s * 22, 40],
        lLeg: [4, Math.max(0, s) * 50, 1 - Math.max(0, s) * 1.4],
        rLeg: [4, Math.max(0, -s) * 50, 1 - Math.max(0, -s) * 1.4],
        lift: Math.abs(s) * 0.03,
      };
    }
    case 'schuss': {
      // progress 0..0.5: ausholen, 0.5..1: durchziehen
      const p = opts.progress ?? 1;
      return p < 0.5
        ? lerpPose(POSES.stand, POSES.ausholen, easeInOut(p * 2))
        : lerpPose(POSES.ausholen, POSES.schuss, easeInOut((p - 0.5) * 2));
    }
    case 'jubel': {
      const hop = Math.abs(Math.sin(t * 7));
      const pose = { ...POSES.jubel, lift: hop * 0.1 };
      pose.lArm = [150 + Math.sin(t * 14) * 12, -15];
      pose.rArm = [150 - Math.sin(t * 14) * 12, -15];
      return pose;
    }
    case 'traurig':
      return { ...POSES.traurig, headTilt: -8 + Math.sin(t * 2) * 3 };
    case 'bereit': {
      // leichtes Wippen auf der Linie
      const s = Math.sin(t * 6);
      const pose = lerpPose(POSES.bereit, { ...POSES.bereit, lLeg: [26, -46, 1], rLeg: [26, -46, 1] }, (s + 1) / 2);
      pose.tilt = s * 2;
      return pose;
    }
    case 'hecht': {
      const p = easeInOut(Math.min(1, opts.progress ?? 1));
      const dir = opts.dir ?? 1;
      const pose = lerpPose(POSES.bereit, POSES.hecht, p);
      // Arme zur Sprungseite länger ausstrecken
      if (dir > 0) [pose.lArm, pose.rArm] = [pose.rArm, pose.lArm];
      pose.tilt = dir * 75 * p;
      pose.lift = 0.12 * Math.sin(p * Math.PI);
      pose.airborne = p > 0.05;
      return pose;
    }
    case 'fangen':
      return { ...POSES.fangen };
    case 'stand':
    default: {
      const pose = { ...POSES.stand };
      const breathe = Math.sin(t * 2.2);
      pose.lArm = [14 + breathe * 2, 10];
      pose.rArm = [14 + breathe * 2, 10];
      pose.headTilt = breathe * 1.5;
      return pose;
    }
  }
}

// ---------- Kopf (Foto oder Initialen) ----------
const HEAD_PX = 256;

function buildHead(photo, player, colors) {
  const c = document.createElement('canvas');
  c.width = c.height = HEAD_PX;
  const g = c.getContext('2d');
  const r = HEAD_PX / 2;
  g.save();
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.clip();
  if (photo && photo.naturalWidth) {
    // Foto zentriert und quadratisch einpassen
    const s = Math.min(photo.naturalWidth, photo.naturalHeight);
    g.drawImage(photo, (photo.naturalWidth - s) / 2, (photo.naturalHeight - s) / 2, s, s, 0, 0, HEAD_PX, HEAD_PX);
  } else {
    g.fillStyle = colors.primaer;
    g.fillRect(0, 0, HEAD_PX, HEAD_PX);
    const name = player?.vorname ?? '?';
    const ini = name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    g.fillStyle = colors.sekundaer;
    g.font = `700 ${HEAD_PX * 0.42}px Fredoka, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ini, r, r * 1.06);
  }
  g.restore();
  return c;
}

// ---------- Die Figur ----------
export class PlayerSprite {
  /**
   * @param {object} player   Eintrag aus players.json (vorname, nummer, …)
   * @param {object} options
   *   photo:   geladenes HTMLImageElement (oder null → Initialen)
   *   logo:    geladenes Trikot-Logo (logo-trikot.png), optional
   *   colors:  farben aus players.json
   *   variant: 'feld' | 'torwart'
   */
  constructor(player, { photo = null, logo = null, colors = {}, variant = 'feld' } = {}) {
    this.player = player;
    this.variant = variant;
    this.logo = logo;
    this.colors = {
      primaer: colors.primaer ?? '#C8081B',
      sekundaer: colors.sekundaer ?? '#FFFFFF',
      akzent: colors.akzent ?? '#111111',
    };
    this.head = buildHead(photo, player, this.colors);
  }

  /** Neu laden, falls das Foto erst später fertig wird. */
  setPhoto(photo) {
    this.head = buildHead(photo, this.player, this.colors);
  }

  /**
   * Zeichnet die Figur.
   * @param ctx
   * @param x, y   Fußpunkt (Mitte zwischen den Füßen) in Weltkoordinaten
   * @param height Figurhöhe in Weltkoordinaten
   * @param o      { view: 'front'|'back', pose: Objekt aus poseFor(), shadow: true, flip: false,
   *                 armsFront: Arme auch in der Rückansicht vor dem Körper (Torwart) }
   */
  draw(ctx, x, y, height, o = {}) {
    const view = o.view ?? 'front';
    const pose = { ...BASE, ...(o.pose ?? poseFor('stand')) };
    const isKeeper = this.variant === 'torwart';
    const col = this.colors;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(height * (o.flip ? -1 : 1), height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Schatten auf dem Boden (bleibt am Boden, auch beim Sprung)
    if (o.shadow !== false) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.2 - pose.lift * 0.6, 0.035, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Beine relativ zur Hüfte berechnen, dann Hüfte so setzen, dass die Füße auf dem Boden stehen
    const legs = [-1, 1].map((side) => {
      const [a, bend, shinScale] = side < 0 ? pose.lLeg : pose.rLeg;
      const hip = { x: side * M.hipW, y: 0 };
      const knee = limbEnd(hip.x, hip.y, a, M.thigh, side);
      const foot = limbEnd(knee.x, knee.y, a + bend, M.shin * shinScale, side);
      return { side, hip, knee, foot, raised: shinScale < 0.6 };
    });
    const groundFoot = Math.max(...legs.filter((l) => !l.raised).map((l) => l.foot.y), M.thigh + M.shin * 0.5);
    const hipY = -groundFoot - pose.lift;

    ctx.translate(0, hipY);
    ctx.rotate(pose.tilt * RAD);

    const legColor = col.akzent; // Winter-Leggings
    const sockColor = isKeeper ? col.akzent : col.primaer;
    const shortsColor = isKeeper ? col.akzent : col.sekundaer;
    const shirt = col.primaer;
    const sleeve = isKeeper ? col.akzent : col.primaer;

    // ----- Beine -----
    // angehobenes Bein (von hinten gesehen) hinter dem Körper zeichnen
    const order = [...legs].sort((p, q) => Number(q.raised) - Number(p.raised));
    for (const l of order) this.#drawLeg(ctx, l, legColor, sockColor);

    // ----- Hose -----
    ctx.fillStyle = shortsColor;
    ctx.beginPath();
    ctx.moveTo(-M.waistW - 0.005, -0.02);
    ctx.lineTo(M.waistW + 0.005, -0.02);
    ctx.lineTo(M.waistW + 0.02, M.shortsLen - 0.03);
    ctx.lineTo(0.012, M.shortsLen - 0.035);
    ctx.lineTo(0, 0.025);
    ctx.lineTo(-0.012, M.shortsLen - 0.035);
    ctx.lineTo(-M.waistW - 0.02, M.shortsLen - 0.03);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 0.006;
    ctx.stroke();
    if (isKeeper) {
      // rote Seitenstreifen an der Torwarthose
      ctx.strokeStyle = col.primaer;
      ctx.lineWidth = 0.012;
      ctx.beginPath();
      ctx.moveTo(-M.waistW + 0.006, -0.01); ctx.lineTo(-M.waistW - 0.01, M.shortsLen - 0.04);
      ctx.moveTo(M.waistW - 0.006, -0.01); ctx.lineTo(M.waistW + 0.01, M.shortsLen - 0.04);
      ctx.stroke();
    }

    // ----- Oberkörper -----
    const sy = -M.torso; // Schulterhöhe
    const torsoPath = () => {
      ctx.beginPath();
      ctx.moveTo(-M.waistW, 0.005);
      ctx.lineTo(-M.shoulderW - 0.01, sy + 0.05);
      ctx.quadraticCurveTo(-M.shoulderW, sy, -M.shoulderW + 0.05, sy - 0.005);
      ctx.lineTo(M.shoulderW - 0.05, sy - 0.005);
      ctx.quadraticCurveTo(M.shoulderW, sy, M.shoulderW + 0.01, sy + 0.05);
      ctx.lineTo(M.waistW, 0.005);
      ctx.closePath();
    };

    const shoulders = [-1, 1].map((side) => ({ side, x: side * (M.shoulderW - 0.02), y: sy + 0.035 }));
    const arms = shoulders.map((s) => {
      const [a, bend] = s.side < 0 ? pose.lArm : pose.rArm;
      const elbow = limbEnd(s.x, s.y, a, M.upperArm * pose.reach, s.side);
      const hand = limbEnd(elbow.x, elbow.y, a + bend, M.foreArm * pose.reach, s.side);
      return { ...s, elbow, hand, up: a > 100 };
    });

    // Arme hinter dem Körper? (von hinten gesehen liegen nach vorn gestreckte Arme hinter dem Rücken)
    const armsBehind = view === 'back' && !o.armsFront;
    if (armsBehind) for (const arm of arms) this.#drawArm(ctx, arm, sleeve, isKeeper, true);

    const grad = ctx.createLinearGradient(-M.shoulderW, 0, M.shoulderW, 0);
    grad.addColorStop(0, shade(shirt, -0.18));
    grad.addColorStop(0.45, shirt);
    grad.addColorStop(1, shade(shirt, -0.25));
    ctx.fillStyle = grad;
    torsoPath();
    ctx.fill();

    // Trikot-Details im Rumpf (geclippt)
    ctx.save();
    torsoPath();
    ctx.clip();
    if (isKeeper) {
      // Torwarttrikot: dunkle Schulterpasse, Vereinsfarbe am Körper
      ctx.fillStyle = col.akzent;
      ctx.beginPath();
      ctx.moveTo(-0.3, sy - 0.05);
      ctx.lineTo(0.3, sy - 0.05);
      ctx.lineTo(0.3, sy + 0.07);
      ctx.lineTo(0, sy + 0.1);
      ctx.lineTo(-0.3, sy + 0.07);
      ctx.closePath();
      ctx.fill();
    }
    // weißes Brustband wie im Vereinslogo
    if (view === 'front') {
      ctx.fillStyle = col.sekundaer;
      ctx.fillRect(-0.3, sy + 0.115, 0.6, 0.032);
    }
    ctx.restore();

    // Kragen
    ctx.strokeStyle = col.sekundaer;
    ctx.lineWidth = 0.014;
    ctx.beginPath();
    if (view === 'front') {
      ctx.moveTo(-0.055, sy + 0.002);
      ctx.lineTo(0, sy + 0.045);
      ctx.lineTo(0.055, sy + 0.002);
    } else {
      ctx.moveTo(-0.06, sy + 0.004);
      ctx.quadraticCurveTo(0, sy + 0.022, 0.06, sy + 0.004);
    }
    ctx.stroke();

    // Logo und Nummer
    if (view === 'front') {
      this.#drawLogo(ctx, -0.06, sy + 0.078, 0.06); // auf der linken Brust (vom Spieler aus)
      this.#drawNumber(ctx, 0, sy + 0.215, 0.1);
    } else {
      this.#drawName(ctx, 0, sy + 0.07);
      this.#drawNumber(ctx, 0, sy + 0.18, 0.15);
    }

    if (!armsBehind) for (const arm of arms) this.#drawArm(ctx, arm, sleeve, isKeeper, !arm.up);

    // ----- Kopf -----
    const headY = sy + M.neck - M.headR; // Kopfmitte; Kopf sitzt leicht auf dem Kragen
    ctx.save();
    ctx.translate(0, headY + M.headR);
    ctx.rotate(pose.headTilt * RAD);
    ctx.translate(0, -M.headR);
    if (o.flip) ctx.scale(-1, 1); // Foto nie spiegeln
    // weißer Rand + leichter Schatten
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.arc(0.006, 0.01, M.headR + 0.012, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col.sekundaer;
    ctx.beginPath();
    ctx.arc(0, 0, M.headR + 0.012, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(this.head, -M.headR, -M.headR, M.headR * 2, M.headR * 2);
    ctx.restore();

    // Arme nach oben (Jubel/Hecht) von vorn: Hände über den Kopf zeichnen
    if (!armsBehind) for (const arm of arms) if (arm.up) this.#drawHand(ctx, arm.hand, isKeeper);

    ctx.restore();
  }

  #drawLeg(ctx, l, legColor, sockColor) {
    const w = M.legW;
    // Oberschenkel + Unterschenkel (Leggings)
    ctx.strokeStyle = legColor;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(l.hip.x, l.hip.y);
    ctx.lineTo(l.knee.x, l.knee.y);
    ctx.lineTo(l.foot.x, l.foot.y);
    ctx.stroke();
    // Stutzen über dem Unterschenkel
    const sx = lerp(l.knee.x, l.foot.x, 0.25), syy = lerp(l.knee.y, l.foot.y, 0.25);
    ctx.strokeStyle = sockColor;
    ctx.lineWidth = w * 0.98;
    ctx.beginPath();
    ctx.moveTo(sx, syy);
    ctx.lineTo(l.foot.x, l.foot.y);
    ctx.stroke();
    ctx.strokeStyle = this.colors.sekundaer;
    ctx.lineWidth = w * 0.98;
    ctx.lineCap = 'butt';
    const ex = lerp(sx, l.foot.x, 0.12), ey = lerp(syy, l.foot.y, 0.12);
    ctx.beginPath();
    ctx.moveTo(sx, syy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.lineCap = 'round';
    // Schuh
    ctx.fillStyle = '#151515';
    ctx.beginPath();
    ctx.ellipse(l.foot.x, l.foot.y + 0.004, w * 0.62, w * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; // Glanzlicht
    ctx.beginPath();
    ctx.ellipse(l.foot.x - w * 0.18, l.foot.y - w * 0.08, w * 0.22, w * 0.1, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  #drawArm(ctx, arm, sleeve, isKeeper, withHand) {
    ctx.strokeStyle = shade(sleeve, -0.08);
    ctx.lineWidth = M.armW;
    ctx.beginPath();
    ctx.moveTo(arm.x, arm.y);
    ctx.lineTo(arm.elbow.x, arm.elbow.y);
    ctx.lineTo(arm.hand.x, arm.hand.y);
    ctx.stroke();
    // Bündchen
    const cx = lerp(arm.elbow.x, arm.hand.x, 0.78), cy = lerp(arm.elbow.y, arm.hand.y, 0.78);
    ctx.strokeStyle = this.colors.sekundaer;
    ctx.lineWidth = M.armW * 1.02;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(lerp(arm.elbow.x, arm.hand.x, 0.86), lerp(arm.elbow.y, arm.hand.y, 0.86));
    ctx.stroke();
    ctx.lineCap = 'round';
    if (withHand) this.#drawHand(ctx, arm.hand, isKeeper);
  }

  #drawHand(ctx, p, isKeeper) {
    if (isKeeper) {
      // große Torwarthandschuhe: weiß mit Rand in Vereinsfarbe
      const r = 0.058;
      ctx.fillStyle = this.colors.sekundaer;
      ctx.strokeStyle = this.colors.primaer;
      ctx.lineWidth = 0.014;
      ctx.beginPath();
      ctx.roundRect(p.x - r, p.y - r, r * 2, r * 2.15, r * 0.7);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = 0.006;
      ctx.beginPath();
      for (const dx of [-0.022, 0, 0.022]) {
        ctx.moveTo(p.x + dx, p.y - r + 0.012);
        ctx.lineTo(p.x + dx, p.y - 0.004);
      }
      ctx.stroke();
    } else {
      // Winterhandschuh
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, M.armW * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  #drawLogo(ctx, x, y, size) {
    ctx.fillStyle = this.colors.sekundaer;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.55, 0, Math.PI * 2);
    ctx.fill();
    if (this.logo && this.logo.naturalWidth) {
      const ar = this.logo.naturalHeight / this.logo.naturalWidth;
      const w = size * 0.95;
      ctx.drawImage(this.logo, x - w / 2, y - (w * ar) / 2 + size * 0.04, w, w * ar);
    }
  }

  // Text in kleinem Maßstab ist in manchen Browsern unscharf → in 100er-Skala zeichnen
  #text(ctx, text, x, y, sizeUnits, { fill, stroke, strokeW = 0, weight = 700 }) {
    ctx.save();
    ctx.scale(0.01, 0.01);
    ctx.font = `${weight} ${sizeUnits * 100}px Fredoka, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (stroke) {
      ctx.lineWidth = strokeW * 100;
      ctx.strokeStyle = stroke;
      ctx.strokeText(text, x * 100, y * 100);
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, x * 100, y * 100);
    ctx.restore();
  }

  #drawNumber(ctx, x, y, size) {
    this.#text(ctx, String(this.player?.nummer ?? ''), x, y, size, {
      fill: this.colors.sekundaer,
      stroke: shade(this.colors.primaer, -0.45),
      strokeW: size * 0.12,
    });
  }

  #drawName(ctx, x, y) {
    const name = (this.player?.vorname ?? '').toUpperCase();
    // lange Namen kleiner, damit sie auf den Rücken passen
    const size = Math.min(0.045, 0.22 / Math.max(1, name.length * 0.62));
    this.#text(ctx, name, x, y, size, { fill: this.colors.sekundaer, weight: 600 });
  }
}

/**
 * Lädt Foto und Logo und baut die Figur.
 * data = players.json, player = Eintrag aus data.spieler
 */
export async function createPlayerSprite(data, player, variant = 'feld') {
  const load = (src) =>
    new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  const [photo, logo] = await Promise.all([load(player.foto), load(data.logoTrikot)]);
  if (document.fonts?.load) {
    try { await document.fonts.load('700 20px Fredoka'); } catch { /* egal */ }
  }
  return new PlayerSprite(player, { photo, logo, colors: data.farben, variant });
}
